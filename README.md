# hexgate

Tool-integrity gateway for MCP agents — built for the **Concordium Trusted Agents Hackathon** (Encode Club x Concordium).

An MCP tool server that is **accountable by construction**:

1. **CIS-8004 registration** — the gateway is registered as an agent in the Concordium Agent Registry (`<12802,0>` on testnet). Its Agent Card (ERC-8004 shape) is hosted publicly and its SHA-256 hash is pinned on-chain at registration.
2. **Per-tool integrity** — every tool definition is hashed; the manifest root is pinned in registry metadata (`hexgate.tools`). If a tool changes without a re-sign, verifiers see the mismatch.
3. **x402 payments** — paid tools settle over HTTP 402 flow on Concordium testnet; a sponsor account covers client gas (Protocol 10 sponsored transactions).
4. **CIS-8 key binding** — the gateway's EVM identity (an Ethereum key held by the registered owner) is bound to the agent on-chain via the CIS-8 `registerExternalKey` contract, proving control across chains (`eip155:1` namespace, proof `ethereum-personal-sign`).
5. **Tamper-evident audit trail** — after every served request the gateway advances an audit head (hash chain) and anchors it in registry metadata (`hexgate.audit.head`).

## Demo

Watch the 1:29 demo: [`assets/demo/hexgate-demo.mp4`](assets/demo/hexgate-demo.mp4) —
[direct link](https://raw.githubusercontent.com/Alfonova-Node/hexgate/master/assets/demo/hexgate-demo.mp4).

## Live on Concordium testnet

- **Agent:** [#1987](https://ccdexplorer.io/testnet/instance/12802/0) — badge `JyP9XZrqMdcz1pS4De2x9`, owner `4QyePTBas8EmbA1Khp1SURguSx236tvWaBi2zCxJPPxyWgMTYc`
- **Agent Card:** [cards/agent-card.json](cards/agent-card.json) (hosted, sha256 pinned on-chain: `d7e181106b60a922913609469a07fb200427567c971fd28999dee63ffd3acd71`)
- **Public MCP endpoint:** `https://dash.alfonodes.cc.cd/hexgate/mcp` — tools: `ccd_price` (paid), `chain_lookup` (paid), `badge_verify` (free)
- **CCDExplorer:** [Agent Registry contract `<12802,0>`](https://ccdexplorer.io/testnet/instance/12802/0)

Key transactions:

| Action | Tx |
|---|---|
| Agent registration | `0ee5df89…` |
| CIS-8 external key binding | `2ebe254fa06a57f02ba6deb411a5d0e60bb4d06100987411fcb7dfa534979ce5` |
| Card re-anchor (setAgentURI) | `b9ebb382…` |
| x402 paid calls (demo) | latest settle txs in the audit log |

## Architecture

```
client ──MCP──▶ hexgate (this repo)
                ├─ serves tool catalog; tools root hashed → registry metadata `hexgate.tools`
                ├─ x402: HTTP 402 → caller pays 500000 µCCD → sponsor submits → settlement verified on-chain
                ├─ CIS-2 badge: agents check *Verified by Concordium* before trusting the gateway
                └─ audit.jsonl (hash chain) → head anchored on-chain after every call
```

## Path to production

1. **Mainnet redeploy**: the stack is fully scripted against testnet; moving to mainnet means pointing the SDK at mainnet endpoints and repeating identity + registration (genesis hash and registry addresses differ). Contract addresses for mainnet are published by the Agent Registry reference.
2. **Real identity onboarding**: the testnet identity is created headlessly via the testnet IDP; production would use the official Notary IDP / Concordium ID flow, so the badge holder is a KYC-verified human with ZK privacy intact.
3. **Payments in CCD**: x402 flow already settles in CCD; on mainnet the 500000 µCCD price simply becomes real value, and sponsors can be configured per-tenant.
4. **Operator hardening**: rotate the gateway's keys into an HSM/KMS, put the audit anchoring on an interval + on-write hybrid, and run the MCP behind standard rate limiting.
5. **EU AI Act Article 12 record keeping**: the on-chain hash chain of every served call gives a compact, externally verifiable record of what the agent served and when — the foundation for the accountability layer the Act expects.

## Development

```bash
# server (port 4031, /mcp + /health)
OWNER_KEY=.secrets/owner.export SPONSOR_KEY=.secrets/sponsor.export node src/server.mjs

# demo client: free badge_verify + paid ccd_price/chain_lookup via x402
node scripts/demo_client.mjs
```

Scripts in `scripts/` bootstrap identity, fund accounts, register the agent, pin tool roots, bind the CIS-8 key and re-anchor the card.

## Status

Submitted for the Dec 9, 2026 deadline.
