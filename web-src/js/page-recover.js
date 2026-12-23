// /recover: the practice app. One screen per step, one main action per screen, status in one sentence.
// The protocol runs in this browser; the five practice keepers sit behind this site's pass-through (/k/1..5).
import { $, $$, say, initSite } from "./site.js";
import { el, practiceUrls, plain } from "./common.js";
import { createVisor } from "./visor.js";
import { makeCard, splitKey, startRecovery, status, guessTable } from "../../lib/client.mjs";
import { check, chanceText } from "../../lib/meter.mjs";
import { lockBackup, openBackup, keyFingerprint } from "../../lib/backup.mjs";
import { hex, rand } from "../../lib/bytes.mjs";

initSite();
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem("crockery:" + k)); } catch { return null; } }, set: (k, v) => localStorage.setItem("crockery:" + k, JSON.stringify(v)), del: (k) => localStorage.removeItem("crockery:" + k) };
let card = store.get("card"), key = null, recovered = null, pending = null, lastName = "", meterOk = false;
const N = 5;
const visor = createVisor($("#mvisor"), { still: true });
const vis = (s, d, cap) => { visor.set(s, d); $("#mcap").textContent = "Visor: " + cap; };
const statusbar = $("#statusbar");
const tell = (t, bad = false) => { statusbar.textContent = t; statusbar.classList.toggle("bad", bad); };

// ---------- screens ----------
function go(n) {
  $$(".screen").forEach((s) => (s.hidden = s.dataset.screen !== String(n)));
  $$(".rail button").forEach((b) => { if (b.dataset.go === String(n)) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current"); });
  if (n === 4) { $("#using").textContent = `Using keepers ${chosen().map((k) => k + 1).join(", ") || "(none chosen)"}. Change them in step 3.`; if (!$("#rname").value) $("#rname").value = lastName; }
  const h = $(`.screen[data-screen="${n}"] h2`); h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true });
}
document.addEventListener("click", (e) => { const b = e.target.closest("[data-go]"); if (b) go(+b.dataset.go); });
const done = (n) => $(`.rail button[data-go="${n}"]`).classList.add("done");

// ---------- keeper board ----------
const board = $("#board");
for (let k = 0; k < N; k++) {
  board.append(el("div", { class: "kp" + (k < 3 ? " use" : ""), id: `kp${k}` },
    el("img", { src: `/img/tag-${k + 1}.webp`, width: "112", height: "128", alt: "" }),
    el("h3", { text: `Keeper ${k + 1}` }),
    el("label", {}, el("input", { type: "checkbox", id: `use${k}`, ...(k < 3 ? { checked: "" } : {}) }), "Fetch"),
    el("label", {}, el("input", { type: "checkbox", id: `on${k}`, checked: "" }), "On"),
    el("label", {}, el("input", { type: "radio", name: "liar", value: String(k) }), "Lies"),
    el("p", { class: "left", id: `left${k}`, text: "Tries left: -" }),
    el("p", { class: "meta", id: `fp${k}`, text: card ? `key ${card.keepers[k].fp.slice(0, 12)}` : "key -" })));
}
const down = () => [...Array(N).keys()].filter((k) => !$(`#on${k}`).checked);
const chosen = () => [...Array(N).keys()].filter((k) => $(`#use${k}`).checked);
const liar = () => { const v = +document.querySelector('input[name="liar"]:checked').value; return v >= 0 ? v : undefined; };
function paintBoard() {
  for (let k = 0; k < N; k++) {
    const c = $(`#kp${k}`);
    c.classList.toggle("off", !$(`#on${k}`).checked); c.classList.toggle("use", $(`#use${k}`).checked); c.classList.toggle("liar", liar() === k);
  }
}
async function refreshStatus(id) {
  paintBoard();
  if (!card || !id) return;
  try {
    const st = await status({ card, id, down: down() });
    st.per.forEach((p) => { $(`#left${p.k}`).textContent = p.error ? (p.error === "KEEPER_DOWN" ? "off" : p.error === "UNKNOWN_NAME" ? "holds nothing" : p.error) : `Tries left: ${p.attemptsLeft} of ${p.B}`; });
    const S = chosen(), g = st.groups.find((x) => x.S.join() === S.join());
    $("#left").textContent = `At most ${st.recoveriesLeftAtMost} recoveries left in all for this name.` + (g ? ` With keepers ${S.map((k) => k + 1).join(", ")}: ${g.left} left (${g.tickets ?? 0} tickets, ${g.attempts ?? 0} tries at the busiest of the three).` : "") + " When it gets low, fetch the key and set up again under a new name.";
  } catch { $("#left").textContent = "Could not read the keepers' counts."; }
}

// ---------- step 1 ----------
const name = $("#name"), pw = $("#pw"), meter = $("#meter");
function showMeter() {
  if (!pw.value) { meterOk = false; $("#go").disabled = true; return; }
  const m = check(pw.value, name.value), g = guessTable({ N, T: 3, B: 10 });
  meterOk = m.ok; $("#go").disabled = !m.ok;
  const bar = el("div", { class: "meter-bar" + (m.ok ? "" : " bad") }, el("i", { style: `width:${Math.min(100, Math.round((m.bits / 80) * 100))}%` }));
  meter.replaceChildren(
    m.ok ? el("p", { class: "ok", text: `Accepted. Rough strength: about 2^${m.bits} guesses.` }) : el("p", { class: "no", text: "Refused:" }), bar,
    ...(m.ok ? [] : [el("ul", {}, ...m.problems.map((p) => el("li", { text: p })))]),
    el("p", { class: "fine", text: "Chance that a thief guesses it before the keepers stop answering (cap 10 tries each):" }),
    el("ul", {}, ...g.map((x) => el("li", { text: `${["no crooked keeper", "one crooked keeper", "two crooked keepers"][x.f]}: at most ${x.guesses} guesses, ${chanceText(x.guesses, m.bits)}` }))),
    el("p", { class: "fine", text: "Three or more crooked keepers together can guess offline without any cap. Only a long password helps then." }));
}
name.addEventListener("input", showMeter); pw.addEventListener("input", showMeter); showMeter();
$("#showpw").addEventListener("change", (e) => { pw.type = e.target.checked ? "text" : "password"; });
$("#setup").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!meterOk) return;
  const btn = $("#go"); btn.disabled = true; const made = $("#made"); made.hidden = false; made.textContent = "Fetching the keepers' public keys and handing out pieces...";
  try {
    card = await makeCard(practiceUrls());
    const { K, sent } = await splitKey({ card, id: name.value, pw: pw.value });
    key = K; lastName = name.value; store.set("card", card); store.del("backup");
    for (let k = 0; k < N; k++) $(`#fp${k}`).textContent = `key ${card.keepers[k].fp.slice(0, 12)}`;
    made.replaceChildren(
      el("p", { class: "ok", text: `Done. A fresh key was made in this browser. Its fingerprint is ${keyFingerprint(K)}.` }),
      el("p", { text: `Each of the five keepers got its own piece: ${sent[0].tickets} tickets in about ${(sent[0].bytes / 1000).toFixed(1)} kB, sealed to that keeper's key. No keeper got the password, the key or another keeper's piece.` }),
      el("p", { class: "fine", text: "Your browser keeps only the key, and only until step 2. The password was not sent anywhere." }));
    $("#lock").disabled = false; $("#rname").value = name.value; pw.value = ""; showMeter();
    tell("Key made and broken into five pieces. Next: lock a practice backup with it."); vis("count", { n: 1 }, "five pieces handed out.");
    say("Key made and split into five pieces"); done(1); refreshStatus(lastName);
    setTimeout(() => go(2), 900);
  } catch (x) { made.replaceChildren(el("p", { class: "no", text: plain[x.code] ?? `Set-up failed: ${x.message}` })); tell("Set-up failed. Nothing was stored.", true); }
  finally { btn.disabled = !meterOk; }
});

// ---------- step 2 ----------
$("#lock").addEventListener("click", () => {
  if (!key) return;
  const secret = `PRACTICE wallet secret (controls nothing): ${hex(rand(32))}`;
  const file = lockBackup(key, secret, "practice-wallet.txt");
  store.set("backup", file); key = null; $("#lock").disabled = true;
  const blob = new Blob([JSON.stringify(file, null, 1)], { type: "application/json" });
  $("#locked").hidden = false;
  $("#locked").replaceChildren(
    el("p", { text: "Locked. The backup file holds this practice secret, encrypted:" }), el("pre", { text: secret }),
    el("p", {}, el("a", { href: URL.createObjectURL(blob), download: "practice-wallet.txt.crockery", text: "Download the locked file" }), " (a copy also stays in this browser)."),
    el("p", { class: "ok", text: "The key is now forgotten by this page. Only three keepers and your password can bring it back." }),
    el("p", {}, el("button", { class: "btn", type: "button", "data-go": "3", text: "Next: the five keepers" })));
  tell("Backup locked and the key forgotten. Next: pick three keepers, switch two off if you like.");
  vis("looking", {}, "looking for the key."); done(2); say("Backup locked and key forgotten");
});

// ---------- step 4 ----------
const log = $("#log"), result = $("#result");
function onStep(s) {
  if (s.round === 1) { log.append(el("li", { text: `Round 1: keepers ${s.replies.map((r) => r.k + 1).join(", ")} each handed out a one-time ticket (numbers ${s.replies.map((r) => r.j).join(", ")}).` })); vis("count", { n: 2 }, "two of three rounds."); }
  else if (s.round < 2) log.append(el("li", { text: `Extra round: the keepers proposed different tickets, so ticket ${s.j} was asked for from the others.` }));
  else log.append(el("li", { text: `Round 2 on ticket ${s.j}: three answers came back. ${s.ok ? "The check value matches." : "The check value does not match."} Tries left: ${Object.entries(s.left).map(([k, v]) => `keeper ${+k + 1}: ${v}`).join(", ")}.` }));
}
function fail(x) {
  result.hidden = false;
  const msg = plain[x.code] ?? x.message;
  result.replaceChildren(el("p", { class: "no", text: `Refused${x.keeper !== undefined ? ` by keeper ${x.keeper + 1}` : ""}: ${msg}` }));
  tell(`Refused: ${msg}`, true);
  if (x.code === "NOT_ENOUGH_KEEPERS") vis("noise", {}, "two of three, the bowl stays broken.");
  else vis("wrong", {}, "refused.");
  say("Refused");
}
$("#recover").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!card) return fail({ message: "Do step 1 first: there is no card in this browser." });
  log.replaceChildren(); result.hidden = true; $("#again").hidden = true; pending = null; recovered = null; $("#open").disabled = true;
  const S = chosen(), btn = $("#rgo"); btn.disabled = true; lastName = $("#rname").value;
  try {
    if (S.length !== 3) throw Object.assign(new Error("x"), { code: "NOT_ENOUGH_KEEPERS", message: S.length < 3 ? plain.NOT_ENOUGH_KEEPERS : "Choose exactly three keepers." });
    pending = await startRecovery({ card, id: lastName, S, down: down(), practice: { liar: liar() }, onStep });
    await attempt($("#rpw").value);
  } catch (x) { fail(x); }
  finally { btn.disabled = false; refreshStatus(lastName); }
});
async function attempt(p) {
  try {
    const r = await pending.attempt(p, { liar: liar() });
    recovered = r.K; pending = null; $("#again").hidden = true;
    result.hidden = false;
    const fp = keyFingerprint(r.K);
    result.replaceChildren(el("p", { class: "ok", text: `Key back. Fingerprint ${fp}, after ${r.rounds} rounds on ticket ${r.j}.` }), el("p", {}, el("button", { class: "btn", type: "button", "data-go": "5", text: "Next: open the backup" })));
    $("#open").disabled = !store.get("backup"); $("#rpw").value = "";
    tell("Key fetched by three keepers. Next: open the backup with it."); vis("got", { address: "0x" + fp }, `got it, key ${fp}.`); done(4); say("Key recovered");
  } catch (x) {
    fail(x);
    if (x.code === "CHECK_FAILED") $("#again").hidden = false; else pending = null;
  }
}
$("#again").addEventListener("click", async () => {
  if (!pending) return;
  $("#again").disabled = true;
  try { await attempt($("#rpw").value); } finally { $("#again").disabled = false; refreshStatus(lastName); }
});

// ---------- step 5 ----------
$("#open").addEventListener("click", () => {
  const file = store.get("backup"), out = $("#opened"); out.hidden = false;
  try { out.replaceChildren(el("p", { class: "ok", text: "Opened with the fetched key:" }), el("pre", { text: openBackup(recovered, file) })); tell("Backup opened. That is the whole loop: break, lose two, fetch, open."); done(5); say("Backup opened"); }
  catch (x) { out.replaceChildren(el("p", { class: "no", text: x.message })); tell("The backup refused to open.", true); }
});
$("#reset").addEventListener("click", () => { store.del("card"); store.del("backup"); location.reload(); });
for (const k of [...Array(N).keys()]) for (const id of [`on${k}`, `use${k}`]) $(`#${id}`).addEventListener("change", () => refreshStatus(lastName || $("#rname").value));
document.addEventListener("change", (e) => { if (e.target.name === "liar") paintBoard(); });
if (card && store.get("backup")) { $("#locked").hidden = false; $("#locked").replaceChildren(el("p", { text: "A locked practice backup from earlier is kept in this browser." })); tell("A card and a locked backup from earlier are in this browser. Go to step 4 to fetch the key, or start over."); }
paintBoard();
vis("looking", {}, "looking.");
