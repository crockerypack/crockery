# LARP audit (stage 1 + stage 2)

Every public claim on the pages and in README, with its evidence. "local" = run on this machine; practice keepers are
five processes on one machine under one operator, and every page says so. No users, counts, partners or audits are claimed.

## External facts (sources opened myself on 2026-12-23)

| Claim | Evidence |
|---|---|
| The note "Password-protected secret sharing from a hash function" exists in a public crypto-notes repository | https://github.com/anthropics/crypto-notes/tree/main/notes/000009-hash-based-ppss (HTTP 200); README saved and read |
| Licence MIT or CC0, "as is", "rough notes and working ideas" | repository README.md and LICENSE-MIT (raw files read) |
| Added / last changed 22 December 2026 | commits Atom feed: `<updated>2026-12-22T18:49:43Z</updated>` for main and for the note path. Page says "On 22 December 2026 ... added a note" and "Last change on 22 December 2026 per the repository's commit feed" |
| Two-round ticket protocol, T of N, cap, two or three rounds, f0 = T-1 | note README section "Two rounds for f0 = T - 1" |
| Guess bound floor(B(N-f)/(T-f)) -> 16/20/30 | note README "Model"; code/ppss.out item 3 (3 of 5: f=2 -> 30, f=1 -> 20); our test reproduces f=0 -> 16 by formula and greedy simulation |
| Proof model (game-based, ROM classical, static corruptions, ideal channels, A1-A9; no quantum, adaptive, side channels) | SOUNDNESS.md "Assumptions" and "Limitations" |
| 16-byte values at most AES-128 key-search level vs quantum | note README "Comparison" and SOUNDNESS.md "Limitations" |
| A cheating server can make a recovery fail unidentified; anyone knowing the name can spend tickets/answers; never roll back marks | note README "Limitations" |
| Shape "ML-KEM-768, one ciphertext to a pinned key, server nonce" | code/ppss.out item 5 |
| Proofs in Lean exist (we did not run them) | note README "Proofs in Lean and tests" |
| 10,000 common passwords list, MIT | https://github.com/danielmiessler/SecLists (200), file downloaded, LICENSE read |
| Primitive libraries | github.com/paulmillr/noble-hashes, noble-ciphers, noble-post-quantum (200). We do NOT claim they are audited on the pages |

Wording rules checked: "inspired by a public research note" with link; the note is called unreviewed; no claim that
Anthropic or Claude made, backs, reviewed, audited or partnered; no such name in product name, domain, page titles
(build.mjs refuses a title containing it); no "quantum-proof", "unhackable", "unbreakable" (grep: 0 hits in web-src).

## Product claims

| Claim | Evidence |
|---|---|
| Any three of five keepers bring the key back | test/protocol.test.mjs + test/keeper.test.mjs: all 10 groups, in memory and over HTTP |
| Two keepers alone cannot rebuild it | refusal "two-keepers": keepers answer NO_TICKETS_FOR_SET, client NOT_ENOUGH_KEEPERS (lib/refusals.mjs, data/refusals.json, e2e). Cryptographically: c_z is s masked by the third keeper's PRF output (protocol) |
| No keeper sees the password or the key | set-up sends only sigma_k, C, c_z (lib/ppss.mjs setup); test "state holds neither password nor key"; test "keeper disk holds no name, password or key in the clear" |
| Wrong password gives no key, costs one try at three keepers | refusal "wrong-password"; test "retries on one ticket" (left 8,8,8 after one wrong + one right) |
| Cap: after B tries even the right password is refused | refusal "over-cap" (B = 3); protocol test cap case |
| A ticket is handed out once; replayed message, used ticket, answer in another session refused | refusal "replayed-ticket" (REPLAY, TICKET_ALREADY_USED, NOT_THIS_SESSION) |
| A lying keeper cannot hand you a wrong key; without it the other three recover | refusal "altered-answer" (CHECK_FAILED, KEEPERS_DISAGREE, TAMPERED, then key back with 1,4,5) |
| Survives restart; marks never rolled back | test "restart in the middle of a recovery" (mark kept: 7 tickets left; next recovery uses ticket 2) |
| Atomic writes | server/keeper.mjs writeAtomic (fsync + rename); test "crash mid-write" (temp leftovers removed, records whole) |
| Two recoveries at once | test: both succeed with different tickets, 3 rounds x 2 concurrent + two groups at once; repeated 5/5 |
| Disagreement about the next ticket | tests: note's index table (identical expectations to its test_index), stray request -> rounds [3,2,2,2,2,2,2,2] (same as ppss.out item 2), HTTP 3-round case |
| Matches the note's program | vectors/note-ppss-compat.json from the note's ppss.py; 20/20 tickets, C, K equal (test + `crockery verify`) ; note's own TwoRounds tests 6/6 OK and ppss.out reproduced (LOG step 9) |
| 24 new tickets per name per hour | KeeperCore marksPerHour default 24; test with limit 3 -> SLOW_DOWN |
| Recoveries left shown; at most 16 in all with these settings | lib/client.mjs summarize(); floor(5*10/3) = 16; HTTP test checks 6 after 10 recoveries |
| Meter refuses common passwords, names, birthdays | lib/meter.mjs; test/meter-backup.test.mjs; e2e |
| Backup file opened by the recovered key | lib/backup.mjs; tests (wrong key, changed file); e2e opens the practice secret |
| Keeper record about 3.6 kB (3 of 5, L = 8) | measured: data/keepers/k1/names/*.json = 3564 bytes |
| Practice records deleted after 24 h | KeeperCore practiceTtlMs + purge in server/keeper.mjs (code; not waited out in a test) |
| Never asks for an existing seed phrase or key | no such input anywhere (grep "seed phrase" only appears in warnings) |
| CLI keeper/split/recover/verify | test/cli.test.mjs |
| Not published to a registry | package.json "private": true; nothing published |
| Ticker / buy button hidden before launch | brand.json launched=false; links.strip() needs launched + CA + ticker; build.mjs ticker guard |

## Demo / practice labels

All practice data is labelled practice: practice names in refusals start with `practice-`, the wallet secret reads
"PRACTICE wallet secret (controls nothing)", every page with keepers carries the one-operator warning.

## Stage 2 (cyberpunk site, package, downloads), checked 2026-12-23

| Claim on a page | Evidence |
|---|---|
| Hero: call any three of the five dogs and the key comes back; two are refused; a wrong password is refused and costs a try | the hero runs lib/ppss.mjs with five in-memory keepers inside the tab (web-src/js/hero-engine.js, lib/memory.mjs); e2e "hero (2 refused, 3 fetched, wrong refused)"; checked by hand at 1440 and 390: NO_TICKETS_FOR_SET, address shown, CHECK_FAILED "8 left" |
| "Practice only: these five dogs all run inside this browser tab, on one machine" (honesty line, normal text size, next to the demo) | same code; no network call in the hero (e2e watches console errors; keepers are in memory) |
| Story numbers: piece ids, "1 piece: no key", piece size in bytes | computed by scripts/build.mjs from the engine at build time (demo set-up, labelled "pieces of a demo set-up made at build time") |
| 5 keepers / 3 needed / 30 guesses with two crooked keepers / 0 keepers see the password | DEFAULTS in lib/ppss.mjs; guessesAllowed() = 16/20/30 (same as the note's Model section, row in the table above) |
| CA plate "Not launched. No token exists yet" | brand.json launched=false; server/links.mjs plate(); test/site.test.mjs (stays hidden even after a CA is saved) |
| X / GitHub stickers appear only when set; npm sticker points to /get until published | server/links.mjs stickers(); test/site.test.mjs |
| /get: size and SHA-256 under each file are computed by this server from the file it serves | server/server.mjs downloads() hashes dist/ files at request time (cached by mtime+size); test/site.test.mjs downloads /dl/<file> and compares the hash |
| npm package crockery-cli works with Node 20 or newer | scripts/pkg-smoke.mjs on the packed .tgz installed into an empty folder: PKG SMOKE OK on Node 26.13.0 and Node 20.20.2 (portable, SHA-256 checked); output in LOG.md |
| "Not on the npm registry yet", install from the file | nothing published (no npm login/publish was run); the page shows `npm install -g ./crockery-cli-0.1.0.tgz` |
| Windows practice app: portable zip, unzip and double-click, x64, tested on Windows 10 only | built with node --build-sea (scripts/win-build.mjs); unzipped into an empty folder and the full e2e ran against the running exe (LOG steps 40 and 49); no Windows 11 machine was tried, so the page says Windows 10 only |
| The Windows file is not code-signed; SmartScreen warns about downloads with no reputation | no signing step exists in scripts/win-build.mjs; Microsoft Defender SmartScreen overview, opened 2026-12-23: https://learn.microsoft.com/en-us/windows/security/operating-system-security/virus-and-threat-protection/microsoft-defender-smartscreen/ ("If there's no reputation, the item is marked as a higher risk and presents a warning to the user"). The exact dialog text is not quoted because no opened page shows it |
| No macOS or Linux build | none built or tested; the page says so and points to the package file |
| Source zip = the repository folder; npm ci, npm test, npm start | scripts/export-repo.mjs; clean copy in an empty folder: npm ci, npm test (all pass), build ok (LOG steps 41 and 49) |
| /pulse "5 of 5 keepers answering" | live: page-pulse.js fetches /k/1..5/info from the browser every 15 s; e2e "pulse 5/5" |
| /evidence test count and list | data/evidence.json written by scripts/evidence.mjs from a real `node --test` run (30 pass, 0 fail at this audit) and rendered by build.mjs |
| The dog, the bowl, the rat, the city | artwork from the pictures supplied with the brief, cut out locally (scripts/cutout.py); the five logo marks are drawn by hand in scripts/marks.mjs; no stock or third-party art (NOTICE.md) |
| Fonts | Big Shoulders Display, Barlow, JetBrains Mono, self-hosted from @fontsource, SIL OFL 1.1 (licence files in node_modules/@fontsource/*/LICENSE, listed on /manual#licences) |

Stage 2 wording checks: no ticker or buy button anywhere (build.mjs ticker guard; site test); "inspired by a public
research note" with the link in the footer of every page; the note called unreviewed; no Anthropic or Claude name in
the product name, domain, logo, page titles or token image (build.mjs title guard; marks and token image are a dog
head only); grep over web-src for "quantum-proof", "unhackable", "unbreakable": 0 hits; no seed phrase or key input
(practice keys are made fresh in the browser); no team, company, users, partners or audit claimed; footer says
"not audited"; times in UTC; English only.
