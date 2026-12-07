# hexgate

Tool-integrity gateway for MCP agents — built for the **Concordium Trusted Agents Hackathon** (Encode Club x Concordium).

An MCP tool server that is **accountable by construction**:

1. **CIS-8004 registration** — the gateway is registered as an agent in the Concordium Agent Registry (`<12802,0>` on testnet). Its Agent Card (ERC-8004 shape) is hosted publicly and its SHA-256 hash is pinned on-chain at registration.
2. **Per-tool integrity** — every tool definition is hashed; the manifest root is pinned in registry metadata (`hexgate.tools`). If a tool changes without a re-sign, verifiers see the mismatch.
3. **x402 payments** — paid tools settle over HTTP 402 flow on Concordium testnet; a sponsor account covers client gas (Protocol 10 sponsored transactions).
4. **Tamper-evident audit trail** — after every served request the gateway advances an audit head (hash chain) and anchors it in registry metadata (`hexgate.audit.head`).

## Status
Work in progress for the Dec 9, 2026 submission.
