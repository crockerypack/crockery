// /evidence: the five scripted refusals, run live against the practice keepers; test results from the last run.
import { $, $$, say, initSite } from "./site.js";
import { el, practiceUrls } from "./common.js";
import { makeCard } from "../../lib/client.mjs";
import { CASES, runRefusals } from "../../lib/refusals.mjs";

initSite();
// test numbers, the test list and the five case cards are rendered by scripts/build.mjs; this file only runs them
let card = null;
const box = $("#cases");
async function run(ids) {
  for (const b of $$("button")) b.disabled = true;
  try {
    card ??= await makeCard(practiceUrls());
    for (const id of ids) { $(`#c-${id} .out`).textContent = "Running..."; $(`#c-${id}`).classList.remove("pass", "fail"); }
    await runRefusals({ card }, { only: ids, onRow: (r) => {
      $(`#c-${r.id}`).classList.add(r.pass ? "pass" : "fail");
      $(`#c-${r.id} .out`).replaceChildren(el("strong", { class: r.pass ? "ok" : "no", text: r.pass ? "Refused, as it should be. " : "NOT AS EXPECTED. " }), `Got ${r.got} in ${r.ms} ms. `, r.detail ?? "");
    } });
    say("Refusals finished");
  } catch (x) { for (const id of ids) $(`#c-${id} .out`).textContent = `Could not run: ${x.message}`; }
  finally { for (const b of $$("button")) b.disabled = false; }
}
box.addEventListener("click", (e) => { const id = e.target.closest("button")?.dataset.id; if (id) run([id]); });
$("#all").addEventListener("click", () => run(CASES.map((c) => c.id)));
