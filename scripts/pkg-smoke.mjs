// Runs every crockery command from a folder where the packed .tgz was installed, with a chosen Node binary.
// node scripts/pkg-smoke.mjs <install-folder> [node-binary]   Keepers on 5761-5765, data in <install-folder>/kd*.
import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const dir = path.resolve(process.argv[2] || "."), NODE = process.argv[3] ? path.resolve(process.argv[3]) : process.execPath;
const BIN = path.join(dir, "node_modules", "crockery-cli", "cli", "crockery.mjs");
const env = { ...process.env, CROCKERY_NAME: "smoke-" + Date.now().toString(36), CROCKERY_PASSWORD: "tram-velvet-lantern-osprey" };
const run = (args, extra = {}) => {
  try { return { code: 0, out: execFileSync(NODE, [BIN, ...args], { cwd: dir, env: { ...env, ...extra }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) }; }
  catch (e) { return { code: e.status, out: (e.stdout || "") + (e.stderr || "") }; }
};
console.log(`node ${execFileSync(NODE, ["-v"], { encoding: "utf8" }).trim()}, package ${JSON.parse(fs.readFileSync(path.join(dir, "node_modules", "crockery-cli", "package.json"), "utf8")).version}`);
const kids = [];
for (let i = 1; i <= 5; i++) {
  fs.rmSync(path.join(dir, `kd${i}`), { recursive: true, force: true });
  const c = spawn(NODE, [BIN, "keeper", "--port", String(5760 + i), "--data", path.join(dir, `kd${i}`)], { cwd: dir, stdio: ["ignore", "pipe", "pipe"] });
  kids.push(c);
  await new Promise((r) => c.stdout.once("data", (d) => { process.stdout.write(`$ crockery keeper --port ${5760 + i}\n${d}`); r(); }));
}
const urls = [1, 2, 3, 4, 5].map((i) => `http://127.0.0.1:${5760 + i}`).join(",");
fs.writeFileSync(path.join(dir, "wallet-backup.txt"), "practice wallet backup: controls nothing\n");
let ok = true;
const step = (label, args, want, extra) => {
  const r = run(args, extra);
  const pass = r.code === want;
  ok &&= pass;
  console.log(`$ crockery ${label}\n${r.out.trim().split("\n").map((l) => "  " + l).join("\n")}\n  -> exit ${r.code} ${pass ? "(as expected)" : `(EXPECTED ${want})`}`);
};
step("help", ["help"], 0);
step("split --keepers ... --card card.json --lock wallet-backup.txt", ["split", "--keepers", urls, "--card", "card.json", "--lock", "wallet-backup.txt", "--backup-out", "wallet-backup.txt.crockery"], 0);
step("verify --card card.json --name", ["verify", "--card", "card.json", "--name"], 0);
step("recover --card card.json --use 1,3,5 --open wallet-backup.txt.crockery --out opened.txt", ["recover", "--card", "card.json", "--use", "1,3,5", "--open", "wallet-backup.txt.crockery", "--out", "opened.txt"], 0);
const same = fs.existsSync(path.join(dir, "opened.txt")) && fs.readFileSync(path.join(dir, "opened.txt"), "utf8") === fs.readFileSync(path.join(dir, "wallet-backup.txt"), "utf8");
console.log(`  opened.txt equals wallet-backup.txt: ${same}`); ok &&= same;
step("recover --use 2,4,5 (wrong password)", ["recover", "--card", "card.json", "--use", "2,4,5"], 2, { CROCKERY_PASSWORD: "tram-velvet-lantern-ospreys" });
step("recover --use 1,2 (two keepers)", ["recover", "--card", "card.json", "--use", "1,2"], 2);
for (const c of kids) c.kill();
console.log(ok ? "PKG SMOKE OK" : "PKG SMOKE FAILED");
process.exit(ok ? 0 : 1);
