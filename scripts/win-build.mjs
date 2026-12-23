// npm run win: builds dist/crockery-practice-win-x64-<version>.zip
//   crockery-practice.exe  (Node single executable application: this Node runtime + the bundled launcher)
//   app/web, app/brand.json (the practice app), README.txt, LICENSE, NOTICE.md, licences/NODE-LICENSE.txt
// The exe is NOT code-signed. Needs Node >= 25.5 for --build-sea (built here with the running Node).
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), W = path.join(ROOT, "work", "win"), OUT = path.join(W, "Crockery-practice");
const version = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version;
const nodeLicence = path.join(ROOT, "win-src", "licences", "NODE-LICENSE.txt");
if (!fs.existsSync(nodeLicence)) throw new Error("win-src/licences/NODE-LICENSE.txt is missing (the LICENSE file of the Node.js version used to build)");
if (!fs.existsSync(path.join(ROOT, "web", "index.html"))) throw new Error("run npm run build first");
fs.rmSync(W, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, "app"), { recursive: true });
// 1. one CommonJS file; import.meta.url points into the app folder next to the exe, so ROOT = <exe dir>/app
await build({
  entryPoints: [path.join(ROOT, "win-src", "launcher.mjs")], bundle: true, platform: "node", format: "cjs", target: "node20", minify: true,
  outfile: path.join(W, "launcher.cjs"), legalComments: "inline",
  banner: { js: 'const __crockeryUrl=require("node:url").pathToFileURL(require("node:path").join(require("node:path").dirname(process.execPath),"app","server","server.mjs")).href;' },
  define: { "import.meta.url": "__crockeryUrl" },
});
// 2. single executable
const cfg = path.join(W, "sea-config.json");
fs.writeFileSync(cfg, JSON.stringify({ main: path.join(W, "launcher.cjs"), output: path.join(OUT, "crockery-practice.exe"), disableExperimentalSEAWarning: true, useCodeCache: false, useSnapshot: false }));
execFileSync(process.execPath, ["--build-sea", cfg], { stdio: "inherit" });
// 3. app files and licences
fs.cpSync(path.join(ROOT, "web"), path.join(OUT, "app", "web"), { recursive: true });
const brand = JSON.parse(fs.readFileSync(path.join(ROOT, "brand.json"), "utf8"));
fs.writeFileSync(path.join(OUT, "app", "brand.json"), JSON.stringify(brand));
for (const f of ["LICENSE", "NOTICE.md"]) fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));
fs.copyFileSync(path.join(ROOT, "win-src", "README.txt"), path.join(OUT, "README.txt"));
fs.mkdirSync(path.join(OUT, "licences"), { recursive: true });
fs.copyFileSync(nodeLicence, path.join(OUT, "licences", "NODE-LICENSE.txt"));
fs.writeFileSync(path.join(OUT, "licences", "NODE-VERSION.txt"), `Built with Node.js ${process.version} (${process.platform}-${process.arch}).\n`);
// 4. zip (python zipfile: deterministic order, deflate)
const zip = path.join(ROOT, "dist", `crockery-practice-win-x64-${version}.zip`);
fs.mkdirSync(path.dirname(zip), { recursive: true });
for (const f of fs.readdirSync(path.dirname(zip))) if (/^crockery-practice-win-x64-.*\.zip$/.test(f)) fs.rmSync(path.join(path.dirname(zip), f));
execFileSync("python", ["-c", `import zipfile,os,sys
src,dst=sys.argv[1],sys.argv[2]
with zipfile.ZipFile(dst,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
  for root,dirs,files in os.walk(src):
    dirs.sort()
    for f in sorted(files):
      p=os.path.join(root,f); z.write(p,os.path.join('Crockery-practice',os.path.relpath(p,src)))`, OUT, zip], { stdio: "inherit" });
console.log(`${path.basename(zip)} ${fs.statSync(zip).size} bytes; exe ${fs.statSync(path.join(OUT, "crockery-practice.exe")).size} bytes`);
