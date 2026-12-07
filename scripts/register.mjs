// Register hexgate in CIS-8004: agentUri + sha256(agent-card.json) as the metadata anchor.
import * as sdk from "@concordium/web-sdk";
import fs from "node:fs";
import crypto from "node:crypto";
import { Registry, loadSigner } from "../src/registry.mjs";

const cardPath = "cards/agent-card.json";
const agentUri = process.argv[2];
if (!agentUri) { console.error("usage: register.mjs <agent-card-url>"); process.exit(1); }
const hash = crypto.createHash("sha256").update(fs.readFileSync(cardPath)).digest("hex");
console.log("card sha256:", hash);

const reg = new Registry();
const signer = loadSigner(".secrets/owner.export");
console.log("owner:", signer.address.address);
const r = await reg.register(signer, { agentUri, metadataHash: hash });
console.log("registered token", r.tokenId.toString(), "tx", r.txHash);
console.log("badge:", reg.badgeOf(r.tokenId));
fs.writeFileSync(".secrets/token.json", JSON.stringify({ tokenId: r.tokenId.toString(), txHash: r.txHash, cardHash: hash, badge: reg.badgeOf(r.tokenId) }, null, 2));
