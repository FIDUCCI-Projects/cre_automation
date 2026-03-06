import {
  HTTPCapability,
  handler,
  Runner,
  type Runtime,
  EVMClient,
} from "@chainlink/cre-sdk";
import { encodeFunctionData, toBytes, type Address } from "viem";

type Config = {
  chainId: string;
  forwarderAddress: string;
  mockForwarderAddress?: string;
};

const RWAPermissionedERC20_ABI = [
  {
    type: "function",
    name: "allowUser",
    inputs: [{ name: "user", type: "address", internalType: "address" }],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "mint",
    inputs: [
      { name: "to", type: "address", internalType: "address" },
      { name: "amount", type: "uint256", internalType: "uint256" },
    ],
    outputs: [],
    stateMutability: "nonpayable",
  },
  {
    type: "function",
    name: "allowed",
    inputs: [{ name: "", type: "address", internalType: "address" }],
    outputs: [{ name: "", type: "bool", internalType: "bool" }],
    stateMutability: "view",
  },
] as const;

const onHttpTrigger = async (
  runtime: Runtime<Config>,
  event: { input: Uint8Array }
) => {
  const textDecoder = new TextDecoder();
  const inputStr = textDecoder.decode(event.input);
  const payload = JSON.parse(inputStr);

  runtime.log(`CRE: Received HTTP trigger with action: ${payload.workflowName}`);

  const chainSelector = EVMClient.SUPPORTED_CHAIN_SELECTORS[runtime.config.chainId as keyof typeof EVMClient.SUPPORTED_CHAIN_SELECTORS];
  if (!chainSelector) {
    return { status: "error", message: `Unsupported chainId: ${runtime.config.chainId}` };
  }
  
  const evm = new EVMClient(chainSelector);

  // Auto-switch to mock forwarder if in simulation
  const isSimulation = runtime.isExecution === undefined || runtime.isExecution === false;
  const targetForwarder = (isSimulation && runtime.config.mockForwarderAddress) 
    ? runtime.config.mockForwarderAddress 
    : runtime.config.forwarderAddress;

  runtime.log(`CRE: Using chainId ${runtime.config.chainId} (Selector: ${chainSelector})`);
  runtime.log(`CRE: Target Forwarder: ${targetForwarder} ${isSimulation ? "(SIMULATION MOCK)" : "(PRODUCTION)"}`);

  const tokenAddress = payload.tokenAddress as Address;
  const userWallet = payload.wallet as Address;

  if (payload.workflowName === "kyc_allowlist") {
    runtime.log(
      `CRE: Processing allowlist for wallet ${userWallet} on token ${tokenAddress}`
    );

    // 1. Check if already allowed (Read operation)
    const allowedData = encodeFunctionData({
      abi: RWAPermissionedERC20_ABI,
      functionName: "allowed",
      args: [userWallet],
    });

    const isAllowedResult = await evm.callContract(runtime, {
      call: {
        to: toBytes(tokenAddress),
        data: toBytes(allowedData),
      }
    } as any).result();

    // Decode result (simple bool is at the end of the 32-byte word)
    const isAllowed = BigInt(isAllowedResult.data[isAllowedResult.data.length - 1]) !== 0n;
    runtime.log(`CRE: User ${userWallet} allowed status: ${isAllowed}`);

    if (isAllowed) {
      return { status: "success", message: "User already allowed", wallet: userWallet };
    }

    // 2. allowUser (Write operation via writeReport)
    const allowUserData = encodeFunctionData({
      abi: RWAPermissionedERC20_ABI,
      functionName: "allowUser",
      args: [userWallet],
    });

    runtime.log(`CRE: Generating allowUser report...`);
    const report = await evm.writeReport(runtime, {
      receiver: toBytes(tokenAddress),
      data: toBytes(allowUserData),
      $report: true,
    } as any).result();

    return {
      status: "success",
      action: "allowlist",
      wallet: userWallet,
      report: report,
    };
  }

  if (payload.workflowName === "stripe_mint") {
    runtime.log(
      `CRE: Processing mint for ${payload.amount} tokens to ${userWallet}`
    );

    const mintData = encodeFunctionData({
      abi: RWAPermissionedERC20_ABI,
      functionName: "mint",
      args: [userWallet, BigInt(payload.amount)],
    });

    runtime.log(`CRE: Generating mint report...`);
    const report = await evm.writeReport(runtime, {
      receiver: toBytes(tokenAddress),
      data: toBytes(mintData),
      $report: true,
    } as any).result();

    return {
      status: "success",
      action: "mint",
      amount: payload.amount,
      report: report,
    };
  }

  return { status: "error", message: "Unknown workflowName" };
};

const rebekaWorkflow = (config: Config) => {
  const http = new HTTPCapability();

  return [handler(http.trigger({ authorizedKeys: [] }), onHttpTrigger)];
};

export async function main() {
  const runner = await Runner.newRunner<Config>();
  await runner.run(rebekaWorkflow);
}
