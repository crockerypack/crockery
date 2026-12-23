# Repository layout (no remote created yet)

`npm run export` writes a clean copy of the public files into `repo/` (this folder) and zips it as the source download.
Push `repo/` as the repository root.

| Path | What |
|---|---|
| lib/ | protocol (ppss.mjs), channel, client, keeper core, meter, backup file, refusals, note-compat primitives |
| server/keeper.mjs | one-file keeper (`crockery keeper`) |
| server/server.mjs, server/links.mjs | site on 5740: pages, sealed-box pass-through to practice keepers, CA/links from /admin, downloads |
| cli/crockery.mjs | CLI: keeper, split, recover, verify |
| pkg-src/ | npm package extras: index.mjs, index.d.ts, package README |
| win-src/ | Windows practice launcher, README.txt, the Node.js licence for the bundled runtime |
| web-src/ | pages, CSS, browser JS, fonts (OFL), images (cut-outs of the project's own artwork), mark.svg |
| scripts/ | start, stop, build, pack, win-build, export, refusals, shots, lighthouse, marks, icons, token image, cutout, note-vectors |
| test/ | node tests and the browser e2e |
| vectors/note-ppss-compat.json | values made by the source note's own program |
| logos/ | five marks, contact sheet, token image, avatar |
| docs/DIFFERENCES.md, README.md, LICENSE, NOTICE.md, LARP-AUDIT.md | |

Not in the repository: data/ (keeper records, admin hash, links), ADMIN-PASSWORD.txt, web/ and dist/ (build outputs),
work/, shots/, _src/ (downloaded copies of the note and SecLists), the owner's brief and log files, assets-src/ (the
original pictures; the cut-outs in web-src/img are what the site uses).

Before the first push: run `npm ci && npm test` in this folder, `npm start` + `npm run test:e2e`, check `git status`
shows no data/ or secrets, and set the GitHub link in /admin only after the repository exists.
