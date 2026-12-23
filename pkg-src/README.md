# crockery-cli

Break a key into five pieces held by five keepers. Any three bring it back with a name and a password, even if two
keepers are gone or crooked. No keeper sees the password or the key. Each wrong password costs one try at three keepers,
and each keeper stops after a cap (10 by default), so a thief with up to two crooked keepers can test at most 30
passwords, ever.

**Not audited. This implementation is not proven.** Inspired by a public research note,
[crypto-notes note 000009 "Password-protected secret sharing from a hash function"](https://github.com/anthropics/crypto-notes/tree/main/notes/000009-hash-based-ppss)
(MIT or CC0), which its repository presents as rough, unreviewed notes. Nobody behind the note made, reviewed or backs
this package.

## Install

Node 20.19 or newer. The package is not on the npm registry: download the file from https://crockerypack.xyz/get.

```sh
npm install -g ./crockery-cli-0.1.0.tgz
crockery help
```

## Commands

```sh
crockery keeper  --port 5741 --data ./keeper-data        # run one keeper; give its address + fingerprint to the owner
crockery split   --keepers URL1,URL2,URL3,URL4,URL5 --card card.json [--lock wallet-backup.txt]
crockery recover --card card.json --use 1,3,5 [--open wallet-backup.txt.crockery --out wallet-backup.txt]
crockery verify  --card card.json [--name]
```

The name and password are typed at a hidden prompt (for scripts only: `CROCKERY_NAME`, `CROCKERY_PASSWORD`). The card
is public: keeper addresses and pinned key fingerprints, no name, no secret. Exit codes: 0 ok, 2 refused, 1 error.

Five keepers run by one person protect you from nothing that person might do. Real use needs keepers run by five
different people.

## Library

```js
import { makeCard, splitKey, recoverKey, status, startKeeper } from "crockery-cli";
```

Types are in `index.d.ts`.

## What rests on hash functions only

Password protection, tickets, the split and the key: cSHAKE256 and KMAC256 (SHA-3 family). Not hash-only: the channel
to each keeper (ML-KEM-768 with XChaCha20-Poly1305), any TLS in front of a keeper, the backup file cipher, and whatever
chain or wallet the key is used with.

## Limits

Anyone who knows the name can spend your tickets and tries (rate-limited, not prevented). Tickets and tries run out;
set up again under a new name. A lying keeper can make a recovery fail but cannot make you accept a wrong key. Keepers
must never be restored from an old backup. Not forward secret. JavaScript is not constant-time.

MIT licence. Third-party notices in NOTICE.md.
