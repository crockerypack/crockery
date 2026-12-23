// npm run evidence: runs the node test suite and writes data/evidence.json (test names, pass/fail, time) for the
// /evidence and /pulse pages. Rebuild afterwards (npm run build) so the pages show the new run.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const tests = fs.readdirSync(path.join(ROOT, "test")).filter((f) => f.endsWith(".test.mjs")).map((f) => path.join("test", f));
const r = spawnSync(process.execPath, ["--test", "--test-concurrency=1", "--test-reporter=spec", ...tests], { cwd: ROOT, encoding: "utf8" });
const out = r.stdout + r.stderr;
const names = [...out.matchAll(/^\s*✔ (.+?) \([\d.]+m?s\)$/gm)].map((m) => m[1]);
const num = (k) => +(out.match(new RegExp(`ℹ ${k} (\\d+)`))?.[1] ?? 0);
const ev = { when: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC", node: process.version, pass: num("pass"), fail: num("fail"), tests: names };
fs.mkdirSync(path.join(ROOT, "data"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "data", "evidence.json"), JSON.stringify(ev, null, 1));
console.log(out.split("\n").filter((l) => /^(✔|✖|ℹ)/.test(l.trim())).join("\n"));
console.log(`evidence: ${ev.pass} pass, ${ev.fail} fail -> data/evidence.json`);
process.exit(ev.fail || r.status ? 1 : 0);
