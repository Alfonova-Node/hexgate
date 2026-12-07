// Direct probe of CIS-8 <12801,0>: ownerOfKey with both pubkey encodings (04-prefixed 65B and raw 64B).
import * as sdk from "@concordium/web-sdk";
import { ConcordiumGRPCNodeClient, credentials } from "@concordium/web-sdk/nodejs";

const PUB = Buffer.from("041a178fe50525eb6879afce385c0e26ce9e04e5ac7befde3b43b9af81a31806f4878f348ce7edac52fc5430e8d4765942ac3aeafe1e0f66ffe0e312ca5e6e184816", "hex");

function encodeStr(s) { const b = Buffer.from(s, "utf8"); return Buffer.concat([Buffer.from([b.length]), b]); }
function param(pub) {
  // ExternalKeyId: namespace (String), key_type (String), public_key (Byte array)
  return Buffer.concat([encodeStr("eip155:1"), encodeStr("secp256k1-uncompressed"), Buffer.from([pub.length]), pub]);
}
const client = new ConcordiumGRPCNodeClient("grpc.testnet.concordium.com", 20000, credentials.createSsl());
const caddr = sdk.ContractAddress.create(12801n, 0n);
for (const [label, pub] of [["65B+04", PUB], ["64B raw", PUB.subarray(1)]]) {
  try {
    const res = await client.invokeContract({
      contract: caddr, method: sdk.EntrypointName.fromString("CIS-8.ownerOfKey"),
      parameter: sdk.Parameter.fromBuffer(param(pub)), energy: sdk.Energy.create(5000n),
    });
    const tag = res?.result?.tag;
    let out = tag;
    if (tag === "Success") {
      const buf = Buffer.from(res.result.returnValue);
      out = "SUCCESS bytes: " + buf.toString("hex").slice(0, 120);
    } else out = `${tag}: ${JSON.stringify(res.result ?? res, (_k, v) => (typeof v === "bigint" ? v.toString() : v))}`;
    console.log(label, "->", out);
  } catch (e) { console.log(label, "ERR", String(e?.message ?? e).slice(0, 200)); }
}
