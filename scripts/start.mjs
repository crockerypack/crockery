// npm start: five practice keepers on 127.0.0.1:5741-5745 (one process each, data in data/keepers/k1..k5) and the
// site on 127.0.0.1:5740. All five run on this one machine under one operator: that is a demo, not protection.
// PIDs go to data/pids.json; Ctrl+C stops all of them.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
if (!fs.existsSync(path.join(ROOT, "web", "index.html"))) await import("./build.mjs");
const kids = [];
const run = (name, args) => {
  const c = spawn(process.execPath, args, { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
  for (const s of [c.stdout, c.stderr]) s.on("data", (d) => process.stdout.write(`[${name}] ${d}`));
  c.on("exit", (code) => console.log(`[${name}] exited ${code}`));
  kids.push({ name, pid: c.pid, c });
};
for (let i = 1; i <= 5; i++) run(`keeper ${i}`, ["cli/crockery.mjs", "keeper", "--port", String(5740 + i), "--data", path.join("data", "keepers", `k${i}`), "--practice"]);
run("site", ["server/server.mjs"]);
fs.mkdirSync(path.join(ROOT, "data"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "data", "pids.json"), JSON.stringify({ start: process.pid, children: kids.map(({ name, pid }) => ({ name, pid })) }, null, 1));
const stop = () => { for (const k of kids) try { k.c.kill(); } catch {} setTimeout(() => process.exit(0), 300); };
process.on("SIGINT", stop); process.on("SIGTERM", stop);
