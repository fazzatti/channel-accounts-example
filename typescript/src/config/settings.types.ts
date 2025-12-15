import { ContractId, Ed25519PublicKey, Ed25519SecretKey } from "@colibri/core";

export type Settings = {
  adminSk: Ed25519SecretKey;
  opexSk: Ed25519SecretKey;
  assetId: ContractId;
};

export type ChannelSettings = {
  channels: Ed25519PublicKey[];
};
