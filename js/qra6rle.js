// Reader for the QRA6RLE files (qra_osm.bin, cq_osm.bin, itu_osm.bin): 2-, 4- or 6-character Maidenhead locator ->
// code(s) (DXCC entity, CQ zone or ITU zone). Reads both versions: QRA6RLE2 (compact, deflate-compressed row groups;
// needs DecompressionStream: every current browser, Node 18+) and the older QRA6RLE1. No dependencies.
//   const q = await Qra6Rle.load('data/cq_osm.bin');   q.lookup('JN97KM')  // [15]   q.lookup('JN')  // [14, 15, ...]
//   from bytes you already have: const q = await Qra6Rle.create(arrayBuffer);
// Format: see README.md. MIT license.
class Qra6Rle {
  static async load(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(url + ': HTTP ' + r.status);
    return Qra6Rle.create(await r.arrayBuffer());
  }
  static async create(buf) {
    const u = new Uint8Array(buf), magic = String.fromCharCode(...u.slice(0, 8));
    if (magic === 'QRA6RLE1') return new Qra6Rle(buf);
    if (magic !== 'QRA6RLE2') throw new Error('not a QRA6RLE file');
    const dv = new DataView(buf), ng = dv.getUint32(20, true), D = 24 + 4 * (ng + 1), groups = [];
    for (let g = 0; g < ng; g++) {
      const a = D + dv.getUint32(24 + 4 * g, true), e = D + dv.getUint32(28 + 4 * g, true);
      const s = new Blob([u.subarray(a, e)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      groups.push(new Uint8Array(await new Response(s).arrayBuffer()));
    }
    return new Qra6Rle(buf, groups);
  }
  constructor(buf, groups) {
    const u = new Uint8Array(buf), dv = new DataView(buf), magic = String.fromCharCode(...u.slice(0, 8));
    this.u = u; this.rows = dv.getUint32(8, true); this.cache = new Map();
    const ncombos = dv.getUint32(12, true);
    let coff;
    if (magic === 'QRA6RLE1') {
      this.v = 1; coff = dv.getUint32(16, true); this.roff = dv.getUint32(20, true);
      this.rowStart = new Uint32Array(this.rows + 1);
      for (let i = 0; i <= this.rows; i++) this.rowStart[i] = dv.getUint32(24 + 4 * i, true);
    } else if (magic === 'QRA6RLE2') {
      if (!groups) throw new Error('QRA6RLE2: use await Qra6Rle.create(buffer) or Qra6Rle.load(url)');
      this.v = 2; this.K = dv.getUint32(16, true); this.groups = groups;
      const ng = dv.getUint32(20, true); coff = 24 + 4 * (ng + 1) + dv.getUint32(24 + 4 * ng, true);
    } else throw new Error('not a QRA6RLE file');
    this.combos = [[]]; const p = { p: coff, b: u };
    for (let i = 0; i < ncombos; i++) { const n = Qra6Rle.vi(p), c = []; for (let k = 0; k < n; k++) c.push(Qra6Rle.vi(p)); this.combos.push(c); }
  }
  static vi(p) { let v = 0, s = 0, b; do { b = p.b[p.p++]; v += (b & 127) * 2 ** s; s += 7; } while (b >= 128); return v; }
  /** row y as segments covering x = 0..4319: [ends (Int32Array, east end + 1), combo ids]; combo 0 = no code */
  row(y) {
    let r = this.cache.get(y);
    if (r) return r;
    if (this.v === 1) {
      const e = [], c = [], a = this.rowStart[y], z = this.rowStart[y + 1]; let x = 0;
      if (z > a) {
        const p = { p: this.roff + a, b: this.u }, n = Qra6Rle.vi(p);
        for (let i = 0; i < n; i++) {
          const sk = Qra6Rle.vi(p), len = Qra6Rle.vi(p), id = Qra6Rle.vi(p);
          if (sk) { x += sk; e.push(x); c.push(0); }
          x += len; e.push(x); c.push(id);
        }
      }
      if (x < 4320) { e.push(4320); c.push(0); }
      r = [Int32Array.from(e), c]; this.cache.set(y, r); return r;
    }
    const g = Math.floor(y / this.K), y0 = g * this.K, p = { p: 0, b: this.groups[g] };   // decode the whole group
    let prev = null;
    for (let yy = y0; yy < Math.min(y0 + this.K, this.rows); yy++) {
      let e = [], c = [];
      if (!prev) { const n = Qra6Rle.vi(p); let x = 0; for (let i = 0; i < n; i++) { x += Qra6Rle.vi(p); e.push(x); c.push(Qra6Rle.vi(p)); } }
      else {
        let op = Qra6Rle.vi(p);
        if (op === 3) { e = prev[0]; c = prev[1]; }
        else {
          let i = 0, x = 0;
          while (op !== 4) {
            const n = Qra6Rle.vi(p);
            if (op === 0) for (let k = 0; k < n; k++, i++) { const z = Qra6Rle.vi(p); x = prev[0][i] + (z % 2 ? -(z + 1) / 2 : z / 2); e.push(x); c.push(prev[1][i]); }
            else if (op === 1) i += n;
            else for (let k = 0; k < n; k++) { x += Qra6Rle.vi(p); e.push(x); c.push(Qra6Rle.vi(p)); }
            op = Qra6Rle.vi(p);
          }
        }
      }
      prev = [e instanceof Int32Array ? e : Int32Array.from(e), c]; this.cache.set(yy, prev);
    }
    return this.cache.get(y);
  }
  /** codes of the cell x (0..4319 west to east), y (0..4319 south to north) */
  at(x, y) {
    if (y < 0 || y >= this.rows) return [];
    const [e, c] = this.row(y); let lo = 0, hi = e.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (e[m] > x) hi = m; else lo = m + 1; }
    return this.combos[c[lo]] || [];
  }
  static cellXY(loc) {
    const l = String(loc).trim().toUpperCase().slice(0, 6);
    if (!/^[A-R]{2}[0-9]{2}[A-X]{2}$/.test(l)) return null;
    const c = i => l.charCodeAt(i) - 65;
    return [c(0) * 240 + +l[2] * 24 + c(4), c(1) * 240 + +l[3] * 24 + c(5)];
  }
  /** the cell range of a 2-character field, a 4-character square or a 6-character cell (8 / 10 characters: the
   *  first 6 count): [x0, x1, y0, y1] (x0 <= x < x1), or null when the locator is invalid */
  static range(loc) {
    const l = String(loc).trim().toUpperCase();
    if (/^[A-R]{2}$/.test(l)) { const x = (l.charCodeAt(0) - 65) * 240, y = (l.charCodeAt(1) - 65) * 240; return [x, x + 240, y, y + 240]; }
    if (/^[A-R]{2}[0-9]{2}$/.test(l)) { const x = (l.charCodeAt(0) - 65) * 240 + +l[2] * 24, y = (l.charCodeAt(1) - 65) * 240 + +l[3] * 24; return [x, x + 24, y, y + 24]; }
    if (!/^[A-R]{2}[0-9]{2}[A-X]{2}(?:[0-9]{2}(?:[A-X]{2})?)?$/.test(l)) return null;
    const xy = Qra6Rle.cellXY(l); return [xy[0], xy[0] + 1, xy[1], xy[1] + 1];
  }
  static valid(loc) { return Qra6Rle.range(loc) !== null; }
  /** codes of the field / square / cell: every code whose area it overlaps, sorted; [] = none / invalid */
  lookup(loc) {
    const r = Qra6Rle.range(loc);
    if (!r) return [];
    const [x0, x1, y0, y1] = r, out = new Set();
    for (let y = y0; y < y1 && y < this.rows; y++) {
      const [e, c] = this.row(y);
      for (let i = 0, s = 0; i < e.length && s < x1; s = e[i], i++) if (e[i] > x0 && c[i]) for (const k of this.combos[c[i]] || []) out.add(k);
    }
    return [...out].sort((a, b) => a - b);
  }
}
if (typeof module !== 'undefined') module.exports = Qra6Rle;
