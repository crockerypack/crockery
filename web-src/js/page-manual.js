// /manual: highlight the section in view in the sticky index.
import { $$, initSite } from "./site.js";
initSite();
const links = new Map($$(".toc a").map((a) => [a.getAttribute("href").slice(1), a]));
const io = new IntersectionObserver((es) => {
  for (const e of es) if (e.isIntersecting) { for (const a of links.values()) a.classList.remove("on"); links.get(e.target.id)?.classList.add("on"); }
}, { rootMargin: "-15% 0px -75% 0px" });
$$(".doc h2[id]").forEach((h) => io.observe(h));
