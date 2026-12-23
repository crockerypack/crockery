// Five logo marks for Crockery, all the same mascot: a front-view dog head built from exactly five flat pieces
// (two pointed ears, two jagged cheeks, one muzzle) with the visor as the one bright bar across the eyes.
// Writes logos/mark-a..e.svg, logos/contact.html, and (with --png) PNG renders + logos/contact-sheet.png.
// The chosen mark (A) is copied to web-src/img/mark.svg and used for favicon, app icon, og, npm and GitHub avatar.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "logos");
export const C = { ink: "#08090B", acid: "#DCEB1E", visor: "#E6FCFF", cyan: "#5FE3F5" };

// the five pieces in a 100x100 box, drawn once and reused by every option
const P = {
  earL: "13,2 35,20 48,21 48,41 8,41 10,22",
  earR: "87,2 65,20 52,21 52,41 92,41 90,22",
  cheekL: "7,57 37,57 40,61 36,74 28,85 24,80 18,83 17,76 9,76 11,69 3,66 8,62",
  cheekR: "93,57 63,57 60,61 64,74 72,85 76,80 82,83 83,76 91,76 89,69 97,66 92,62",
  muzzle: "42,61 58,61 62,74 59,88 50,95 41,88 38,74",
};
const NOSE = "44,79 56,79 54,85 50,87 46,85";
const VISOR = "5,43 95,43 93,55 62,55 58,59 42,59 38,55 7,55";
const shape = (k, p, fill, extra = "", tr = "") => k === "muzzle" ? `<path d="M${p}Z M${NOSE}Z" fill-rule="evenodd" fill="${fill}"${extra}${tr}/>` : `<polygon points="${p}" fill="${fill}"${extra}${tr}/>`;
const pieces = (fill, extra = "") => Object.entries(P).map(([k, p]) => shape(k, p, fill, extra)).join("");
const visor = (fill = C.visor, stroke = C.ink, w = 1.6) => `<polygon points="${VISOR}" fill="${fill}" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="miter"/>`;
// exploded: each piece pushed out from the centre, so the five parts read even at small sizes
const pushed = (fill) => {
  const d = { earL: [-3, -3], earR: [3, -3], cheekL: [-3, 2], cheekR: [3, 2], muzzle: [0, 4] };
  return Object.entries(P).map(([k, p]) => shape(k, p, fill, "", ` transform="translate(${d[k].join(" ")})"`)).join("");
};
const svg = (vb, body, title) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" role="img" aria-label="${title}"><title>${title}</title>${body}</svg>`;

export const MARKS = {
  // A: chamfered acid plate, black pieces, visor bar. The default mark.
  a: { name: "Plate", why: "Cut-corner acid plate like the site's buttons; strongest at 16-32 px.", svg: svg("0 0 100 100", `<polygon points="12,0 100,0 100,88 88,100 0,100 0,12" fill="${C.acid}"/><g transform="translate(6 4) scale(.88)">${pieces(C.ink)}${visor()}</g>`, "Crockery mark: dog head in five pieces") },
  // B: no badge, black pieces with an acid outline, for dark grounds
  b: { name: "Bare", why: "No badge: pieces outlined in acid for the near-black site; reads as a sticker cut-out.", svg: svg("-4 -4 108 108", `${pieces(C.ink, ` stroke="${C.acid}" stroke-width="3" stroke-linejoin="miter"`)}${visor(C.visor, C.acid, 2.4)}`, "Crockery mark, outlined") },
  // C: round sticker, tight crop on the head
  c: { name: "Sticker", why: "Round street sticker, head cropped tight; good for avatars where corners get cut.", svg: svg("0 0 100 100", `<circle cx="50" cy="50" r="49" fill="${C.acid}" stroke="${C.ink}" stroke-width="2"/><g transform="translate(9 7) scale(.82)">${pieces(C.ink)}${visor()}</g>`, "Crockery mark, round") },
  // D: diamond street sign, the head inside a warning sign
  d: { name: "Sign", why: "Diamond warning sign with a black rim, like the hero's street signs.", svg: svg("0 0 100 100", `<polygon points="50,1 99,50 50,99 1,50" fill="${C.ink}"/><polygon points="50,6 94,50 50,94 6,50" fill="${C.acid}"/><g transform="translate(27 24) scale(.46)">${pieces(C.ink)}${visor()}</g>`, "Crockery mark, sign") },
  // E: exploded pieces on a tall tag, the five parts pushed apart
  e: { name: "Broken", why: "The five pieces pushed apart: tells the split story, weaker below 24 px.", svg: svg("0 0 100 100", `<polygon points="0,0 88,0 100,12 100,100 12,100 0,88" fill="${C.ink}"/><g transform="translate(9 8) scale(.82)">${pushed(C.acid)}${visor(C.visor, C.ink, 1.6)}</g>`, "Crockery mark, broken apart") },
};
export const BEST = "a";

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  fs.mkdirSync(OUT, { recursive: true });
  for (const [k, m] of Object.entries(MARKS)) fs.writeFileSync(path.join(OUT, `mark-${k}.svg`), m.svg);
  fs.mkdirSync(path.join(ROOT, "web-src", "img"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "web-src", "img", "mark.svg"), MARKS[BEST].svg);
  const cell = (k, m, bg) => `<figure style="background:${bg}"><div class="row">${[160, 64, 32, 16].map((s) => `<img src="mark-${k}.svg" width="${s}" height="${s}" alt="">`).join("")}</div><figcaption><b>${k.toUpperCase()} ${m.name}</b>${k === BEST ? " (in use)" : ""}<br>${m.why}</figcaption></figure>`;
  const html = `<!doctype html><meta charset="utf-8"><title>Crockery marks</title><style>body{margin:0;padding:24px;background:#1a1b1e;font:14px/1.4 system-ui;color:#eee;width:1352px}h1{font-size:18px;margin:0 0 16px}.g{display:grid;grid-template-columns:repeat(5,1fr);gap:12px}figure{margin:0;padding:16px;color:#ddd}figure:nth-child(n+6){color:#111}.row{display:flex;align-items:flex-end;gap:12px;height:170px}figcaption{margin-top:10px;font-size:12px;min-height:64px}</style><h1>Crockery: five marks, one mascot (five pieces + visor bar). Top row on #08090B, bottom row on white.</h1><div class="g">${Object.entries(MARKS).map(([k, m]) => cell(k, m, "#08090B")).join("")}${Object.entries(MARKS).map(([k, m]) => cell(k, m, "#ffffff")).join("")}</div>`;
  fs.writeFileSync(path.join(OUT, "contact.html"), html);
  console.log("marks written:", Object.keys(MARKS).join(", "), "best:", BEST);
}
