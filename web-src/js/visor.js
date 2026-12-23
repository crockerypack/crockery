// The dog's LED visor: a small pixel display drawn on a canvas. States: looking, count (1 or 2 of 3), noise,
// got (scrolls the restored practice address), wrong (red crosses), off. Animates at most 30 fps, only while on
// screen and the tab is visible; with reduced motion it draws one still frame per state.
const FONT = {
  0: "111101101101111", 1: "010110010010111", 2: "111001111100111", 3: "111001111001111", 4: "101101111001001",
  5: "111100111001111", 6: "111100111101111", 7: "111001010010010", 8: "111101111101111", 9: "111101111001111",
  a: "010101111101101", b: "110101110101110", c: "011100100100011", d: "110101101101110", e: "111100110100111",
  f: "111100110100100", x: "000101010101000", "/": "001001010100100", "?": "111001011000010", "!": "010010010000010",
  " ": "000000000000000", o: "111101101101111", k: "101101110101101", n: "110101101101101", g: "011100101101011",
  t: "111010010010010", i: "111010010010111", w: "101101101111101", r: "110101110101101", p: "110101110100100", s: "011100010001110",
};
const COLS = 72, ROWS = 17;

export function createVisor(canvas, { still = false } = {}) {
  const ctx = canvas.getContext("2d");
  let state = "looking", data = {}, t0 = performance.now(), raf = 0, visible = true, last = 0, seed = [];
  const dpr = Math.min(1.5, window.devicePixelRatio || 1);
  function size() {
    const r = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(r.width * dpr)); canvas.height = Math.max(1, Math.round(r.height * dpr));
  }
  const cell = () => [canvas.width / COLS, canvas.height / ROWS];
  function px(x, y, color) {
    const [cw, ch] = cell();
    ctx.fillStyle = color;
    ctx.fillRect(Math.floor(x * cw) + 1, Math.floor(y * ch) + 1, Math.ceil(cw) - 2, Math.ceil(ch) - 2);
  }
  function text(str, x0, y0, color) {
    let x = x0;
    for (const ch of String(str).toLowerCase()) {
      const g = FONT[ch] ?? FONT["?"];
      for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (g[r * 3 + c] === "1") {
        for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const X = x + c * 2 + dx; if (X >= 0 && X < COLS) px(X, y0 + r * 2 + dy, color); }
      }
      x += 8;
    }
    return x;
  }
  const W = "#E6FCFF", DIM = "rgba(120,220,240,.16)", RED = "#FF5A4A";
  function eyes(dx, color = W, h = 6) {
    for (const ex of [17, 47]) for (let y = 0; y < h; y++) for (let x = 0; x < 8; x++) px(ex + x + dx, 5 + (6 - h) / 2 + y, color);
  }
  function frame(now) {
    const t = (now - t0) / 1000;
    ctx.fillStyle = "#061216"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) px(x, y, DIM);
    if (state === "off") return;
    if (state === "looking") {
      const dx = still ? 0 : Math.round(Math.sin(t * 1.3) * 5);
      const blink = !still && (t % 4.2) > 4.05;
      eyes(dx, W, blink ? 1 : 6);
    } else if (state === "count") {
      eyes(0, W, 4);
      text(`${data.n}/3`, 24, 12 - 10 + 1, data.n === 2 ? "#FFE36E" : W);
    } else if (state === "noise") {
      // two of three: the bowl stays broken. Blocks come from the real piece ids, changed twice a second at most
      const step = still ? 0 : Math.floor(t * 2);
      const bytes = seed.length ? seed : [7, 3, 9, 1];
      for (let i = 0; i < 140; i++) {
        const b = bytes[(i * 7 + step * 13) % bytes.length] ^ (i * 31 + step * 17);
        px(b % COLS, (b >> 3) % ROWS, i % 5 ? "rgba(230,252,255,.75)" : "#FFE36E");
      }
      text("2/3", 26, 4, "#08090B");
    } else if (state === "got") {
      const a = (data.address || "").toLowerCase(), width = a.length * 8;
      if (still) { text(a.slice(0, 4) + " " + a.slice(-4), 0, 4, W); return; }
      const off = COLS - Math.floor((t * 22) % (width + COLS));
      text(a, off, 4, W);
    } else if (state === "wrong") {
      for (const ex of [17, 47]) for (let i = 0; i < 7; i++) { px(ex + i, 5 + i, RED); px(ex + 6 - i, 5 + i, RED); px(ex + i + 1, 5 + i, RED); px(ex + 7 - i, 5 + i, RED); }
    }
  }
  const animated = () => !still && (state === "looking" || state === "got" || state === "noise");
  function loop(now) {
    raf = 0;
    if (!visible || document.hidden) return;
    if (now - last >= 33) { last = now; frame(now); }
    if (animated()) raf = requestAnimationFrame(loop);
  }
  function kick() { if (!raf) raf = requestAnimationFrame(loop); }
  const io = new IntersectionObserver((e) => { visible = e[0].isIntersecting; if (visible) kick(); });
  io.observe(canvas);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) kick(); });
  new ResizeObserver(() => { size(); frame(performance.now()); }).observe(canvas);
  size(); frame(performance.now()); kick();
  return {
    set(s, d = {}) { state = s; data = d; t0 = performance.now(); last = 0; frame(t0); kick(); },
    seed(bytes) { seed = bytes; },
  };
}
