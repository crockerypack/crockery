// crockery-practice.exe: one double click starts five practice keepers (127.0.0.1:5741-5745) and the practice app
// (127.0.0.1:5740) inside this one process, then opens the browser. Close the window to stop everything.
// Built as a Node single executable application (scripts/win-build.mjs). Files live in the "app" folder next to it.
import path from "node:path";
import fs from "node:fs";
import { exec } from "node:child_process";
import { startKeeper } from "../server/keeper.mjs";

const HERE = path.dirname(process.execPath), APP = path.join(HERE, "app"), DATA = path.join(APP, "data");
process.env.DATA_DIR ||= DATA;
process.env.WEB_DIR ||= path.join(APP, "web");
const line = (s) => console.log(s);
async function main() {
  line("Crockery practice app. Practice only: all five keepers run on this one computer, so they protect nothing.");
  line("Never type a real seed phrase or private key. Close this window to stop.\n");
  if (!fs.existsSync(path.join(APP, "web", "index.html"))) throw new Error(`The "app" folder is missing next to ${path.basename(process.execPath)}. Unzip the whole archive.`);
  fs.mkdirSync(DATA, { recursive: true });
  for (let i = 1; i <= 5; i++) {
    try { const k = await startKeeper({ port: 5740 + i, dir: path.join(DATA, "keepers", `k${i}`), practice: true, quiet: true }); line(`keeper ${i} on ${k.url}  key ${k.fp.slice(0, 16)}`); }
    catch (e) { throw new Error(e.code === "EADDRINUSE" ? `Port ${5740 + i} is already in use. Is Crockery already running?` : e.message); }
  }
  await import("../server/server.mjs");
  const url = "http://127.0.0.1:5740/recover";
  line(`\nOpen ${url} if the browser does not open by itself.`);
  if (!process.env.CROCKERY_NO_BROWSER) exec(`start "" "${url}"`, { windowsHide: true });
}
main().catch((e) => { console.error("\nCould not start: " + e.message); console.error("Press Ctrl+C or close this window."); setInterval(() => {}, 1 << 30); });
