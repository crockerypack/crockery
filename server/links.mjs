// Contract address and social links, set from /admin and rendered into every page. Saved in data/links.json.
// strip() waits for brand.json `launched`.
// Saving needs the admin password (scrypt hash in data/admin.json, made by scripts/admin-password.mjs).
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
const ADDR = /^0x[0-9a-fA-F]{40}$/, EMPTY = Object.freeze({ ca: "", x: "", pons: "", chart: "", github: "", npm: "" });
const GITHUB = /^https:\/\/github\.com\/[\w.-]+(?:\/[\w.-]+)?\/?$/;
const NPM = /^https:\/\/(?:www\.)?npmjs\.com\/package\/[\w.@/-]+$/;
const MAX_FAILS = 5, WINDOW_MS = 15 * 60_000;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const link = (v) => v === "" || (/^https:\/\/[^\s"'<>]+$/.test(v) && v.length <= 300);

/** "@name", "name" or an x.com link becomes "name"; anything else is null. */
export function handleOf(v) {
  const m = String(v ?? "").trim().match(/^(?:https:\/\/(?:www\.)?(?:x|twitter)\.com\/|@)?([A-Za-z0-9_]{1,15})\/?$/);
  return m ? m[1] : null;
}
export function cleanLinks(b) {
  const s = (k) => String(b?.[k] ?? "").trim(), next = { ca: s("ca"), x: s("x"), pons: s("pons"), chart: s("chart"), github: s("github"), npm: s("npm") };
  if (next.ca && !ADDR.test(next.ca)) return { error: "The CA must be 0x and 40 characters." };
  if (next.x) { next.x = handleOf(next.x); if (!next.x) return { error: "The X handle has up to 15 letters, numbers or underscores." }; }
  if (!link(next.pons) || !link(next.chart)) return { error: "Links must start with https://" };
  if (next.github && !GITHUB.test(next.github)) return { error: "The GitHub link must look like https://github.com/name/repo." };
  if (next.ca && !next.pons) next.pons = `https://ponsfamily.com/launchpad/${next.ca}`;
  if (next.npm && !NPM.test(next.npm)) return { error: "The npm link must look like https://www.npmjs.com/package/name." };
  return { links: next };
}
/** The hazard plate in the home page's second section. CA, ticker and buy link appear only once brand.json says
 * launched AND a CA is saved; before that the plate says so plainly. */
export function plate(l, ticker, launched = false) {
  if (!l.ca || !launched || !ticker) return `<span class="lbl">CA</span><div class="ca-val"><b>Not launched</b>No token exists yet. If one launches, its contract address goes on this plate.</div><div class="ca-act"></div>`;
  return `<span class="lbl">CA</span><div class="ca-val"><b>$${esc(ticker)}</b><span class="mono">${esc(l.ca)}</span></div><div class="ca-act"><button class="btn ghost" type="button" data-copy="${esc(l.ca)}">Copy</button><a class="btn" href="${esc(l.pons)}" rel="noopener">Buy on Pons</a>${l.chart ? `<a class="btn ghost" href="${esc(l.chart)}" rel="noopener">Chart</a>` : ""}</div>`;
}
export const strip = plate;
/** Stickers on the lamp post: only links that exist. npm points to the package file on /get until a registry link is set. */
export function stickers(l) {
  const out = [];
  if (l.x) out.push(`<li><a href="https://x.com/${esc(l.x)}" rel="noopener">X <small>@${esc(l.x)}</small></a></li>`);
  if (l.github) out.push(`<li><a href="${esc(l.github)}" rel="noopener">GitHub <small>source</small></a></li>`);
  if (!l.x && !l.github) out.push(`<li><span class="empty">X and GitHub go up here when they exist.</span></li>`);
  out.push(l.npm ? `<li><a href="${esc(l.npm)}" rel="noopener">npm <small>crockery-cli</small></a></li>` : `<li><a href="/get">npm <small>not published yet: get the .tgz</small></a></li>`);
  return out.join("");
}
/** CA, X, GitHub and npm in the hero. All four always show; one that does not exist yet says so and is not a link. */
export function heroLinks(l, ticker, launched = false) {
  const item = (href, name, value) => href
    ? `<li><a href="${esc(href)}" rel="noopener"><b>${name}</b><span>${esc(value)}</span></a></li>`
    : `<li class="off"><b>${name}</b><span>soon</span></li>`;
  const ca = l.ca && launched && ticker
    ? `<li class="hl-ca"><b>CA</b><span class="mono" title="${esc(l.ca)}">${esc(l.ca.slice(0, 6))}…${esc(l.ca.slice(-4))}</span><button type="button" data-copy="${esc(l.ca)}" aria-label="Copy the contract address">Copy</button></li>`
    : `<li class="hl-ca off"><b>CA</b><span>not launched yet</span></li>`;
  return ca + item(l.x && `https://x.com/${l.x}`, "X", `@${l.x}`) + item(l.github, "GitHub", "source") + item(l.npm, "npm", "crockery-cli");
}
/** Social links in the footer. Nothing is shown for a link that is not set. */
export function footLinks(l) {
  const item = (href, text) => `<li><a href="${esc(href)}" rel="noopener">${text}</a></li>`;
  return (l.x ? item(`https://x.com/${l.x}`, "X") : "") + (l.github ? item(l.github, "GitHub") : "") + (l.npm ? item(l.npm, "npm") : "");
}
export function createLinks(dir, seed = {}) {
  const file = path.join(dir, "links.json"), auth = path.join(dir, "admin.json"), fails = new Map();
  let cache = null, cachedAt = -1;
  const changedAt = () => fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;
  const read = () => {
    const at = changedAt();
    if (cache && at === cachedAt) return cache;
    cachedAt = at;
    let saved = {};
    if (fs.existsSync(file)) try { saved = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) { console.error("[links] unreadable links.json, using brand.json:", e.message); }
    return (cache = cleanLinks({ ...EMPTY, ...seed, ...saved }).links ?? EMPTY);
  };
  const right = (pw) => {
    if (typeof pw !== "string" || !pw || pw.length > 200 || !fs.existsSync(auth)) return false;
    const { salt, hash } = JSON.parse(fs.readFileSync(auth, "utf8"));
    return crypto.timingSafeEqual(crypto.scryptSync(pw, Buffer.from(salt, "hex"), 64), Buffer.from(hash, "hex"));
  };
  function save(ip, b) {
    const now = Date.now(), f = fails.get(ip), n = f && now - f.t < WINDOW_MS ? f.n : 0;
    if (n >= MAX_FAILS) return [429, { error: "Too many wrong passwords. Wait 15 minutes." }];
    if (!right(b.password)) { fails.set(ip, { n: n + 1, t: now }); return [401, { error: "Wrong password." }]; }
    fails.delete(ip);
    const { links, error } = cleanLinks(b);
    if (error) return [422, { error }];
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file + ".tmp", JSON.stringify(links, null, 2)); fs.renameSync(file + ".tmp", file);
    cache = links; cachedAt = changedAt();
    return [200, { links }];
  }
  return { read, save };
}
