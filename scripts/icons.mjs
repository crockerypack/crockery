// Renders the PNG icons from the chosen mark (favicon PNGs, app icons, npm/GitHub avatar) and the og image.
// node scripts/icons.mjs   (needs Chrome; writes web-src/img/icon-*.png, og.png and logos/avatar-460.png)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), IMG = path.join(ROOT, "web-src", "img");
const u = (p) => pathToFileURL(path.join(ROOT, p)).href;
const mark = fs.readFileSync(path.join(IMG, "mark.svg"), "utf8");
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
async function shot(html, w, h, out) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  const tmp = path.join(ROOT, "work", "render.html"); fs.mkdirSync(path.dirname(tmp), { recursive: true }); fs.writeFileSync(tmp, html);
  await p.goto(pathToFileURL(tmp).href, { waitUntil: "load" }); await p.waitForTimeout(250);
  await p.screenshot(out.endsWith(".jpg") ? { path: out, type: "jpeg", quality: 86 } : { path: out, omitBackground: true }); await p.close();
}
const iconHtml = (pad, bg) => `<html><body style="margin:0;background:${bg}"><div style="width:100vw;height:100vh;display:grid;place-items:center"><div style="width:${100 - pad * 2}vw;height:${100 - pad * 2}vh">${mark.replace("<svg ", '<svg width="100%" height="100%" ')}</div></div></body></html>`;
await shot(iconHtml(0, "transparent"), 192, 192, path.join(IMG, "icon-192.png"));
await shot(iconHtml(0, "transparent"), 512, 512, path.join(IMG, "icon-512.png"));
await shot(iconHtml(6, "#08090B"), 180, 180, path.join(IMG, "icon-180.png"));
fs.mkdirSync(path.join(ROOT, "logos"), { recursive: true });
await shot(iconHtml(6, "#08090B"), 460, 460, path.join(ROOT, "logos", "avatar-460.png"));
const og = `<html><head><style>
@font-face{font-family:D;src:url(${u("web-src/fonts/display-900.woff2")})}@font-face{font-family:T;src:url(${u("web-src/fonts/text-500.woff2")})}
body{margin:0;width:1200px;height:630px;overflow:hidden;background:#08090B;font-family:T;color:#F1F2EC;position:relative}
.city{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;filter:brightness(.55)}
.shade{position:absolute;inset:0;background:linear-gradient(90deg,rgba(8,9,11,.95) 0,rgba(8,9,11,.7) 45%,rgba(8,9,11,0) 70%)}
.dog{position:absolute;right:20px;bottom:0;height:600px}
.txt{position:absolute;left:64px;top:70px;width:640px}
.m{width:92px;height:92px}
h1{font-family:D;font-size:132px;line-height:.84;margin:28px 0 18px;text-transform:uppercase}h1 em{font-style:normal;color:#DCEB1E}
p{font-size:28px;line-height:1.3;margin:0;max-width:560px}
.kerb{position:absolute;left:0;right:0;bottom:0;height:18px;background:repeating-linear-gradient(90deg,#DCEB1E 0 60px,#101114 60px 120px)}
.eyes{position:absolute;left:calc(592px + 588px * .289);top:calc(30px + 600px * .325);width:calc(588px * .424);height:36px;display:flex;justify-content:space-around}.eyes i{display:grid;grid-template-columns:repeat(4,9px);gap:2px}.eyes b{width:9px;height:9px;background:#08202A}
</style></head><body><img class="city" src="${u("web-src/img/city-1280.webp")}"><div class="shade"></div><img class="dog" src="${u("web-src/img/dog-head.webp")}">
<div class="txt"><div class="m">${mark.replace("<svg ", '<svg width="92" height="92" ')}</div><h1>Any <em>three</em><br>bring it back.</h1><p>Your key in five pieces. Five keepers. A name and a password fetch it back.</p></div><div class="eyes"><i><b></b><b></b><b></b><b></b><b></b><b></b><b></b><b></b><b></b><b></b><b></b><b></b></i><i><b></b><b></b><b></b><b></b><b></b><b></b><b></b><b></b><b></b><b></b><b></b><b></b></i></div><div class="kerb"></div></body></html>`;
await shot(og, 1200, 630, path.join(IMG, "og.jpg"));
await b.close();
console.log("icons + og written");
