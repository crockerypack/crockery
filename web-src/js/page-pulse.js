// /pulse: asks each practice keeper for its public info and health, every 15 s while the page is visible.
import { $, initSite } from "./site.js";

initSite();
// the five cards and the test line are rendered by scripts/build.mjs, so nothing moves when this runs
async function ask() {
  let up = 0;
  await Promise.all([1, 2, 3, 4, 5].map(async (k) => {
    const box = $(`#lk${k}`), t0 = performance.now();
    try {
      const r = await fetch(`/k/${k}/info`, { cache: "no-store" });
      if (!r.ok) throw new Error(r.status);
      const i = await r.json(), ms = Math.round(performance.now() - t0);
      box.className = "lampk up"; up++;
      box.querySelector(".st").textContent = `Answering, ${ms} ms${i.practice ? ", practice mode" : ""}`;
      box.querySelector(".meta").textContent = `key ${i.fp}`;
    } catch {
      box.className = "lampk down";
      box.querySelector(".st").textContent = "Not answering";
      box.querySelector(".meta").textContent = "";
    }
  }));
  $("#psum").textContent = `${up} of 5 keepers answering at ${new Date().toISOString().slice(11, 19)} UTC. ${up >= 3 ? "Enough to fetch a key." : "Fewer than three: no key can be fetched right now."}`;
}
let timer = 0;
const run = () => { clearInterval(timer); if (!document.hidden) { ask(); timer = setInterval(ask, 15000); } };
document.addEventListener("visibilitychange", run);
run();
