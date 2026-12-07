// Loads a Concordium browser-wallet-format .export file into an SDK signer.
import * as sdk from "@concordium/web-sdk";
import fs from "node:fs";

export function loadSigner(path) {
  const wallet = sdk.parseWallet(fs.readFileSync(path, "utf8"));
  return {
    address: sdk.AccountAddress.fromBase58(wallet.value.address),
    signer: sdk.buildAccountSigner(wallet),
    signKeyHex: wallet.value.accountKeys.keys[0].keys[0].signKey,
  };
}
