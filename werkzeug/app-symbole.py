#!/usr/bin/env python3
"""Erzeugt die Symbole der App (public/assets/app/*.png) ohne Zusatzpakete."""
import os, struct, zlib
ZIEL = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'app')
FARBEN = [(61, 220, 151), (90, 169, 255), (167, 139, 250), (255, 189, 74)]
BG = (20, 17, 15)

def inside(x, y, x0, y0, x1, y1, r):
    if not (x0 <= x <= x1 and y0 <= y <= y1): return False
    dx = max(x0 + r - x, 0, x - (x1 - r)); dy = max(y0 + r - y, 0, y - (y1 - r))
    return dx * dx + dy * dy <= r * r

def pixel(x, y, art):  # x, y von 0 bis 1
    rand = {'icon': .17, 'maskable': .25, 'badge': .06}[art]
    mitte, luecke = .5, .035
    for i, (cx, cy) in enumerate([(0, 0), (1, 0), (0, 1), (1, 1)]):
        x0 = rand if cx == 0 else mitte + luecke; x1 = mitte - luecke if cx == 0 else 1 - rand
        y0 = rand if cy == 0 else mitte + luecke; y1 = mitte - luecke if cy == 0 else 1 - rand
        if inside(x, y, x0, y0, x1, y1, .07): return (255, 255, 255, 255) if art == 'badge' else FARBEN[i] + (255,)
    if art == 'maskable' or (art == 'icon' and inside(x, y, 0, 0, 1, 1, .22)): return BG + (255,)
    return (0, 0, 0, 0)

def png(name, n, art, s=3):
    rows = bytearray()
    for py in range(n):
        rows.append(0)
        for px in range(n):
            p = [pixel((px + (i + .5) / s) / n, (py + (j + .5) / s) / n, art) for i in range(s) for j in range(s)]
            a = sum(c[3] for c in p)
            rows += bytes([sum(c[k] * c[3] for c in p) // a if a else 0 for k in range(3)] + [a // len(p)])
    chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    with open(os.path.join(ZIEL, name), 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', n, n, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(bytes(rows), 9)) + chunk(b'IEND', b''))

os.makedirs(ZIEL, exist_ok=True)
png('icon-192.png', 192, 'icon'); png('icon-512.png', 512, 'icon'); png('maskable-512.png', 512, 'maskable'); png('badge-96.png', 96, 'badge')
