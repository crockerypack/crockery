// Crockery site server on 127.0.0.1:5740: plain pages, a pass-through to the five practice keepers, admin links.
// The pass-through only forwards sealed boxes: every message to a keeper is encrypted to that keeper's own key in the
// browser, so this server cannot read names, digests or answers. It holds no key and keeps no logs of requests.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import { createLinks, footLinks, heroLinks, plate, stickers } from "./links.mjs";
import { DEFAULTS, guessesAllowed } from "../lib/ppss.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = +(process.env.PORT || 5740), HOST = process.env.HOST || "127.0.0.1";
const brand = JSON.parse(fs.readFileSync(path.join(ROOT, "brand.json"), "utf8"));
const links = createLinks(process.env.DATA_DIR || path.join(ROOT, "data"), brand);
const KEEPERS = (process.env.KEEPER_URLS || [5741, 5742, 5743, 5744, 5745].map((p) => `http://127.0.0.1:${p}`).join(",")).split(",");
const WEB = process.env.WEB_DIR || path.join(ROOT, "web");
const DIST = process.env.DIST_DIR || path.join(ROOT, "dist");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".txt": "text/plain; charset=utf-8", ".ico": "image/x-icon", ".tgz": "application/gzip", ".zip": "application/zip" };
const PAGES = { "/": "index.html", "/recover": "recover.html", "/evidence": "evidence.html", "/manual": "manual.html", "/get": "get.html", "/pulse": "pulse.html", "/admin": "admin.html" };
// old and generic page names point to the new ones
const MOVED = { "/practice": "/recover", "/app": "/recover", "/refusals": "/evidence", "/proof": "/evidence", "/docs": "/manual", "/keeper": "/manual#keeper", "/download": "/get", "/status": "/pulse" };
// the three downloads; size and SHA-256 are computed from the served file itself
const DOWNLOADS = [
  { re: /^crockery-cli-[\d.]+\.tgz$/, title: "Command line", kind: "npm package file", main: true, how: "Install with npm from the file. Gives you the crockery command: keeper, split, recover, verify." },
  { re: /^crockery-practice-win-x64-[\d.]+\.zip$/, title: "Windows practice app", kind: "portable zip, Windows x64 (tested on Windows 10 only)", how: "Unzip and double-click crockery-practice.exe. No install. Not code-signed: see the warning below." },
  { re: /^crockery-source-[\d.]+\.zip$/, title: "Source", kind: "zip of the repository folder", how: "npm ci, npm test, npm start. MIT licence." },
];
const dlCache = new Map();
function downloads() {
  const files = fs.existsSync(DIST) ? fs.readdirSync(DIST) : [];
  return DOWNLOADS.map((d) => {
    const name = files.filter((f) => d.re.test(f)).sort().at(-1);
    if (!name) return { ...d, name: null };
    const f = path.join(DIST, name), st = fs.statSync(f), key = `${f}:${st.mtimeMs}:${st.size}`;
    if (!dlCache.has(key)) dlCache.set(key, crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex"));
    return { ...d, name, size: st.size, sha256: dlCache.get(key) };
  });
}
const mb = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} kB`);
const dlHtml = () => downloads().map((d) => `<article${d.main ? ' class="main"' : ""}><h2>${d.title}</h2><p>${d.kind}. ${d.how}</p>` + (d.name
  ? `<p class="meta">${d.name}<br>${mb(d.size)} (${d.size.toLocaleString("en-US")} bytes)<br>SHA-256 ${d.sha256}</p><a class="btn" href="/dl/${d.name}" download>Download <span class="arr">&darr;</span></a>`
  : `<p class="meta">Not built on this server yet.</p>`) + `</article>`).join("");
const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'";
const WINDOW_MS = 60_000, LIMITS = { keeper: [1200, 12000], admin: [20, 200] }, MAX_BODY = 64 * 1024;

const buckets = Object.fromEntries(Object.keys(LIMITS).map((k) => [k, { hits: new Map(), total: [] }]));
function clientIp(req) {
  const peer = req.socket.remoteAddress || "?", local = /^(::1|127\.|::ffff:127\.)/.test(peer);
  const raw = (local && String(req.headers["x-forwarded-for"] || "").split(",").pop().trim()) || peer;
  return raw.includes(":") && !raw.includes(".") ? raw.split(":").slice(0, 4).join(":") : raw;
}
function limited(req, kind) {
  const b = buckets[kind], [perIp, global] = LIMITS[kind], ip = clientIp(req), now = Date.now();
  const list = (b.hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  b.total = b.total.filter((t) => now - t < WINDOW_MS);
  if (list.length >= perIp || b.total.length >= global) return true;
  list.push(now); b.total.push(now); b.hits.set(ip, list);
  if (b.hits.size > 5000) for (const [k, v] of b.hits) if (now - v.at(-1) > WINDOW_MS) b.hits.delete(k);
  return false;
}
function send(req, res, status, body, type, cache = "no-store") {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
  const h = { "content-type": type, "cache-control": cache, "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin" };
  if (type.startsWith("text/html")) h["content-security-policy"] = CSP;
  const br = buf.length > 1024 && /br/.test(req.headers["accept-encoding"] || "") && /text|json|javascript|svg/.test(type);
  if (br) { h["content-encoding"] = "br"; h.vary = "accept-encoding"; }
  res.writeHead(status, h);
  res.end(req.method === "HEAD" ? undefined : br ? zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }) : buf);
}
const json = (req, res, obj, status = 200) => send(req, res, status, JSON.stringify(obj), "application/json");
async function readBody(req) {
  const parts = []; let n = 0;
  for await (const d of req) { n += d.length; if (n > MAX_BODY) return null; parts.push(d); }
  return Buffer.concat(parts);
}
/** Forwards one request to practice keeper i (1..5). Keeps nothing. */
function forward(req, res, i, route, body) {
  const base = KEEPERS[i - 1];
  if (!base) return json(req, res, { error: "no such keeper", code: "BAD_REQUEST" }, 404);
  const u = new URL(`${base}/${route}`);
  const up = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method: req.method, headers: { "content-type": "application/json", "content-length": body ? body.length : 0 }, timeout: 15000 }, (r) => {
    const parts = [];
    r.on("data", (d) => parts.push(d));
    r.on("end", () => send(req, res, r.statusCode || 502, Buffer.concat(parts), "application/json"));
  });
  up.on("timeout", () => up.destroy(new Error("timeout")));
  up.on("error", () => { if (!res.headersSent) json(req, res, { error: `Keeper ${i} did not answer.`, code: "KEEPER_DOWN" }, 502); });
  up.end(body || undefined);
}
const files = new Map();
function load(f) {
  const page = f.endsWith(".html"), l = links.read();
  const ca = page ? plate(l, brand.ticker, brand.launched === true) : "", st = page ? stickers(l) : "", foot = page ? footLinks(l) : "", hero = page ? heroLinks(l, brand.ticker, brand.launched === true) : "", dl = page && f.endsWith("get.html") ? dlHtml() : "";
  const at = fs.statSync(f).mtimeMs + ca + st + foot + hero + dl, hit = files.get(f);
  if (hit?.at === at) return hit;
  const raw = fs.readFileSync(f), buf = page ? Buffer.from(raw.toString().replace("<!--CA-->", () => ca).replace("<!--STICKERS-->", () => st).replace("<!--SOCIAL-->", () => foot).replace("<!--HEROLINKS-->", () => hero).replace("<!--DL-->", () => dl)) : raw;
  const entry = { at, buf };
  files.set(f, entry);
  return entry;
}
function file(req, res, p) {
  const f = path.join(WEB, PAGES[p] ?? p);
  if (!f.startsWith(WEB + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return false;
  const ext = path.extname(f);
  if (p === "/admin") res.setHeader("x-robots-tag", "noindex, nofollow");
  const cache = ext === ".html" || ext === ".js" ? "no-cache" : ext === ".woff2" || ext === ".webp" ? "public, max-age=604800" : "public, max-age=3600";
  send(req, res, 200, load(f).buf, TYPES[ext] || "application/octet-stream", cache);
  return true;
}
export const config = () => {
  const p = { N: DEFAULTS.N, T: DEFAULTS.T, L: DEFAULTS.L, B: DEFAULTS.B };
  return { ...p, keepers: KEEPERS.length, practice: true, operator: "one operator, one machine (practice)", guesses: Array.from({ length: p.T }, (_, f) => ({ f, guesses: guessesAllowed(p, f) })) };
};
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://x"), p = decodeURIComponent(url.pathname).replace(/\/+$/, "") || "/";
    const k = p.match(/^\/k\/([1-9])\/(info|healthz|hello|open|next)$/);
    if (k) {
      if (limited(req, "keeper")) return json(req, res, { error: "Too many requests. Try again in a minute.", code: "SLOW_DOWN" }, 429);
      const get = k[2] === "info" || k[2] === "healthz";
      if (get !== (req.method === "GET")) return json(req, res, { error: "method not allowed" }, 405);
      const body = get ? null : await readBody(req);
      if (!get && body === null) return json(req, res, { error: "too large" }, 413);
      return forward(req, res, +k[1], k[2], body);
    }
    if (p === "/api/config") return json(req, res, config());
    if (p === "/api/links" && req.method === "GET") return json(req, res, links.read());
    if (p === "/api/links") {
      if (req.method !== "POST") return json(req, res, { error: "POST only" }, 405);
      if (limited(req, "admin")) return json(req, res, { error: "Too many requests. Try again in a minute." }, 429);
      const raw = await readBody(req);
      let b; try { b = JSON.parse(String(raw || "{}")); } catch { return json(req, res, { error: "The request is not JSON." }, 400); }
      const [status, out] = links.save(clientIp(req), b && typeof b === "object" ? b : {});
      return json(req, res, out, status);
    }
    if (p === "/api/downloads") return json(req, res, downloads().map(({ re, ...d }) => d));
    if (p === "/healthz") return json(req, res, { ok: true });
    if (p.startsWith("/api/")) return json(req, res, { error: "unknown endpoint" }, 404);
    if (req.method !== "GET" && req.method !== "HEAD") return json(req, res, { error: "method not allowed" }, 405);
    if (MOVED[p]) { res.writeHead(301, { location: MOVED[p] + url.search }); return res.end(); }
    const d = p.match(/^\/dl\/([\w.-]+)$/);
    if (d) {
      const hit = downloads().find((x) => x.name === d[1]);
      if (!hit) return json(req, res, { error: "no such file" }, 404);
      res.writeHead(200, { "content-type": TYPES[path.extname(hit.name)], "content-length": hit.size, "content-disposition": `attachment; filename="${hit.name}"`, "x-content-type-options": "nosniff", "cache-control": "no-cache" });
      if (req.method === "HEAD") return res.end();
      return fs.createReadStream(path.join(DIST, hit.name)).pipe(res);
    }
    if (file(req, res, p)) return;
    const nf = path.join(WEB, "404.html");
    return send(req, res, 404, fs.existsSync(nf) ? load(nf).buf : "not found", "text/html; charset=utf-8");
  } catch (e) {
    if (e instanceof URIError) return json(req, res, { error: "bad path" }, 400);
    console.error("[server] internal error:", e.name);
    return json(req, res, { error: "server error" }, 500);
  }
});
server.listen(PORT, HOST, () => console.log(`crockery site on http://${HOST}:${PORT}`));
