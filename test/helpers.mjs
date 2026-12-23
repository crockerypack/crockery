import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { startKeeper } from "../server/keeper.mjs";
import { makeCard } from "../lib/client.mjs";
export async function keepers(n = 5, opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "crockery-test-")), ks = [];
  for (let i = 0; i < n; i++) ks.push(await startKeeper({ port: 0, dir: path.join(dir, `k${i}`), quiet: true, ...opts }));
  const urls = ks.map((k) => `http://127.0.0.1:${k.server.address().port}`);
  const card = await makeCard(urls, opts.card ?? {});
  return {
    dir, ks, urls, card,
    async restart(i) { const port = ks[i].server.address().port; await ks[i].close(); ks[i] = await startKeeper({ port, dir: path.join(dir, `k${i}`), quiet: true, ...opts }); },
    async close() { for (const k of ks) await k.close().catch(() => {}); fs.rmSync(dir, { recursive: true, force: true }); },
  };
}
