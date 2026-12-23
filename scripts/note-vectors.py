#!/usr/bin/env python3
"""Makes vectors/note-ppss-compat.json from the note's own program (crypto-notes notes/000009-hash-based-ppss/code/ppss.py).
Usage: python -I scripts/note-vectors.py <path to the note's ppss.py> <output json>
It loads the note's definitions without its experiments (as the note's test_protocols.py does), feeds fixed inputs,
and records every value of the two-round protocol for 3 of 5 with L = 2, plus a full run of the note's recover()."""
import hashlib, itertools, json, pathlib, sys, types
src, out = sys.argv[1], sys.argv[2]
m = types.ModuleType('ppss'); exec(pathlib.Path(src).read_text().split("\nprint('1.")[0], m.__dict__)
N, T, L, B, i, pw = 5, 3, 2, 3, 'id', 'pw'
s = bytes([0x27, 0x22, 0x5c, 0x0a, 0x09, 0x0d, 0x7f, 0x80, 0x00, 0x41, 0x7e, 0x20, 0xff, 0x61, 0x27, 0x22])  # bytes that stress repr()
sig = [hashlib.sha256(b'sigma %d' % k).digest()[:16] for k in range(N)]
C, K = m.H2(i, s, pw); rows = []
for S in itertools.combinations(range(N), T):
    for j in range(1, L + 1):
        z = (i, S, j); u = [m.F(sig[k], 0, z) for k in S]; d = m.H1(z, u, pw); r = [m.F(sig[k], 1, z, d) for k in S]
        rows.append({'S': list(S), 'j': j, 'u': [x.hex() for x in u], 'd': d.hex(), 'r': [x.hex() for x in r], 'c': m.X(s, *r).hex()})
seq = iter([s] + sig); m.os = types.SimpleNamespace(urandom=lambda n: next(seq))  # setup() draws s, then sigma_0..sigma_4
srv, K2 = m.setup(i, pw, N, T, L, B); assert K2 == K
import os as _os; m.os = _os  # session ids in recover() are random again
got = m.recover(i, ['nope', pw], srv, (0, 2, 4)); assert got == K
json.dump({'source': 'https://github.com/anthropics/crypto-notes/blob/main/notes/000009-hash-based-ppss/code/ppss.py', 'encoding': 'shake_128(repr(args)), 16-byte values (note programs)',
           'id': i, 'pw': pw, 'N': N, 'T': T, 'L': L, 's': s.hex(), 'sigma': [x.hex() for x in sig], 'C': C.hex(), 'K': K.hex(),
           'tickets': rows, 'recover_0_2_4_after_one_wrong': got.hex(),
           'stored_c_server0': {('%s|%d' % (','.join(map(str, z[1])), z[2])): v.hex() for z, v in srv[0].c.items()}}, open(out, 'w'), indent=1)
print('wrote', out, len(rows), 'tickets')
