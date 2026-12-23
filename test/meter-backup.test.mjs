import test from "node:test"; import assert from "node:assert/strict";
import { check, chanceText } from "../lib/meter.mjs";
import { lockBackup, openBackup, keyFingerprint } from "../lib/backup.mjs";
import { rand } from "../lib/bytes.mjs";

test("meter refuses common passwords, the name, birthdays, patterns and short ones", () => {
  for (const pw of ["password", "Password1!", "iloveyou12", "qwertyuiop", "aaaaaaaaaaaa", "1234567890"]) assert.equal(check(pw, "ana").ok, false, pw);
  for (const pw of ["ana-is-my-name-ok", "Ana.Lemon.Orchard.Pie"]) assert.match(check(pw, "ana").problems.join(" "), /contains the name/, pw);
  for (const pw of ["teapot lemon 1987", "orchard-12/05/88-pie", "saucer 0512 lemon pie", "lemonpie 5may tart", "tart june 12 orchard", "pie 19901231 lemon"]) assert.match(check(pw, "x").problems.join(" "), /date/, pw);
  assert.equal(check("short", "x").ok, false);
});
test("meter accepts long unrelated words and random strings", () => {
  for (const pw of ["saucer lemon orchard pistachio", "x7#Lq2!vPz9m", "kettle-ribbon-quarry-velvet"]) assert.equal(check(pw, "ana").ok, true, pw);
});
test("chance text", () => {
  assert.equal(chanceText(30, 44), "about 1 in 586 billion");
  assert.equal(chanceText(30, 4), "likely");
});
test("backup file: opens with the right key only, and detects changes", () => {
  const K = rand(32), other = rand(32), f = lockBackup(K, "practice wallet secret: abc", "wallet.txt");
  assert.equal(openBackup(K, f), "practice wallet secret: abc");
  assert.throws(() => openBackup(other, f), /does not open/);
  const g = { ...f, box: (f.box[0] === "A" ? "B" : "A") + f.box.slice(1) };
  assert.throws(() => openBackup(K, g), /changed/);
  assert.throws(() => openBackup(K, { ...f, note: "x" }), /changed/);
  assert.equal(keyFingerprint(K).length, 16);
  assert.ok(!JSON.stringify(f).includes("practice wallet"));
});
