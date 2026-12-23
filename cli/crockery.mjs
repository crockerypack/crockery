#!/usr/bin/env node
// crockery: keeper, split, recover, verify. Not published. Not audited.
// The name and password are typed at a hidden prompt (or, for scripts only, CROCKERY_NAME / CROCKERY_PASSWORD).
// Nothing here prints or logs the password; the key is printed only with --show-key.
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { makeCard, splitKey, recoverKey, status, guessTable } from "../lib/client.mjs";
import { check, chanceText } from "../lib/meter.mjs";
import { lockBackup, openBackup, keyFingerprint } from "../lib/backup.mjs";
import { hex, unhex } from "../lib/bytes.mjs";
import { F, H1, H2, X } from "../lib/notecompat.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HELP = `crockery - break a key into five pieces; any three bring it back (not audited)

  crockery keeper  [--port 5741] [--host 127.0.0.1] [--data ./keeper-data] [--practice]
      Run one keeper. Give its address and fingerprint to the owner out of band.
  crockery split   --keepers URL,URL,URL,URL,URL [--threshold 3] [--tickets 8] [--cap 10] [--card card.json]
                   [--lock FILE --backup-out FILE.crockery] [--show-key]
      Set-up, once per name. Writes the card (public: addresses + fingerprints) and optionally locks a file.
  crockery recover --card card.json --use 1,3,5 [--open FILE.crockery --out FILE] [--show-key]
      Recover the key with three keepers. Spends one ticket of that group and one attempt at each of the three.
  crockery verify  --card card.json [--name]
      Check each keeper's pinned key, and with --name how many attempts and tickets are left. Spends nothing.
      Also re-checks the protocol against vectors made by the source note's own program.

Exit codes: 0 ok, 2 refused, 1 error.`;

const argv = process.argv.slice(2), cmd = argv[0];
const flag = (k) => argv.includes(`--${k}`);
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i > 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : d; };
const fail = (msg, code = 1) => { console.error(msg); process.exit(code); };

function ask(question, hidden) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY });
    if (hidden && process.stdin.isTTY) {
      rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(question); else if (!/[\r\n]/.test(s)) rl.output.write("*".repeat(s.length ? 1 : 0)); else rl.output.write(s); };
    }
    rl.question(question, (a) => { rl.close(); if (hidden && process.stdin.isTTY) process.stdout.write("\n"); resolve(a); });
  });
}
async function nameAndPassword({ confirm = false } = {}) {
  const id = process.env.CROCKERY_NAME ?? (await ask("Name: "));
  let pw = process.env.CROCKERY_PASSWORD;
  if (pw === undefined) {
    pw = await ask("Password: ", true);
    if (confirm && (await ask("Password again: ", true)) !== pw) fail("The two passwords differ.");
  }
  if (!id || !pw) fail("A name and a password are needed.");
  return { id, pw };
}
const readCard = () => { const f = opt("card", "card.json"); if (!fs.existsSync(f)) fail(`No card at ${f}. Make one with crockery split.`); return JSON.parse(fs.readFileSync(f, "utf8")); };
const explain = (e) => { if (e.name === "Refusal") fail(`REFUSED ${e.code}${e.keeper !== undefined ? ` (keeper ${e.keeper + 1})` : ""}: ${e.message}`, 2); throw e; };

async function main() {
  if (!cmd || cmd === "help" || flag("help")) return console.log(HELP);
  if (cmd === "keeper") {
    const { startKeeper } = await import("../server/keeper.mjs");
    await startKeeper({ port: +opt("port", 5741), host: opt("host", "127.0.0.1"), dir: opt("data", "./keeper-data"), practice: flag("practice") });
    return;
  }
  if (cmd === "split") {
    const urls = (opt("keepers") || "").split(",").filter(Boolean);
    if (urls.length < 1) fail("Give the keepers with --keepers URL,URL,...");
    const card = await makeCard(urls, { T: +opt("threshold", 3), L: +opt("tickets", 8), B: +opt("cap", 10) });
    const { id, pw } = await nameAndPassword({ confirm: true });
    const m = check(pw, id);
    if (!m.ok) fail("Password refused:\n  - " + m.problems.join("\n  - "), 2);
    const { K } = await splitKey({ card, id, pw }).catch(explain);
    const out = opt("card", "card.json");
    fs.writeFileSync(out, JSON.stringify(card, null, 2));
    console.log(`Split done. ${card.N} keepers hold one piece each; any ${card.T} bring the key back.`);
    console.log(`Card (public, no secrets): ${out}`);
    console.log(`Key fingerprint: ${keyFingerprint(K)}`);
    for (const g of guessTable(card)) console.log(`If ${g.f} keeper(s) work against you, an attacker can test at most ${g.guesses} passwords online (chance ${chanceText(g.guesses, m.bits)}).`);
    if (card.keepers.every((k) => /127\.0\.0\.1|localhost/.test(k.url))) console.log("WARNING: every keeper runs on this machine. That protects nothing from whoever runs this machine.");
    if (opt("lock")) {
      const f = opt("lock"), dest = opt("backup-out", f + ".crockery");
      fs.writeFileSync(dest, JSON.stringify(lockBackup(K, fs.readFileSync(f), path.basename(f)), null, 1));
      console.log(`Locked ${f} -> ${dest}`);
    }
    if (flag("show-key")) console.log(`Key: ${hex(K)}`);
    return;
  }
  if (cmd === "recover") {
    const card = readCard(), S = (opt("use") || "").split(",").filter(Boolean).map((x) => +x - 1).sort((a, b) => a - b);
    if (S.length !== card.T || S.some((k) => !(k >= 0 && k < card.N))) fail(`Pick exactly ${card.T} keepers with --use, numbered 1..${card.N}, e.g. --use 1,3,5`, 2);
    const { id, pw } = await nameAndPassword();
    const r = await recoverKey({ card, id, pw, S }).catch(explain);
    console.log(`Recovered with keepers ${S.map((k) => k + 1).join(", ")} on ticket ${r.j} in ${r.rounds} rounds. Key fingerprint: ${keyFingerprint(r.K)}`);
    console.log(`Attempts left at those keepers: ${S.map((k) => `${k + 1}: ${r.left[k]}`).join(", ")}`);
    if (opt("open")) {
      const data = openBackup(r.K, JSON.parse(fs.readFileSync(opt("open"), "utf8")), { asText: false });
      const dest = opt("out", opt("open").replace(/\.crockery$/, "") + ".opened");
      fs.writeFileSync(dest, data); console.log(`Opened backup -> ${dest}`);
    }
    if (flag("show-key")) console.log(`Key: ${hex(r.K)}`);
    return;
  }
  if (cmd === "verify") {
    const card = readCard(), { fetchInfo } = await import("../lib/client.mjs");
    let bad = 0;
    for (const [k, kp] of card.keepers.entries()) {
      try { const i = await fetchInfo(kp.url); const ok = i.fp === kp.fp; bad += !ok; console.log(`keeper ${k + 1} ${kp.url} ${ok ? "key matches the card" : "KEY CHANGED - do not use"} ${i.fp}`); }
      catch (e) { bad++; console.log(`keeper ${k + 1} ${kp.url} does not answer`); }
    }
    const v = JSON.parse(fs.readFileSync(path.join(ROOT, "vectors", "note-ppss-compat.json"), "utf8")), sig = v.sigma.map((x) => unhex(x)), s = unhex(v.s);
    const okT = v.tickets.filter((t) => { const z = { id: v.id, S: t.S, j: t.j }, d = H1(z, t.S.map((k) => F(sig[k], 0, z)), v.pw); return hex(d) === t.d && hex(X(s, ...t.S.map((k) => F(sig[k], 1, z, d)))) === t.c; }).length;
    const hk = H2(v.id, s, v.pw);
    console.log(`protocol formulas vs the note's program: ${okT}/${v.tickets.length} tickets${hex(hk.C) === v.C && hex(hk.K) === v.K ? ", C and K match" : ", C/K MISMATCH"}`);
    if (okT !== v.tickets.length) bad++;
    if (flag("name")) {
      const id = process.env.CROCKERY_NAME ?? (await ask("Name: "));
      const st = await status({ card, id });
      for (const p of st.per) console.log(p.error ? `keeper ${p.k + 1}: ${p.error}` : `keeper ${p.k + 1}: ${p.attemptsLeft} of ${p.B} attempts left`);
      for (const g of st.groups) console.log(`group ${g.S.map((k) => k + 1).join(",")}: ${g.left} recoveries left${g.reason ? ` (${g.reason})` : ""}`);
      console.log(`At most ${st.recoveriesLeftAtMost} recoveries left in all. When it gets low, recover and split again under a new name.`);
    }
    process.exit(bad ? 2 : 0);
  }
  fail(HELP);
}
main().catch((e) => fail(`error: ${e.message}`));
