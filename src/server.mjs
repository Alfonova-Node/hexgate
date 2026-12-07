// hexgate MCP server: real tools, x402 paid on Concordium testnet, on-chain audit head.
import http from "node:http";
import fs from "node:fs";
import crypto from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import { x402ResourceServer, createPaymentWrapper } from "@x402/mcp";
import { x402Facilitator } from "@x402/core/facilitator";
import { ExactConcordiumScheme as ServerScheme } from "@x402/concordium/exact/server";
import { ExactConcordiumScheme as FacilitatorScheme } from "@x402/concordium/exact/facilitator";
import { toConcordiumFacilitatorSigner } from "@x402/concordium";
import { ConcordiumGRPCNodeClient, credentials } from "@concordium/web-sdk/nodejs";
import * as sdk from "@concordium/web-sdk";
import { Registry, loadSigner, tokenIdHex } from "./registry.mjs";

const PORT = Number(process.env.PORT ?? 4031);
const OWNER_KEY = process.env.OWNER_KEY;
const SPONSOR_KEY = process.env.SPONSOR_KEY;
const PRICE_MICRO_CCD = process.env.PRICE_MICRO_CCD ?? "500000"; // 0.5 test CCD
const CAIP2 = "ccd:4221332d34e1694168c2a0c0b3fd0f27";
const AUDIT_KEY = "hexgate.audit.head";
const TOKEN_FILE = ".secrets/token.json";

const calls = { ccd_price: 0, chain_lookup: 0, badge_verify: 0 };
const auditFile = ".secrets/audit.jsonl";
let auditPrev = "0".repeat(64);
if (fs.existsSync(auditFile)) {
  const lines = fs.readFileSync(auditFile, "utf8").trim().split("\n").filter(Boolean);
  if (lines.length) auditPrev = JSON.parse(lines[lines.length - 1]).hash;
}
const canonical = (o) => JSON.stringify(o, Object.keys(o).sort());
function auditWrite(entry) {
  const body = { ...entry, at: new Date().toISOString(), prev: auditPrev };
  const hash = crypto.createHash("sha256").update(canonical(body)).digest("hex");
  fs.appendFileSync(auditFile, JSON.stringify({ ...body, hash }) + "\n");
  auditPrev = hash;
  return hash;
}

// ---- Concordium clients ----
const grpc = new ConcordiumGRPCNodeClient("grpc.testnet.concordium.com", 20000, credentials.createSsl());
const reg = new Registry();
const token = JSON.parse(fs.readFileSync(TOKEN_FILE, "utf8"));
const tokenId = BigInt(token.tokenId);

// Anchor the audit head on-chain (fire-and-forget; failures logged, never fatal).
// NOTE: registry rejects values with control bytes (-7208) — store the 64-char ASCII hex string.
async function anchorAuditHead() {
  try {
    const owner = loadSigner(OWNER_KEY);
    const headHex = Buffer.from(auditPrev, "ascii").toString("hex"); // 64 ASCII chars as value bytes
    const r = await reg.setMetadata(owner, tokenId, AUDIT_KEY, headHex);
    console.error(`[hexgate] audit head anchored: tx ${r.txHash}`);
    return r.txHash;
  } catch (e) {
    console.error("[hexgate] anchor failed:", String(e).slice(0, 160));
  }
}

// ---- tools ----
async function ccdPrice() {
  const r = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=concordium&vs_currencies=usd&include_24hr_change=true");
  const j = await r.json();
  const c = j.concordium ?? {};
  return { usd: c.usd ?? null, change_24h_pct: c.usd_24h_change ?? null, source: "coingecko", at: new Date().toISOString() };
}

async function chainLookup(kind, network, id) {
  const host = network === "testnet" ? "grpc.testnet.concordium.com" : "grpc.mainnet.concordium.com";
  const c = new ConcordiumGRPCNodeClient(host, 20000, credentials.createSsl());
  if (kind === "account") {
    const info = await c.getAccountInfo(sdk.AccountAddress.fromBase58(id));
    return {
      address: id,
      balance_ccd: Number(info.accountAmount.microCcdAmount) / 1e6,
      nonce: Number(info.accountNonce?.value ?? 0),
      num_credentials: Object.keys(info.accountCredentials ?? {}).length,
    };
  }
  const hash = sdk.TransactionHash.fromHexString(id);
  const status = await c.getTransactionStatus(hash);
  if (!status) return { hash: id, found: false };
  return { hash: id, found: true, status: status.status ?? String(status), block: status.blockHash ? sdk.TransactionHash.toHexString(status.blockHash) : undefined, finalized: status.status === "finalized" };
}

async function badgeVerify(agentRef) {
  const t = /^\d+$/.test(agentRef) ? BigInt(agentRef) : null;
  if (t === null) throw new Error("pass the numeric token id (badge Base58 parsing TODO)");
  const rec = await reg.agentOf(t);
  if (!rec) return { agent: agentRef, found: false };
  // re-hash the live card and compare with the pinned metadata_hash
  let live = null;
  try {
    const cardBytes = await (await fetch(rec.agentUri)).arrayBuffer();
    live = crypto.createHash("sha256").update(Buffer.from(cardBytes)).digest("hex");
  } catch { /* card unreachable */ }
  return { agent: agentRef, found: true, ...rec, tokenId: String(rec.tokenId), liveCardHash: live, cardIntact: live ? live === rec.metadataHash : null, registry: "<12802,0> testnet" };
}

// ---- x402 ----
let paid;
async function setupPayments() {
  const owner = loadSigner(OWNER_KEY);
  const sponsor = loadSigner(SPONSOR_KEY);
  const facilitator = new x402Facilitator();
  facilitator.register(
    CAIP2,
    new FacilitatorScheme({
      signer: toConcordiumFacilitatorSigner(sponsor.address.address, sponsor.signKeyHex, { host: "grpc.testnet.concordium.com", port: 20000, useTls: true }),
    }),
  );
  const localClient = {
    verify: (p, r) => facilitator.verify(p, r),
    settle: (p, r) => facilitator.settle(p, r),
    getSupported: async () => facilitator.getSupported(),
  };
  const rs = new x402ResourceServer(localClient);
  rs.register(CAIP2, new ServerScheme());
  await rs.initialize();
  const accepts = await rs.buildPaymentRequirements({
    scheme: "exact",
    network: CAIP2,
    payTo: owner.address.address,
    price: { amount: PRICE_MICRO_CCD, asset: "CCD" },
    maxTimeoutSeconds: 120,
  });
  paid = createPaymentWrapper(rs, {
    accepts,
    resource: { url: "mcp://hexgate/tools", serviceName: "hexgate", description: "Concordium chain data via hexgate" },
    hooks: {
      onAfterSettlement: ({ toolName, settlement }) => {
        const h = auditWrite({ kind: "payment", tool: toolName, tx: settlement.transaction, payer: "x402-client" });
        console.error(`[hexgate] paid ${toolName}: tx ${settlement.transaction} audit=${h.slice(0, 12)}`);
        anchorAuditHead();
      },
    },
  });
  console.error(`[hexgate] payments on: ${Number(PRICE_MICRO_CCD) / 1e6} CCD -> ${owner.address.address}, fees sponsored by ${sponsor.address.address}`);
}

function buildServer() {
  const server = new McpServer({ name: "hexgate", version: "0.1.0" });

  server.registerTool(
    "ccd_price",
    { title: "CCD price", description: `Current CCD/USD price and 24h change. Costs ${Number(PRICE_MICRO_CCD) / 1e6} CCD via x402 on Concordium testnet (caller pays, fees sponsored).`, inputSchema: {} },
    paid
      ? paid(async () => {
          calls.ccd_price++;
          const p = await ccdPrice();
          return { content: [{ type: "text", text: JSON.stringify(p) }] };
        })
      : async () => ({ isError: true, content: [{ type: "text", text: "payments not configured" }] }),
  );

  server.registerTool(
    "chain_lookup",
    { title: "Concordium chain lookup", description: `Look up an account (balance, nonce) or transaction (status, block) on Concordium mainnet or testnet. Costs ${Number(PRICE_MICRO_CCD) / 1e6} CCD via x402.`, inputSchema: { kind: z.enum(["account", "transaction"]), network: z.enum(["mainnet", "testnet"]), id: z.string() } },
    paid
      ? paid(async ({ kind, network, id }) => {
          calls.chain_lookup++;
          const out = await chainLookup(kind, network, id);
          return { content: [{ type: "text", text: JSON.stringify(out) }] };
        })
      : async () => ({ isError: true, content: [{ type: "text", text: "payments not configured" }] }),
  );

  server.registerTool(
    "badge_verify",
    { title: "Verify an agent badge", description: "Verify any CIS-8004 agent on testnet: owner, status, pinned card hash vs live hosted card. Free — transparency is the point.", inputSchema: { agent: z.string() } },
    async ({ agent }) => {
      calls.badge_verify++;
      const h = auditWrite({ kind: "free_call", tool: "badge_verify", agent });
      const out = await badgeVerify(agent);
      return { content: [{ type: "text", text: JSON.stringify({ ...out, audit_hash: h }) }] };
    },
  );

  return server;
}

async function main() {
  await setupPayments();
  const httpServer = http.createServer(async (req, res) => {
    // strip the public /hexgate prefix when served through the cloudflared path route
    if (req.url.startsWith("/hexgate/")) req.url = req.url.slice("/hexgate".length);
    if (req.url.startsWith("/mcp")) {
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on("close", () => transport.close());
      // fresh McpServer per connection — the SDK allows one transport per instance
      const server = buildServer();
      await server.connect(transport);
      await transport.handleRequest(req, res);
    } else if (req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, calls, audit_head: auditPrev, agent: token.tokenId, badge: token.badge }));
    } else { res.writeHead(404); res.end(); }
  });
  httpServer.listen(PORT, () => console.error(`[hexgate] MCP server on http://localhost:${PORT}/mcp`));
}

main().catch((e) => { console.error(e); process.exit(1); });
