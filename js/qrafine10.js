// Reader for <x>_fine10.bin (QRA6F10A): the 10-character squares of the 6-character border and coast cells. It loads
// the index once (keys + group offsets, with HTTP Range requests), then one compressed group of 32 cells per new
// place, so the 52 MB DXCC file is never downloaded whole. Needs DecompressionStream (every current browser, Node 18+).
//   const f = await QraFine10.open('data/qra_osm_fine10.bin');
//   await f.square(key, col, row)   // codes of the 10-char square (col, row: 0..239) of cell key = y*4320+x, or null: not a border cell
// Format: README.md. MIT license.
class QraFine10 {
  static async open(url) {
    const get = async (a, e) => { const r = await fetch(url, { headers: { Range: 'bytes=' + a + '-' + e } }); if (!r.ok) throw new Error(url + ': HTTP ' + r.status); return new DataView(await r.arrayBuffer()); };
    const h = await get(0, 23);
    if (String.fromCharCode(...new Uint8Array(h.buffer, 0, 8)) !== 'QRA6F10A') throw new Error('not a QRA6F10A file');
    const n = h.getUint32(8, true), nc = h.getUint32(12, true), G = h.getUint32(16, true), ng = h.getUint32(20, true);
    const ix = await get(24, 24 + 4 * n + 4 * (ng + 1) - 1);
    const f = new QraFine10(); f.url = url; f.get = get; f.n = n; f.G = G; f.ng = ng; f.D = 24 + 4 * n + 4 * (ng + 1);
    f.keys = new Uint32Array(n); for (let i = 0; i < n; i++) f.keys[i] = ix.getUint32(4 * i, true);
    f.gs = new Uint32Array(ng + 1); for (let i = 0; i <= ng; i++) f.gs[i] = ix.getUint32(4 * n + 4 * i, true);
    const ct = new Uint8Array((await get(f.D + f.gs[ng], f.D + f.gs[ng] + 1e7)).buffer), p = { p: 0, b: ct };
    f.combos = [[]]; for (let i = 0; i < nc; i++) { const k = QraFine10.vi(p), c = []; for (let j = 0; j < k; j++) c.push(QraFine10.vi(p)); f.combos.push(c); }
    f.groups = new Map(); f.cells = new Map();
    return f;
  }
  static vi(p) { let v = 0, s = 0, b; do { b = p.b[p.p++]; v += (b & 127) * 2 ** s; s += 7; } while (b >= 128); return v; }
  index(key) { let lo = 0, hi = this.n - 1; while (lo <= hi) { const m = (lo + hi) >> 1; if (this.keys[m] < key) lo = m + 1; else if (this.keys[m] > key) hi = m - 1; else return m; } return -1; }
  async group(g) {
    if (!this.groups.has(g)) this.groups.set(g, this.get(this.D + this.gs[g], this.D + this.gs[g + 1] - 1).then(async dv => {
      const s = new Blob([dv.buffer]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(s).arrayBuffer());
    }));
    return this.groups.get(g);
  }
  /** the decoded cell: 240 rows of [east ends, combo ids] (row 0 = south), or null when the key is not a border cell */
  async cell(key) {
    const i = this.index(key); if (i < 0) return null;
    if (this.cells.has(i)) return this.cells.get(i);
    const d = await this.group(Math.floor(i / this.G)), p = { p: 0, b: d };
    for (let k = 0; k < i % this.G; k++) { const ln = QraFine10.vi(p); p.p += ln; }
    QraFine10.vi(p);
    const rows = []; let prev = null;
    for (let r = 0; r < 240; r++) {
      let e = [], c = [];
      const op = prev ? QraFine10.vi(p) : 6;
      if (op === 3) { e = prev[0]; c = prev[1]; }
      else if (op === 5) { c = prev[1]; for (let k = 0; k < c.length - 1; k++) { const z = QraFine10.vi(p); e.push(prev[0][k] + (z % 2 ? -(z + 1) / 2 : z / 2)); } e.push(240); }
      else { const k = QraFine10.vi(p); let x = 0; for (let j = 0; j < k; j++) { x += QraFine10.vi(p); e.push(x); c.push(QraFine10.vi(p)); } }
      rows.push(prev = [e, c]);
    }
    this.cells.set(i, rows); return rows;
  }
  /** codes of the squares col0 <= col < col1, row0 <= row < row1 of the cell; null = not a border cell */
  async area(key, col0, col1, row0, row1) {
    const rows = await this.cell(key); if (!rows) return null;
    const out = new Set();
    for (let r = row0; r < row1; r++) { const [e, c] = rows[r]; for (let i = 0, s = 0; i < e.length && s < col1; s = e[i], i++) if (e[i] > col0) for (const k of this.combos[c[i]]) out.add(k); }
    return [...out].sort((a, b) => a - b);
  }
  async square(key, col, row) { return this.area(key, col, col + 1, row, row + 1); }
}
if (typeof module !== 'undefined') module.exports = QraFine10;
