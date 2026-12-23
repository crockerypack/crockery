// Refusals as proof: scripted and replayable, in the browser (practice keepers) or in Node (any keepers).
// Each case makes a fresh practice name, does the forbidden thing for real against the keepers, and records the refusal.
import { splitKey, recoverKey, startRecovery, connections } from "./client.mjs";
import { beginRecovery, H1, refuse } from "./ppss.mjs";
import { hex, rand, same } from "./bytes.mjs";

const PW = "lemon-teapot-orchard-saucer";
const fresh = (tag) => `practice-${tag}-${hex(rand(4))}`;
async function expectRefusal(fn, code) {
  try { await fn(); return { got: "no refusal", pass: false }; }
  catch (e) { return { got: e.code ?? e.message, keeper: e.keeper, pass: e.code === code, left: e.left }; }
}
/** A fetch that can record or alter request bodies, to replay or tamper with messages in transit. */
function tapFetch(base, onBody) {
  return async (url, init) => {
    const nb = await onBody(url, init.body);
    return base(url, nb === undefined ? init : { ...init, body: nb });
  };
}

export const CASES = [
  { id: "two-keepers", title: "Two keepers alone", expect: "NO_TICKETS_FOR_SET",
    say: "Asked with only keepers 1 and 2, the keepers hold no tickets for a group of two, and the client refuses to try below three.",
    async run(env) {
      const id = fresh("two"); await splitKey({ card: env.card, id, pw: PW, fetchImpl: env.fetchImpl });
      const client = await expectRefusal(() => recoverKey({ card: env.card, id, pw: PW, S: [0, 1], fetchImpl: env.fetchImpl }), "NOT_ENOUGH_KEEPERS");
      const r = await expectRefusal(() => beginRecovery({ id, S: [0, 1], conns: connections(env.card, [0, 1], { fetchImpl: env.fetchImpl }) }), "NO_TICKETS_FOR_SET");
      return { ...r, pass: r.pass && client.pass, detail: `client: ${client.got}; keepers: ${r.got}` };
    } },
  { id: "wrong-password", title: "Wrong password", expect: "CHECK_FAILED",
    say: "A wrong password gives no key, only a refusal, and costs one attempt at each of the three keepers.",
    async run(env) {
      const id = fresh("wrong"); await splitKey({ card: env.card, id, pw: PW, fetchImpl: env.fetchImpl });
      const r = await expectRefusal(() => recoverKey({ card: env.card, id, pw: "lemon-teapot-orchard-sauces", S: [0, 2, 4], fetchImpl: env.fetchImpl }), "CHECK_FAILED");
      return { ...r, detail: `attempts left: ${JSON.stringify(r.left)}` };
    } },
  { id: "over-cap", title: "Over the cap", expect: "CAP_REACHED",
    say: "With a cap of 3, the fourth try is refused by the keepers, even with the right password.",
    async run(env) {
      const card = { ...env.card, B: 3 }, id = fresh("cap"); await splitKey({ card, id, pw: PW, fetchImpl: env.fetchImpl });
      const rec = await startRecovery({ card, id, S: [1, 2, 3], fetchImpl: env.fetchImpl });
      const tries = [];
      for (const w of ["guess-one-wrong", "guess-two-wrong", "guess-three-wrong"]) tries.push((await expectRefusal(() => rec.attempt(w), "CHECK_FAILED")).got);
      const r = await expectRefusal(() => rec.attempt(PW), "CAP_REACHED");
      return { ...r, detail: `three wrong: ${tries.join(", ")}; then the right password: ${r.got}` };
    } },
  { id: "replayed-ticket", title: "Replayed ticket", expect: "TICKET_ALREADY_USED",
    say: "A ticket is handed out once. Replaying the first message, asking for a used ticket, or sending an answer request in another session are all refused.",
    async run(env) {
      const id = fresh("replay"); await splitKey({ card: env.card, id, pw: PW, fetchImpl: env.fetchImpl });
      let saved = null, digest = null;
      const rec = tapFetch(env.fetchImpl ?? globalThis.fetch, (url, body) => { if (!saved && String(url).endsWith("/open") && String(url).includes(env.card.keepers[0].url)) saved = { url, body }; });
      const ok = await recoverKey({ card: env.card, id, pw: PW, S: [0, 1, 2], fetchImpl: rec, onStep: (s) => { if (s.round === 2) digest = s; } });
      // 1. replay the recorded first message to keeper 1
      const res = await (env.fetchImpl ?? globalThis.fetch)(saved.url, { method: "POST", headers: { "content-type": "application/json" }, body: saved.body });
      const replay = (await res.json()).code;
      // 2. a new session that asks keeper 1 for the ticket that was just used
      const r = await expectRefusal(async () => {
        const conns = connections(env.card, [0], { fetchImpl: env.fetchImpl });
        await conns[0].call({ op: "round1", id, S: [0, 1, 2] }); // marks ticket 2 in this session
        await conns[0].call({ op: "index", j: ok.j }); // ask for ticket 1 again
      }, "TICKET_ALREADY_USED");
      // 3. an answer request for ticket 1 in a session that never received ticket 1's salt
      const other = await expectRefusal(async () => {
        const conns = connections(env.card, [0], { fetchImpl: env.fetchImpl });
        await conns[0].call({ op: "round1", id, S: [0, 1, 2] });
        await conns[0].call({ op: "round2", j: ok.j, d: hex(rand(32)) });
      }, "NOT_THIS_SESSION");
      return { ...r, pass: r.pass && replay === "REPLAY" && other.pass, detail: `replayed first message: ${replay}; used ticket: ${r.got}; answer in another session: ${other.got}` };
    } },
  { id: "altered-answer", title: "Altered answer from a keeper", expect: "CHECK_FAILED",
    say: "Keeper 2 lies. A changed answer gives no key (never a wrong one); changed ticket data is caught at once; a message changed in transit does not open. Without keeper 2, the right three bring the key back.",
    async run(env) {
      const id = fresh("liar"), { K } = await splitKey({ card: env.card, id, pw: PW, fetchImpl: env.fetchImpl });
      const r = await expectRefusal(() => recoverKey({ card: env.card, id, pw: PW, S: [0, 1, 3], practice: { liar: 1 }, fetchImpl: env.fetchImpl }), "CHECK_FAILED");
      const c = await expectRefusal(() => recoverKey({ card: env.card, id, pw: PW, S: [1, 2, 3], practice: { liarRound1: 1 }, fetchImpl: env.fetchImpl }), "KEEPERS_DISAGREE");
      let flipped = false;
      const tamper = tapFetch(env.fetchImpl ?? globalThis.fetch, (url, body) => {
        if (flipped || !String(url).endsWith("/next")) return undefined;
        flipped = true; const b = JSON.parse(body); b.box = (b.box[0] === "A" ? "B" : "A") + b.box.slice(1); return JSON.stringify(b);
      });
      const t = await expectRefusal(() => recoverKey({ card: env.card, id, pw: PW, S: [0, 2, 4], fetchImpl: tamper }), "TAMPERED");
      const good = await recoverKey({ card: env.card, id, pw: PW, S: [0, 3, 4], fetchImpl: env.fetchImpl });
      return { ...r, pass: r.pass && c.pass && t.pass && same(good.K, K), detail: `lying answer: ${r.got}; lying ticket data: ${c.got}; changed in transit: ${t.got}; keepers 1,4,5 without the liar: key back = ${same(good.K, K)}` };
    } },
];

export async function runRefusals(env, { only, onRow = () => {} } = {}) {
  const rows = [];
  for (const c of CASES.filter((x) => !only || only.includes(x.id))) {
    const t0 = Date.now();
    let row;
    try { row = { id: c.id, title: c.title, expect: c.expect, say: c.say, ...(await c.run(env)) }; }
    catch (e) { row = { id: c.id, title: c.title, expect: c.expect, say: c.say, got: `error: ${e.code ?? e.message}`, pass: false }; }
    row.ms = Date.now() - t0; delete row.left;
    rows.push(row); onRow(row);
  }
  return rows;
}
export { refuse, H1 };
