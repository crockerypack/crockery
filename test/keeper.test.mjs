// Real keepers over HTTP with the sealed channel: groups, refusals, restarts, concurrency, storage.
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import path from "node:path";
import { keepers } from "./helpers.mjs";
import { splitKey, recoverKey, startRecovery, status, connections } from "../lib/client.mjs";
import { combinations } from "../lib/ppss.mjs";
import { runRefusals, CASES } from "../lib/refusals.mjs";
import { same, hex } from "../lib/bytes.mjs";
const PW = "lemon-teapot-orchard-saucer";

test("over HTTP: every 3-of-5 group recovers; status counts what was spent", async () => {
  const k = await keepers(5);
  try {
    const { K } = await splitKey({ card: k.card, id: "ana", pw: PW });
    for (const S of combinations(5, 3)) assert.ok(same((await recoverKey({ card: k.card, id: "ana", pw: PW, S })).K, K), S.join(","));
    const st = await status({ card: k.card, id: "ana" });
    assert.deepEqual(st.per.map((p) => p.attemptsLeft), [4, 4, 4, 4, 4]); // each keeper is in 6 of the 10 groups, cap 10
    assert.ok(st.groups.every((g) => g.tickets === 7));
    assert.equal(st.recoveriesLeftAtMost, 6); // floor(5 * 4 / 3)
  } finally { await k.close(); }
});

test("all scripted refusals pass against real keepers", async () => {
  const k = await keepers(5, { practice: true });
  try {
    const rows = await runRefusals({ card: k.card });
    assert.equal(rows.length, CASES.length);
    for (const r of rows) assert.ok(r.pass, `${r.id}: got ${r.got} ${r.detail ?? ""}`);
  } finally { await k.close(); }
});

test("practice-only lies are ignored by a normal keeper", async () => {
  const k = await keepers(5);
  try {
    const { K } = await splitKey({ card: k.card, id: "fay", pw: PW });
    const r = await recoverKey({ card: k.card, id: "fay", pw: PW, S: [0, 1, 3], practice: { liar: 1, liarRound1: 0 } });
    assert.ok(same(r.K, K));
  } finally { await k.close(); }
});

test("restart in the middle of a recovery: the session is gone, the ticket stays used, the next recovery works", async () => {
  const k = await keepers(5);
  try {
    const { K } = await splitKey({ card: k.card, id: "gus", pw: PW });
    const rec = await startRecovery({ card: k.card, id: "gus", S: [0, 1, 2] }); // round 1 done: ticket 1 marked at 0, 1, 2
    assert.equal(rec.j, 1);
    await k.restart(0);
    await assert.rejects(rec.attempt(PW), (e) => e.code === "NOT_THIS_SESSION" && e.keeper === 0);
    const st = await status({ card: k.card, id: "gus" });
    assert.equal(st.per[0].ticketsLeft["0,1,2"], 7); // the mark survived the restart and was not rolled back
    const again = await recoverKey({ card: k.card, id: "gus", pw: PW, S: [0, 1, 2] });
    assert.equal(again.j, 2); assert.ok(same(again.K, K));
    // the interrupted attempt went to all three at once: keepers 2 and 3 answered (and counted it), keeper 1 refused
    assert.deepEqual(again.left, { 0: 9, 1: 8, 2: 8 });
  } finally { await k.close(); }
});

test("restart after a crash mid-write: leftover temp files are removed, records are whole", async () => {
  const k = await keepers(5);
  try {
    await splitKey({ card: k.card, id: "hal", pw: PW });
    const names = path.join(k.dir, "k3", "names"), rec = fs.readdirSync(names).find((f) => f.endsWith(".json"));
    fs.writeFileSync(path.join(names, rec + ".999.dead.tmp"), "{half a rec");
    await k.restart(3);
    assert.ok(!fs.readdirSync(names).some((f) => f.endsWith(".tmp")));
    assert.ok((await recoverKey({ card: k.card, id: "hal", pw: PW, S: [1, 3, 4] })).K);
  } finally { await k.close(); }
});

test("two recoveries at once on the same group both succeed on different tickets", async () => {
  const k = await keepers(5, { card: { L: 12, B: 20 } });
  try {
    const { K } = await splitKey({ card: k.card, id: "ivy", pw: PW });
    for (let round = 0; round < 3; round++) {
      const res = await Promise.allSettled([0, 1].map(() => recoverKey({ card: k.card, id: "ivy", pw: PW, S: [0, 2, 4] })));
      const ok = res.filter((r) => r.status === "fulfilled").map((r) => r.value);
      for (const r of ok) assert.ok(same(r.K, K));
      for (const r of res.filter((x) => x.status === "rejected")) assert.ok(["TICKET_ALREADY_USED", "KEEPERS_DISAGREE"].includes(r.reason.code), r.reason.code);
      assert.equal(ok.length, 2, "both simultaneous recoveries succeed");
      assert.notEqual(ok[0].j, ok[1].j);
    }
    // also two different groups at once
    const both = await Promise.all([recoverKey({ card: k.card, id: "ivy", pw: PW, S: [0, 1, 2] }), recoverKey({ card: k.card, id: "ivy", pw: PW, S: [1, 3, 4] })]);
    assert.ok(both.every((r) => same(r.K, K)));
  } finally { await k.close(); }
});

test("disagreement about the next ticket over HTTP: a stray first request costs one extra round", async () => {
  const k = await keepers(5);
  try {
    const { K } = await splitKey({ card: k.card, id: "jo", pw: PW });
    await connections(k.card, [1])[1].call({ op: "round1", id: "jo", S: [1, 2, 3] }); // keeper 2 alone marks ticket 1
    const r = await recoverKey({ card: k.card, id: "jo", pw: PW, S: [1, 2, 3] });
    assert.equal(r.rounds, 3); assert.equal(r.j, 2); assert.ok(same(r.K, K));
    const r2 = await recoverKey({ card: k.card, id: "jo", pw: PW, S: [1, 2, 3] });
    assert.equal(r2.rounds, 2); assert.equal(r2.j, 3);
  } finally { await k.close(); }
});

test("a set-up is refused for a name that exists, and a changed keeper key is refused", async () => {
  const k = await keepers(5);
  try {
    await splitKey({ card: k.card, id: "kim", pw: PW });
    await assert.rejects(splitKey({ card: k.card, id: "kim", pw: "another-long-passphrase-here" }), { code: "NAME_TAKEN" });
    const bad = structuredClone(k.card); bad.keepers[2].pk = k.card.keepers[3].pk;
    await assert.rejects(recoverKey({ card: bad, id: "kim", pw: PW, S: [0, 2, 4] }), { code: "BAD_KEEPER_KEY" });
  } finally { await k.close(); }
});

test("keeper disk holds no name, password or key in the clear", async () => {
  const k = await keepers(5);
  try {
    const { K } = await splitKey({ card: k.card, id: "unique-name-lou", pw: PW });
    await recoverKey({ card: k.card, id: "unique-name-lou", pw: PW, S: [0, 1, 2] });
    let all = "";
    for (let i = 0; i < 5; i++) for (const f of fs.readdirSync(path.join(k.dir, `k${i}`, "names"))) all += fs.readFileSync(path.join(k.dir, `k${i}`, "names", f), "utf8");
    assert.ok(all.length > 1000);
    for (const secret of ["unique-name-lou", PW, hex(K)]) assert.ok(!all.includes(secret), "found on disk");
  } finally { await k.close(); }
});
