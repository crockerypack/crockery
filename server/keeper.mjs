// A Crockery keeper: one file to run, tiny storage. `crockery keeper --port 5741 --data ./keeper-data`
// It holds, per name, a PRF key, a check value and one 32-byte value per ticket. It never sees the password or the key.
// Storage: <data>/keeper.json (its secret seed, mode 600) and <data>/names/<keyed hash of the name>.json.
// Every write goes to a temporary file, is flushed to disk (fsync) and then renamed over the old file, so a crash leaves
// either the old or the new record, never half of one. Marks and counts are written before the value they guard is sent.
// It logs no names, passwords, digests or keys.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { KeeperCore, PROFILE } from "../lib/ppss.mjs";
import { channelServer, newKeeperKeys } from "../lib/channel.mjs";
import { hex, unhex } from "../lib/bytes.mjs";

const MAX_BODY = 64 * 1024;

export function writeAtomic(file, text) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  const fd = fs.openSync(tmp, "w", 0o600);
  try { fs.writeSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
}
export function fileStore(dir) {
  const names = path.join(dir, "names");
  fs.mkdirSync(names, { recursive: true });
  const f = (idx) => { if (!/^[0-9a-f]{32}$/.test(idx)) throw new Error("bad index"); return path.join(names, idx + ".json"); };
  for (const x of fs.readdirSync(names)) if (x.endsWith(".tmp")) fs.rmSync(path.join(names, x), { force: true }); // leftovers of a crash
  return {
    get(idx) { try { return JSON.parse(fs.readFileSync(f(idx), "utf8")); } catch (e) { if (e.code === "ENOENT") return null; throw e; } },
    put(idx, rec) { writeAtomic(f(idx), JSON.stringify(rec)); },
    del(idx) { fs.rmSync(f(idx), { force: true }); },
    count: () => fs.readdirSync(names).filter((x) => x.endsWith(".json")).length,
  };
}
export function keeperIdentity(dir) {
  const file = path.join(dir, "keeper.json");
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(file)) writeAtomic(file, JSON.stringify({ v: PROFILE, seed: crypto.randomBytes(64).toString("hex"), indexKey: crypto.randomBytes(32).toString("hex") }));
  const id = JSON.parse(fs.readFileSync(file, "utf8"));
  return { keys: newKeeperKeys(unhex(id.seed, 64)), indexKey: unhex(id.indexKey, 32) };
}

export function startKeeper({ port = 5741, host = "127.0.0.1", dir, practice = false, marksPerHour, quiet = false } = {}) {
  if (!dir) throw new Error("keeper needs a data directory");
  const { keys, indexKey } = keeperIdentity(dir), store = fileStore(dir);
  const core = new KeeperCore({ store, indexKey, practice, ...(marksPerHour ? { marksPerHour } : {}) });
  const ch = channelServer({ keys, handle: (sid, msg) => core.handle(sid, msg) });
  if (practice) { // practice records expire after a day; remove the old ones at start and every hour
    const purge = () => { for (const x of fs.readdirSync(path.join(dir, "names"))) { if (!x.endsWith(".json")) continue; try { const r = store.get(x.slice(0, -5)); if (r?.expires && r.expires < Date.now()) store.del(x.slice(0, -5)); } catch {} } };
    purge(); setInterval(purge, 3600_000).unref();
  }
  setInterval(() => core.sweep(), 60_000).unref();
  const send = (res, status, obj) => {
    res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" });
    res.end(JSON.stringify(obj));
  };
  const server = http.createServer(async (req, res) => {
    try {
      const p = new URL(req.url, "http://x").pathname.replace(/\/+$/, "");
      if (req.method === "GET" && p === "/info") return send(res, 200, { ...ch.info(), practice });
      if (req.method === "GET" && p === "/healthz") return send(res, 200, { ok: true });
      const route = { "/hello": "hello", "/open": "open", "/next": "next" }[p];
      if (!route) return send(res, 404, { error: "unknown endpoint" });
      if (req.method !== "POST") return send(res, 405, { error: "POST only" });
      const parts = []; let n = 0;
      for await (const d of req) { n += d.length; if (n > MAX_BODY) return send(res, 413, { error: "too large" }); parts.push(d); }
      let body;
      try { body = JSON.parse(Buffer.concat(parts).toString() || "{}"); } catch { return send(res, 400, { error: "not JSON", code: "BAD_REQUEST" }); }
      return send(res, 200, ch[route](body));
    } catch (e) {
      // a refusal is an answer, not a failure: 200 with the code (browsers log 4xx as console errors)
      if (e.name === "Refusal") return send(res, 200, { error: e.message, code: e.code });
      if (!quiet) console.error("[keeper] internal error:", e.code || e.name); // no request data in logs
      return send(res, 500, { error: "keeper error" });
    }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      if (!quiet) console.log(`crockery keeper ${ch.fp} on http://${host}:${port}${practice ? " (practice)" : ""}`);
      resolve({ server, fp: ch.fp, url: `http://${host}:${port}`, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }) });
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
  startKeeper({ port: +arg("port", 5741), host: arg("host", "127.0.0.1"), dir: arg("data", "./keeper-data"), practice: process.argv.includes("--practice") });
}
