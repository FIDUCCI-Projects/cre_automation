# Fiducci On-chain Workflows (Chainlink CRE)

This directory contains the **Chainlink Runtime Environment (CRE)** logic for the Fiducci RWA platform. It acts as the secure bridge between Web2 events (Truora KYC and Stripe Payments) and Web3 on-chain actions (Allowlisting and Minting).

---

## 🚀 Why Chainlink CRE?

Traditionally, connecting a backend to a blockchain requires a centralized server to manage private keys, handle nonce management, and ensure security. We use **Chainlink CRE** to achieve a more secure and scalable architecture:

1.  **Serverless Trust:** The logic is executed by a Decentralized Oracle Network (DON). We don't need to maintain a persistent "signer" server.
2.  **Web2-to-Web3 Bridging:** CRE allows us to take a standard HTTP Trigger (Webhook) and turn it into a verified on-chain transaction.
3.  **Cryptographic Security:** Every action performed by this workflow is signed by the Chainlink DON and verified on-chain by the **Keystone Forwarder** before your RWA token contract accepts it.
4.  **Privacy Ready:** The workflow is designed to support both Public and Confidential (FHE) RWA tokens using the same infrastructure.

---

## 🛠 Core Workflows

### 1. KYC Allowlist (`kyc_allowlist`)
*   **Trigger:** Triggered when a user successfully passes the Truora KYC process.
*   **Logic:** 
    *   Verifies the user's status on-chain.
    *   If not already allowlisted, it generates a verified report to authorize the user's wallet on the specific RWA token.
*   **Result:** The user is permitted to hold and transfer RWA tokens.

### 2. Stripe Minting (`stripe_mint`)
*   **Trigger:** Triggered when a Stripe PaymentIntent succeeds (fiat payment confirmed).
*   **Logic:**
    *   Encodes a `mint` (or `mintEncrypted`) transaction.
    *   Calculates the correct amount based on the fiat payment.
    *   Delivers a signed report to the contract to issue tokens to the user.
*   **Result:** User receives RWA tokens proportional to their fiat investment.

---

## 🏗 How it Works (The Flow)

1.  **Trigger:** Our Backend sends an HTTP POST request to the Workflow URL with a JSON payload.
2.  **Logic:** The CRE DON executes the code in `main.ts` inside a secure WASM sandbox.
3.  **Report:** The DON generates a "Report" (the ABI-encoded data for the contract call).
4.  **Consensus:** Chainlink nodes sign the report to reach a consensus on the result.
5.  **Delivery:** The signed report is sent to the **Keystone Forwarder** on-chain (Arbitrum or Ethereum).
6.  **Handshake:** Your RWA Token verifies the Forwarder's signature and executes the internal logic (`_allowUser` or `_mintInternal`).

---

## 💻 Development & Simulation

### Prerequisites
*   [Chainlink CRE CLI](https://docs.chain.link/cre/getting-started) installed.
*   Bun or Node.js installed.

### Commands

**1. Install Dependencies:**
```bash
bun install
```

**2. Local Simulation (Broadcast to Testnet):**
This command runs the workflow locally but connects to the real blockchain to verify logic.
```bash
# From the rebeka_workflow directory
cre workflow simulate rebeka_onchain --target staging-settings --http-payload @rebeka_onchain/test_payload.json --env .env --broadcast
```

**3. Deploy to Chainlink DON:**
*Note: Requires "Deploy Access" approval from Chainlink.*
```bash
cre workflow deploy rebeka_onchain --target staging-settings
```

---

## ⚙️ Configuration

The workflow is dynamic and uses the following configuration files:
*   `config.staging.json`: Targeted at **Arbitrum Sepolia** and **Ethereum Sepolia**.
*   `config.production.json`: Targeted at Mainnet environments.

It automatically switches between **Mock Forwarders** (for simulation) and **Production Forwarders** based on the execution environment.

---

## 📄 License
ISC
