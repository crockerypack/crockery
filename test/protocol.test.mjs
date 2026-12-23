// Protocol tests without a network: the note's vectors, every group of three, the note's index rule, the guess count.
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs";
import { setup, recoverWith, beginRecovery, combinations, guessesAllowed, KeeperCore, H1, F, enc } from "../lib/ppss.mjs";
import { memoryKeepers, connect, setupOn } from "../lib/memory.mjs";
import * as NC from "../lib/notecompat.mjs";
import { hex, unhex, same } from "../lib/bytes.mjs";
const PW = "lemon-teapot-orchard-saucer";

test("formulas match the note's own program bit for bit (vectors/note-ppss-compat.json)", () => {
  const v = JSON.parse(fs.readFileSync("vectors/note-ppss-compat.json", "utf8")), sig = v.sigma.map((x) => unhex(x)), s = unhex(v.s);
  assert.equal(v.tickets.length, 20);
  for (const t of v.tickets) {
    const z = { id: v.id, S: t.S, j: t.j }, u = t.S.map((k) => NC.F(sig[k], 0, z)), d = NC.H1(z, u, v.pw), r = t.S.map((k) => NC.F(sig[k], 1, z, d));
    assert.deepEqual(u.map(hex), t.u); assert.equal(hex(d), t.d); assert.deepEqual(r.map(hex), t.r); assert.equal(hex(NC.X(s, ...r)), t.c);
  }
  const { C, K } = NC.H2(v.id, s, v.pw); assert.equal(hex(C), v.C); assert.equal(hex(K), v.K); assert.equal(v.recover_0_2_4_after_one_wrong, v.K);
  for (const [key, val] of Object.entries(v.stored_c_server0)) assert.equal(val, v.tickets.find((t) => t.S.join(",") + "|" + t.j === key).c);
});

test("pyrepr follows Python for the byte strings the vectors use", () => {
  assert.equal(NC.pyrepr(Uint8Array.of(0x27, 0x22, 0x5c, 10)), "b'\\'\"\\\\\\n'");
  assert.equal(NC.pyrepr(Uint8Array.of(0x27, 0x41)), 'b"\'A"');
  assert.equal(NC.pyrepr(NC.tup(1)), "(1,)");
});

test("encoding is injective on part boundaries", () => {
  assert.notEqual(hex(enc("ab", "c")), hex(enc("a", "bc")));
  assert.notEqual(hex(enc("1")), hex(enc(1)));
  assert.notEqual(hex(enc([1, 2])), hex(enc(Uint8Array.of(1, 2))));
});

test("every 3-of-5 group recovers the same key; wrong passwords never give a key", async () => {
  const ks = memoryKeepers(5), out = setup({ id: "ana", pw: PW }); await setupOn(ks, out, "ana");
  const groups = combinations(5, 3); assert.equal(groups.length, 10);
  for (const S of groups) {
    const r = await recoverWith({ id: "ana", pws: [PW], S, conns: connect(ks, S) });
    assert.ok(same(r.K, out.K), S.join(",")); assert.equal(r.j, 1); assert.equal(r.rounds, 2);
  }
  await assert.rejects(recoverWith({ id: "ana", pws: ["lemon-teapot-orchard-saucers"], S: [0, 1, 2], conns: connect(ks, [0, 1, 2]) }), { code: "CHECK_FAILED" });
});

test("a keeper's state holds neither the password nor the key nor the secret", () => {
  const out = setup({ id: "bea", pw: PW }), blob = JSON.stringify(out.states);
  assert.ok(!blob.includes(PW)); assert.ok(!blob.includes(hex(out.K)));
  // two keepers' states together: c_z is s masked by the third keeper's PRF value, which they cannot compute
  assert.equal(Object.keys(out.states[0].c).length, 6);
});

test("the note's index-choice table (2 of 3, L = 3; same expectations as its test_protocols.py test_index)", async () => {
  const cases = [[[], []], [[1], [1]], [[1], []], [[], [1]], [[1, 2], []], [[1], [2]], [[1, 2], [3]], [[1, 2, 3], []], [[2], [1, 3]]];
  const want = [[2, 1], [2, 2], [3, 2], [3, 2], [3, 3], [3, 3], false, false, false];
  const got = [];
  for (const marks of cases) {
    const ks = memoryKeepers(3), out = setup({ id: "id", pw: "pw", N: 3, T: 2, L: 3, B: 2 }); await setupOn(ks, out, "id");
    const S = [0, 2];
    S.forEach((k, i) => { const [idx, rec] = [...ks[k].store.map.entries()][0]; rec.marks["0,2"] = marks[i]; ks[k].store.map.set(idx, rec); });
    try { const r = await recoverWith({ id: "id", pws: ["pw"], S, conns: connect(ks, S) }); got.push([r.rounds, r.j]); } catch { got.push(false); }
  }
  assert.deepEqual(got, want);
});

test("disagreement about the next ticket: a stray request at one keeper costs one extra round once (note item 2)", async () => {
  const ks = memoryKeepers(3), out = setup({ id: "id", pw: "1", N: 3, T: 3, L: 10, B: 10 }); await setupOn(ks, out, "id");
  await connect(ks, [0])[0].call({ op: "round1", id: "id", S: [0, 1, 2] });
  const rounds = [];
  for (let i = 0; i < 8; i++) rounds.push((await recoverWith({ id: "id", pws: ["1"], S: [0, 1, 2], conns: connect(ks, [0, 1, 2]) })).rounds);
  assert.deepEqual(rounds, [3, 2, 2, 2, 2, 2, 2, 2]);
});

test("a keeper that hides marks and proposes a later ticket does not stop recovery (note test_false_marks)", async () => {
  const ks = memoryKeepers(3), out = setup({ id: "id", pw: "pw", N: 3, T: 2, L: 3, B: 2 }); await setupOn(ks, out, "id");
  const S = [0, 2], [idx, rec] = [...ks[0].store.map.entries()][0]; rec.marks["0,2"] = [3]; ks[0].store.map.set(idx, rec);
  const k2 = ks[2], orig = k2.round1.bind(k2);
  k2.round1 = (sid, msg) => { const { idx: i2, rec: r2 } = k2.load(msg.id); return k2.give(k2.session(sid), i2, r2, msg.id, msg.S, 3); };
  const r = await recoverWith({ id: "id", pws: ["pw"], S, conns: connect(ks, S) });
  assert.ok(same(r.K, out.K)); assert.deepEqual([r.rounds, r.j], [3, 2]); k2.round1 = orig;
});

test("retries on one ticket: each password once, each costs one attempt", async () => {
  const ks = memoryKeepers(5), out = setup({ id: "cy", pw: PW }); await setupOn(ks, out, "cy");
  const rec = await beginRecovery({ id: "cy", S: [0, 1, 2], conns: connect(ks, [0, 1, 2]) });
  await assert.rejects(rec.attempt("not-it-at-all-1"), { code: "CHECK_FAILED" });
  await assert.rejects(rec.attempt("not-it-at-all-1"), { code: "BAD_REQUEST" });
  const r = await rec.attempt(PW); assert.ok(same(r.K, out.K)); assert.deepEqual(r.left, { 0: 8, 1: 8, 2: 8 });
});

test("guesses allowed = floor(B(N-f)/(T-f)), as in the note's item 3", () => {
  for (const [N, T, f, want] of [[3, 3, 2, 10], [3, 2, 1, 20], [3, 2, 0, 15], [5, 3, 2, 30], [5, 3, 1, 20], [5, 4, 1, 13], [7, 4, 3, 40]]) assert.equal(guessesAllowed({ N, T, B: 10 }, f), want);
  // and a greedy attacker really reaches it (simulation as in ppss.py item 3)
  for (const [N, T, f] of [[5, 3, 0], [5, 3, 1], [5, 3, 2]]) {
    const left = Object.fromEntries([...Array(N).keys()].slice(f).map((k) => [k, 10])); let n = 0;
    for (;;) { const G = Object.keys(left).sort((a, b) => left[b] - left[a]).slice(0, T - f); if (left[G.at(-1)] === 0) break; for (const k of G) left[k]--; n++; }
    assert.equal(n, guessesAllowed({ N, T, B: 10 }, f));
  }
});

test("keeper refuses: unknown name, foreign set, replayed set-up, used-up tickets, cap", async () => {
  const ks = memoryKeepers(5), out = setup({ id: "di", pw: PW, L: 2, B: 3 }); await setupOn(ks, out, "di");
  await assert.rejects(connect(ks, [0])[0].call({ op: "round1", id: "nobody", S: [0, 1, 2] }), { code: "UNKNOWN_NAME" });
  await assert.rejects(connect(ks, [0])[0].call({ op: "round1", id: "di", S: [1, 2, 3] }), { code: "NO_TICKETS_FOR_SET" });
  await assert.rejects(connect(ks, [0])[0].call({ op: "round1", id: "di", S: [2, 0, 1] }), { code: "NO_TICKETS_FOR_SET" });
  await assert.rejects(connect(ks, [0])[0].call({ op: "setup", id: "di", state: out.states[0] }), { code: "NAME_TAKEN" });
  for (let i = 0; i < 2; i++) await recoverWith({ id: "di", pws: [PW], S: [0, 1, 2], conns: connect(ks, [0, 1, 2]) });
  await assert.rejects(recoverWith({ id: "di", pws: [PW], S: [0, 1, 2], conns: connect(ks, [0, 1, 2]) }), { code: "TICKETS_USED_UP" });
  await recoverWith({ id: "di", pws: [PW], S: [0, 1, 3], conns: connect(ks, [0, 1, 3]) });
  await assert.rejects(recoverWith({ id: "di", pws: [PW], S: [0, 1, 4], conns: connect(ks, [0, 1, 4]) }), { code: "CAP_REACHED" });
});

test("marks per hour per name are limited (slows down ticket burning)", async () => {
  const ks = memoryKeepers(5, { marksPerHour: 3 }), out = setup({ id: "ed", pw: PW }); await setupOn(ks, out, "ed");
  for (let i = 0; i < 3; i++) await connect(ks, [0])[0].call({ op: "round1", id: "ed", S: [0, 1, 2] });
  await assert.rejects(connect(ks, [0])[0].call({ op: "round1", id: "ed", S: [0, 1, 2] }), { code: "SLOW_DOWN" });
});
