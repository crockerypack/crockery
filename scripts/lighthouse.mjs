// node scripts/lighthouse.mjs  Lighthouse on every page of the running site (BASE, default http://127.0.0.1:5740):
// desktop preset, and mobile (Lighthouse default: Moto G class screen, 4x CPU slowdown, slow 4G, simulated).
// Writes data/lighthouse/<page>-<form>.json and prints scores + TBT + CLS. Exit 1 if a bar is missed:
// desktop perf >= 90, mobile perf >= 85, TBT < 200 ms on mobile (4x).
import lighthouse from "lighthouse";
import desktop from "lighthouse/core/config/desktop-config.js";
import * as chromeLauncher from "chrome-launcher";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:5740";
const pages = [["home", "/"], ["recover", "/recover"], ["evidence", "/evidence"], ["manual", "/manual"], ["get", "/get"], ["pulse", "/pulse"], ["admin", "/admin"]];
fs.mkdirSync("data/lighthouse", { recursive: true });
const chrome = await chromeLauncher.launch({ chromePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", chromeFlags: ["--headless=new", "--no-first-run"] });
let bad = 0;
const rows = [];
try {
  for (const [n, u] of pages) for (const form of ["desktop", "mobile"]) {
    const r = await lighthouse(BASE + u, { port: chrome.port, output: "json", logLevel: "error", onlyCategories: ["performance", "accessibility", "best-practices", "seo"] }, form === "desktop" ? desktop : undefined);
    const L = r.lhr, s = (k) => Math.round(L.categories[k].score * 100);
    const tbt = Math.round(L.audits["total-blocking-time"].numericValue), cls = L.audits["cumulative-layout-shift"].numericValue, lcp = Math.round(L.audits["largest-contentful-paint"].numericValue);
    fs.writeFileSync(`data/lighthouse/${n}-${form}.json`, JSON.stringify({ url: L.finalDisplayedUrl, fetchTime: L.fetchTime, throttling: L.configSettings.throttling, scores: Object.fromEntries(Object.keys(L.categories).map((k) => [k, s(k)])), tbt, cls, lcp }, null, 1));
    const ok = form === "desktop" ? s("performance") >= 90 : s("performance") >= 85 && tbt < 200;
    bad += !ok;
    const line = `${ok ? "ok " : "BAD"} ${n.padEnd(8)} ${form.padEnd(7)} perf ${s("performance")} a11y ${s("accessibility")} bp ${s("best-practices")} seo ${s("seo")} TBT ${tbt} ms CLS ${cls.toFixed(3)} LCP ${lcp} ms (cpu x${L.configSettings.throttling.cpuSlowdownMultiplier})`;
    rows.push(line); console.log(line);
  }
} finally { await chrome.kill(); }
process.exit(bad ? 1 : 0);
