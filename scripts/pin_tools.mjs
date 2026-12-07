// Pins the per-tool manifest root in registry metadata (key: hexgate.tools).
// Root = sha256 over canonical JSON of [{name, description, inputSchema}] from the live Agent Card.
import fs from "node:fs";
import crypto from "node:crypto";
import { Registry, loadSigner } from "../src/registry.mjs";

const card = JSON.parse(fs.readFileSync("cards/agent-card.json", "utf8"));
const manifest = card.tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, payment: t.payment }));
const canonical = JSON.stringify(manifest, Object.keys(manifest[0]).concat(Array(manifest.length).fill(0).map((_, i) => String(i))).sort().filter((k, i, a) => a.indexOf(k) === i));
// simpler: stable stringify via sorted keys recursively
const sortKeys = (v) => Array.isArray(v) ? v.map(sortKeys) : (v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, sortKeys(x)])) : v);
const root = crypto.createHash("sha256").update(JSON.stringify(sortKeys(manifest))).digest("hex");
console.log("tools manifest root:", root);

const reg = new Registry();
const owner = loadSigner(".secrets/owner.export");
const token = JSON.parse(fs.readFileSync(".secrets/token.json", "utf8"));
// store as 64-char ASCII string (registry rejects control bytes)
const r = await reg.setMetadata(owner, BigInt(token.tokenId), "hexgate.tools", Buffer.from(root, "ascii").toString("hex"));
console.log("pinned tx:", r.txHash);
fs.writeFileSync(".secrets/tools_root.json", JSON.stringify({ root, txHash: r.txHash }, null, 2));
