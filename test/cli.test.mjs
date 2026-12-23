// The CLI end to end against five temporary keepers: split (with a locked file), verify, recover (opens the file), refusals.
import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs"; import path from "node:path";
import { spawnSync } from "node:child_process";
import { keepers } from "./helpers.mjs";
const PW = "lemon-teapot-orchard-saucer";
const cli = (args, env = {}) => new Promise((resolve) => {
  // run asynchronously so the in-process keepers keep answering
  import("node:child_process").then(({ spawn }) => {
    const c = spawn(process.execPath, ["cli/crockery.mjs", ...args], { env: { ...process.env, ...env } }); let out = "";
    c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (out += d)); c.on("exit", (code) => resolve({ code, out }));
  });
});
test("CLI split -> verify -> recover -> refusals", async () => {
  const k = await keepers(5), card = path.join(k.dir, "card.json"), secret = path.join(k.dir, "wallet.txt");
  fs.writeFileSync(secret, "practice wallet secret 42");
  try {
    let r = await cli(["split", "--keepers", k.urls.join(","), "--card", card, "--lock", secret], { CROCKERY_NAME: "cli-user", CROCKERY_PASSWORD: PW });
    assert.equal(r.code, 0, r.out); assert.match(r.out, /Split done/); assert.match(r.out, /at most 30 passwords/); assert.match(r.out, /every keeper runs on this machine/);
    assert.ok(!r.out.includes(PW));
    r = await cli(["verify", "--card", card, "--name"], { CROCKERY_NAME: "cli-user" });
    assert.equal(r.code, 0, r.out); assert.match(r.out, /20\/20 tickets, C and K match/); assert.match(r.out, /keeper 5: 10 of 10 attempts left/);
    r = await cli(["recover", "--card", card, "--use", "2,4,5", "--open", secret + ".crockery", "--out", secret + ".back"], { CROCKERY_NAME: "cli-user", CROCKERY_PASSWORD: PW });
    assert.equal(r.code, 0, r.out); assert.equal(fs.readFileSync(secret + ".back", "utf8"), "practice wallet secret 42");
    r = await cli(["recover", "--card", card, "--use", "1,2"], { CROCKERY_NAME: "cli-user", CROCKERY_PASSWORD: PW });
    assert.equal(r.code, 2); assert.match(r.out, /exactly 3 keepers/);
    r = await cli(["recover", "--card", card, "--use", "1,2,3"], { CROCKERY_NAME: "cli-user", CROCKERY_PASSWORD: "wrong-but-long-password" });
    assert.equal(r.code, 2); assert.match(r.out, /REFUSED CHECK_FAILED/);
    r = await cli(["split", "--keepers", k.urls.join(","), "--card", card + "2"], { CROCKERY_NAME: "cli-user2", CROCKERY_PASSWORD: "password123" });
    assert.equal(r.code, 2); assert.match(r.out, /Password refused/);
    r = await cli(["split", "--keepers", k.urls.join(","), "--card", card + "3"], { CROCKERY_NAME: "cli-user", CROCKERY_PASSWORD: PW });
    assert.equal(r.code, 2); assert.match(r.out, /NAME_TAKEN/);
  } finally { await k.close(); }
});
test("CLI help", () => { const r = spawnSync(process.execPath, ["cli/crockery.mjs", "help"]); assert.match(String(r.stdout), /crockery keeper/); });
