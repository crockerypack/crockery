// npm run stop: stops the processes that `npm start` recorded in data/pids.json, by PID only.
import fs from "node:fs";
const f = "data/pids.json";
if (!fs.existsSync(f)) { console.log("nothing recorded"); process.exit(0); }
const p = JSON.parse(fs.readFileSync(f, "utf8"));
for (const pid of [...p.children.map((c) => c.pid), p.start]) { try { process.kill(pid); console.log("stopped", pid); } catch { console.log("not running", pid); } }
fs.rmSync(f);
