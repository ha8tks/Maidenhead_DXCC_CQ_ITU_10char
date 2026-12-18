#!/usr/bin/env python3
"""Maidenhead locator of 2, 4, 6, 8 or 10 characters -> code(s): DXCC entity, CQ zone or ITU zone.

A 6-character cell inside one area is answered from the .dat file (qra_dat.py). In a border or coast cell the
<x>_fine10.bin file holds the owner(s) of each of its 240 x 240 10-character squares; an 8-character locator there
gets every code of its 24 x 24 squares.

    from qra10 import Qra10
    q = Qra10('data/qra_osm.dat', 'data/qra_osm_fine10.bin')
    q.lookup('JN97KM45AB')   # [239]
    q.lookup('JN97')         # every code the square overlaps

Command line:  python qra10.py data/cq_osm.dat data/cq_osm_fine10.bin JN97KM45AB GF37LF55LL ...
The fine10 file is not read whole: only its index (once) and one compressed group of 32 cells per new place,
so the 52 MB DXCC file needs about 2 MB of memory. Format: README.md. MIT license.
"""
import os
import re
import struct
import sys
import zlib
from bisect import bisect_left

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from qra_dat import QraDat  # noqa: E402

_LOC = re.compile(r'^[A-R]{2}(?:\d\d(?:[A-X]{2}(?:\d\d(?:[A-X]{2})?)?)?)?$')


def _vi(b, p):
    v = s = 0
    while True:
        x = b[p]; p += 1; v |= (x & 127) << s; s += 7
        if x < 128:
            return v, p


class Fine10:
    """reader of a QRA6F10A file (<x>_fine10.bin)"""

    def __init__(self, path):
        self.f = open(path, 'rb')
        h = self.f.read(24)
        if h[:8] != b'QRA6F10A':
            raise ValueError('not a QRA6F10A file: %s' % path)
        n, nc, self.G, ng = struct.unpack_from('<4I', h, 8)
        ix = self.f.read(4 * n + 4 * (ng + 1))
        self.keys = struct.unpack_from('<%dI' % n, ix, 0)
        self.gs = struct.unpack_from('<%dI' % (ng + 1), ix, 4 * n)
        self.D = 24 + 4 * n + 4 * (ng + 1)
        self.f.seek(self.D + self.gs[ng])
        b = self.f.read(); p = 0; self.combos = [()]
        for _ in range(nc):
            k, p = _vi(b, p); c = []
            for _ in range(k):
                v, p = _vi(b, p); c.append(v)
            self.combos.append(tuple(c))
        self.groups = {}

    def index(self, key):
        """position of the 6-character cell key = y * 4320 + x among the border cells, or -1"""
        i = bisect_left(self.keys, key)
        return i if i < len(self.keys) and self.keys[i] == key else -1

    def _group(self, g):
        d = self.groups.get(g)
        if d is None:
            if len(self.groups) > 64:
                self.groups.clear()
            self.f.seek(self.D + self.gs[g])
            d = self.groups[g] = zlib.decompress(self.f.read(self.gs[g + 1] - self.gs[g]), -15)
        return d

    def rows(self, i, last_row):
        """rows 0..last_row of border cell i: [(east ends, combo ids)], row 0 = south"""
        d = self._group(i // self.G); p = 0
        for _ in range(i % self.G):
            ln, p = _vi(d, p); p += ln
        _, p = _vi(d, p)
        out = []; prev = None
        for _ in range(last_row + 1):
            op = 6
            if prev is not None:
                op, p = _vi(d, p)
            if op == 3:
                e, c = prev
            elif op == 5:
                c = prev[1]; e = []
                for k in range(len(c) - 1):
                    z, p = _vi(d, p); e.append(prev[0][k] + (-((z + 1) >> 1) if z & 1 else z >> 1))
                e.append(240)
            else:
                k, p = _vi(d, p); e = []; c = []; x = 0
                for _ in range(k):
                    v, p = _vi(d, p); x += v; e.append(x)
                    v, p = _vi(d, p); c.append(v)
            prev = (e, c); out.append(prev)
        return out

    def area(self, i, col0, col1, row0, row1):
        """codes of squares col0 <= col < col1, row0 <= row < row1 (0..239) of border cell i"""
        out = set()
        for e, c in self.rows(i, row1 - 1)[row0:row1]:
            s = 0
            for k in range(len(e)):
                if s >= col1:
                    break
                if e[k] > col0:
                    out.update(self.combos[c[k]])
                s = e[k]
        return sorted(out)


class Qra10:
    """lookup of 2-10 character locators from <x>_osm.dat + <x>_osm_fine10.bin"""

    def __init__(self, dat, fine10):
        self.dat = QraDat(dat)
        self.fine = Fine10(fine10)

    @staticmethod
    def valid(loc):
        return bool(_LOC.match(loc.strip().upper()))

    def lookup(self, loc):
        """codes of the locator, sorted; [] = none (for DXCC: not on land) or invalid locator"""
        l = loc.strip().upper()
        if not _LOC.match(l):
            return []
        if len(l) <= 6:
            return self.dat.lookup(l)
        x = (ord(l[0]) - 65) * 240 + int(l[2]) * 24 + ord(l[4]) - 65
        y = (ord(l[1]) - 65) * 240 + int(l[3]) * 24 + ord(l[5]) - 65
        i = self.fine.index(y * 4320 + x)
        if i < 0:   # not a border cell: the whole cell has the same owner(s)
            return self.dat.lookup(l[:6])
        c0, r0 = int(l[6]) * 24, int(l[7]) * 24
        if len(l) == 10:
            c0 += ord(l[8]) - 65; r0 += ord(l[9]) - 65
            return self.fine.area(i, c0, c0 + 1, r0, r0 + 1)
        return self.fine.area(i, c0, c0 + 24, r0, r0 + 24)


if __name__ == '__main__':
    if len(sys.argv) < 4:
        sys.exit('usage: qra10.py <x_osm.dat> <x_osm_fine10.bin> <locator> [...]')
    q = Qra10(sys.argv[1], sys.argv[2])
    for a in sys.argv[3:]:
        print(a, q.lookup(a))
