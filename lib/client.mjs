// Client side for the browser and Node: keeper cards, set-up over channels, recovery, status.
// A "card" is public: the keepers' addresses, their pinned key fingerprints and the parameters. It holds no secret
// and no name. The name and the password live only in the owner's head.
import { setup, beginRecovery, recoverWith, combinations, guessesAllowed, refuse, Refusal, DEFAULTS, PROFILE, normName } from "./ppss.mjs";
import { openChannel, fingerprint } from "./channel.mjs";
import { b64, unb64 } from "./bytes.mjs";

export function httpPost(base, { fetchImpl = globalThis.fetch, timeoutMs = 15000 } = {}) {
  return async (p, body) => {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
    const once = () => fetchImpl(`${base}/${p}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal });
    try {
      // One retry on a network error (e.g. a kept-alive socket to a keeper that restarted). Safe: if the first copy did
      // arrive, the keeper refuses the second (one-time nonce, sequence numbers), so nothing is spent twice.
      const res = await once().catch((e) => { if (ctl.signal.aborted) throw e; return once(); });
      const out = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
      if (!res.ok && !out.error) out.error = `HTTP ${res.status}`;
      return out;
    } finally { clearTimeout(t); }
  };
}
export async function fetchInfo(base, { fetchImpl = globalThis.fetch } = {}) {
  const res = await fetchImpl(`${base}/info`);
  if (!res.ok) throw new Error(`keeper info HTTP ${res.status}`);
  const info = await res.json(), pk = unb64(info.pk);
  if (fingerprint(pk) !== info.fp) throw refuse("BAD_KEEPER_KEY");
  return { ...info, pk };
}
/** Builds a card from keeper base URLs by fetching each keeper's public key (trust on first use; compare fingerprints out of band). */
export async function makeCard(urls, { N = urls.length, T = DEFAULTS.T, L = DEFAULTS.L, B = DEFAULTS.B, fetchImpl } = {}) {
  const keepers = [];
  for (const url of urls) { const i = await fetchInfo(url, { fetchImpl }); keepers.push({ url, fp: i.fp, pk: b64(i.pk) }); }
  return { v: PROFILE, N, T, L, B, keepers };
}
export function connections(card, ks, { fetchImpl, down = [] } = {}) {
  return Object.fromEntries(ks.map((k) => {
    const kp = card.keepers[k], post = httpPost(kp.url, { fetchImpl });
    let ch = null;
    return [k, { call: async (msg) => {
      if (down.includes(k)) throw new Error("switched off");
      if (!ch) ch = await openChannel({ post, pk: unb64(kp.pk), fp: kp.fp });
      return ch.call(msg);
    } }];
  }));
}
/** Set-up: K stays here; each keeper gets only its own state. Returns { K, sent } and never returns the password. */
export async function splitKey({ card, id, pw, fetchImpl, random }) {
  const { N, T, L, B } = card;
  if (card.keepers.length !== N) throw refuse("BAD_REQUEST", { detail: "card has the wrong number of keepers" });
  const out = setup({ id, pw, N, T, L, B, random });
  const conns = connections(card, [...Array(N).keys()], { fetchImpl });
  const sent = [];
  for (const st of out.states) {
    await conns[st.k].call({ op: "setup", id: normName(id), state: st });
    sent.push({ k: st.k, bytes: JSON.stringify(st).length, tickets: Object.keys(st.c).length * L });
  }
  return { K: out.K, sent };
}
export async function recoverKey({ card, id, pw, pws, S, fetchImpl, down, practice, onStep }) {
  if (!S || S.length < card.T) throw refuse("NOT_ENOUGH_KEEPERS");
  return recoverWith({ id, pws: pws ?? [pw], S, conns: connections(card, S, { fetchImpl, down }), practice, onStep });
}
export async function startRecovery({ card, id, S, fetchImpl, down, practice, onStep }) {
  if (!S || S.length < card.T) throw refuse("NOT_ENOUGH_KEEPERS");
  return beginRecovery({ id, S, conns: connections(card, S, { fetchImpl, down }), practice, onStep });
}
/** Asks every keeper how many attempts and tickets it has left for the name. Spends nothing. */
export async function status({ card, id, fetchImpl, down = [] }) {
  const ks = [...Array(card.N).keys()], conns = connections(card, ks, { fetchImpl, down });
  const per = await Promise.all(ks.map(async (k) => {
    try { return { k, ...(await conns[k].call({ op: "status", id: normName(id) })) }; }
    catch (e) { return { k, error: e.code || "KEEPER_DOWN" }; }
  }));
  return summarize(card, per);
}
/** Recoveries left per group of keepers: limited by tickets of the group and by each member's attempts left. */
export function summarize(card, per) {
  const groups = combinations(card.N, card.T).map((S) => {
    const key = S.join(","), rows = S.map((k) => per[k]);
    if (rows.some((r) => r.error)) return { S, left: 0, reason: "a keeper does not answer" };
    const tickets = Math.min(...rows.map((r) => r.ticketsLeft[key])), attempts = Math.min(...rows.map((r) => r.attemptsLeft));
    return { S, tickets, attempts, left: Math.min(tickets, attempts) };
  });
  const up = per.filter((r) => !r.error);
  // Each recovery spends one attempt at three keepers, so all groups together allow at most floor(sum(attempts)/T).
  const totalAttempts = up.reduce((n, r) => n + r.attemptsLeft, 0);
  return { per, groups, recoveriesLeftAtMost: Math.min(Math.floor(totalAttempts / card.T), groups.reduce((n, g) => n + g.left, 0)), keepersUp: up.length };
}
export function guessTable(card) {
  return Array.from({ length: card.T }, (_, f) => ({ f, guesses: guessesAllowed(card, f) }));
}
export { Refusal, refuse, combinations };
