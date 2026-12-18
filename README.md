# Maidenhead_DXCC_CQ_ITU_10char — 10-character locator → DXCC, CQ zone, ITU zone

**Live demo:** <https://ha8tks.github.io/Maidenhead_DXCC_CQ_ITU_10char/>

> **Note: large file.** `data/qra_osm_fine10.bin` is **52 MB** (the DXCC entities; the CQ and ITU files are 3.6 and
> 2.5 MB). Cloning the repository downloads it. The readers never load it whole: they read its index once and then
> only the small compressed pieces they need (in the browser with HTTP Range requests: the demo page loads about
> 2 MB at start, the index included, and then a few KB per new place).

For a 2-, 4-, 6-, 8- or 10-character Maidenhead locator: the DXCC entities, CQ zones and ITU zones it overlaps (one
each inside an area, several on a border). This is the 10-character companion of
[Maidenhead_DXCC_CQ_ITU_6char](https://github.com/ha8tks/Maidenhead_DXCC_CQ_ITU_6char): a 6-character cell is about
4.6 × 4.6 km, a 10-character square about 20 × 20 m.

How it works: almost every 6-character cell lies inside one area, and its answer comes from the 6-character file.
For the cells a border or a coast line crosses (DXCC: 372,433 cells, CQ: 48,953, ITU: 44,455), the `*_fine10.bin`
file stores the owner(s) of each of their 240 × 240 10-character squares, computed from the 1 m OpenStreetMap
borders and coast lines. An 8-character locator in such a cell gets every code of its 24 × 24 squares.

## Files

| File | What |
|---|---|
| `data/qra_osm_fine10.bin` (52 MB), `data/cq_osm_fine10.bin`, `data/itu_osm_fine10.bin` | the 10-character border and coast squares (QRA6F10A) |
| `data/qra_osm.bin`, `data/cq_osm.bin`, `data/itu_osm.bin` and the same as `.dat` | the 6-character cells (from [Maidenhead_DXCC_CQ_ITU_6char](https://github.com/ha8tks/Maidenhead_DXCC_CQ_ITU_6char)) |
| `data/dxcc_names.json` | DXCC entity names by code |
| `python/qra10.py` (+ `qra_dat.py`) | Python 3 reader |
| `php/Qra10.php` (+ `QraDat.php`) | PHP 7.4+ reader |
| `js/qra10.js` (+ `qra6rle.js`, `qrafine10.js`) | JavaScript reader (browser, Node 18+) |
| `index.html` | the demo page |

The three readers give the same answers (checked on 2,705 locators: random border squares, fields, squares, cells).

## Use

```python
from qra10 import Qra10    # python/
dxcc, cq, itu = (Qra10('data/%s_osm.dat' % k, 'data/%s_osm_fine10.bin' % k) for k in ('qra', 'cq', 'itu'))
for loc in ('JN97KM45AB', 'GF37LF55LL', 'JN97'):
    print(loc, dxcc.lookup(loc), cq.lookup(loc), itu.lookup(loc))
# JN97KM45AB [239] [15] [28]
# GF37LF55LL [108] [11] [15]
```
Command line: `python python/qra10.py data/cq_osm.dat data/cq_osm_fine10.bin JN97KM45AB GF37LF55LL`

```php
require 'php/Qra10.php';
$dxcc = new Qra10('data/qra_osm.dat', 'data/qra_osm_fine10.bin');
$cq = new Qra10('data/cq_osm.dat', 'data/cq_osm_fine10.bin');
$itu = new Qra10('data/itu_osm.dat', 'data/itu_osm_fine10.bin');
echo json_encode([$dxcc->lookup('JN97KM45AB'), $cq->lookup('JN97KM45AB'), $itu->lookup('JN97KM45AB')]);   // [[239],[15],[28]]
```
Command line: `php php/Qra10.php data/qra_osm.dat data/qra_osm_fine10.bin JN97KM45AB`

```html
<script src="js/qra6rle.js"></script><script src="js/qrafine10.js"></script><script src="js/qra10.js"></script>
<script>
(async () => {
  const dxcc = await Qra10.load('data/qra_osm.bin', 'data/qra_osm_fine10.bin');
  console.log(await dxcc.lookup('JN97KM45AB'));   // [239]
})();
</script>
```

`lookup()` returns the codes sorted; an empty list means none (for DXCC: not on land) or an invalid locator.
Run the demo locally: serve the folder over http, e.g. `python -m http.server`, then open <http://localhost:8000/>
(browsers do not let a page read local files).

## The QRA6F10A format (`*_fine10.bin`, little endian)

```
0   'QRA6F10A'
8   uint32 ncells   12 uint32 ncombos   16 uint32 G (cells per group, 32)   20 uint32 ngroups
24  uint32 key[ncells]                 sorted; key = y * 4320 + x of the 6-character cell
    uint32 group_start[ngroups + 1]    relative to D = 24 + 4*ncells + 4*(ngroups + 1)
D + group_start[g]        group g (cells g*G .. g*G+G-1), raw deflate
D + group_start[ngroups]  the combos 1..ncombos: varint n, then n varint codes (combo 0 = no code = sea for DXCC)
```
x = 0..4319 counts the 6-character cells from 180° W, y = 0..4319 from 90° S (x = field·240 + digit·24 + letter).
An inflated group holds, for each cell, a varint byte length, then 240 rows of 10-character squares from south to
north, each row as segments from west to east (east end, combo id):
* row 0: varint nseg, then nseg × (varint length, varint combo);
* other rows: varint op: **3** = same as the row before; **5** = same combos as the row before, then for each
  segment but the last a zigzag varint, how far its east end moved; **6** = a new row as row 0.

The 10-character square of a cell: column = 7th character (digit) × 24 + (9th − 'A'), row = 8th × 24 + (10th − 'A').
The `.bin` and `.dat` 6-character formats are described in
[Maidenhead_DXCC_CQ_ITU_6char](https://github.com/ha8tks/Maidenhead_DXCC_CQ_ITU_6char) and its source repositories.

## License

* **Data** (`data/`): derived from OpenStreetMap, © OpenStreetMap contributors, available under the
  [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/). If you use it, credit
  “© OpenStreetMap contributors”; a modified database you publish must stay under the ODbL.
* **Code** (`php/`, `python/`, `js/`, `index.html`): MIT, see `LICENSE`.

Made by HA8TKS.
