# Differences from the source note

Source: crypto-notes, notes/000009-hash-based-ppss, section "Two rounds for f0 = T - 1", and its code/ppss.py.
The note is rough, unreviewed research shared "as is". Its proofs cover the protocol on paper in its model
(game-based, random oracle with classical queries, static corruptions, ideal server-authenticated channels,
honest clients, atomic never-rolled-back marks and counts). They do not cover this implementation, which is not
proven and not audited.

| # | Crockery | Note's programs | Why |
|---|---|---|---|
| 1 | 32-byte values | 16 bytes | the note: 16-byte values are at most at AES-128 key-search level against quantum attackers |
| 2 | H1, H2 = cSHAKE256, F = KMAC256(sigma), typed length-prefixed encoding, per-function personalization | SHAKE128(repr(args)) | portable injective encoding (A5); lib/notecompat.mjs reproduces the note's exact values (20/20 tickets, C, K) |
| 3 | name and password NFC-normalised | raw strings | same bytes on every device |
| 4 | channel: one-time keeper nonce, ML-KEM-768 to a pinned key, XChaCha20-Poly1305 with direction + sequence numbers | ideal channel | the proofs assume an ideal channel; shape matches the note's "one ciphertext to a pinned key, server nonce" count; not forward secret |
| 5 | up to 3 extra ticket-choice rounds when a concurrent recovery takes the chosen ticket | one extra round | otherwise two simultaneous recoveries both fail (test/keeper.test.mjs) |
| 6 | at most 24 new ticket marks per name per keeper per hour | none | slows ticket burning (availability); does not stop it |
| 7 | records on disk under KMAC(indexKey, name); fsync + rename writes; temp leftovers removed at start | in memory | no names in the clear on disk; crash-safe |
| 8 | `status` request: tries and tickets left for a name | none | owner can see recoveries left; anyone knowing the name can read the counts |
| 9 | client retries once after a network error | none | stale sockets after keeper restart; duplicates are refused by nonce/sequence |
| 10 | practice keepers (`--practice`) can lie on request and expire records after 24 h | none | demo only; a normal keeper ignores the flag (tested) |
| 11 | a refusal travels inside the sealed channel with a stable code | returns None | clear messages; the code is visible only to the client |

Unchanged: set-up by the owner only, once per name (a replayed set-up is refused); the mark is written before u_k is
sent and the count before r_k is sent; answers only in the session that received the salt part; each password once per
ticket; the client requires equal (j, c_z, C) and accepts K only if the check value matches.
