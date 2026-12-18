#!/usr/bin/env python3
"""Maidenhead locator (2, 4 or 6 characters; of 8 or 10 the first 6 count) -> code(s), read from a .dat file
(qra_osm.dat: DXCC entities, cq_osm.dat: CQ zones, itu_osm.dat: ITU zones; format: README.md).

    from qra_dat import QraDat
    q = QraDat('data/qra_osm.dat')
    q.lookup('JN97KM')      # [239]
    q.lookup('JN97')        # every code the square overlaps
    q.lookup('NP')          # every code the field overlaps

Command line:  python qra_dat.py data/qra_osm.dat JN97KM JN97 NP ...
The file is read once into rectangles of 6-character cells, kept per 2-character field.
"""
import re
import sys

_BLOCK = re.compile(r'^([A-R]{2}(?:\d\d)?(?:[A-X]{2})?)(?:-([A-R]{2}(?:\d\d)?))?(?:\[\{(.*)\}\])?$')


def _corner(t):
    """x, y (6-character cells, 0..4319 from west / south) and the size of the named field / square / cell"""
    x, y, w = (ord(t[0]) - 65) * 240, (ord(t[1]) - 65) * 240, 240
    if len(t) >= 4:
        x, y, w = x + int(t[2]) * 24, y + int(t[3]) * 24, 24
    if len(t) == 6:
        x, y, w = x + ord(t[4]) - 65, y + ord(t[5]) - 65, 1
    return x, y, w


class QraDat:
    def __init__(self, path):
        self.fields = {}   # field index (0..323) -> list of (x0, x1, y0, y1, code)
        with open(path, encoding='ascii') as f:
            for line in f:
                line = line.strip()
                if not line or line[0] == '#':
                    continue
                code, rest = line.split(':', 1)
                code = int(code)
                for blk in rest.strip()[1:-1].split(', '):
                    for r in self._rects(blk.strip()):
                        self._add(*r, code)

    @staticmethod
    def _rects(blk):
        m = _BLOCK.match(blk)
        if not m:
            raise ValueError('bad block: %s' % blk)
        a, b, sub = m.groups()
        x0, y0, w = _corner(a)
        x1, y1, _ = _corner(b) if b else (x0, y0, w)
        if sub is None:   # whole fields / squares / one cell: the rectangle between the corners
            return [(x0, x1 + w, y0, y1 + w)]
        out = []   # one square with its cells: rectangles of the last two letters
        for r in sub.split(';'):
            s, e = (r.split('-') + [r])[:2]
            out.append((x0 + ord(s[0]) - 65, x0 + ord(e[0]) - 64, y0 + ord(s[1]) - 65, y0 + ord(e[1]) - 64))
        return out

    def _add(self, x0, x1, y0, y1, code):
        for fx in range(x0 // 240, (x1 - 1) // 240 + 1):
            for fy in range(y0 // 240, (y1 - 1) // 240 + 1):
                self.fields.setdefault(fx * 18 + fy, []).append((x0, x1, y0, y1, code))

    @staticmethod
    def cell_range(loc):
        """(x0, x1, y0, y1) of the field / square / cell, x0 <= x < x1; None when the locator is invalid"""
        l = loc.strip().upper()
        if not re.match(r'^[A-R]{2}(?:\d\d(?:[A-X]{2}(?:\d\d(?:[A-X]{2})?)?)?)?$', l):
            return None
        x, y, w = _corner(l[:6])
        return x, x + w, y, y + w

    def lookup(self, loc):
        """codes of the field / square / cell: every code whose area it overlaps, sorted; [] = none / invalid"""
        r = self.cell_range(loc)
        if r is None:
            return []
        x0, x1, y0, y1 = r
        out = set()
        for a0, a1, b0, b1, code in self.fields.get(x0 // 240 * 18 + y0 // 240, ()):
            if a0 < x1 and x0 < a1 and b0 < y1 and y0 < b1:
                out.add(code)
        return sorted(out)


if __name__ == '__main__':
    if len(sys.argv) < 3:
        sys.exit('usage: qra_dat.py <x_osm.dat> <locator> [...]')
    q = QraDat(sys.argv[1])
    for l in sys.argv[2:]:
        print(l, q.lookup(l))
