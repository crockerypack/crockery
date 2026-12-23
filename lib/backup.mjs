// Encrypted backup file opened by the recovered key K. Format crockery-backup-1 (JSON):
//   { v, note, salt, nonce, kcheck, box }  key = KMAC256(K, enc("backup", salt)); box = XChaCha20-Poly1305(key, nonce, data)
// kcheck lets the opener say "wrong key" before trying; the AEAD tag protects the content either way.
// Rests on symmetric primitives only (KMAC256 and XChaCha20-Poly1305), not on any public-key problem.
import { kmac256 } from "@noble/hashes/sha3-addons.js";
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { te, td, rand, hex, unhex, b64, unb64, same } from "./bytes.mjs";
import { enc, PROFILE } from "./ppss.mjs";
const P = te.encode(`${PROFILE} backup`);
const subkey = (K, salt, what) => kmac256(K, enc(what, salt), { dkLen: 32, personalization: P });
export const keyFingerprint = (K) => hex(kmac256(K, enc("fingerprint"), { dkLen: 8, personalization: P }));
export function lockBackup(K, data, note = "") {
  const salt = rand(16), nonce = rand(24), bytes = typeof data === "string" ? te.encode(data) : data;
  const box = xchacha20poly1305(subkey(K, salt, "backup"), nonce, te.encode(`crockery-backup-1|${note}`)).encrypt(bytes);
  return { v: "crockery-backup-1", note, salt: hex(salt), nonce: hex(nonce), kcheck: hex(subkey(K, salt, "check").slice(0, 8)), box: b64(box) };
}
export function openBackup(K, file, { asText = true } = {}) {
  if (!file || file.v !== "crockery-backup-1") throw new Error("This is not a Crockery backup file.");
  const salt = unhex(file.salt, 16);
  if (!same(subkey(K, salt, "check").slice(0, 8), unhex(file.kcheck, 8))) throw new Error("This key does not open this backup file.");
  let out;
  try { out = xchacha20poly1305(subkey(K, salt, "backup"), unhex(file.nonce, 24), te.encode(`crockery-backup-1|${file.note ?? ""}`)).decrypt(unb64(file.box)); }
  catch { throw new Error("The backup file was changed after it was locked."); }
  return asText ? td.decode(out) : out;
}
