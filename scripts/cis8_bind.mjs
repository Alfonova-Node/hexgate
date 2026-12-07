// CIS-8 binding: bind a burner EVM key to the hexgate owner account via ethereum-personal-sign,
// using Concordium's hosted Agent Registry MCP to build payloads.
import fs from "node:fs";
import { Wallet, SigningKey } from "ethers";
import { loadSigner } from "../src/registry.mjs";

const MCP = "https://agent-registry-mcp.concordium.com/mcp";
let id = 0;
async function call(method, params) {
  const r = await fetch(MCP, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }) });
  const t = await r.text();
  if (r.headers.get("content-type")?.includes("text/event-stream")) {
    for (const line of t.split("\n")) if (line.startsWith("data:")) return JSON.parse(line.slice(5).trim());
    return null;
  }
  return JSON.parse(t);
}
await call("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "hexgate-cis8", version: "0" } });
await call("notifications/initialized", {});
const tool = async (name, args) => {
  const r = await call("tools/call", { name, arguments: args });
  if (r?.result?.isError) throw new Error(`${name}: ${JSON.stringify(r.result.content).slice(0, 400)}`);
  return r?.result?.content?.[0]?.text;
};

const owner = loadSigner(".secrets/owner.export");
const account = owner.address.address;
const pool = JSON.parse(fs.readFileSync("/root/.secrets/burner_pool.json", "utf8"));
const burner = pool["40"];
const wallet = new Wallet("0x" + burner.key.replace(/^0x/, ""));
const pub = new SigningKey("0x" + burner.key.replace(/^0x/, "")).publicKey.substring(2); // uncompressed, no 04? ethers includes '04' prefix in publicKey
console.log("burner:", burner.address, "pub:", pub.slice(0, 20) + "...", "len", pub.length / 2);

const bytesRes = await tool("build_cis8_canonical_bytes", {
  network: "testnet",
  concordium_account: account,
  external_namespace: "eip155:1",
  external_key_namespace: "eip155:1",
  external_key_type: "secp256k1-uncompressed",
  external_public_key_hex: pub,
  proof_scheme: "ethereum-personal-sign",
});
console.log("canonical bytes tool out:", String(bytesRes).slice(0, 500));

// extract the hex bytes from the tool output (JSON or text)
let bytesHex;
try { const j = JSON.parse(bytesRes); bytesHex = j.canonical_bytes_hex ?? j.canonicalBytesHex ?? j.bytes_hex ?? j.hex ?? (typeof j === "string" ? j : null); if (!bytesHex && j.data) bytesHex = j.data; }
catch { bytesHex = /([0-9a-f]{40,})/i.exec(bytesRes)?.[1]; }
if (!bytesHex) throw new Error("could not locate canonical bytes in output");

const sig = await wallet.signMessage(Buffer.from(bytesHex, "hex"));
console.log("signature:", sig.slice(0, 20) + "...", "len", (sig.length - 2) / 2);

const regRes = await tool("build_cis8_register", {
  network: "testnet",
  sender: account,
  external_key: { namespace: "eip155:1", key_type: "secp256k1-uncompressed", public_key_hex: pub },
  proof: { scheme: "ethereum-personal-sign", signature_hex: sig.substring(2) },
});
console.log("register payload:", String(regRes).slice(0, 800));
fs.writeFileSync(".secrets/cis8_register_payload.json", typeof regRes === "string" ? regRes : JSON.stringify(regRes));
