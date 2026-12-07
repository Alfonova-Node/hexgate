// Submits the sign-ready CIS-8 register payload from the owner account.
import fs from "node:fs";
import * as sdk from "@concordium/web-sdk";
import { ConcordiumGRPCNodeClient, credentials } from "@concordium/web-sdk/nodejs";
import { loadSigner } from "../src/registry.mjs";

const payload = JSON.parse(fs.readFileSync(".secrets/cis8_register_payload.json", "utf8"));
const client = new ConcordiumGRPCNodeClient("grpc.testnet.concordium.com", 20000, credentials.createSsl());
const signer = loadSigner(".secrets/owner.export");
const contract = await sdk.Contract.create(client, sdk.ContractAddress.create(BigInt(payload.contract_address.index), BigInt(payload.contract_address.subindex)));
const ep = sdk.EntrypointName.fromString(payload.receive_name.split(".")[1]);
const param = Buffer.from(payload.parameter_hex.replace(/^0x/, ""), "hex");
const hash = await contract.createAndSendUpdateTransaction(
  ep,
  () => param.buffer.slice(param.byteOffset, param.byteOffset + param.byteLength),
  { senderAddress: signer.address, energy: sdk.Energy.create(BigInt(payload.suggested_energy ?? 30000)) },
  undefined,
  signer.signer,
);
const outcome = await client.waitForTransactionFinalization(hash);
const ok = outcome.summary.transactionType !== "failed" && !outcome.summary.rejectReason;
console.log("tx:", sdk.TransactionHash.toHexString(hash), ok ? "FINALIZED" : "REJECTED: " + JSON.stringify(outcome.summary.rejectReason));
if (!ok) process.exit(1);
fs.writeFileSync(".secrets/cis8_tx.json", JSON.stringify({ txHash: sdk.TransactionHash.toHexString(hash) }));
