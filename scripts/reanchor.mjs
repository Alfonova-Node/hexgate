// Re-anchors the Agent Card URI + hash on agent #1987 after card update.
import crypto from "node:crypto";
import fs from "node:fs";
import { Registry, loadSigner } from "../src/registry.mjs";

const CARD_URI = "https://raw.githubusercontent.com/Alfonova-Node/hexgate/master/cards/agent-card.json";
const bytes = fs.readFileSync("cards/agent-card.json");
const h = crypto.createHash("sha256").update(bytes).digest("hex");
console.log("card sha256:", h);
const reg = new Registry();
const owner = loadSigner(".secrets/owner.export");
const r = await reg.setAgentUri(owner, 1987n, CARD_URI, h);
console.log("setAgentURI tx:", r.txHash);
