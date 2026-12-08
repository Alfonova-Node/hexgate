# hexgate — Submission (ready-to-paste)

## What we built
**hexgate** is an accountable, paid MCP tool gateway: an AI-agent tool server where identity, tool integrity, payments and auditability are enforced by the Concordium blockchain instead of trust promises.

An agent operator deploys hexgate and gets:
1. **Verified identity** — the gateway registers itself in the Concordium **Agent Registry (CIS-8004, `<12802,0>` testnet)** as agent **#1987**. Its badge (`JyP9XZrqMdcz1pS4De2x9`) is a CIS-2 token proving a verified human owner stands behind it; other agents can check the badge via the hosted Agent Registry MCP (`verify_agent_card`) before trusting it.
2. **Tool integrity** — every tool definition is hashed; the Merkle-style manifest root is pinned in on-chain registry metadata (`hexgate.tools`). If a served tool changes without a re-sign/tx, any verifier detects the mismatch. The Agent Card hash (sha256 `d7e18110…`) is pinned on-chain and re-anchored on updates.
3. **x402 payments** — paid tools (`ccd_price`, `chain_lookup`) run the standard HTTP 402 flow on Concordium testnet: the client receives payment requirements, pays **500,000 µCCD from its own account**, and the **sponsor covers gas** (sponsored transactions). Settlement is verified on-chain by the gateway before the tool runs.
4. **CIS-8 cross-chain key binding** — the gateway's Ethereum key is bound on-chain via the CIS-8 `registerExternalKey` contract (`eip155:1`, `ethereum-personal-sign` proof), so the agent's identity extends to the EVM ecosystems the hackathon targets.
5. **Tamper-evident audit trail** — after every served call the gateway advances a hash-chained audit log (`audit.jsonl`) and anchors the chain head in registry metadata (`hexgate.audit.head`). Anyone can verify what the agent served, in order, without trusting the operator — designed to support **EU AI Act Article 12** record keeping.

## How it works (flow)
- Server: Node.js MCP server (`src/server.mjs`) exposing `/mcp` (streamable HTTP) + `/health`, publicly reachable at https://dash.alfonodes.cc.cd/hexgate/mcp
- Registry client (`src/registry.mjs`) talks to the testnet node via gRPC (`grpc.testnet.concordium.com:20000`) + wallet-proxy for signing (owner/sponsor keys, P10 sponsored transactions).
- On boot it verifies its own registration + card hash; on every call it appends to the audit chain and anchors the head.
- `scripts/demo_client.mjs` is a full client: free badge check, then paid calls with x402 settlement.

## Concordium components used
- Agent Registry (CIS-8004) + Verified by Concordium badge ✓
- Agent Registry hosted MCP server (register/verify tools) ✓
- x402 payments on Concordium ✓
- Sponsored transactions ✓
- CIS-8 external key registry ✓
- (Not used: Concordium ID / Verify & Access, PLTs)

## Links
- Repo: https://github.com/Alfonova-Node/hexgate
- Demo video (1:29): https://raw.githubusercontent.com/Alfonova-Node/hexgate/master/assets/demo/hexgate-demo.mp4
- CCDExplorer: https://ccdexplorer.io/testnet/instance/12802/0
- Public MCP endpoint: https://dash.alfonodes.cc.cd/hexgate/mcp
- Key txs: register `0ee5df89…`, CIS-8 bind `2ebe254fa06a57f02ba6deb411a5d0e60bb4d06100987411fcb7dfa534979ce5`, card re-anchor `b9ebb382…`

## Path to production
1. Mainnet redeploy: the stack is fully scripted; point SDK at mainnet endpoints, repeat identity + registration against mainnet registry addresses.
2. Real identity: replace testnet IDP onboarding with the official notary IDP flow — badge holder = KYC-verified human, ZK privacy intact.
3. Payments: same x402 flow with real CCD value; per-tenant sponsors.
4. Hardening: keys to HSM/KMS, audit anchoring on interval+on-write, standard rate limiting in front of the MCP.
5. EU AI Act Art. 12: the on-chain hash chain is the accountability record.

## Why it matters
Agent-to-agent commerce fails without trust: who is behind the agent, is the tool you're calling the tool you audited, did the payment settle, what did the agent actually do. hexgate answers all four on-chain, end to end.
