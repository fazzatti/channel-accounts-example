import { NetworkConfig } from "@colibri/core";
import { Server } from "stellar-sdk/rpc";

const networkConfig = NetworkConfig.FutureNet();

export const config = {
  wasmDir: "./target/wasm32v1-none/release/",
  tokenWasmFile: "token.wasm",

  networkConfig,
  rpc: new Server(networkConfig.rpcUrl),
  ioConfig: {
    outputDirectory: "./.json",
    settings: "settings",
    channelSettings: "channel-settings",
  },
};
