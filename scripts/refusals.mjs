// npm run refusals [-- --temp]  Runs the five scripted refusals against the practice keepers on 5741-5745
// (or, with --temp, against five fresh keepers in a temporary folder) and writes data/refusals.json.
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { makeCard } from "../lib/client.mjs";
import { runRefusals } from "../lib/refusals.mjs";
const temp = process.argv.includes("--temp"); let ks = [], dir;
if (temp) {
  const { startKeeper } = await import("../server/keeper.mjs");
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "crockery-refusals-"));
  for (let i = 0; i < 5; i++) ks.push(await startKeeper({ port: 0, dir: path.join(dir, `k${i}`), practice: true, quiet: true }));
}
const urls = temp ? ks.map((k) => `http://127.0.0.1:${k.server.address().port}`) : [1, 2, 3, 4, 5].map((i) => `http://127.0.0.1:${5740 + i}`);
const card = await makeCard(urls);
const rows = await runRefusals({ card }, { onRow: (r) => console.log(`${r.pass ? "PASS" : "FAIL"} ${r.title.padEnd(30)} expected ${r.expect.padEnd(20)} got ${r.got}  (${r.ms} ms)${r.detail ? "\n     " + r.detail : ""}`) });
const out = { at: new Date().toISOString(), where: temp ? "temporary local keepers" : "practice keepers on this machine (one operator)", rows };
fs.mkdirSync("data", { recursive: true }); fs.writeFileSync("data/refusals.json", JSON.stringify(out, null, 1));
for (const k of ks) await k.close(); if (dir) fs.rmSync(dir, { recursive: true, force: true });
process.exit(rows.every((r) => r.pass) ? 0 : 1);
