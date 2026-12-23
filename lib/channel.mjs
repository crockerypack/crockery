// The channel between a client and one keeper: confidential, authenticates the keeper (not the client), refuses replays.
// Not part of the note's proofs (they assume an ideal channel); this is our construction, see docs/DIFFERENCES.md.
//   1. client -> keeper  POST hello            keeper returns a fresh one-time nonce (16 bytes)
//   2. client            (ct, ss) = ML-KEM-768.Encaps(pk_keeper)   pk is pinned by its fingerprint at set-up
//                        key = KMAC256(ss, enc("channel", fp, nonce, ct)); sid = hex(SHA3-256(ct))[0..32]
//   3. client -> keeper  POST open {nonce, ct, box}   the keeper accepts each nonce once, so a replayed first request fails
//   4. both              later messages: POST next {sid, box}; every box is XChaCha20-Poly1305 under key with a
//                        direction byte and a strictly increasing sequence number in the nonce and the associated data.
// ML-KEM-768 rests on a lattice problem (Module-LWE), not on hash functions alone. TLS in front of a keeper is extra.
import { ml_kem768 } from "@noble/post-quantum/ml-kem.js";
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { kmac256 } from "@noble/hashes/sha3-addons.js";
import { sha3_256 } from "@noble/hashes/sha3.js";
import { te, td, hex, u32, concat, b64, unb64 } from "./bytes.mjs";
import { enc, PROFILE, refuse } from "./ppss.mjs";

const P_CH = te.encode(`${PROFILE} channel`);
export const fingerprint = (pk) => hex(sha3_256(concat(te.encode(`${PROFILE} keeper key`), pk))).slice(0, 32);
export const newKeeperKeys = (seed) => ml_kem768.keygen(seed);
const deriveKey = (ss, fp, nonce, ct) => kmac256(ss, enc("channel", fp, nonce, ct), { dkLen: 32, personalization: P_CH });
const sidOf = (ct) => hex(sha3_256(ct)).slice(0, 32);
const iv = (dir, seq) => concat(Uint8Array.of(dir), u32(seq), new Uint8Array(19));
const aad = (sid, dir, seq) => enc("box", sid, dir, seq);

export function seal(key, sid, dir, seq, obj) {
  return b64(xchacha20poly1305(key, iv(dir, seq), aad(sid, dir, seq)).encrypt(te.encode(JSON.stringify(obj))));
}
export function unseal(key, sid, dir, seq, box) {
  let pt;
  try { pt = xchacha20poly1305(key, iv(dir, seq), aad(sid, dir, seq)).decrypt(unb64(box)); }
  catch { throw refuse("TAMPERED"); }
  return JSON.parse(td.decode(pt));
}

/** Client side. `post(path, body)` sends JSON to one keeper and returns its JSON. Returns { sid, call(msg) }. */
export async function openChannel({ post, pk, fp }) {
  if (fingerprint(pk) !== fp) throw refuse("BAD_KEEPER_KEY");
  const { nonce } = await post("hello", {});
  const nb = unb64(nonce);
  if (nb.length !== 16) throw refuse("BAD_REQUEST", { detail: "nonce" });
  const { cipherText: ct, sharedSecret: ss } = ml_kem768.encapsulate(pk);
  const key = deriveKey(ss, fp, nb, ct), sid = sidOf(ct);
  let seq = 0, opened = false;
  async function call(msg) {
    const n = seq++;
    const body = opened ? { sid, box: seal(key, sid, 0, n, msg) } : { nonce, ct: b64(ct), box: seal(key, sid, 0, n, msg) };
    const res = await post(opened ? "next" : "open", body);
    opened = true;
    if (res.error) throw refuse(res.code || "BAD_REQUEST", { detail: res.error });
    const out = unseal(key, sid, 1, n, res.box); // only the holder of the keeper's secret key can make this box
    if (out.refused) throw refuse(out.refused, out.extra || {});
    return out.ok;
  }
  return { sid, call };
}

/** Keeper side: holds pending nonces and session keys in memory. handle(sid, msg) is the protocol (KeeperCore.handle). */
export function channelServer({ keys, handle, now = () => Date.now() }) {
  const fp = fingerprint(keys.publicKey), nonces = new Map(), sessions = new Map();
  const NONCE_MS = 2 * 60_000, SESSION_MS = 10 * 60_000;
  function sweep() {
    const t = now();
    for (const [k, v] of nonces) if (t - v > NONCE_MS) nonces.delete(k);
    for (const [k, v] of sessions) if (t - v.seen > SESSION_MS) sessions.delete(k);
  }
  function reply(ses, sid, n, fn) {
    let out;
    try { out = { ok: fn() }; }
    catch (e) { if (e.name !== "Refusal") throw e; const { code, message, name, stack, ...extra } = e; out = { refused: e.code, extra }; }
    return { box: seal(ses.key, sid, 1, n, out) };
  }
  return {
    fp,
    info: () => ({ profile: PROFILE, pk: b64(keys.publicKey), fp }),
    hello() {
      if (nonces.size > 50_000) sweep();
      if (nonces.size > 50_000) throw refuse("SLOW_DOWN");
      const nonce = b64(globalThis.crypto.getRandomValues(new Uint8Array(16)));
      nonces.set(nonce, now());
      return { nonce };
    },
    open({ nonce, ct, box }) {
      if (typeof nonce !== "string" || typeof ct !== "string" || typeof box !== "string") throw refuse("BAD_REQUEST");
      const at = nonces.get(nonce);
      if (at === undefined || now() - at > NONCE_MS) throw refuse("REPLAY", { detail: "unknown or used nonce" });
      nonces.delete(nonce); // one use
      const ctb = unb64(ct);
      if (ctb.length !== 1088) throw refuse("BAD_REQUEST", { detail: "ciphertext length" });
      const ss = ml_kem768.decapsulate(ctb, keys.secretKey), sid = sidOf(ctb);
      if (sessions.has(sid)) throw refuse("REPLAY");
      const ses = { key: deriveKey(ss, fp, unb64(nonce), ctb), next: 0, seen: now() };
      const msg = unseal(ses.key, sid, 0, 0, box); // ML-KEM decapsulation never fails; a wrong key shows up here
      sessions.set(sid, ses); ses.next = 1;
      if (sessions.size > 20_000) sweep();
      return { sid, ...reply(ses, sid, 0, () => handle(sid, msg)) };
    },
    next({ sid, box }) {
      const ses = typeof sid === "string" && sessions.get(sid);
      if (!ses || now() - ses.seen > SESSION_MS) throw refuse("NOT_THIS_SESSION", { detail: "no such session (expired, or the keeper restarted)" });
      if (typeof box !== "string") throw refuse("BAD_REQUEST");
      const n = ses.next, msg = unseal(ses.key, sid, 0, n, box);
      ses.next = n + 1; ses.seen = now();
      return reply(ses, sid, n, () => handle(sid, msg));
    },
  };
}
