// Crockery protocol core: the two-round, ticket-based password-protected secret sharing (PPSS) protocol of
// crypto-notes note 000009 ("Password-protected secret sharing from a hash function", section "Two rounds for f0 = T - 1"),
// reimplemented in JavaScript. Source: https://github.com/anthropics/crypto-notes/tree/main/notes/000009-hash-based-ppss
// The note is MIT or CC0; its MIT notice is kept in NOTICE.md. The note is rough, unreviewed research; this
// implementation is not proven and not audited. Every difference from the note is listed in docs/DIFFERENCES.md.
//
// Notation follows the note: name = id, S = a set of T keeper indices (0-based, ascending), j = ticket index 1..L,
// z = (id, S, j), sigma_k = keeper k's PRF key, s = the secret, (C, K) = H2(id, s, pw),
//   u_k = F(sigma_k; 0, z),  d_z = H1(z, (u_k)_{k in S}, pw),  c_z = s xor XOR_{k in S} F(sigma_k; 1, z, d_z).
import { cshake256, kmac256 } from "@noble/hashes/sha3-addons.js";
import { te, rand, hex, unhex, u32, concat, xor, same } from "./bytes.mjs";

export const PROFILE = "crockery-v1";
export const LAMBDA = 32; // bytes for s, sigma, u, c, C, K, d, r (the note's programs use 16; see docs/DIFFERENCES.md)
export const DEFAULTS = Object.freeze({ N: 5, T: 3, L: 8, B: 10 });
export const MAX_EXTRA_ROUNDS = 3;
export const LIMITS = Object.freeze({ N: 9, L: 32, B: 100, NAME: 64, PASSWORD: 256 });

/** A refusal: a keeper or the client says no, on purpose, with a stable code. */
export class Refusal extends Error {
  constructor(code, message, extra = {}) { super(message); this.name = "Refusal"; this.code = code; Object.assign(this, extra); }
}
export const REFUSALS = Object.freeze({
  NOT_ENOUGH_KEEPERS: "Fewer than three keepers can be reached, so nothing can be recovered.",
  NO_TICKETS_FOR_SET: "This keeper holds no tickets for that group of keepers.",
  UNKNOWN_NAME: "This keeper holds nothing under that name.",
  NAME_TAKEN: "This keeper already holds a set-up for that name. A set-up happens once per name.",
  TICKETS_USED_UP: "Every ticket for this group of keepers has been used.",
  TICKET_ALREADY_USED: "That ticket was already handed out once. A ticket is never handed out twice.",
  NOT_THIS_SESSION: "This keeper answers a ticket only in the session in which it handed it out.",
  CAP_REACHED: "This keeper has answered the most attempts it ever will for this name.",
  SLOW_DOWN: "Too many new tickets for this name in the last hour. Try again later.",
  KEEPERS_DISAGREE: "The keepers sent different ticket data, so at least one of them is not honest. Nothing was recovered.",
  CHECK_FAILED: "The check value does not match: either the password is wrong or a keeper altered its answer. No key was produced.",
  REPLAY: "This message was already used once. Replayed messages are refused.",
  TAMPERED: "This message did not open: it was replayed, reordered or changed on the way, so it was refused.",
  BAD_KEEPER_KEY: "This keeper's public key is not the one recorded at set-up.",
  BAD_REQUEST: "The request is not well formed.",
  KEEPER_DOWN: "This keeper did not answer.",
});
export const refuse = (code, extra) => new Refusal(code, REFUSALS[code] ?? code, extra);

// ---------- encoding and primitives ----------
// enc(): an injective encoding: every part is a type byte, a 4-byte length and the bytes. Domains are separated by a
// label in the first part and by the cSHAKE/KMAC personalization string.
const PERS = (f) => te.encode(`${PROFILE} ${f}`);
const P_F = PERS("F"), P_H1 = PERS("H1"), P_H2 = PERS("H2"), P_NAME = PERS("name-index");
export function enc(...parts) {
  const out = [];
  for (const p of parts) {
    let t, b;
    if (p instanceof Uint8Array) { t = 0; b = p; }
    else if (typeof p === "string") { t = 1; b = te.encode(p); }
    else if (Number.isInteger(p)) { t = 2; b = u32(p); }
    else if (Array.isArray(p) && p.every((x) => Number.isInteger(x) && x >= 0 && x < 256)) { t = 3; b = Uint8Array.from(p); }
    else throw new TypeError("enc: unsupported part");
    out.push(Uint8Array.of(t), u32(b.length), b);
  }
  return concat(...out);
}
export const normName = (s) => String(s).normalize("NFC");
export const normPassword = (s) => String(s).normalize("NFC");
const zParts = (z) => [normName(z.id), z.S, z.j];

/** F(sigma; tag, z [, d]) — the PRF, here KMAC256 keyed with sigma. */
export function F(sigma, tag, z, d) {
  const msg = d === undefined ? enc("F", tag, ...zParts(z)) : enc("F", tag, ...zParts(z), d);
  return kmac256(sigma, msg, { dkLen: LAMBDA, personalization: P_F });
}
/** H1(z, (u_k), pw) — the digest the client sends in round 2. */
export function H1(z, us, pw) {
  return cshake256(enc("H1", ...zParts(z), us.length, ...us, normPassword(pw)), { dkLen: LAMBDA, personalization: P_H1 });
}
/** H2(id, s, pw) -> (C, K): a check value and the key. */
export function H2(id, s, pw) {
  const x = cshake256(enc("H2", normName(id), s, normPassword(pw)), { dkLen: 2 * LAMBDA, personalization: P_H2 });
  return { C: x.slice(0, LAMBDA), K: x.slice(LAMBDA) };
}
/** Keepers file records under a keyed hash of the name, so a copy of the disk does not list names in the clear. */
export const nameIndex = (indexKey, id) => hex(kmac256(indexKey, enc("name", normName(id)), { dkLen: 16, personalization: P_NAME }));

// ---------- sets ----------
export function combinations(N, T) {
  const out = [], cur = [];
  (function go(start) {
    if (cur.length === T) return void out.push(cur.slice());
    for (let i = start; i < N; i++) { cur.push(i); go(i + 1); cur.pop(); }
  })(0);
  return out;
}
export const setKey = (S) => S.join(",");
export function isSet(S, N, T) {
  return Array.isArray(S) && S.length === T && S.every((x, i) => Number.isInteger(x) && x >= 0 && x < N && (i === 0 || x > S[i - 1]));
}
/** Passwords an attacker can test before every honest keeper stops: floor(B(N-f)/(T-f)) for f corrupt keepers. */
export function guessesAllowed({ N, T, B }, f) {
  if (!(f >= 0 && f < T)) throw new RangeError("f must be 0..T-1");
  return Math.floor((B * (N - f)) / (T - f));
}

// ---------- set-up (run once, by the owner of the name, in the owner's browser or terminal) ----------
/**
 * Draws s and one PRF key per keeper, computes (C, K) and L tickets for each set of T keepers.
 * Returns the key K and one state per keeper. The caller sends state k to keeper k over its channel and then
 * forgets everything except K (the password is never sent anywhere).
 */
export function setup({ id, pw, N = DEFAULTS.N, T = DEFAULTS.T, L = DEFAULTS.L, B = DEFAULTS.B, random = rand }) {
  id = normName(id); pw = normPassword(pw);
  checkParams({ N, T, L, B });
  if (!id || id.length > LIMITS.NAME) throw refuse("BAD_REQUEST", { detail: "name length" });
  if (!pw || pw.length > LIMITS.PASSWORD) throw refuse("BAD_REQUEST", { detail: "password length" });
  const s = random(LAMBDA), sig = Array.from({ length: N }, () => random(LAMBDA));
  const { C, K } = H2(id, s, pw);
  const states = sig.map((sigma, k) => ({ v: PROFILE, k, N, T, L, B, sigma: hex(sigma), C: hex(C), c: {} }));
  for (const S of combinations(N, T)) {
    const col = [];
    for (let j = 1; j <= L; j++) {
      const z = { id, S, j };
      const d = H1(z, S.map((k) => F(sig[k], 0, z)), pw);
      col.push(xor(s, ...S.map((k) => F(sig[k], 1, z, d))));
    }
    for (const k of S) states[k].c[setKey(S)] = col.map(hex);
  }
  return { K, C, states };
}
export function checkParams({ N, T, L, B }) {
  const ok = Number.isInteger(N) && Number.isInteger(T) && Number.isInteger(L) && Number.isInteger(B) &&
    N >= 1 && N <= LIMITS.N && T >= 1 && T <= N && L >= 1 && L <= LIMITS.L && B >= 1 && B <= LIMITS.B;
  if (!ok) throw refuse("BAD_REQUEST", { detail: "parameters" });
}

// ---------- the keeper (server k) ----------
/**
 * The keeper's protocol logic over a durable store. `store` must offer get(index) -> record | null and put(index, record),
 * where put() is durable before it returns (the HTTP keeper writes atomically and fsyncs). Marks and counts are written
 * BEFORE the value they guard is returned, and are never rolled back (note: condition A8).
 * Sessions live in memory only: after a restart, a session's ticket stays marked and is never handed out again.
 */
export class KeeperCore {
  constructor({ store, indexKey, practice = false, now = () => Date.now(), marksPerHour = 24, practiceTtlMs = 24 * 3600_000 }) {
    Object.assign(this, { store, indexKey, practice, now, marksPerHour, practiceTtlMs });
    this.sessions = new Map(); // sid -> { at: { idx, id, S } | null, held: Set<j>, tried: Set<d hex>, seen }
  }
  session(sid) {
    let s = this.sessions.get(sid);
    if (!s) {
      if (this.sessions.size > 20000) this.sweep(true);
      s = { at: null, held: new Set(), seen: this.now() };
      this.sessions.set(sid, s);
    }
    s.seen = this.now();
    return s;
  }
  sweep(force = false) {
    const t = this.now();
    for (const [k, s] of this.sessions) if (force || t - s.seen > 10 * 60_000) this.sessions.delete(k);
  }
  load(id) {
    const idx = nameIndex(this.indexKey, id), rec = this.store.get(idx);
    if (rec && this.practice && rec.expires && rec.expires < this.now()) { this.store.del?.(idx); return { idx, rec: null }; }
    return { idx, rec };
  }
  handle(sid, msg) {
    const op = msg?.op;
    if (op === "setup") return this.setup(msg);
    if (op === "round1") return this.round1(sid, msg);
    if (op === "index") return this.index(sid, msg);
    if (op === "round2") return this.round2(sid, msg);
    if (op === "status") return this.status(msg);
    throw refuse("BAD_REQUEST", { detail: "unknown op" });
  }
  setup(msg) {
    const st = msg.state;
    if (typeof msg.id !== "string" || !st || typeof st !== "object") throw refuse("BAD_REQUEST");
    const id = normName(msg.id);
    if (!id || id.length > LIMITS.NAME) throw refuse("BAD_REQUEST", { detail: "name" });
    checkParams(st);
    if (!Number.isInteger(st.k) || st.k < 0 || st.k >= st.N || st.v !== PROFILE) throw refuse("BAD_REQUEST");
    unhex(st.sigma, LAMBDA); unhex(st.C, LAMBDA);
    const want = combinations(st.N, st.T).filter((S) => S.includes(st.k)).map(setKey);
    if (!st.c || Object.keys(st.c).length !== want.length || !want.every((key) => Array.isArray(st.c[key]) && st.c[key].length === st.L && st.c[key].every((x) => unhex(x, LAMBDA)))) throw refuse("BAD_REQUEST", { detail: "tickets" });
    const { idx, rec } = this.load(id);
    if (rec) throw refuse("NAME_TAKEN"); // a replayed set-up must never overwrite a state
    const t = this.now();
    this.store.put(idx, { v: PROFILE, k: st.k, N: st.N, T: st.T, L: st.L, B: st.B, sigma: st.sigma, C: st.C, c: Object.fromEntries(want.map((key) => [key, st.c[key]])),
      marks: {}, count: 0, recentMarks: [], created: t, ...(this.practice ? { expires: t + this.practiceTtlMs } : {}) });
    return { ok: true, k: st.k };
  }
  round1(sid, msg) {
    if (typeof msg.id !== "string") throw refuse("BAD_REQUEST");
    const id = normName(msg.id), { idx, rec } = this.load(id);
    if (!rec) throw refuse("UNKNOWN_NAME");
    const S = msg.S;
    if (!isSet(S, rec.N, S?.length ?? 0) || !rec.c[setKey(S)]) throw refuse("NO_TICKETS_FOR_SET");
    const marked = new Set(rec.marks[setKey(S)] ?? []);
    let j = 0;
    for (let x = 1; x <= rec.L; x++) if (!marked.has(x)) { j = x; break; }
    if (!j) throw refuse("TICKETS_USED_UP");
    const ses = this.session(sid);
    if (ses.at) throw refuse("BAD_REQUEST", { detail: "one name and set per session" });
    const out = this.give(ses, idx, rec, id, S, j);
    if (this.practice && msg.practice?.lie === true) out.c = out.c.replace(/^./, (x) => (x === "0" ? "1" : "0")); // practice only
    return out;
  }
  index(sid, msg) {
    const ses = this.sessions.get(sid);
    if (!ses?.at) throw refuse("NOT_THIS_SESSION");
    const { idx, id, S } = ses.at, { rec } = this.load(id);
    if (!rec) throw refuse("UNKNOWN_NAME");
    return this.give(ses, idx, rec, id, S, msg.j);
  }
  give(ses, idx, rec, id, S, j) {
    const key = setKey(S), old = rec.marks[key] ?? [];
    if (!Number.isInteger(j) || j < 1 || j > rec.L) throw refuse("BAD_REQUEST", { detail: "ticket index" });
    if (old.includes(j)) throw refuse("TICKET_ALREADY_USED", { j });
    const t = this.now(), recent = (rec.recentMarks ?? []).filter((x) => t - x < 3600_000);
    if (recent.length >= this.marksPerHour) throw refuse("SLOW_DOWN");
    rec.marks[key] = [...old, j].sort((a, b) => a - b);
    rec.recentMarks = [...recent, t];
    this.store.put(idx, rec); // durable BEFORE u_k leaves this keeper
    ses.at = { idx, id, S }; ses.held.add(j);
    const z = { id, S, j }, sigma = unhex(rec.sigma, LAMBDA);
    return { j, u: hex(F(sigma, 0, z)), c: rec.c[key][j - 1], C: rec.C, old, L: rec.L };
  }
  round2(sid, msg) {
    const ses = this.sessions.get(sid);
    if (!ses?.at) throw refuse("NOT_THIS_SESSION");
    const { idx, id, S } = ses.at, { rec } = this.load(id);
    if (!rec) throw refuse("UNKNOWN_NAME");
    if (!Number.isInteger(msg.j) || typeof msg.d !== "string") throw refuse("BAD_REQUEST");
    const d = unhex(msg.d, LAMBDA);
    if (rec.count >= rec.B) throw refuse("CAP_REACHED", { left: 0 });
    if (!ses.held.has(msg.j)) throw refuse("NOT_THIS_SESSION");
    rec.count += 1;
    this.store.put(idx, rec); // the answer is counted durably BEFORE it is sent
    let r = F(unhex(rec.sigma, LAMBDA), 1, { id, S, j: msg.j }, d);
    if (this.practice && msg.practice?.lie === true) { r = r.slice(); r[0] ^= 0x5a; r[7] ^= 0xa5; } // practice only: a lying keeper
    return { r: hex(r), left: rec.B - rec.count };
  }
  status(msg) {
    if (typeof msg.id !== "string") throw refuse("BAD_REQUEST");
    const { rec } = this.load(normName(msg.id));
    if (!rec) throw refuse("UNKNOWN_NAME");
    return { k: rec.k, N: rec.N, T: rec.T, L: rec.L, B: rec.B, attemptsLeft: rec.B - rec.count,
      ticketsLeft: Object.fromEntries(Object.keys(rec.c).map((key) => [key, rec.L - (rec.marks[key]?.length ?? 0)])), expires: rec.expires ?? null };
  }
}

// ---------- the client side of one recovery ----------
/**
 * Runs a recovery with the set S over `conns`, an object k -> connection with async call(msg) that returns the keeper's
 * reply or throws a Refusal. Follows the note's figure: round 1, an optional extra round when the keepers disagree on the
 * next ticket, then round 2 for each password in `pws` (each password at most once on a ticket).
 * beginRecovery() runs round 1 and returns { j, rounds, log, attempt(pw) }; recoverWith() tries each of `pws`.
 * attempt() returns { K, j, rounds, log, left } or throws a Refusal. `practice` options are passed to keepers for the demo.
 */
export async function beginRecovery({ id, S, conns, practice = {}, onStep = () => {} }) {
  id = normName(id);
  if (!Array.isArray(S) || S.length < 1) throw refuse("NOT_ENOUGH_KEEPERS");
  const log = [], step = (o) => { log.push(o); onStep(o); };
  const ask = async (k, msg) => {
    try { return await conns[k].call(msg); }
    catch (e) { if (e instanceof Refusal) { e.keeper = k; throw e; } throw refuse("KEEPER_DOWN", { keeper: k, detail: e.message }); }
  };
  const m = Object.fromEntries(await Promise.all(S.map(async (k) => [k, await ask(k, { op: "round1", id, S, ...(practice.liarRound1 === k ? { practice: { lie: true } } : {}) })])));
  step({ round: 1, replies: S.map((k) => ({ k, j: m[k].j, old: m[k].old })) });
  let rounds = 2, extra = 0;
  // The keepers may propose different tickets. The note's rule picks one that no keeper had marked before and asks for
  // it once, in a further round. If two recoveries run at the same time, that ticket can be taken by the other one in
  // between; then we pick the next unseen ticket and ask again, at most MAX_EXTRA_ROUNDS times (our addition).
  const shown = new Set(S.flatMap((k) => [...m[k].old, m[k].j]));
  while (new Set(S.map((k) => m[k].j)).size > 1) {
    if (extra >= MAX_EXTRA_ROUNDS) throw refuse("KEEPERS_DISAGREE", { log, detail: "no common ticket" });
    let j;
    if (extra === 0) {
      j = Math.max(...S.map((k) => m[k].j));
      if (S.some((k) => m[k].old.includes(j))) j = 0;
    }
    if (!j) { const L = Math.max(...S.map((k) => m[k].L)); j = 0; for (let x = 1; x <= L; x++) if (!shown.has(x)) { j = x; break; } }
    if (!j) throw refuse("TICKETS_USED_UP");
    extra++; rounds++; shown.add(j);
    const asked = S.filter((k) => m[k].j !== j);
    const res = await Promise.allSettled(asked.map((k) => ask(k, { op: "index", j })));
    res.forEach((r, i) => {
      if (r.status === "fulfilled") { m[asked[i]] = r.value; r.value.old.forEach((x) => shown.add(x)); }
      else if (r.reason?.code !== "TICKET_ALREADY_USED") throw r.reason;
    });
    step({ round: 1 + extra / 10, j, replies: S.map((k) => ({ k, j: m[k].j })) });
  }
  const first = m[S[0]];
  if (!S.every((k) => m[k].j === first.j && m[k].c === first.c && m[k].C === first.C)) throw refuse("KEEPERS_DISAGREE", { log });
  const j = first.j, z = { id, S, j }, C = unhex(first.C, LAMBDA), c = unhex(first.c, LAMBDA);
  const us = S.map((k) => unhex(m[k].u, LAMBDA)), tried = new Set();
  /** One attempt on this ticket (same sessions). A password is tried at most once on a ticket. */
  async function attempt(pw, { liar = practice.liar } = {}) {
    pw = normPassword(pw);
    if (tried.has(pw)) throw refuse("BAD_REQUEST", { detail: "already tried on this ticket" });
    tried.add(pw);
    const d = H1(z, us, pw);
    const r = await Promise.all(S.map((k) => ask(k, { op: "round2", j, d: hex(d), ...(liar === k ? { practice: { lie: true } } : {}) })));
    const left = Object.fromEntries(S.map((k, i) => [k, r[i].left]));
    const out = H2(id, xor(c, ...r.map((x) => unhex(x.r, LAMBDA))), pw);
    const ok = same(out.C, C);
    step({ round: 2, j, ok, left });
    if (!ok) throw refuse("CHECK_FAILED", { log, j, left });
    return { K: out.K, j, rounds, log, left };
  }
  return { j, rounds, log, attempt };
}
export async function recoverWith(opts) {
  const r = await beginRecovery(opts);
  let last;
  for (const pw of [...new Set(opts.pws.map(normPassword))]) {
    try { return await r.attempt(pw); } catch (e) { if (e.code !== "CHECK_FAILED") throw e; last = e; }
  }
  throw last ?? refuse("CHECK_FAILED");
}
