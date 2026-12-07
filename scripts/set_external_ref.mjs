// Sets the CIS-8 external reference on agent #1987 via hosted MCP build payload + submit.
import fs from "node:fs";
import * as sdk from "@concordium/web-sdk";
import { ConcordiumGRPCNodeClient, credentials } from "@concordium/web-sdk/nodejs";
import { loadSigner } from "../src/registry.mjs";

const MCP = "https://agent-registry-mcp.concordium.com/mcp";
let id = 0;
async function call(method, params) {
  const r = await fetch(MCP, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) });
  const t = await r.text();
  if (r.headers.get("content-type")?.includes("text/event-stream")) {
    for (const line of t.split("\n")) if (line.startsWith("data:")) return JSON.parse(line.slice(5).trim());
    return JSON.parse(t);
  }
  return JSON.parse(t);
}
await call("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "hexgate", version: "0" } });
await call("notifications/initialized", {});
const tool = async (name, args) => {
  const r = await call("tools/call", { name, arguments: args });
  if (r?.result?.isError) throw new Error(`${name}: ${JSON.stringify(r.result.content).slice(0, 300)}`);
  return JSON.parse(r?.result?.content?.[0]?.text);
};

const owner = loadSigner(".secrets/owner.export");
const pool = JSON.parse(fs.readFileSync("/root/.secrets/burner_pool.json", "utf8"));
const pub = new (await import("ethers")).SigningKey("0x" + pool["40"].key.replace(/^0x/, "")).publicKey.substring(2);

const payload = await tool("build_set_external_reference", {
  network: "testnet",
  token_id: "1987",
  sender: owner.address.address,
  external_reference: { kind: "Cis8", contract_address: { index: "12801", subindex: "0" }, key: { namespace: "eip155:1", key_type: "secp256k1-uncompressed", public_key_hex: pub } },
});
console.log("payload keys:", Object.keys(payload).join(","), "receive:", payload.receive_name, "energy:", payload.suggested_energy);

const client = new ConcordiumGRPCNodeClient("grpc.testnet.concordium.com", 20000, credentials.createSsl());
const contract = await sdk.Contract.create(client, sdk.ContractAddress.create(BigInt(payload.contract_address.index), BigInt(payload.contract_address.subindex)));
const ep = sdk.EntrypointName.fromString(payload.receive_name.split(".")[1]);
const param = Buffer.from(payload.parameter_hex.replace(/^0x/, ""), "hex");
const hash = await contract.createAndSendUpdateTransaction(
  ep,
  () => param.buffer.slice(param.byteOffset, param.byteOffset + param.byteLength),
  { senderAddress: owner.address, energy: sdk.Energy.create(BigInt(payload.suggested_energy ?? 30000)) },
  undefined,
  owner.signer,
);
const outcome = await client.waitForTransactionFinalization(hash);
const bs = (_k, v) => (typeof v === "bigint" ? v.toString() : v);
const ok = outcome.summary.transactionType !== "failed" && !outcome.summary.rejectReason;
console.log("tx:", sdk.TransactionHash.toHexString(hash), ok ? "FINALIZED" : "REJECTED: " + JSON.stringify(outcome.summary.rejectReason ?? outcome.summary, bs).slice(0, 300));
if (!ok) process.exit(1);

// verify via hosted MCP: agent_by_external_reference
const res = await tool("agent_by_external_reference", { network: "testnet", external_reference: { kind: "Cis8", key: { namespace: "eip155:1", key_type: "secp256k1-uncompressed", public_key_hex: pub } } });
console.log("lookup by external key:", String(JSON.stringify(res)).slice(0, 400));
