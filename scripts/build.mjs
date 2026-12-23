// Builds web/ from web-src/. The CA plate, stickers and footer links are filled in by the server at request time
// (from /admin, no rebuild); the ticker never appears in built files before launch.
// Facts used on pages ({{f.*}}) are computed here from the engine itself, so every page shows the same numbers.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { DEFAULTS, guessesAllowed, setup } from "../lib/ppss.mjs";
import { CASES } from "../lib/refusals.mjs";
import { sha3_256 } from "@noble/hashes/sha3.js";
import { hex } from "../lib/bytes.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), SRC = path.join(ROOT, "web-src"), OUT = path.join(ROOT, "web");
const brand = JSON.parse(fs.readFileSync(path.join(ROOT, "brand.json"), "utf8"));
const read = (...p) => fs.readFileSync(path.join(SRC, ...p), "utf8");

// ---------- facts ----------
const P = { ...DEFAULTS };
const g = [0, 1, 2].map((f) => guessesAllowed(P, f));
// a demo set-up made now, in memory, with a throwaway name and password; only public hashes of the pieces are kept
const demo = setup({ id: "build-demo", pw: hex(crypto.getRandomValues(new Uint8Array(16))), ...P });
const pieceIds = demo.states.map((st) => hex(sha3_256(new TextEncoder().encode(JSON.stringify(st.c)))).slice(0, 12));
const F = {
  B: P.B, L: P.L, N: P.N, T: P.T, guess0: g[0], guess1: g[1], guess2: g[2],
  w0: (g[0] / 40 * 100).toFixed(1), w1: (g[1] / 40 * 100).toFixed(1), w2: (g[2] / 40 * 100).toFixed(1),
  pieces: pieceIds.map((p) => p.slice(0, 8)).join(" "), ratPiece: pieceIds[1], pieceBytes: JSON.stringify(demo.states[1]).length,
  built: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC",
};
const evidence = fs.existsSync(path.join(ROOT, "data", "evidence.json")) ? JSON.parse(fs.readFileSync(path.join(ROOT, "data", "evidence.json"), "utf8")) : null;

fs.rmSync(OUT, { recursive: true, force: true });
for (const d of ["js", "img", "fonts"]) fs.mkdirSync(path.join(OUT, d), { recursive: true });
// Parts that page JS used to insert after load are rendered here, so nothing moves when the script runs (CLS).
const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const casesHtml = CASES.map((c) => `<section class="case" id="c-${c.id}"><h3>${esc(c.title)}</h3><p>${esc(c.say)}</p><p class="exp">Expected refusal: <code>${esc(c.expect)}</code></p><button class="btn ghost" type="button" data-id="${c.id}">Run this one</button><p class="out" aria-live="polite"></p></section>`).join("");
const testsHtml = evidence ? evidence.tests.map((t) => `<li>${esc(t)}</li>`).join("") : "<li>Run <code>npm test</code> to see the list.</li>";
const css = read("css", "site.css").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s*\n\s*/g, "\n");
const mark = read("img", "mark.svg").replace(/<title>.*?<\/title>/, "").replace(' role="img"', ' aria-hidden="true" focusable="false"').replace(/ aria-label="[^"]*"/, "");
for (const f of fs.readdirSync(path.join(SRC, "pages"))) {
  const src = read("pages", f), m = src.match(/^<!--meta\s+([\s\S]*?)-->\s*/), meta = JSON.parse(m[1]);
  let html = read("partials", "shell.html").replace("{{css}}", () => css).replace("{{main}}", () => src.slice(m[0].length))
    .replaceAll("{{title}}", meta.title).replaceAll("{{desc}}", meta.desc).replaceAll("{{path}}", meta.path).replaceAll("{{domain}}", brand.domain)
    .replaceAll("{{page}}", meta.page || f.replace(".html", "")).replace("{{htmlclass}}", meta.htmlclass || "").replace("{{preload}}", () => meta.preload || "")
    .replaceAll("{{mark}}", () => mark).replace("{{cases}}", () => casesHtml).replace("{{tests}}", () => testsHtml)
    .replace("{{ntests}}", evidence ? `${evidence.pass} / ${evidence.pass + evidence.fail}` : "-").replace("{{btests}}", evidence ? esc(`${evidence.pass} passing, ${evidence.fail} failing, last run ${evidence.when}`) : "-").replace("{{nwhen}}", evidence ? esc(evidence.when) : "-")
    .replace(/\{\{f\.(\w+)\}\}/g, (_, k) => { if (!(k in F)) throw new Error(`${f}: unknown fact ${k}`); return String(F[k]); })
    .replace("{{script}}", meta.js ? `<script type="module" src="/js/page-${meta.js}.js"></script>` : `<script type="module" src="/js/page-plain.js"></script>`);
  if (brand.ticker && html.includes("$" + brand.ticker)) throw new Error(`${f}: ticker leaked before launch`);
  if (/\{\{[\w.]+\}\}/.test(html)) throw new Error(`${f}: unfilled placeholder ${html.match(/\{\{[\w.]+\}\}/)[0]}`);
  if (/anthropic|claude/i.test(meta.title)) throw new Error(`${f}: no Anthropic/Claude name in a page title`);
  if (/[\u2013\u2014]/.test(html)) throw new Error(`${f}: en/em dash in visible text`);
  fs.writeFileSync(path.join(OUT, f), html);
}
for (const d of ["img", "fonts"]) for (const f of fs.readdirSync(path.join(SRC, d))) if (!f.endsWith(".json")) fs.copyFileSync(path.join(SRC, d, f), path.join(OUT, d, f));
fs.copyFileSync(path.join(SRC, "img", "mark.svg"), path.join(OUT, "favicon.svg"));
fs.writeFileSync(path.join(OUT, "robots.txt"), "User-agent: *\nDisallow: /admin\nDisallow: /k/\n");
fs.writeFileSync(path.join(OUT, "site.webmanifest"), JSON.stringify({ name: "Crockery", short_name: "Crockery", start_url: "/", display: "standalone", background_color: "#08090B", theme_color: "#08090B", icons: [{ src: "/img/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/img/icon-512.png", sizes: "512x512", type: "image/png" }] }));
const entries = fs.readdirSync(path.join(SRC, "js")).filter((f) => f.startsWith("page-")).map((f) => path.join(SRC, "js", f));
const r = await build({ entryPoints: entries, bundle: true, splitting: true, format: "esm", minify: true, target: "es2022", outdir: path.join(OUT, "js"), entryNames: "[name]", chunkNames: "c-[name]-[hash]", metafile: true, legalComments: "none", loader: { ".json": "json" }, define: { __FACTS__: JSON.stringify({ ...F, pieceIds }), __EVIDENCE__: JSON.stringify(evidence) } });
// boot.js must stay a classic script (it runs in <head> before paint)
await build({ entryPoints: [path.join(SRC, "js", "boot.js")], bundle: false, minify: true, outfile: path.join(OUT, "js", "boot.js"), allowOverwrite: true, target: "es2017" });
console.log(Object.entries(r.metafile.outputs).map(([f, o]) => `${path.basename(f)} ${(o.bytes / 1024) | 0}k`).join(", "));
