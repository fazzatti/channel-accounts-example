import { Contract, initializeWithFriendbot, LocalSigner } from "@colibri/core";
import { config } from "./src/config/settings.ts";
import { loadWasmFile } from "./src/utils/load-wasm.ts";
import { saveToJsonFile } from "./src/utils/io.ts";
import { Settings } from "./src/config/settings.types.ts";

const { networkConfig, ioConfig, tokenWasmFile } = config;

const admin = LocalSigner.generateRandom();
const opex = LocalSigner.generateRandom();

console.log("Initializing acounts...");

await initializeWithFriendbot(networkConfig.friendbotUrl, admin.publicKey());
console.log("admin initialized: ", admin.publicKey());

await initializeWithFriendbot(networkConfig.friendbotUrl, opex.publicKey());
console.log("Opex initialized: ", opex.publicKey());

const wasm = await loadWasmFile(tokenWasmFile);

const token = new Contract({
  networkConfig,
  contractConfig: {
    // deno-lint-ignore no-explicit-any
    wasm: wasm as any,
  },
});

await token.loadSpecFromWasm();

console.log("uploading wasm...");
await token.uploadWasm({
  source: admin.publicKey(),
  fee: "10000",
  timeout: 45,
  signers: [admin],
});

console.log("Token contract wasm uploaded:", token.getWasmHash());

console.log("Deploying token contract...");

await token.deploy({
  constructorArgs: {
    admin: admin.publicKey(),
  },
  config: {
    source: admin.publicKey(),
    fee: "10000",
    timeout: 45,
    signers: [admin],
  },
});

console.log("Token contract deployed:", token.getContractId());

console.log("Saving Setup...");
await saveToJsonFile<Settings>(
  {
    adminSk: admin.secretKey(),
    opexSk: opex.secretKey(),
    assetId: token.getContractId(),
  },
  ioConfig.settings
);
