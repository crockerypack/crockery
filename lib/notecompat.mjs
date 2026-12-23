// The note's own primitives, byte for byte, for cross-checking only (never used for real keys):
// H(*a, n=16) = SHAKE128(repr(a)) as in crypto-notes notes/000009-hash-based-ppss/code/ppss.py, with Python's repr().
// test/protocol.test.mjs recomputes every ticket of vectors/note-ppss-compat.json (made by the note's program) with these.
import { shake128 } from "@noble/hashes/sha3.js";
import { te, xor } from "./bytes.mjs";
export class PyTuple { constructor(items) { this.items = items; } }
export const tup = (...x) => new PyTuple(x);
function reprBytes(b) {
  const hasS = b.includes(0x27), hasD = b.includes(0x22), q = hasS && !hasD ? '"' : "'";
  let s = "b" + q;
  for (const x of b) {
    if (x === 0x5c) s += "\\\\";
    else if (x === q.charCodeAt(0)) s += "\\" + q;
    else if (x === 9) s += "\\t"; else if (x === 10) s += "\\n"; else if (x === 13) s += "\\r";
    else if (x < 32 || x >= 127) s += "\\x" + x.toString(16).padStart(2, "0");
    else s += String.fromCharCode(x);
  }
  return s + q;
}
export function pyrepr(v) {
  if (v instanceof Uint8Array) return reprBytes(v);
  if (typeof v === "string") { if (!/^[\x20-\x7e]*$/.test(v) || /['\\]/.test(v)) throw new Error("pyrepr: only plain ASCII strings"); return `'${v}'`; }
  if (Number.isInteger(v)) return String(v);
  if (v instanceof PyTuple) return v.items.length === 1 ? `(${pyrepr(v.items[0])},)` : `(${v.items.map(pyrepr).join(", ")})`;
  throw new Error("pyrepr: unsupported");
}
export const H = (a, n = 16) => shake128(te.encode(pyrepr(new PyTuple(a))), { dkLen: n });
const zt = (z) => tup(z.id, tup(...z.S), z.j);
export const F = (key, tag, z, d) => H(d === undefined ? ["prf", key, tag, zt(z)] : ["prf", key, tag, zt(z), d]);
export const H1 = (z, us, pw) => H(["h1", zt(z), tup(...us), pw]);
export const H2 = (id, s, pw) => { const x = H(["h2", id, s, pw], 32); return { C: x.slice(0, 16), K: x.slice(16) }; };
export const X = xor;
