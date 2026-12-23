import { $, say, initSite } from "./site.js";
import { el, api, showErr } from "./common.js";
initSite();
const f = $("#f"), FIELDS = { ca: "CA", x: "X", pons: "Buy link", chart: "Chart", github: "GitHub", npm: "npm" };
const show = (l) => { for (const k of Object.keys(FIELDS)) f.elements[k].value = l[k] || ""; $("#live").replaceChildren(...Object.entries(FIELDS).map(([k, n]) => el("tr", {}, el("th", { scope: "row", text: n }), el("td", { class: "mono", text: l[k] ? (k === "x" ? "@" + l[k] : l[k]) : "Not set" })))); };
api("/api/links").then(show, (e) => showErr(e.message));
f.addEventListener("submit", async (e) => {
  e.preventDefault(); showErr(""); const btn = $("button", f); btn.disabled = true;
  try { const r = await api("/api/links", Object.fromEntries(new FormData(f))); show(r.links); f.elements.password.value = ""; $("#done").textContent = "Saved. Every page shows it now."; say("Saved"); }
  catch (x) { showErr(x.message); } finally { btn.disabled = false; }
});
