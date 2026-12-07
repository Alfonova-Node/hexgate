// Direct reads/writes against the CIS-8004 Agent Registry <12802,0> over gRPC.
import { ConcordiumGRPCNodeClient, credentials } from "@concordium/web-sdk/nodejs";
import * as sdk from "@concordium/web-sdk";
import { tokenAddressFromBase58, tokenAddressToBase58, deserializeCIS2EventsFromSummary } from "@concordium/web-sdk/cis2";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { loadSigner } from "./signer.mjs";

export { loadSigner };

const toAB = (u) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
const SCHEMA = toAB(fs.readFileSync(fileURLToPath(new URL("../assets/cis8004.schema.bin", import.meta.url))));
const CN = sdk.ContractName.fromString("CIS-8004");
const bigintSafe = (_k, v) => (typeof v === "bigint" ? v.toString() : v);

export class Registry {
  constructor(client) {
    this.client = client ?? new ConcordiumGRPCNodeClient("grpc.testnet.concordium.com", 20000, credentials.createSsl());
    this.address = sdk.ContractAddress.create(12802n, 0n);
  }

  badgeOf(tokenId) {
    return tokenAddressToBase58({ contract: { index: 12802n, subindex: 0n }, id: tokenIdHex(tokenId) });
  }

  async view(fn, param) {
    const ep = sdk.EntrypointName.fromString(fn);
    const ps = sdk.getUpdateContractParameterSchema(SCHEMA, CN, ep);
    const res = await this.client.invokeContract({
      contract: this.address,
      method: sdk.ReceiveName.create(CN, ep),
      parameter: sdk.serializeTypeValue(param, toAB(ps)),
    });
    if (res.tag !== "success") throw new Error(`${fn} failed: ${JSON.stringify(res.reason, bigintSafe)}`);
    return sdk.deserializeReceiveReturnValue(toAB(sdk.ReturnValue.toBuffer(res.returnValue)), SCHEMA, CN, ep);
  }

  async agentOf(tokenId) {
    const r = await this.view("agentOf", tokenIdHex(tokenId));
    const rec = r && "Some" in r ? r.Some[0] : undefined;
    if (!rec) return undefined;
    const bytesHex = (a) => (Array.isArray(a) ? Buffer.from(a.map(Number)).toString("hex") : undefined);
    return {
      tokenId,
      badge: this.badgeOf(tokenId),
      owner: rec.owner_account,
      agentUri: rec.agent_uri && "Some" in rec.agent_uri ? rec.agent_uri.Some[0] : undefined,
      metadataHash: bytesHex(rec.metadata_hash && "Some" in rec.metadata_hash ? rec.metadata_hash.Some[0] : undefined),
      status: "Active" in rec.status ? "Active" : "Revoked",
    };
  }

  async getMetadata(tokenId, key) {
    const r = await this.view("getMetadata", { key, token_id: tokenIdHex(tokenId) });
    const some = r && "Some" in r ? r.Some[0] : undefined;
    return Array.isArray(some) ? Buffer.from(some.map(Number)).toString("hex") : undefined;
  }

  async update(fn, param, signer, energy = 30000n) {
    const ep = sdk.EntrypointName.fromString(fn);
    const ps = sdk.getUpdateContractParameterSchema(SCHEMA, CN, ep);
    const contract = await sdk.Contract.create(this.client, this.address);
    const hash = await contract.createAndSendUpdateTransaction(
      ep,
      () => toAB(sdk.Parameter.toBuffer(sdk.serializeTypeValue(param, toAB(ps)))),
      { senderAddress: signer.address, energy: sdk.Energy.create(energy) },
      undefined,
      signer.signer,
    );
    const outcome = await this.client.waitForTransactionFinalization(hash);
    const summary = outcome.summary;
    if (summary.transactionType === "failed" || summary.rejectReason)
      throw new Error(`${fn} rejected: ${JSON.stringify(summary.rejectReason ?? summary, bigintSafe)}`);
    return { txHash: sdk.TransactionHash.toHexString(hash), summary };
  }

  // testnet registry rejects non-empty initial_metadata (error -7208) — pin metadata afterwards.
  async register(signer, { agentUri, metadataHash }) {
    const res = await this.update(
      "register",
      {
        agent_uri: { Some: [agentUri] },
        external_reference: { None: [] },
        initial_metadata: [],
        metadata_hash: { Some: [[...Buffer.from(metadataHash, "hex")]] },
      },
      signer,
      60000n,
    );
    const events = deserializeCIS2EventsFromSummary(res.summary);
    const mint = events.find((e) => e.type === 1 || e.type === "mint" || e.tokenId !== undefined);
    if (!mint) throw new Error(`register: no mint event in ${res.txHash}`);
    const raw = Buffer.from(mint.tokenId, "hex");
    const tokenId = (raw.length === 9 ? raw.subarray(1) : raw).readBigUInt64LE();
    return { ...res, tokenId };
  }

  setMetadata(signer, tokenId, key, valueHex) {
    return this.update("setMetadata", { key, token_id: tokenIdHex(tokenId), value: [...Buffer.from(valueHex, "hex")] }, signer);
  }

  setAgentUri(signer, tokenId, agentUri, metadataHash) {
    return this.update(
      "setAgentURI",
      { agent_uri: { Some: [agentUri] }, metadata_hash: { Some: [[...Buffer.from(metadataHash, "hex")]] }, token_id: tokenIdHex(tokenId) },
      signer,
    );
  }
}

export function tokenIdHex(id) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(id);
  return b.toString("hex");
}
