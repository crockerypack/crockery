// The hero demo's engine, loaded on the first tap. It runs the real protocol with five in-memory keepers in this tab:
// a fresh practice key, a random practice password, five pieces. Calling three dogs runs a real recovery; two dogs get a
// real refusal from the keepers. The "practice address" is derived from the recovered practice key and holds nothing.
import { setup } from "../../lib/ppss.mjs";
import { memoryKeepers, connect, setupOn } from "../../lib/memory.mjs";
import { beginRecovery } from "../../lib/ppss.mjs";
import { hex, rand } from "../../lib/bytes.mjs";
import { secp256k1 } from "@noble/curves/secp256k1.js";
import { keccak_256, sha3_256 } from "@noble/hashes/sha3.js";

const ID = "practice-dog";
let keepers, pw, address, pieceIds;

/** EIP-55 style address from a 32-byte key (practice only). */
function addressOf(K) {
  const pub = secp256k1.getPublicKey(K, false).slice(1);
  const a = hex(keccak_256(pub).slice(-20)), h = hex(keccak_256(new TextEncoder().encode(a)));
  return "0x" + [...a].map((c, i) => (parseInt(h[i], 16) >= 8 ? c.toUpperCase() : c)).join("");
}

export async function prepare() {
  keepers = memoryKeepers(5);
  pw = hex(rand(12));
  const out = setup({ id: ID, pw, N: 5, T: 3, L: 8, B: 10 });
  await setupOn(keepers, out, ID);
  address = addressOf(out.K);
  // public ids of the five pieces: a hash of what each keeper was handed (never the piece itself)
  pieceIds = out.states.map((st) => hex(sha3_256(new TextEncoder().encode(JSON.stringify(st.c)))).slice(0, 12));
  return { pieceIds, expected: address };
}

/** S: chosen dog indexes (0..4). wrong: try a wrong password. Returns { ok, address?, code, left? }. */
export async function fetchBack(S, { wrong = false } = {}) {
  try {
    const r = await beginRecovery({ id: ID, S: [...S].sort(), conns: connect(keepers, [...S].sort()) });
    const got = await r.attempt(wrong ? pw + "x" : pw);
    const a = addressOf(got.K);
    return { ok: a === address, address: a, j: got.j, left: got.left };
  } catch (e) {
    return { ok: false, code: e.code || "ERROR", left: e.left };
  }
}
