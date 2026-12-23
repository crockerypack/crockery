// npm run pack: builds the crockery-cli package in work/pkg and packs it into dist/crockery-cli-<version>.tgz.
// Never publishes. Checks: no install scripts, only listed files, no secrets or owner files in the tarball.
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), PKG = path.join(ROOT, "work", "pkg"), DIST = path.join(ROOT, "dist");
const root = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
fs.rmSync(PKG, { recursive: true, force: true });
const copy = (from, to = from) => { fs.mkdirSync(path.dirname(path.join(PKG, to)), { recursive: true }); fs.cpSync(path.join(ROOT, from), path.join(PKG, to), { recursive: true }); };
for (const f of fs.readdirSync(path.join(ROOT, "lib"))) copy(`lib/${f}`);
copy("cli/crockery.mjs"); copy("server/keeper.mjs"); copy("vectors/note-ppss-compat.json");
copy("pkg-src/index.mjs", "index.mjs"); copy("pkg-src/index.d.ts", "index.d.ts"); copy("pkg-src/README.md", "README.md");
copy("LICENSE"); copy("NOTICE.md");
const pkg = {
  name: "crockery-cli", version: root.version,
  description: "Break a key into five pieces held by five keepers; any three bring it back with a name and a password. Not audited.",
  keywords: ["secret-sharing", "password", "ppss", "backup", "keeper", "sha3"],
  license: "MIT", homepage: "https://crockerypack.xyz", repository: { type: "git", url: "git+https://github.com/crockerypack/crockery.git" }, type: "module",
  bin: { crockery: "cli/crockery.mjs" },
  exports: { ".": { types: "./index.d.ts", default: "./index.mjs" } },
  types: "index.d.ts",
  files: ["cli/", "lib/", "server/keeper.mjs", "vectors/note-ppss-compat.json", "index.mjs", "index.d.ts", "README.md", "LICENSE", "NOTICE.md"],
  engines: { node: ">=20.19.0" },
  dependencies: Object.fromEntries(Object.entries(root.dependencies).filter(([k]) => k !== "@noble/curves")),
};
fs.writeFileSync(path.join(PKG, "package.json"), JSON.stringify(pkg, null, 2) + "\n");
if (pkg.scripts) throw new Error("no scripts allowed in the package");
fs.mkdirSync(DIST, { recursive: true });
for (const f of fs.readdirSync(DIST)) if (/^crockery-cli-.*\.tgz$/.test(f)) fs.rmSync(path.join(DIST, f));
const out = execSync(`npm pack --json --pack-destination "${DIST}"`, { cwd: PKG, encoding: "utf8" });
const info = JSON.parse(out)[0];
const bad = info.files.filter((f) => /ADMIN|\.env|\.pem|data\/|keeper-data|LOG\.md|BRIEF|SHARED|STAGE|REPORT|assets-src/i.test(f.path));
if (bad.length) throw new Error("unexpected files in the package: " + bad.map((f) => f.path).join(", "));
console.log(`${info.filename} ${info.size} bytes packed, ${info.unpackedSize} unpacked, ${info.files.length} files, sha1 ${info.shasum}`);
console.log(info.files.map((f) => `  ${f.path} ${f.size}`).join("\n"));
