// Prints a clean summary of agent #1987 for the demo video.
import { Registry } from "../src/registry.mjs";
const reg = new Registry();
const rec = await reg.agentOf(1987n);
const tools = await reg.getMetadata(1987n, "hexgate.tools");
const head = await reg.getMetadata(1987n, "hexgate.audit.head");
console.log(JSON.stringify({ rec, toolsRoot: tools, auditHead: head }, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 1));
