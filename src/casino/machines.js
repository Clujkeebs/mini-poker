'use strict';
// Slot machine definitions (art, paytables, reel weights). Payback tuned with slotengine.rtp().
const { SlotMachine } = require('./slotengine');

// symbol art: 3 lines; drawn centered in each reel cell
const ART = {
  dragon: { W: { name: 'DRAGON', art: ['▗▄▟▙▄▖', 'DRAGON', '▝▀▜▛▀▘'], fg: [255, 225, 120], bg: [160, 20, 30] },
            S: { name: 'BONUS', art: ['✦ ✦ ✦', 'BONUS', '✦ ✦ ✦'], fg: [255, 255, 255], bg: [120, 40, 200] },
            C: { name: 'CROWN', art: ['▲ ▲ ▲', '▐███▌', 'CROWN'], fg: [255, 215, 80], bg: [70, 40, 10] },
            G: { name: 'GEM', art: [' ▄█▄ ', '▀███▀', '  ▀  '], fg: [90, 230, 255], bg: [10, 50, 90] },
            O: { name: 'GOLD', art: ['●●●●', '●GOLD●', '●●●●'], fg: [255, 200, 60], bg: [80, 60, 10] },
            A: { name: 'A', art: ['', ' A ', ''], fg: [255, 120, 120], bg: [40, 20, 28] },
            K: { name: 'K', art: ['', ' K ', ''], fg: [120, 200, 255], bg: [20, 30, 44] },
            Q: { name: 'Q', art: ['', ' Q ', ''], fg: [180, 140, 255], bg: [30, 22, 44] },
            J: { name: 'J', art: ['', ' J ', ''], fg: [120, 240, 160], bg: [18, 36, 26] },
            T: { name: '10', art: ['', '10', ''], fg: [255, 210, 120], bg: [40, 32, 18] } },
  neon:   { W: { name: 'WILD', art: ['╔════╗', 'WILD', '╚════╝'], fg: [255, 255, 255], bg: [255, 40, 160] },
            S: { name: 'BONUS', art: ['★ ★ ★', 'BONUS', '★ ★ ★'], fg: [20, 20, 20], bg: [255, 230, 60] },
            C: { name: 'CHERRY', art: ['  ╱╲ ', ' ●  ●', 'CHERRY'], fg: [255, 70, 90], bg: [30, 10, 40] },
            G: { name: 'DIAMOND', art: [' ▄▀▄ ', '▐◆◆◆▌', ' ▀▄▀ '], fg: [80, 255, 240], bg: [10, 20, 50] },
            O: { name: 'BELL', art: [' ▄█▄ ', '▐███▌', '▀▀█▀▀'], fg: [255, 220, 60], bg: [40, 20, 60] },
            A: { name: 'BAR', art: ['▄▄▄▄▄', ' BAR ', '▀▀▀▀▀'], fg: [255, 255, 255], bg: [40, 40, 60] },
            K: { name: 'LEMON', art: [' ▄▄▄ ', '█████', ' ▀▀▀ '], fg: [250, 240, 80], bg: [40, 40, 10] },
            Q: { name: 'PLUM', art: [' ▄▄▄ ', '█████', ' ▀▀▀ '], fg: [190, 90, 255], bg: [30, 10, 40] },
            J: { name: 'ORANGE', art: [' ▄▄▄ ', '█████', ' ▀▀▀ '], fg: [255, 150, 40], bg: [40, 20, 10] },
            T: { name: 'MELON', art: ['▄▄▄▄▄', '█▓▓▓█', '▀▀▀▀▀'], fg: [90, 220, 90], bg: [10, 36, 14] } },
  pharaoh: { W: { name: 'WILD', art: ['  ▲  ', ' GOLD', '  ▼  '], fg: [255, 230, 120], bg: [150, 110, 10] },
            S: { name: 'SCARAB', art: [' ✦✦✦ ', 'SCARAB', ' ✦✦✦ '], fg: [255, 255, 255], bg: [90, 40, 160] },
            C: { name: 'PHARAOH', art: [' ▄█▄ ', '▐███▌', 'PHARAOH'.slice(0, 7)], fg: [255, 215, 80], bg: [80, 50, 10] },
            G: { name: 'ANKH', art: ['  ║  ', ' ═╬═ ', '  ║  '], fg: [90, 230, 255], bg: [10, 50, 90] },
            O: { name: 'GOLD', art: ['●●●●', '●GOLD●', '●●●●'], fg: [255, 200, 60], bg: [80, 60, 10] },
            A: { name: 'A', art: ['', ' A ', ''], fg: [255, 120, 120], bg: [40, 20, 28] },
            K: { name: 'K', art: ['', ' K ', ''], fg: [120, 200, 255], bg: [20, 30, 44] },
            Q: { name: 'Q', art: ['', ' Q ', ''], fg: [180, 140, 255], bg: [30, 22, 44] },
            J: { name: 'J', art: ['', ' J ', ''], fg: [120, 240, 160], bg: [18, 36, 26] },
            T: { name: '10', art: ['', '10', ''], fg: [255, 210, 120], bg: [40, 32, 18] } },
  clover:  { W: { name: 'WILD', art: [' ♣♣♣ ', 'WILD×3', ' ♣♣♣ '], fg: [120, 255, 140], bg: [20, 90, 40] },
            S: { name: 'BONUS', art: [' ★ ★ ', 'BONUS', ' ★ ★ '], fg: [20, 20, 20], bg: [255, 230, 60] },
            C: { name: 'POT', art: [' ▄█▄ ', '▐███▌', '  POT '], fg: [255, 215, 80], bg: [80, 50, 10] },
            G: { name: 'COIN', art: [' ▄▀▄ ', '▐◆◆◆▌', ' ▀▄▀ '], fg: [255, 220, 60], bg: [70, 50, 10] },
            O: { name: 'RAINBOW', art: [' ▄▀▄ ', '▐███▌', 'RAINBOW'.slice(0,7)], fg: [120, 255, 200], bg: [10, 60, 40] },
            A: { name: 'A', art: ['', ' A ', ''], fg: [255, 120, 120], bg: [40, 20, 28] },
            K: { name: 'K', art: ['', ' K ', ''], fg: [120, 200, 255], bg: [20, 30, 44] },
            Q: { name: 'Q', art: ['', ' Q ', ''], fg: [180, 140, 255], bg: [30, 22, 44] },
            J: { name: 'J', art: ['', ' J ', ''], fg: [120, 240, 160], bg: [18, 36, 26] },
            T: { name: '10', art: ['', '10', ''], fg: [255, 210, 120], bg: [40, 32, 18] } },
  cosmic:  { W: { name: 'WILD', art: [' ★ ★ ', 'WILD×2', ' ★ ★ '], fg: [255, 240, 120], bg: [30, 40, 120] },
            S: { name: 'NOVA', art: [' ✦✦✦ ', 'NOVA', ' ✦✦✦ '], fg: [255, 255, 255], bg: [120, 40, 180] },
            C: { name: 'GEM', art: [' ▄█▄ ', '▀███▀', '  ▀  '], fg: [90, 230, 255], bg: [10, 50, 90] },
            G: { name: 'CRYSTAL', art: [' ▄▀▄ ', '▐◆◆◆▌', ' ▀▄▀ '], fg: [180, 140, 255], bg: [30, 20, 70] },
            O: { name: 'ORB', art: [' ▄█▄ ', '▐███▌', '  ▀  '], fg: [120, 255, 200], bg: [10, 60, 50] },
            A: { name: 'A', art: ['', ' A ', ''], fg: [255, 120, 120], bg: [40, 20, 28] },
            K: { name: 'K', art: ['', ' K ', ''], fg: [120, 200, 255], bg: [20, 30, 44] },
            Q: { name: 'Q', art: ['', ' Q ', ''], fg: [180, 140, 255], bg: [30, 22, 44] },
            J: { name: 'J', art: ['', ' J ', ''], fg: [120, 240, 160], bg: [18, 36, 26] },
            T: { name: '10', art: ['', '10', ''], fg: [255, 210, 120], bg: [40, 32, 18] } },

};


const MACHINES = [
  {
    id: 'lucky', name: 'Lucky Sevens', kind: 'classic', tag: '3 reels · 98% payback',
    blurb: 'The original. Simple, fast, generous.', colors: { cab: [[40, 6, 30], [10, 2, 12]], accent: [255, 205, 60] },
  },
  {
    id: 'dragon', name: "Dragon's Hoard", kind: 'video', tag: '5 reels · free spins ×3',
    blurb: 'Dragon WILDs double line wins. 3+ BONUS = free spins with every win tripled.',
    colors: { cab: [[60, 8, 8], [14, 2, 2]], accent: [255, 170, 40] }, art: ART.dragon,
    def: {
      wild: 'W', scatter: 'S', wildMult: 2, freeMult: 3,
      pays: { W: { 3: 60, 4: 250, 5: 2500 }, C: { 3: 50, 4: 150, 5: 600 }, G: { 3: 38, 4: 100, 5: 380 }, O: { 3: 25, 4: 75, 5: 250 }, A: { 3: 12, 4: 38, 5: 150 }, K: { 3: 12, 4: 30, 5: 125 }, Q: { 3: 10, 4: 25, 5: 100 }, J: { 3: 8, 4: 20, 5: 75 }, T: { 3: 8, 4: 20, 5: 60 } },
      scatterPays: { 3: 2, 4: 10, 5: 50 }, freeSpins: { 3: 10, 4: 15, 5: 25 },
      reels: [0, 1, 2, 3, 4].map(r => ({ W: r === 0 ? 0 : 2, S: 2, C: 3, G: 4, O: 5, A: 7, K: 8, Q: 8, J: 9, T: 9 })),
    },
  },
  {
    id: 'neon', name: 'Neon Nights', kind: 'video', tag: '5 reels · expanding wilds',
    blurb: 'WILDs on the middle reels expand to fill the whole reel. Free spins pay double.',
    colors: { cab: [[10, 6, 40], [2, 2, 12]], accent: [255, 60, 200] }, art: ART.neon,
    def: {
      wild: 'W', scatter: 'S', expandingWild: true, freeMult: 2,
      pays: { W: { 3: 50, 4: 200, 5: 1300 }, C: { 3: 44, 4: 140, 5: 560 }, G: { 3: 35, 4: 110, 5: 420 }, O: { 3: 28, 4: 84, 5: 280 }, A: { 3: 17, 4: 52, 5: 210 }, K: { 3: 17, 4: 44, 5: 175 }, Q: { 3: 14, 4: 35, 5: 140 }, J: { 3: 10, 4: 28, 5: 105 }, T: { 3: 10, 4: 28, 5: 88 } },
      scatterPays: { 3: 2, 4: 8, 5: 40 }, freeSpins: { 3: 8, 4: 12, 5: 20 },
      reels: [0, 1, 2, 3, 4].map(r => ({ W: r >= 1 && r <= 3 ? 1 : 0, S: 2, C: 3, G: 4, O: 5, A: 7, K: 8, Q: 8, J: 9, T: 10 })),
    },
  },

  {
    id: 'pharaoh', name: "Pharaoh's Tomb", kind: 'video', tag: '5 reels · expanding wilds ×2',
    blurb: 'GOLD WILDs on the middle reels expand to fill the reel. 3+ SCARAB = free spins, every win doubled.',
    colors: { cab: [[90, 70, 10], [20, 14, 4]], accent: [255, 215, 90] }, art: ART.pharaoh,
    def: {
      wild: 'W', scatter: 'S', expandingWild: true, freeMult: 2,
      pays: { W: { 3: 57, 4: 227, 5: 1443 }, C: { 3: 50, 4: 155, 5: 619 }, G: { 3: 37, 4: 108, 5: 412 }, O: { 3: 29, 4: 83, 5: 268 }, A: { 3: 16, 4: 50, 5: 196 }, K: { 3: 16, 4: 41, 5: 165 }, Q: { 3: 13, 4: 33, 5: 134 }, J: { 3: 9, 4: 27, 5: 103 }, T: { 3: 9, 4: 27, 5: 83 } },
      scatterPays: { 3: 2, 4: 8, 5: 40 }, freeSpins: { 3: 9, 4: 13, 5: 22 },
      reels: [0, 1, 2, 3, 4].map(r => ({ W: r >= 1 && r <= 3 ? 1 : 0, S: 2, C: 3, G: 4, O: 5, A: 7, K: 8, Q: 8, J: 9, T: 10 })),
    },
  },
  {
    id: 'clover', name: 'Lucky Clover', kind: 'video', tag: '5 reels · wilds pay ×3',
    blurb: 'WILD clovers triple any line they join. 3+ BONUS = free spins with every win tripled.',
    colors: { cab: [[10, 60, 30], [2, 14, 8]], accent: [120, 255, 140] }, art: ART.clover,
    def: {
      wild: 'W', scatter: 'S', wildMult: 2, freeMult: 3,
      pays: { W: { 3: 33, 4: 133, 5: 773 }, C: { 3: 29, 4: 94, 5: 375 }, G: { 3: 22, 4: 66, 5: 254 }, O: { 3: 18, 4: 51, 5: 171 }, A: { 3: 10, 4: 31, 5: 121 }, K: { 3: 10, 4: 27, 5: 105 }, Q: { 3: 9, 4: 22, 5: 86 }, J: { 3: 6, 4: 18, 5: 64 }, T: { 3: 6, 4: 18, 5: 51 } },
      scatterPays: { 3: 2, 4: 10, 5: 50 }, freeSpins: { 3: 10, 4: 15, 5: 25 },
      reels: [0, 1, 2, 3, 4].map(r => ({ W: 2, S: 2, C: 3, G: 4, O: 5, A: 7, K: 8, Q: 8, J: 9, T: 9 })),
    },
  },
  {
    id: 'cosmic', name: 'Cosmic Gems', kind: 'video', tag: '5 reels · wilds pay ×2',
    blurb: 'WILD stars double any line they join. 3+ NOVA = free spins with every win tripled.',
    colors: { cab: [[20, 20, 80], [4, 4, 20]], accent: [120, 180, 255] }, art: ART.cosmic,
    def: {
      wild: 'W', scatter: 'S', wildMult: 2, freeMult: 3,
      pays: { W: { 3: 46, 4: 191, 5: 1908 }, C: { 3: 38, 4: 115, 5: 458 }, G: { 3: 29, 4: 76, 5: 290 }, O: { 3: 19, 4: 57, 5: 191 }, A: { 3: 9, 4: 29, 5: 115 }, K: { 3: 9, 4: 23, 5: 95 }, Q: { 3: 8, 4: 19, 5: 76 }, J: { 3: 6, 4: 15, 5: 57 }, T: { 3: 6, 4: 15, 5: 46 } },
      scatterPays: { 3: 2, 4: 10, 5: 50 }, freeSpins: { 3: 10, 4: 15, 5: 25 },
      reels: [0, 1, 2, 3, 4].map(r => ({ W: 2, S: 2, C: 3, G: 4, O: 5, A: 7, K: 8, Q: 8, J: 9, T: 9 })),
    },
  },

];

// Scale line pays so each video machine lands near its target payback.
const TARGET = 0.975;
function tune(m, iters = 3) {
  for (let k = 0; k < iters; k++) {
    const sm = new SlotMachine(m.def);
    const r = sm.rtp(120000);
    const f = TARGET / r;
    for (const p of Object.values(m.def.pays)) for (const n of Object.keys(p)) p[n] = Math.max(1, Math.round(p[n] * f * 10) / 10);
  }
}

module.exports = { MACHINES, tune, ART };
