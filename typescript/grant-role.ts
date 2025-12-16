/**
 * @file grant-role.ts
 * @description This script demonstrates how to use channel accounts to submit transactions in parallel.
 *
 * It performs the following steps:
 * 1. Loads the necessary configuration and keys (Admin, Operator, Channels).
 * 2. Defines a function `invokeGrantRole` that:
 *    - Acquires a free channel from the pool.
 *    - Builds a transaction to invoke the `grant_role_batch` function on the token contract.
 *    - Uses the channel account as the transaction source (to get a unique sequence number).
 *    - Simulates the transaction to get the required authorization entries.
 *    - Signs the authorization entries with the Admin key (since Admin is the one granting the role).
 *    - Assembles the final transaction with the signed auth entries and resource fees.
 *    - Signs the transaction with the Operator key (who controls the channel).
 *    - Wraps it in a Fee Bump transaction paid by the Operator (optional but good practice).
 *    - Submits the transaction and releases the channel back to the pool.
 * 3. Loops to submit a specified number of transactions concurrently.
 */

import { Ed25519PublicKey } from "@colibri/core";
import { config } from "./src/config/settings.ts";
import { readFromJsonFile } from "./src/utils/io.ts";
import { ChannelSettings, Settings } from "./src/config/settings.types.ts";
import { getArgs } from "./src/utils/get-args.ts";
import {
  Account,
  Address,
  authorizeEntry,
  Keypair,
  nativeToScVal,
  Operation,
  TransactionBuilder,
  xdr,
} from "stellar-sdk";
import { sendTransaction } from "./src/utils/send-transaction-fn.ts";
import { Channels } from "./src/channels/channels.ts";
import { Api } from "stellar-sdk/rpc";

const { networkConfig, ioConfig, rpc } = config;

const { adminSk, assetId } = await readFromJsonFile<Settings>(
  ioConfig.settings
);
const { channels: channelKeys } = await readFromJsonFile<ChannelSettings>(
  ioConfig.channelSettings
);

const arg = getArgs(1)[0];

if (isNaN(Number(arg)) || Number(arg) <= 0) {
  throw new Error("Number of transactions must be a number higher than 0");
}

const nOfTransactions = Number(arg);

const admin = Keypair.fromSecret(adminSk);

// Initialize the channel pool manager
const channels = new Channels(channelKeys);

/**
 * Invokes the `grant_role_batch` function on the contract using a channel account.
 *
 * @param users - Array of public keys to grant the role to.
 * @param role - The role name (symbol) to grant.
 */
async function invokeGrantRole(users: Ed25519PublicKey[], role: string) {
  // 1. Acquire a free channel. This will await until one is available.
  const channel = await channels.awaitFreeChannel();

  console.log("Selected free channel:", channel);

  // Prepare Soroban arguments
  const callerScVal = nativeToScVal(admin.publicKey(), { type: "address" });
  const usersScVal = xdr.ScVal.scvVec([
    ...users.map((user) => nativeToScVal(user, { type: "address" })),
  ]);
  const roleScVal = xdr.ScVal.scvSymbol(role);

  const functionArgs = [callerScVal, usersScVal, roleScVal];

  let sourceAccount;
  try {
    sourceAccount = (await rpc.getAccount(channel)) as Account;
  } catch (_e) {
    throw new Error(
      `Could not load the channel account ${channel}. Make sure it is initialized.`
    );
  }

  // The inclusion fee is the fee charged for including the transaction in a ledger
  const inclusionFee = 10000;

  const authEntry = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function:
        xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(
          new xdr.InvokeContractArgs({
            contractAddress: Address.fromString(assetId).toScAddress(),
            functionName: "grant_role_batch",
            args: functionArgs,
          })
        ),
      subInvocations: [],
    }),
  });

  // 2. Build the initial transaction using the Channel as the source.
  // This ensures we use the Channel's sequence number.
  const tx = new TransactionBuilder(sourceAccount, {
    fee: inclusionFee.toString(),
    networkPassphrase: networkConfig.networkPassphrase,
  })
    .addOperation(
      Operation.invokeContractFunction({
        contract: assetId,
        function: "grant_role_batch",
        args: functionArgs,
        auth: [],
      })
    )
    .setTimeout(45)
    .build();

  // ===================================================
  // console.log("TX: ", tx.toEnvelope().toXDR("base64"));

  // const prepTx = await rpc.prepareTransaction(tx);

  // await prepTx.sign(admin);

  // console.log("TX: ", prepTx.toEnvelope().toXDR("base64"));

  // console.log("Sending Transaction...");
  // try {
  //   await sendTransaction(prepTx);
  //   // 6. Release the channel back to the pool
  //   channels.releaseChannel(channel);
  //   console.log(`channel ${channel} released.`);
  // } catch (e) {
  //   console.error(`Transaction ${prepTx.hash().toString("hex")} failed: ${e}`);
  //   console.log(`channel ${channel} released.`);
  //   channels.releaseChannel(channel);

  //   throw e;
  // }

  // ===================================================

  // ===================================================
  // 3. Simulate and authorize entries for the transaction
  // ===================================================
  //
  // Since this transaction invokes a function that requires authorization from the 'admin'
  // (the 'caller' argument), we need to simulate the transaction to get the auth entries,
  // and then sign them with the admin's key.
  //
  // Note: The transaction source is the 'channel', but the authorization is from 'admin'.

  // Simulate the transaction
  const simulatedTransaction = (await rpc.simulateTransaction(
    tx
  )) as Api.SimulateTransactionSuccessResponse;

  // Check for auth entries
  const entries = simulatedTransaction.result?.auth;
  if (!entries || entries.length === 0) {
    throw new Error("No auth entries returned from simulation");
  }

  // Check each entry and sign the necessary ones
  const signedEntries = [];

  for (const entry of entries) {
    const requiredSigner = Address.account(
      entry.credentials().address().address().accountId().value()
    ).toString();

    // Skip the source account's own auth (handled by the transaction signature later)
    if (
      entry.credentials().switch().name === "sorobanCredentialsSourceAccount"
    ) {
      continue;
    }

    // Look for our Admin authorization entry and sign it
    if (requiredSigner === admin.publicKey()) {
      const latestLedger = await rpc.getLatestLedger();

      // Our signature will be valid for the next 100 ledgers
      const validUntilLedgerSeq = latestLedger.sequence + 100;

      signedEntries.push(
        await authorizeEntry(
          entry,
          admin,
          Number(validUntilLedgerSeq),
          networkConfig.networkPassphrase
        )
      );
      continue;
    }

    // If we reach here, it means we have an unexpected auth entry
    throw new Error(
      "Unexpected auth entry for required signer: " + requiredSigner
    );
  }

  // ===================================================
  // 4. Assemble the final transaction
  // ===================================================
  //
  // We recreate the transaction with:
  // - The signed auth entries.
  // - The simulation data (Soroban data).
  // - The updated resource fee.

  const transactionData = simulatedTransaction.transactionData.build();
  const resourceFee = Number(transactionData.resourceFee().toBigInt());

  const op = tx.toEnvelope().v1().tx().operations()[0];

  // Attach the signed entries to the operation
  const authorizedOperation = Operation.invokeHostFunction({
    func: op.body().invokeHostFunctionOp().hostFunction(),
    auth: [authEntry],
  });

  // Re-create the source account object to avoid double-incrementing the sequence number
  // when we rebuild the transaction.
  const updatedSourceAccount = new Account(
    tx.source,
    (Number(tx.sequence) - 1).toString()
  );

  const innerFee = inclusionFee + resourceFee;

  const updatedTx = new TransactionBuilder(updatedSourceAccount, {
    fee: innerFee.toString(),
    networkPassphrase: networkConfig.networkPassphrase,
    sorobanData: transactionData,
    timebounds: tx.timeBounds,
    minAccountSequence: tx.minAccountSequence,
    minAccountSequenceAge: tx.minAccountSequenceAge,
    minAccountSequenceLedgerGap: tx.minAccountSequenceLedgerGap,
  });

  updatedTx.addOperation(authorizedOperation);

  const finalTx = updatedTx.build();

  // 5. Sign and Submit
  // Since 'opex' is the signer for the channel account, 'opex' signs the transaction.
  finalTx.sign(admin);

  console.log("TX: ", finalTx.toEnvelope().toXDR("base64"));

  console.log("Sending Transaction...");
  try {
    await sendTransaction(finalTx);
    // 6. Release the channel back to the pool
    channels.releaseChannel(channel);
    console.log(`channel ${channel} released.`);
  } catch (e) {
    console.error(`Transaction ${finalTx.hash().toString("hex")} failed: ${e}`);
    console.log(`channel ${channel} released.`);
    channels.releaseChannel(channel);

    throw e;
  }

  // Optional: Wrap in a Fee Bump transaction so 'opex' pays the fee directly
  // (though 'opex' could also just fund the channel, fee bump is often cleaner for sponsored setups)
  // const feeBumpTransaction = TransactionBuilder.buildFeeBumpTransaction(
  //   opex,
  //   (innerFee + 100).toString(),
  //   finalTx,
  //   networkConfig.networkPassphrase
  // );

  // await feeBumpTransaction.sign(opex);

  // console.log("Sending Transaction...");
  // try {
  //   await sendTransaction(feeBumpTransaction);
  //   // 6. Release the channel back to the pool
  //   channels.releaseChannel(channel);
  //   console.log(`channel ${channel} released.`);
  // } catch (e) {
  //   console.error(
  //     `Transaction ${feeBumpTransaction.hash().toString("hex")} failed: ${e}`
  //   );
  //   console.log(`channel ${channel} released.`);
  //   channels.releaseChannel(channel);
  //   return;
  // }
}

// Main loop: Submit N transactions
for (let i = 0; i < nOfTransactions; i++) {
  const nOfUsers = Math.floor(Math.random() * 5) + 1;

  const users: Ed25519PublicKey[] = [];
  for (let j = 0; j < nOfUsers; j++) {
    users.push(Keypair.random().publicKey() as Ed25519PublicKey);
  }

  // We use a distinct role name per transaction for demonstration purposes
  // This current batch function uses a footprint that doesn't
  // parallelize well for the same role.
  const role = `role${i}`;

  console.log(
    `Invoking grant_role_batch for ${nOfUsers} users with role ${role} (Transaction ${
      i + 1
    } of ${nOfTransactions})`
  );

  // Note: We do NOT await here. We want to fire them off in parallel.
  // The 'invokeGrantRole' function handles waiting for a free channel.
  invokeGrantRole(users, role);
}
