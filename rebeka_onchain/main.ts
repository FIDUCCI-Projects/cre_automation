import {
  EVMWriteCapability,
  HttpCapability,
  handler,
  Runner,
  type Runtime,
} from "@chainlink/cre-sdk";

// --- Types ---
type KycAllowlistPayload = {
  reportId?: string;
  userId: string;
  wallet: string;
  tokenAddress: string;
};

type StripeMintPayload = {
  paymentIntentId?: string;
  reservationId: string;
  userId: string;
  wallet: string;
  tokenAddress: string;
  distributorAddress?: string;
  amount: string; // amount as string to avoid precision issues in JSON
};

type Config = {
  chainId: string;
};

// --- ABIs ---
const ERC20_ABI = [
  {
    inputs: [{ internalType: "address", name: "user", type: "address" }],
    name: "allowUser",
    outputs: [],
    stateMutability: "nonpayable",
    type: "function",
  },
  {
    inputs: [
      { internalType: "address", name: "to", type: "address" },
      { internalType: "uint256", name: "amount", type: "uint256" },
    ],
    name: "mint",
    outputs: [],
    stateMutability: "nonpayable",
    type: "function",
  },
];

const DISTRIBUTOR_ABI = [
  {
    inputs: [{ internalType: "address", name: "user", type: "address" }],
    name: "checkpoint",
    outputs: [],
    stateMutability: "nonpayable",
    type: "function",
  },
];

// --- Handlers ---
const onKycAllowlist = async (
  runtime: Runtime<Config>,
  payload: KycAllowlistPayload
) => {
  const { wallet, tokenAddress } = payload;
  const evm = new EVMWriteCapability();

  runtime.log(`CRE: Processing allowlist for user ${payload.userId} with wallet ${wallet}`);

  const tx = await evm.write({
    chainId: runtime.config.chainId,
    address: tokenAddress,
    abi: ERC20_ABI,
    functionName: "allowUser",
    args: [wallet],
  });

  runtime.log(`CRE: Allowlist TX hash: ${tx.hash}`);
  return { status: "success", txHash: tx.hash };
};

const onStripeMint = async (
  runtime: Runtime<Config>,
  payload: StripeMintPayload
) => {
  const { wallet, tokenAddress, distributorAddress, amount } = payload;
  const evm = new EVMWriteCapability();

  runtime.log(`CRE: Processing mint for user ${payload.userId}, amount ${amount}`);

  const txs: string[] = [];

  // 1. Optional Checkpoint Before
  if (distributorAddress) {
    const cpTx = await evm.write({
      chainId: runtime.config.chainId,
      address: distributorAddress,
      abi: DISTRIBUTOR_ABI,
      functionName: "checkpoint",
      args: [wallet],
    });
    txs.push(cpTx.hash);
  }

  // 2. Mint
  const mintTx = await evm.write({
    chainId: runtime.config.chainId,
    address: tokenAddress,
    abi: ERC20_ABI,
    functionName: "mint",
    args: [wallet, BigInt(amount)],
  });
  txs.push(mintTx.hash);

  // 3. Optional Checkpoint After
  if (distributorAddress) {
    const cpTx = await evm.write({
      chainId: runtime.config.chainId,
      address: distributorAddress,
      abi: DISTRIBUTOR_ABI,
      functionName: "checkpoint",
      args: [wallet],
    });
    txs.push(cpTx.hash);
  }

  runtime.log(`CRE: Minting process complete. TXs: ${txs.join(", ")}`);
  return { status: "success", txHashes: txs };
};

// --- Workflow ---
const rebekaWorkflow = (config: Config) => {
  const http = new HttpCapability();

  return [
    handler(
      http.trigger({ workflowName: "kyc_allowlist" }),
      onKycAllowlist
    ),
    handler(
      http.trigger({ workflowName: "stripe_mint" }),
      onStripeMint
    ),
  ];
};

export async function main() {
  const runner = await Runner.newRunner<Config>();
  await runner.run(rebekaWorkflow);
}
