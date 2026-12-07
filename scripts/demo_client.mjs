// hexgate demo client: connects to the MCP server, pays with x402 (Concordium), calls paid + free tools.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { x402Client } from "@x402/core/client";
import { wrapMCPClientWithPayment } from "@x402/mcp";
import { ExactConcordiumScheme } from "@x402/concordium/exact/client";
import { loadSigner } from "../src/registry.mjs";

const ENDPOINT = process.env.HEXGATE_URL ?? "http://localhost:4031/mcp";

const user = loadSigner(".secrets/user.export");
console.log("payer:", user.address.address);

const pc = new x402Client().setSpendControls({
  allowedAssets: [{ network: "ccd:4221332d34e1694168c2a0c0b3fd0f27", asset: "CCD", maxAmountPerPayment: "1000000" }],
});
pc.register("ccd:4221332d34e1694168c2a0c0b3fd0f27", new ExactConcordiumScheme({ accountAddress: user.address, signer: user.signer }));

const raw = new Client({ name: "hexgate-demo-client", version: "0.1.0" });
const transport = new StreamableHTTPClientTransport(new URL(ENDPOINT));
await raw.connect(transport);
const client = wrapMCPClientWithPayment(raw, pc, {
  autoPayment: true,
  onPaymentRequested: ({ toolName, paymentRequired }) => {
    const req = paymentRequired.accepts.find((a) => a.network === "ccd:4221332d34e1694168c2a0c0b3fd0f27");
    console.log(`[demo] ${toolName} costs ${req?.amount ?? "?"} microCCD -> ${req?.payTo ?? "?"}`);
    return true; // approve payment
  },
});

const tools = await client.listTools();
console.log("tools:", tools.tools.map((t) => t.name).join(", "));

console.log("\n== paid: ccd_price ==");
const r1 = await client.callTool("ccd_price", {});
console.log(r1.content[0].text);

console.log("\n== paid: chain_lookup (sponsor account on testnet) ==");
const sponsorAddr = JSON.parse((await import("node:fs")).readFileSync(".secrets/sponsor.export", "utf8")).value.address;
const r2 = await client.callTool("chain_lookup", { kind: "account", network: "testnet", id: sponsorAddr });
console.log(r2.content[0].text);

console.log("\n== free: badge_verify (our own agent #1987) ==");
const r3 = await client.callTool("badge_verify", { agent: "1987" });
console.log(r3.content[0].text);

await transport.close();
console.log("\ndemo done");
process.exit(0);
