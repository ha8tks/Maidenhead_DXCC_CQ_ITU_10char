// Maidenhead locator of 2, 4, 6, 8 or 10 characters -> code(s): DXCC entity, CQ zone or ITU zone, in the browser or
// in Node 18+. Needs qra6rle.js (the 6-character .bin) and qrafine10.js (the 10-character border squares).
//   const q = await Qra10.load('data/qra_osm.bin', 'data/qra_osm_fine10.bin');
//   await q.lookup('JN97KM45AB')   // [239]
// A 6-character cell inside one area is answered from the .bin; in a border or coast cell the fine10 file holds the
// owner(s) of each of its 240 x 240 10-character squares (an 8-character locator there gets every code of its
// 24 x 24 squares). Format: README.md. MIT license.
class Qra10 {
  static async load(bin, fine10) {
    const [c, f] = await Promise.all([Qra6Rle.load(bin), QraFine10.open(fine10)]);
    return new Qra10(c, f);
  }
  constructor(coarse, fine) { this.coarse = coarse; this.fine = fine; }
  static valid(loc) { return /^[A-R]{2}(?:\d\d(?:[A-X]{2}(?:\d\d(?:[A-X]{2})?)?)?)?$/.test(String(loc).trim().toUpperCase()); }
  /** codes of the locator, sorted; [] = none (for DXCC: not on land) or invalid locator; .fine on the result: true when
   *  the answer came from the 10-character border squares */
  async lookup(loc) {
    const l = String(loc).trim().toUpperCase();
    if (!Qra10.valid(l)) return [];
    if (l.length <= 6) return this.coarse.lookup(l);
    const x = (l.charCodeAt(0) - 65) * 240 + +l[2] * 24 + l.charCodeAt(4) - 65, y = (l.charCodeAt(1) - 65) * 240 + +l[3] * 24 + l.charCodeAt(5) - 65;
    let c0 = +l[6] * 24, r0 = +l[7] * 24, k = 24;
    if (l.length === 10) { c0 += l.charCodeAt(8) - 65; r0 += l.charCodeAt(9) - 65; k = 1; }
    const f = await this.fine.area(y * 4320 + x, c0, c0 + k, r0, r0 + k);
    if (!f) return this.coarse.lookup(l.slice(0, 6));   // not a border cell: the whole cell has the same owner(s)
    f.fine = true;
    return f;
  }
}
if (typeof module !== 'undefined') module.exports = Qra10;
