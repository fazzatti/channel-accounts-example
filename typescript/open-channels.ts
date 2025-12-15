/**
 * @file open-channels.ts
 * @description This script creates "channel accounts" to be used for parallel transaction submission.
 *
 * A "channel account" in this context is a Stellar account that:
 * 1. Is sponsored by a main "Operator" (opex) account (so the operator pays for the reserve).
 * 2. Has its signer set to the Operator's key.
 *
 * This setup allows the Operator to sign transactions for multiple accounts (channels).
 * Since each account has its own sequence number, the Operator can submit multiple transactions
 * in parallel without running into "bad sequence number" errors that would occur if they
 * tried to submit everything from a single account.
 */

import { Contract, Ed25519PublicKey } from "@colibri/core";
import { config } from "./src/config/settings.ts";
import { loadWasmFile } from "./src/utils/load-wasm.ts";
import { readFromJsonFile, saveToJsonFile } from "./src/utils/io.ts";
import { ChannelSettings, Settings } from "./src/config/settings.types.ts";
import { getArgs } from "./src/utils/get-args.ts";
import { Account, Keypair, Operation, TransactionBuilder } from "stellar-sdk";
import { sendTransaction } from "./src/utils/send-transaction-fn.ts";

const { networkConfig, ioConfig, tokenWasmFile, rpc } = config;
const { opexSk, assetId } = await readFromJsonFile<Settings>(ioConfig.settings);

// Get the number of channels to open from command line arguments
const arg = getArgs(1)[0];

if (isNaN(Number(arg)) || Number(arg) <= 0 || Number(arg) > 5) {
  throw new Error("Number of channels must be a number between 1 and 5");
}

const nOfChannels = Number(arg);

// Generate random keypairs for the new channel accounts
const channelAccounts = [];
for (let i = 0; i < nOfChannels; i++) {
  channelAccounts.push(Keypair.random());
}

const opex = Keypair.fromSecret(opexSk);

const wasm = await loadWasmFile(tokenWasmFile);

const token = new Contract({
  networkConfig,
  contractConfig: {
    // deno-lint-ignore no-explicit-any
    wasm: wasm as any,
    contractId: assetId,
  },
});

await token.loadSpecFromWasm();

let sourceAccount;
try {
  sourceAccount = (await rpc.getAccount(opex.publicKey())) as Account;
} catch (_e) {
  throw new Error(
    "Could not load the opex account. Make sure it is initialized."
  );
}

/**
 * Build a single transaction to create and configure all channel accounts.
 *
 * For each channel, we perform 4 operations:
 * 1. beginSponsoringFutureReserves: The 'opex' account agrees to pay the reserve for the new account.
 * 2. createAccount: Create the account with 0 balance (since it's sponsored).
 * 3. setOptions: Set the signer of the new account to be the 'opex' key.
 *    This allows 'opex' to sign transactions on behalf of this channel later.
 * 4. endSponsoringFutureReserves: End the sponsorship block.
 */
const transaction = new TransactionBuilder(sourceAccount, {
  fee: "1000000", // High fee to ensure inclusion
  networkPassphrase: networkConfig.networkPassphrase,
});

for (const channel of channelAccounts) {
  transaction
    .addOperation(
      Operation.beginSponsoringFutureReserves({
        sponsoredId: channel.publicKey(),
        source: opex.publicKey(),
      })
    )
    .addOperation(
      Operation.createAccount({
        destination: channel.publicKey(),
        startingBalance: "0",
        source: opex.publicKey(),
      })
    )
    .addOperation(
      Operation.setOptions({
        signer: { ed25519PublicKey: opex.publicKey(), weight: 1 },
        source: channel.publicKey(),
      })
    )
    .addOperation(
      Operation.endSponsoringFutureReserves({
        source: channel.publicKey(),
      })
    );
}

const builtTx = transaction.setTimeout(45).build();

// Sign with the operator (who is sponsoring and creating)
await builtTx.sign(opex);

// Sign with the channel keys (required to authorize the sponsorship and signer change)
for (const channel of channelAccounts) {
  await builtTx.sign(channel);
}

console.log("Sending Transaction...");
await sendTransaction(builtTx);

console.log("Saving Setup...");
await saveToJsonFile<ChannelSettings>(
  {
    channels: channelAccounts.map((c) => c.publicKey() as Ed25519PublicKey),
  },
  ioConfig.channelSettings
);
