// node scripts/shots.mjs  Every page at 390, 768, 1440 and 1920 into shots/ (full page + first screen), with console
// errors, horizontal overflow, whether Tab reaches the skip link first and whether the focused element shows a ring.
// Also one reduced-motion pass of the home page: no rain canvas, still visor, story text all visible.
import { chromium } from "playwright-core";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:5740";
fs.mkdirSync("shots", { recursive: true });
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const pages = [["home", "/"], ["recover", "/recover"], ["evidence", "/evidence"], ["manual", "/manual"], ["get", "/get"], ["pulse", "/pulse"], ["admin", "/admin"], ["404", "/nope"]];
const sizes = [[390, 844, true], [768, 1024, true], [1440, 900, false], [1920, 1080, false]];
let bad = 0;
for (const [w, h, touch] of sizes) for (const [n, u] of pages) {
  const c = await b.newContext({ viewport: { width: w, height: h }, isMobile: touch && w < 500, hasTouch: touch, deviceScaleFactor: 1 }), p = await c.newPage(), err = [];
  p.on("pageerror", (e) => err.push(e.message)); p.on("console", (m) => { if (m.type() === "error" && !(n === "404" && /404/.test(m.text()))) err.push(m.text()); });
  await p.goto(BASE + u, { waitUntil: "load" }); await p.waitForTimeout(900);
  await p.screenshot({ path: `shots/${n}-${w}-top.png` });
  // walk down so lazy parts and scroll reveals run, then back to the top for the full-page shot
  await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += innerHeight * 0.7) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, 0); });
  await p.waitForTimeout(300);
  await p.screenshot({ path: `shots/${n}-${w}.png`, fullPage: true });
  const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  await p.keyboard.press("Tab");
  const f = await p.evaluate(() => { const a = document.activeElement, s = getComputedStyle(a); return { cls: a.className, ring: s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0 }; });
  const ok = over <= 0 && !err.length && f.cls === "skip" && f.ring; bad += !ok;
  console.log(`${ok ? "ok " : "BAD"} ${String(w).padStart(4)} ${n.padEnd(8)} overflow ${over} errors ${err.length} firstTab ${f.cls} ring ${f.ring} ${err.slice(0, 2).join(" | ")}`);
  await c.close();
}
{
  const c = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" }), p = await c.newPage();
  await p.goto(BASE + "/", { waitUntil: "load" }); await p.waitForTimeout(900);
  const r = await p.evaluate(() => ({
    still: document.documentElement.classList.contains("still"),
    rain: (document.querySelector("#rain")?.width ?? 300) !== 300, // rain() sizes the canvas only when it runs
    hidden: [...document.querySelectorAll("main *")].filter((e) => !e.closest("#stage") && e.textContent.trim() && getComputedStyle(e).opacity === "0").length, // stage layers are per-step states
  }));
  // the story still switches step with no motion: scroll the last step in and read the stage state
  await p.evaluate(() => document.querySelector(".run-steps>li:last-child")?.scrollIntoView({ block: "center" }));
  await p.waitForTimeout(500);
  Object.assign(r, await p.evaluate(() => ({ step: document.querySelector("#stage")?.dataset.s, anim: getComputedStyle(document.querySelector("#stage .s-big")).transitionDuration,
  })));
  await p.screenshot({ path: "shots/home-1440-reduced.png" });
  const ok = r.still && !r.rain && r.hidden === 0 && r.step !== "0"; bad += !ok;
  console.log(`${ok ? "ok " : "BAD"} reduced motion: still class ${r.still}, rain canvas ${r.rain}, text at opacity 0: ${r.hidden}, story step at end ${r.step}, stage transition ${r.anim}`);
  await c.close();
}
await b.close(); process.exit(bad ? 1 : 0);
