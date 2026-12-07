// Automates the Test IDP issuance form: fill fictional attributes, POST, then poll.
import fs from "node:fs";
const U = fs.readFileSync(".secrets/code_uri.txt", "utf8").trim();
const origin = new URL(U).origin;

const page = await (await fetch(U)).text();
const formHtml = page.match(/<form[\s\S]*?<\/form>/)[0];

const fields = {};
for (const m of formHtml.matchAll(/<input[^>]*name="([^"]+)"[^>]*>/g)) {
  const tag = m[0];
  const type = /type="([^"]+)"/.exec(tag)?.[1] || "text";
  fields[m[1]] = { type, value: /value="([^"]*)"/.exec(tag)?.[1] || "", options: null };
}
for (const sel of formHtml.matchAll(/<select[^>]*name="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
  const opts = [...sel[2].matchAll(/<option[^>]*value="([^"]*)"/g)].map((x) => x[1]).filter(Boolean);
  fields[sel[1]] = { type: "select", value: "", options: opts };
}

const now = new Date();
const expiry = `${now.getFullYear() + 10}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
const rnd = (a) => a[Math.floor(Math.random() * a.length)];
for (const [name, f] of Object.entries(fields)) {
  if (f.type === "hidden") continue;
  if (f.type === "checkbox") continue; // 'fail' switch — stays unchecked
  if (name === "expiry") { f.value = expiry; continue; }
  if (f.type === "select") { f.value = f.options[0]; continue; } // first valid option
  const low = name.toLowerCase();
  if (/first/.test(low)) f.value = rnd(["Aria", "Nova", "Kai", "Rex"]);
  else if (/last|surname|family/.test(low)) f.value = rnd(["Vex", "Orion", "Hale"]);
  else if (/dob|birth/.test(low)) f.value = "19920314";
  else if (/issuedat|expires/.test(low)) f.value = /expires/.test(low) ? `${now.getFullYear() + 8}0630` : "20180601";
  else if (/email/.test(low)) f.value = "hexgate@example.test";
  else if (/phone|mobile/.test(low)) f.value = "+15550100222";
  else if (/street|address|city|postal|zip|region|state/.test(low)) f.value = rnd(["12 Ledger Lane", "Testville", "10101"]);
  else if (/doc|number|tax|nationalid/.test(low)) f.value = String(Math.floor(Math.random() * 9e7 + 1e7));
  else if (!f.value) f.value = rnd(["hexgate", "test", "agent"]);
}
const fd = new URLSearchParams();
for (const [name, f] of Object.entries(fields)) {
  if (f.type === "checkbox") continue;
  fd.set(name, f.value);
}
console.log("payload:", Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v).slice(0, 12)])));

const post = await fetch(`${origin}/api/submit`, {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: fd.toString(),
  redirect: "manual",
});
console.log("submit status:", post.status, "location:", (post.headers.get("location") || "").slice(0, 120));
const body = await post.text();
console.log("body head:", body.slice(0, 200).replace(/\n/g, " "));
