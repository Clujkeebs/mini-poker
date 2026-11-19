'use strict';
// Generic 5-reel video slot engine: weighted reel strips, left-to-right line pays,
// wild substitution, scatter pays + free spins, expanding wilds, multipliers.
const LINES20 = [
  [1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0], [2, 1, 0, 1, 2],
  [0, 0, 1, 2, 2], [2, 2, 1, 0, 0], [1, 0, 0, 0, 1], [1, 2, 2, 2, 1], [0, 1, 1, 1, 0],
  [2, 1, 1, 1, 2], [1, 0, 1, 2, 1], [1, 2, 1, 0, 1], [0, 1, 0, 1, 0], [2, 1, 2, 1, 2],
  [1, 1, 0, 1, 1], [1, 1, 2, 1, 1], [0, 2, 0, 2, 0], [2, 0, 2, 0, 2], [0, 2, 2, 2, 0],
];

function buildStrip(weights, seed) {
  const s = [];
  for (const [k, n] of Object.entries(weights)) for (let i = 0; i < n; i++) s.push(k);
  for (let i = s.length - 1, x = seed; i > 0; i--) { x = (x * 16807) % 2147483647; const j = x % (i + 1); [s[i], s[j]] = [s[j], s[i]]; }
  return s;
}

class SlotMachine {
  // def: { reels: [weights per reel], pays: {sym: {3,4,5}}, wild, scatter, scatterPays: {3,4,5}, freeSpins: {3,4,5},
  //        freeMult, lines, expandingWild (bool), wildMult }
  constructor(def) {
    this.def = def;
    this.strips = def.reels.map((w, i) => buildStrip(w, 7 + i * 101));
    this.lines = (def.lines || LINES20).slice(0, def.lineCount || 20);
  }
  spin(rand = Math.random) {
    const stops = this.strips.map(st => Math.floor(rand() * st.length));
    return this.evaluate(stops);
  }
  grid(stops) { return stops.map((st, r) => [0, 1, 2].map(row => this.strips[r][(st + row) % this.strips[r].length])); }
  // Returns { grid, wins:[{line, sym, count, pays}], scatter:{count, pays, spins}, total (in line-bet units), expanded:[reels] }
  evaluate(stops, { free = false } = {}) {
    const d = this.def;
    let grid = this.grid(stops);
    const expanded = [];
    if (d.expandingWild) {
      grid = grid.map((col, r) => {
        if (r > 0 && r < 4 && col.includes(d.wild)) { expanded.push(r); return [d.wild, d.wild, d.wild]; }
        return col;
      });
    }
    const wins = [];
    this.lines.forEach((ln, li) => {
      const syms = ln.map((row, r) => grid[r][row]);
      // the symbol this line pays for: first non-wild (or wild itself if all wild)
      let base = syms.find(s => s !== d.wild && s !== d.scatter);
      if (!base) base = d.wild;
      if (base === d.scatter) return;
      let count = 0, wildsInWin = 0;
      for (const s of syms) {
        if (s === base || (s === d.wild && base !== d.scatter)) { count++; if (s === d.wild) wildsInWin++; } else break;
      }
      // a pure-wild run can pay more as wilds than as the following symbol
      let pays = (d.pays[base] && d.pays[base][count]) || 0;
      let lead = 0; for (const s of syms) { if (s === d.wild) lead++; else break; }
      const wildPay = (d.pays[d.wild] && d.pays[d.wild][lead]) || 0;
      let sym = base;
      if (wildPay > pays) { pays = wildPay; count = lead; sym = d.wild; }
      if (pays && d.wildMult && wildsInWin && sym !== d.wild) pays *= d.wildMult;
      if (pays) wins.push({ line: li, sym, count, pays });
    });
    let scount = 0;
    for (const col of this.grid(stops)) for (const s of col) if (s === d.scatter) scount++;
    const scatter = { count: scount, pays: (d.scatterPays && d.scatterPays[scount]) || 0, spins: (d.freeSpins && d.freeSpins[scount]) || 0 };
    const lineTotal = wins.reduce((a, w) => a + w.pays, 0);
    const mult = free ? (d.freeMult || 1) : 1;
    // scatter pays are multiples of the TOTAL bet; convert to line-bet units
    const total = (lineTotal + scatter.pays * this.lines.length) * mult;
    return { stops, grid, wins, scatter, total, expanded, mult };
  }
  // Monte Carlo return-to-player (fraction of total bet)
  rtp(n = 400000) {
    let won = 0, bet = 0;
    for (let i = 0; i < n; i++) {
      bet += this.lines.length;
      let r = this.spin();
      won += r.total;
      let free = r.scatter.spins, guard = 0;
      while (free > 0 && guard++ < 500) {
        free--;
        const f = this.evaluate(this.strips.map(st => Math.floor(Math.random() * st.length)), { free: true });
        won += f.total; free += f.scatter.spins;
      }
    }
    return won / bet;
  }
}

module.exports = { SlotMachine, LINES20, buildStrip };
