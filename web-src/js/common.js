export const $ = (s, el = document) => el.querySelector(s);
export const say = (t) => { const s = $("#say"); if (s) s.textContent = t; };
export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === "class") e.className = v; else if (k === "text") e.textContent = v; else e.setAttribute(k, v); }
  e.append(...kids.filter((x) => x !== null && x !== undefined));
  return e;
}
export async function api(path, body) {
  const res = await fetch(path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {});
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || `HTTP ${res.status}`);
  return out;
}
export const showErr = (m) => { const e = $("#err"); if (e) { e.textContent = m; e.hidden = !m; } };
/** Practice keepers behind this site's pass-through: /k/1 .. /k/5 */
export const practiceUrls = () => [1, 2, 3, 4, 5].map((i) => `${location.origin}/k/${i}`);
export const plain = {
  NOT_ENOUGH_KEEPERS: "Fewer than three keepers chosen. Two keepers alone cannot bring the key back.",
  CHECK_FAILED: "No key. Either the password is wrong or a keeper changed its answer. Nothing wrong was produced.",
  CAP_REACHED: "A keeper refused: it has answered all the tries it ever will for this name.",
  TICKETS_USED_UP: "Every ticket for this group of three is used. Pick a different three.",
  KEEPER_DOWN: "A chosen keeper did not answer.",
  KEEPERS_DISAGREE: "The keepers sent different ticket data, so one of them is not honest. Nothing was recovered.",
  UNKNOWN_NAME: "The keepers hold nothing under that name.",
  NAME_TAKEN: "That name is already set up at the keepers. Pick another name.",
  SLOW_DOWN: "Too many tickets for this name in the last hour. Wait and try again.",
  NOT_THIS_SESSION: "A keeper lost this session (it may have restarted). Start the recovery again.",
};
