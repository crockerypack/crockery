// npm run export: writes the public repository into repo/ (a clean copy, ready to push; no remote is created) and
// zips it as dist/crockery-source-<version>.zip. Refuses to finish if a secret or owner detail would be included.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), REPO = path.join(ROOT, "repo");
const version = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version;
const INCLUDE = ["lib", "server", "cli", "pkg-src", "win-src", "web-src", "scripts", "test", "vectors", "docs", "logos",
  "package.json", "package-lock.json", "README.md", "LICENSE", "NOTICE.md", "LARP-AUDIT.md", ".gitignore", "brand.json"];
const SKIP = /(^|[\\/])(__pycache__|node_modules)([\\/]|$)|\.pyc$/;
const layout = fs.readFileSync(path.join(REPO, "LAYOUT.md"), "utf8");
for (const f of fs.readdirSync(REPO)) fs.rmSync(path.join(REPO, f), { recursive: true, force: true });
for (const p of INCLUDE) fs.cpSync(path.join(ROOT, p), path.join(REPO, p), { recursive: true, filter: (s) => !SKIP.test(s) });
fs.writeFileSync(path.join(REPO, "LAYOUT.md"), layout);
// brand.json goes out with empty links; the CA and links are set from /admin on the server, never committed
const brand = JSON.parse(fs.readFileSync(path.join(REPO, "brand.json"), "utf8"));
fs.writeFileSync(path.join(REPO, "brand.json"), JSON.stringify({ ...brand, x: "", ca: "", github: "" }));
fs.writeFileSync(path.join(REPO, ".gitignore"), fs.readFileSync(path.join(ROOT, ".gitignore"), "utf8").replace("repo/*\n!repo/LAYOUT.md", "").trimEnd() + "\n");

// scan: no secrets, no owner details, no private paths
const adminPw = fs.existsSync(path.join(ROOT, "ADMIN-PASSWORD.txt")) ? fs.readFileSync(path.join(ROOT, "ADMIN-PASSWORD.txt"), "utf8").trim() : null;
// generic patterns here; owner-specific words come from a local file that is never committed (work/private-patterns.txt)
const local = path.join(ROOT, "work", "private-patterns.txt");
const BAD = [/[A-Za-z]:\\Users\\/i, /[A-Za-z]:[\\/]Claude[\\/]/i, new RegExp("BEGIN [A-Z ]*" + "PRIVATE KEY"), /\bsk-[A-Za-z0-9]{20,}/,
  ...(fs.existsSync(local) ? fs.readFileSync(local, "utf8").split(/\r?\n/).filter(Boolean).map((w) => new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, (c) => "\\" + c), "i")) : [])];
const THIRD_PARTY = /licences[\\/]NODE-LICENSE\.txt$/;
const hits = [];
(function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f), st = fs.statSync(p);
    if (st.isDirectory()) { walk(p); continue; }
    if (/\.(png|webp|jpg|woff2|ico)$/.test(f)) continue;
    const t = fs.readFileSync(p, "utf8");
    for (const re of BAD) if (re.test(t) && !(THIRD_PARTY.test(p) && !/Users|Claude/.test(String(re)))) hits.push(`${path.relative(REPO, p)}: ${re}`);
    if (adminPw && adminPw.length > 8 && t.includes(adminPw)) hits.push(`${path.relative(REPO, p)}: admin password`);
  }
})(REPO);
for (const owner of ["BRIEF.md", "SHARED.md", "STAGE2.md", "LOG.md", "REPORT.md", "ADMIN-PASSWORD.txt", "data", "assets-src"]) if (fs.existsSync(path.join(REPO, owner))) hits.push(`owner file copied: ${owner}`);
if (hits.length) { console.error("export refused:\n  " + hits.join("\n  ")); process.exit(1); }

const zip = path.join(ROOT, "dist", `crockery-source-${version}.zip`);
fs.mkdirSync(path.dirname(zip), { recursive: true });
for (const f of fs.readdirSync(path.dirname(zip))) if (/^crockery-source-.*\.zip$/.test(f)) fs.rmSync(path.join(path.dirname(zip), f));
execFileSync("python", ["-c", `import zipfile,os,sys
src,dst=sys.argv[1],sys.argv[2]
with zipfile.ZipFile(dst,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
  for root,dirs,files in os.walk(src):
    dirs.sort()
    for f in sorted(files):
      p=os.path.join(root,f); z.write(p,os.path.join('crockery',os.path.relpath(p,src)))`, REPO, zip], { stdio: "inherit" });
let n = 0; (function c(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); fs.statSync(p).isDirectory() ? c(p) : n++; } })(REPO);
console.log(`repo/: ${n} files, scan clean; ${path.basename(zip)} ${fs.statSync(zip).size} bytes`);
