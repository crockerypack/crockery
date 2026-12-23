// In-memory keepers and connections, for tests and for the scripted refusals that run without a network.
import { KeeperCore, refuse } from "./ppss.mjs";
import { rand, hex } from "./bytes.mjs";
export function memoryStore() {
  const m = new Map();
  return { get: (k) => (m.has(k) ? structuredClone(m.get(k)) : null), put: (k, v) => void m.set(k, structuredClone(v)), del: (k) => void m.delete(k), map: m };
}
export function memoryKeepers(n, opts = {}) {
  return Array.from({ length: n }, () => new KeeperCore({ store: memoryStore(), indexKey: rand(32), ...opts }));
}
/** A fresh session per call of connect(): conns[k].call(msg) talks to keeper k in that session. */
export function connect(keepers, ks, { down = [] } = {}) {
  return Object.fromEntries(ks.map((k) => {
    const sid = hex(rand(16));
    return [k, { sid, call: async (msg) => { if (down.includes(k)) throw new Error("keeper is switched off"); return structuredClone(keepers[k].handle(sid, structuredClone(msg))); } }];
  }));
}
export async function setupOn(keepers, out, id) {
  for (const st of out.states) { const c = connect(keepers, [st.k]); await c[st.k].call({ op: "setup", id, state: st }); }
}
