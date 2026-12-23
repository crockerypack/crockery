// Home: the hero demo (call three of five dogs), the visor, light rain, and the scroll story.
import { $, $$, say, still, initSite } from "./site.js";
import { createVisor } from "./visor.js";
import layout from "../img/layout.json";

/* global __FACTS__ */
const FACTS = __FACTS__;
initSite();
const STILL = still();

// ---------- sticky bar shows once the hero is gone ----------
const bar = $("#bar"), hero = $("#top");
new IntersectionObserver(([e]) => bar.classList.toggle("on", !e.isIntersecting), { rootMargin: "-120px 0px 0px 0px" }).observe(hero);

// ---------- bowl pieces, positioned from the cut-out layout ----------
const B = layout.bowl, [BW, BH] = B.size;
function placePieces(box, { gap = 0 } = {}) {
  const imgs = B.pieces.map((p, i) => {
    const [x0, y0, x1, y1] = p.box, img = new Image();
    img.src = `/img/bowl-${i + 1}.webp`; img.alt = ""; img.decoding = "async"; img.loading = "lazy";
    Object.assign(img.style, { left: (x0 / BW) * 100 + "%", top: (y0 / BH) * 100 + "%", width: ((x1 - x0) / BW) * 100 + "%" });
    // direction away from the bowl centre, for the broken state
    const cx = (x0 + x1) / 2 / BW - 0.5, cy = (y0 + y1) / 2 / BH - 0.42;
    img.dataset.dx = String(cx); img.dataset.dy = String(cy);
    img.style.setProperty("--brk", `translate(${cx * 170}%, ${cy * 230}%) rotate(${cx * 24}deg)`);
    box.append(img);
    return img;
  });
  return imgs;
}

// ---------- hero ----------
const dog = $("#dog"), visor = createVisor($("#visor"), { still: STILL }), status = $("#hstatus");
const slotEl = $("#slot"), slotImgs = placePieces(slotEl);
const chosen = new Set();
let engine = null, ready = null, busy = false;
const pieceBytes = FACTS.pieceIds.map((h) => parseInt(h.slice(0, 2), 16));
visor.seed(pieceBytes);

function setSlot(mode) {
  slotImgs.forEach((img, i) => {
    const on = chosen.has(i), dx = +img.dataset.dx, dy = +img.dataset.dy;
    if (mode === "closed") { img.classList.add("in"); img.style.transform = "none"; return; }
    img.classList.toggle("in", on);
    img.style.transform = on ? `translate(${dx * 70}%, ${dy * 90}%) rotate(${dx * 20}deg)` : `translate(${dx * 260}%, ${dy * 200 + 60}%)`;
  });
}
function glitch() {
  if (STILL) return;
  dog.classList.remove("glitch"); void dog.offsetWidth; dog.classList.add("glitch");
}
function drawBlocks(shift = 0) {
  // pixel blocks around the head, placed by the bytes of the real piece ids (public), like a scanner readout
  const c = $("#blocks"), r = c.getBoundingClientRect(), dpr = Math.min(1.5, devicePixelRatio || 1);
  c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
  const g = c.getContext("2d"), hex = FACTS.pieceIds.join(""), s = Math.round(9 * dpr);
  g.clearRect(0, 0, c.width, c.height);
  for (let i = 0; i + 3 < hex.length; i += 3) {
    const v = parseInt(hex.slice(i, i + 3), 16), side = (i / 3) % 2;
    const x = side ? c.width - (v % 23) * s - s : (v % 23) * s, y = ((v >> 5) % 60) * s * 0.9 + (shift * s * 2) % (s * 8);
    if (y > c.height * 0.8) continue;
    g.fillStyle = v % 7 === 0 ? "rgba(220,235,30,.85)" : "rgba(230,252,255,.55)";
    g.fillRect(x, y, s * (1 + (v % 3)), s * (1 + ((v >> 2) % 2)));
  }
}
async function ensureEngine() {
  if (!ready) ready = import("./hero-engine.js").then(async (m) => { engine = m; await m.prepare(); });
  await ready;
}
async function update() {
  const n = chosen.size;
  $$(".tag").forEach((t) => t.setAttribute("aria-pressed", String(chosen.has(+t.dataset.k))));
  dog.classList.remove("got"); slotEl.classList.remove("got");
  if (n === 0) { visor.set("looking"); setSlot("open"); status.textContent = "The dog is waiting. Tap a dog tag, or press keys 1 to 5."; return; }
  if (n === 1) { visor.set("count", { n: 1 }); setSlot("open"); status.textContent = `Dog ${[...chosen][0] + 1} brought its piece. One piece is noise. Call two more.`; return; }
  busy = true;
  try {
    await ensureEngine();
    const S = [...chosen].sort();
    if (n === 2) {
      const r = await engine.fetchBack(S);
      visor.set("noise"); setSlot("open"); glitch();
      status.textContent = `Two dogs: the keepers refuse to start (${r.code || "refused"}). The bowl stays broken. Call one more.`;
    } else {
      const r = await engine.fetchBack(S);
      if (r.ok) {
        visor.set("got", { address: r.address }); setSlot("closed"); glitch(); dog.classList.add("got"); slotEl.classList.add("got");
        status.innerHTML = `Dogs ${S.map((k) => k + 1).join(", ")} fetched it on ticket ${r.j}. Practice address, holds nothing: <span class="mono"></span>`;
        status.querySelector(".mono").textContent = r.address;
        say("Key back");
      } else { visor.set("wrong"); status.textContent = `Refused: ${r.code}.`; }
    }
  } finally { busy = false; }
}
function toggle(k) {
  if (busy) return;
  if (chosen.has(k)) chosen.delete(k);
  else if (chosen.size >= 3) { status.textContent = "Three is enough. Tap a called dog to send it home, then swap."; return; }
  else chosen.add(k);
  update();
}
$$(".tag").forEach((t) => t.addEventListener("click", () => toggle(+t.dataset.k)));
addEventListener("keydown", (e) => {
  if (e.target.closest("input,textarea,select") || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = "12345".indexOf(e.key);
  if (k >= 0 && hero.getBoundingClientRect().bottom > 0) toggle(k);
});
$("#wrong").addEventListener("click", async () => {
  if (busy) return;
  if (chosen.size !== 3) { status.textContent = "Call three dogs first, then try a wrong password."; return; }
  busy = true;
  try {
    await ensureEngine();
    const r = await engine.fetchBack([...chosen], { wrong: true });
    visor.set("wrong"); setSlot("open"); dog.classList.remove("got"); slotEl.classList.remove("got"); glitch();
    const left = r.left ? Object.values(r.left) : [];
    status.textContent = `Wrong password: ${r.code}. No key, and each of the three dogs counted one try${left.length ? ` (${Math.min(...left)} left)` : ""}.`;
    say("Wrong password refused");
  } finally { busy = false; }
});
$("#again").addEventListener("click", async () => {
  if (busy) return;
  chosen.clear(); ready = null; engine = null;
  await update(); status.textContent = "Fresh practice key made on the next call. Tap a dog tag.";
});
setSlot("open");
const blocksIO = new IntersectionObserver(([e]) => { if (e.isIntersecting) { drawBlocks(); blocksIO.disconnect(); } });
blocksIO.observe($("#blocks"));

// ---------- light rain: canvas, after first paint, 30 fps, off-screen and hidden-tab pause ----------
function rain() {
  const c = $("#rain"), g = c.getContext("2d"), dpr = Math.min(1.5, devicePixelRatio || 1);
  let w, h, drops = [], on = true, raf = 0, last = 0;
  const size = () => { w = c.width = Math.round(c.clientWidth * dpr); h = c.height = Math.round(c.clientHeight * dpr); drops = Array.from({ length: Math.round((w * h) / 26000) }, () => ({ x: Math.random() * w, y: Math.random() * h, v: (6 + Math.random() * 6) * dpr, l: (10 + Math.random() * 14) * dpr })); };
  function tick(t) {
    raf = 0;
    if (!on || document.hidden) return;
    if (t - last >= 33) {
      last = t; g.clearRect(0, 0, w, h); g.strokeStyle = "rgba(200,225,235,.22)"; g.lineWidth = dpr; g.beginPath();
      for (const d of drops) { d.y += d.v; d.x -= d.v * 0.12; if (d.y > h) { d.y = -d.l; d.x = Math.random() * w * 1.1; } g.moveTo(d.x, d.y); g.lineTo(d.x + d.l * 0.12, d.y - d.l); }
      g.stroke();
    }
    raf = requestAnimationFrame(tick);
  }
  const go = () => { if (!raf && on && !document.hidden) raf = requestAnimationFrame(tick); };
  size(); addEventListener("resize", size);
  new IntersectionObserver(([e]) => { on = e.isIntersecting; go(); }).observe(hero);
  document.addEventListener("visibilitychange", go);
  go();
}
const lowPower = (navigator.hardwareConcurrency || 8) <= 2 || (navigator.deviceMemory || 8) <= 2;
if (!STILL && !lowPower) addEventListener("load", () => setTimeout(rain, 600), { once: true });

// ---------- the run: steps switch the stage ----------
const stage = $("#stage");
placePieces($("#sbowl"));
const steps = $$(".run-steps>li");
const io = new IntersectionObserver((es) => {
  for (const e of es) if (e.isIntersecting) {
    steps.forEach((s) => s.classList.toggle("on", s === e.target));
    stage.dataset.s = e.target.dataset.s;
  }
}, { rootMargin: matchMedia("(max-width: 900px)").matches ? "-70% 0px -29% 0px" : "-45% 0px -45% 0px" });
steps.forEach((s) => io.observe(s));
// the rat's piece as a pixel block: 8x8 cells from the piece id's bits (a public hash, never the piece itself)
const pix = $("#spix"), pg = pix.getContext("2d"), bits = FACTS.ratPiece.split("").map((h) => parseInt(h, 16).toString(2).padStart(4, "0")).join("");
for (let i = 0; i < 64; i++) { pg.fillStyle = bits[i % bits.length] === "1" ? "#FF4A3D" : "#16191D"; pg.fillRect((i % 8) * 12, Math.floor(i / 8) * 12, 11, 11); }
