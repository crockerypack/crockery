// The site server: old paths redirect, downloads show size + SHA-256 of the served file, the CA plate hides the
// token until launch, and empty links never become dead links. Runs the real server.mjs on a free port.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
if (!fs.existsSync(path.join(ROOT, "web", "get.html"))) execFileSync(process.execPath, [path.join(ROOT, "scripts", "build.mjs")], { stdio: "ignore" });

async function site() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "crockery-site-")), dist = path.join(dir, "dist"), data = path.join(dir, "data");
  fs.mkdirSync(dist); fs.mkdirSync(data);
  const tgz = Buffer.from("not a real package, just bytes to hash " + Date.now());
  fs.writeFileSync(path.join(dist, "crockery-cli-9.9.9.tgz"), tgz);
  const salt = crypto.randomBytes(16), pw = "test-admin-" + crypto.randomBytes(6).toString("hex");
  fs.writeFileSync(path.join(data, "admin.json"), JSON.stringify({ salt: salt.toString("hex"), hash: crypto.scryptSync(pw, salt, 64).toString("hex") }));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const c = spawn(process.execPath, [path.join(ROOT, "server", "server.mjs")], { env: { ...process.env, PORT: String(port), DIST_DIR: dist, DATA_DIR: data, KEEPER_URLS: "http://127.0.0.1:1" }, stdio: ["ignore", "pipe", "pipe"] });
  await new Promise((r) => c.stdout.once("data", r));
  const base = `http://127.0.0.1:${port}`;
  return { base, pw, tgz, close: () => { c.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test("old paths redirect to the new page names", async () => {
  const s = await site();
  try {
    for (const [from, to] of [["/practice", "/recover"], ["/app", "/recover"], ["/refusals", "/evidence"], ["/proof", "/evidence"], ["/docs", "/manual"], ["/keeper", "/manual#keeper"], ["/download", "/get"], ["/status", "/pulse"]]) {
      const r = await fetch(s.base + from, { redirect: "manual" });
      assert.equal(r.status, 301, from); assert.equal(r.headers.get("location"), to, from);
    }
    for (const p of ["/", "/recover", "/evidence", "/manual", "/get", "/pulse", "/admin"]) assert.equal((await fetch(s.base + p)).status, 200, p);
    assert.equal((await fetch(s.base + "/nope")).status, 404);
  } finally { s.close(); }
});

test("/get shows size and SHA-256 computed from the served file, and serves exactly that file", async () => {
  const s = await site();
  try {
    const html = await (await fetch(s.base + "/get")).text(), sha = crypto.createHash("sha256").update(s.tgz).digest("hex");
    assert.match(html, new RegExp(`SHA-256 ${sha}`));
    assert.match(html, new RegExp(`\\(${s.tgz.length} bytes\\)`));
    assert.match(html, /Not built on this server yet/); // the zips are missing in this test: no dead link for them
    const body = Buffer.from(await (await fetch(s.base + "/dl/crockery-cli-9.9.9.tgz")).arrayBuffer());
    assert.equal(crypto.createHash("sha256").update(body).digest("hex"), sha);
    assert.equal((await fetch(s.base + "/dl/other.zip")).status, 404);
    assert.equal((await fetch(s.base + "/dl/..%2Fbrand.json")).status, 404);
  } finally { s.close(); }
});

test("CA plate stays empty before launch; empty links never render; saved links appear without a rebuild", async () => {
  const s = await site();
  try {
    let home = await (await fetch(s.base + "/")).text();
    assert.match(home, /Not launched/);
    assert.doesNotMatch(home, /Buy on Pons/);
    assert.doesNotMatch(home, /href="https:\/\/x\.com\//);
    assert.doesNotMatch(home, /href=""/);
    assert.match(home, /CLI <small>download the package file/); // points to /get, a real page
    const save = await fetch(s.base + "/api/links", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: s.pw, ca: "0x" + "ab".repeat(20), x: "@crockery_test", github: "https://github.com/example/crockery" }) });
    assert.equal(save.status, 200);
    home = await (await fetch(s.base + "/")).text();
    assert.match(home, /href="https:\/\/x\.com\/crockery_test"/);
    assert.match(home, /href="https:\/\/github\.com\/example\/crockery"/);
    assert.match(home, /Not launched/, "brand.json says launched: false, so the CA stays hidden");
    const bad = await fetch(s.base + "/api/links", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: "wrong" }) });
    assert.equal(bad.status, 401);
  } finally { s.close(); }
});
