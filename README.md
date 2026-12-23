# Crockery

Any three bring it back.

| | |
|---|---|
| Website | https://crockerypack.xyz |
| X | [@crockerypack](https://x.com/crockerypack) |
| Contract address ($CROCKERY, Robinhood Chain) | [`0xEe31A56166Fb71B30798E7874715AB92932a96e8`](https://ponsfamily.com/launchpad/0xEe31A56166Fb71B30798E7874715AB92932a96e8) |

Your key breaks into five pieces held by five keepers. You get it back with a name and a password, even if two keepers
are gone or crooked. No keeper sees the password or the key. Every wrong password costs one try at three keepers, and
each keeper stops after a cap (10), so a thief with up to two crooked keepers can test at most 30 passwords, ever.

Inspired by a public research note: [crypto-notes, note 000009 "Password-protected secret sharing from a hash
function"](https://github.com/anthropics/crypto-notes/tree/main/notes/000009-hash-based-ppss) (MIT or CC0). The note is
rough, unreviewed research; nobody behind it made, reviewed or backs this project. **Not audited. This implementation is
not proven.** Differences from the note: [docs/DIFFERENCES.md](docs/DIFFERENCES.md).

## Quick start

Node 20.19 or newer (the site build and the Windows build need the dev dependencies; the Windows build needs Node 25.5+).

```sh
npm ci
npm test             # protocol, keepers over HTTP, meter, backup, CLI
npm start            # five practice keepers on 127.0.0.1:5741-5745 + site on http://127.0.0.1:5740
npm run test:e2e     # browser test against the running site (needs Chrome)
npm run refusals     # the five scripted refusals against the running practice keepers
npm run stop         # stop what npm start started (by PID)
```

The practice keepers all run on one machine under one operator. That protects nothing from that operator. Real use
needs five keepers run by five different people.

## Site

| Page | What |
|---|---|
| `/` | the dog demo (three of five dogs fetch a practice key in your tab), the story, numbers, limits |
| `/recover` | the practice app: make a key, lock a backup, switch keepers off or make one lie, fetch, open |
| `/evidence` | five refusals run live, test results, what is real and what is demo |
| `/manual` | protocol, proof model, every difference from the note, running a keeper, CLI, limits, licences |
| `/get` | CLI package file, Windows practice zip, source zip, with size and SHA-256 of the served file |
| `/pulse` | live state of the five practice keepers |
| `/admin` | CA, X, GitHub and npm links without a rebuild (password in ADMIN-PASSWORD.txt, never committed) |

Old paths (`/practice`, `/app`, `/refusals`, `/proof`, `/docs`, `/keeper`, `/download`, `/status`) redirect.

## CLI (`crockery`, package `crockery-cli`)

```sh
npm run pack                                  # -> dist/crockery-cli-0.1.0.tgz
npm install -g ./dist/crockery-cli-0.1.0.tgz
crockery keeper  --port 5741 --data ./keeper-data
crockery split   --keepers URL1,URL2,URL3,URL4,URL5 --card card.json --lock wallet-backup.txt
crockery recover --card card.json --use 1,3,5 --open wallet-backup.txt.crockery
crockery verify  --card card.json --name
```

The name and password are asked at a hidden prompt. The card is public (keeper addresses and pinned key fingerprints).

## Builds

```sh
npm run build        # web/ from web-src/
npm run pack         # dist/crockery-cli-<v>.tgz
npm run win          # dist/crockery-practice-win-x64-<v>.zip (Node single executable, not code-signed)
npm run export       # repo/ (clean copy) and dist/crockery-source-<v>.zip
```

## What rests on hash functions only

Password protection, tickets, the secret split and the key: cSHAKE256 and KMAC256 only. Not hash-only: the channel to
each keeper (ML-KEM-768 + XChaCha20-Poly1305), TLS in front of a keeper, the backup file cipher, and the chain or wallet
the key is used with (for example Robinhood Chain and the wallet that pays gas).

## Limits

Anyone who knows the name can spend tickets and tries (rate-limited, not prevented). Tickets and tries run out; re-split
under a new name. A lying keeper can make a recovery fail but cannot make you accept a wrong key. Keepers must never be
rolled back. Not forward secret. JavaScript is not constant-time. Full list: `/manual#limits`.

## Layout

See [LAYOUT.md](LAYOUT.md). Licence: MIT ([LICENSE](LICENSE)); third-party notices in [NOTICE.md](NOTICE.md).
