# Channel Accounts Example

This project demonstrates how to use channel accounts to submit Soroban transactions in parallel using Deno and the Stellar SDK. It includes a custom token contract and scripts to manage account setup, channel creation, and high-throughput transaction submission.

## Prerequisites

Ensure you have the following installed:

- [Deno](https://deno.com/)
- [Rust & Cargo](https://www.rust-lang.org/)
- [Stellar CLI](https://developers.stellar.org/docs/build/smart-contracts/getting-started/setup#install-the-stellar-cli)

## Usage

Follow these steps to run the example.

### 1. Setup

1.  **Build Contracts:** Compile the Rust smart contracts to WASM.

    ```bash
    deno task build
    ```

2.  **Setup Environment:** Initialize the Admin and Operator (opex) accounts, fund them via Friendbot, and deploy the token contract. This generates a [`.json/settings.json`](.json/settings.json) file with the necessary credentials.

    ```bash
    deno task setup
    ```

### 2. Opening Channels

Create the channel accounts that will be used for parallel transaction submission.

```bash
deno task open 5
```

**How it works:**
This script creates a specified number of "channel" accounts (up to 5). These accounts are:

1.  **Sponsored** by the Operator (opex) account, meaning the operator pays for their creation and minimum balance.
2.  **Controlled** by the Operator. The transaction sets the signer of the channel account to be the Operator's key.

This setup allows the Operator to sign transactions on behalf of multiple channel accounts, enabling parallel submission by using different source accounts (and thus different sequence numbers) for each transaction.

### 3. Invoking Grant Function

Run the script to grant roles using the available channel accounts.

```bash
deno task grant-role 10
```

**How it works:**
This script demonstrates the channel account pattern:

1.  It manages a queue of **free channels**.
2.  When a task needs to be performed (invoking `grant_role_batch`), it acquires a free channel.
3.  It builds a transaction with the **channel account as the source**. This ensures that each parallel transaction uses a unique sequence number from a different account.
4.  It handles **authorization** separately: while the channel pays the fee and provides the sequence number, the `admin` account signs the authorization payload to approve the `grant_role` operation.
5.  Once the transaction is submitted, the channel is released back to the pool.

## Project Structure

- [`contracts`](contracts): Contains the Rust source code for the Soroban smart contracts.
- [`typescript`](typescript): Contains the Deno scripts for interaction.
  - [`typescript/setup.ts`](typescript/setup.ts): Deploys contracts and initializes keys.
  - [`typescript/open-channels.ts`](typescript/open-channels.ts): Creates sponsored accounts to act as channels.
  - [`typescript/grant-role.ts`](typescript/grant-role.ts): Uses channels to invoke contract functions concurrently.
