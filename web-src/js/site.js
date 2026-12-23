// Shared bits for every page: copy buttons, the sticky bar on the home page, current page in the menu.
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const say = (t) => { const s = $("#say"); if (s) s.textContent = t; };
export const still = () => document.documentElement.classList.contains("still");

export function initSite() {
  for (const a of $$(".bar-nav a")) if (a.getAttribute("href") === location.pathname) a.setAttribute("aria-current", "page");
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-copy]");
    if (!b) return;
    try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = "Copied"; say("Copied"); setTimeout(() => (b.textContent = "Copy"), 1600); }
    catch { b.textContent = "Select and copy"; }
  });
}
