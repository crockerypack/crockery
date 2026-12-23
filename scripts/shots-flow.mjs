// Screenshot of /practice after a full practice run, at 390 and 1440 (shots/practice-flow-*.png).
import { chromium } from "playwright-core";
const BASE = process.env.BASE || "http://127.0.0.1:5740", PW = "pistachio-ladle-cherry-sundial";
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
for (const [vp, o] of [["m", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }], ["d", { viewport: { width: 1440, height: 900 } }]]) {
  const p = await (await b.newContext(o)).newPage();
  await p.goto(BASE + "/practice"); await p.fill("#name", `shot-${vp}-${Date.now().toString(36)}`); await p.fill("#pw", PW);
  await p.click("#go"); await p.waitForSelector("#made .ok"); await p.click("#lock"); await p.waitForSelector("#locked pre");
  await p.uncheck("#on0"); await p.uncheck("#use0"); await p.check("#use3");
  await p.fill("#rpw", "wrong-but-long-guess"); await p.click("#rgo"); await p.waitForSelector("#result .no");
  await p.fill("#rpw", PW); await p.click("#again"); await p.waitForSelector("#result .ok"); await p.click("#open"); await p.waitForSelector("#opened pre");
  await p.waitForTimeout(500); await p.screenshot({ path: `shots/practice-flow-${vp}.png`, fullPage: true });
  console.log(vp, "overflow", await p.evaluate(() => document.documentElement.scrollWidth - innerWidth));
}
await b.close();
