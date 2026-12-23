// Browser end to end against a running site (npm start, or the Windows practice exe) on 127.0.0.1:5740:
// the hero dogs, the practice app flow, the lying keeper, off keepers, refusals, redirects, 0 console errors.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const BASE = process.env.BASE || "http://127.0.0.1:5740", PW = "tram-velvet-lantern-osprey";
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const p = await b.newPage(), errors = [];
p.on("pageerror", (e) => errors.push(e.message)); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
const t0 = Date.now(), name = `e2e-${Date.now().toString(36)}`;

// hero: two dogs are refused by the keepers, three fetch the key, a wrong password is refused
await p.goto(BASE + "/");
await p.click('.tag[data-k="0"]'); await p.click('.tag[data-k="3"]');
await p.waitForFunction(() => /NO_TICKETS_FOR_SET/.test(document.querySelector("#hstatus").textContent));
await p.keyboard.press("5");
await p.waitForFunction(() => /fetched it on ticket/.test(document.querySelector("#hstatus").textContent));
assert.match(await p.textContent("#hstatus"), /0x[0-9a-fA-F]{40}/);
await p.click("#wrong"); await p.waitForFunction(() => /CHECK_FAILED/.test(document.querySelector("#hstatus").textContent));

// app: meter refusals, set-up, lock, keepers 1+2 off, wrong then right password on one ticket, open the backup
await p.goto(BASE + "/recover");
await p.fill("#name", name); await p.fill("#pw", "password123");
assert.ok(await p.isDisabled("#go")); assert.match(await p.textContent("#meter"), /10,000 most common/);
await p.fill("#pw", `${name}-teapot-lemon`); assert.match(await p.textContent("#meter"), /contains the name/);
await p.fill("#pw", "lemon 1987 teapot orchard"); assert.match(await p.textContent("#meter"), /date or a year/);
await p.fill("#pw", PW); assert.ok(!(await p.isDisabled("#go"))); assert.match(await p.textContent("#meter"), /at most 30 guesses/);
await p.click("#go"); await p.waitForSelector("#made .ok");
assert.match(await p.textContent("#made"), /Each of the five keepers got its own piece: 48 tickets/);
await p.waitForSelector('.screen[data-screen="2"]:not([hidden])');
await p.click("#lock"); await p.waitForSelector("#locked pre");
const secret = await p.textContent("#locked pre");
await p.click('#locked [data-go="3"]');
for (const k of [0, 1]) { await p.uncheck(`#on${k}`); await p.uncheck(`#use${k}`); }
for (const k of [2, 3, 4]) await p.check(`#use${k}`);
await p.waitForFunction(() => /off/.test(document.querySelector("#left0").textContent));
await p.click('.rail [data-go="4"]');
await p.fill("#rpw", PW + "s"); await p.click("#rgo"); await p.waitForSelector("#result .no");
assert.match(await p.textContent("#result"), /password is wrong or a keeper changed/);
await p.fill("#rpw", PW); await p.click("#again"); await p.waitForSelector("#result .ok");
assert.match(await p.textContent("#log"), /Tries left: keeper 3: 8/);
await p.click('#result [data-go="5"]'); await p.click("#open"); await p.waitForSelector("#opened pre");
assert.equal(await p.textContent("#opened pre"), secret);
// a group with an off keeper fails; two keepers alone are refused; a liar gives no key; without it, key back
await p.click('.rail [data-go="3"]'); await p.check("#use0"); await p.uncheck("#use2");
await p.click('.rail [data-go="4"]'); await p.fill("#rpw", PW); await p.click("#rgo"); await p.waitForSelector("#result .no");
assert.match(await p.textContent("#result"), /did not answer/);
await p.click('.rail [data-go="3"]'); await p.uncheck("#use0");
await p.click('.rail [data-go="4"]'); await p.fill("#rpw", PW); await p.click("#rgo"); await p.waitForSelector("#result .no");
assert.match(await p.textContent("#result"), /Two keepers alone/);
await p.click('.rail [data-go="3"]'); await p.check("#use2"); await p.check('input[name="liar"][value="3"]');
await p.click('.rail [data-go="4"]'); await p.fill("#rpw", PW); await p.click("#rgo"); await p.waitForSelector("#result .no");
await p.click('.rail [data-go="3"]'); await p.check('input[name="liar"][value="-1"]');
await p.click('.rail [data-go="4"]'); await p.fill("#rpw", PW); await p.click("#rgo"); await p.waitForSelector("#result .ok");
assert.match(await p.textContent("#left"), /recoveries left/);
assert.match(await p.textContent("#statusbar"), /Key fetched/);

// evidence: all five refusals live
await p.goto(BASE + "/evidence"); await p.click("#all");
await p.waitForFunction(() => [...document.querySelectorAll(".out")].every((o) => /as it should be|NOT AS EXPECTED|Could not/.test(o.textContent)), null, { timeout: 60000 });
const outs = await p.$$eval(".out", (o) => o.map((x) => x.textContent));
outs.forEach((o, i) => assert.match(o, /Refused, as it should be/, `case ${i}: ${o}`));
// pulse sees five keepers; old paths redirect; every page loads
await p.goto(BASE + "/pulse"); await p.waitForFunction(() => /5 of 5 keepers answering/.test(document.querySelector("#psum").textContent));
for (const [from, to] of [["/practice", "/recover"], ["/app", "/recover"], ["/refusals", "/evidence"], ["/proof", "/evidence"], ["/docs", "/manual"], ["/keeper", "/manual"], ["/download", "/get"], ["/status", "/pulse"]]) {
  await p.goto(BASE + from); assert.equal(new URL(p.url()).pathname, to, from);
}
for (const path of ["/manual", "/get", "/admin", "/nope"]) await p.goto(BASE + path);
assert.deepEqual(errors.filter((e) => !/404/.test(e)), []);
console.log(`e2e ok: hero (2 refused, 3 fetched, wrong refused), app flow, liar, off keepers, two-keeper refusal, 5/5 refusals, pulse 5/5, 8 redirects, 0 console errors (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
await b.close();
