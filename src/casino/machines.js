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


// card ranks shared by the newer machines, tinted to each theme
const ranks = (a, k, q, j, t) => ({
  A: { name: 'A', art: ['', ' A ', ''], fg: a[0], bg: a[1] }, K: { name: 'K', art: ['', ' K ', ''], fg: k[0], bg: k[1] },
  Q: { name: 'Q', art: ['', ' Q ', ''], fg: q[0], bg: q[1] }, J: { name: 'J', art: ['', ' J ', ''], fg: j[0], bg: j[1] },
  T: { name: '10', art: ['', '10', ''], fg: t[0], bg: t[1] },
});
Object.assign(ART, {
  viking: Object.assign({ W: { name: 'WILD', art: ['▄▀▀▀▄', 'ODIN', '▀▄▄▄▀'], fg: [255, 255, 255], bg: [40, 90, 150] },
    S: { name: 'RUNE', art: ['ᚱ ᚢ ᚾ', 'RUNES', 'ᛖ ᛋ ᚦ'], fg: [120, 240, 255], bg: [20, 40, 70] },
    C: { name: 'AXE', art: ['▄██▄ ', ' ▐▌  ', ' ▐▌  '], fg: [220, 230, 240], bg: [60, 30, 20] },
    G: { name: 'SHIELD', art: ['▄███▄', '██◆██', ' ▀█▀ '], fg: [255, 200, 80], bg: [90, 20, 20] },
    O: { name: 'SHIP', art: ['  ▲  ', '▄███▄', '▀▀▀▀▀'], fg: [230, 190, 130], bg: [20, 50, 80] } },
    ranks([[255, 140, 120], [40, 20, 20]], [[150, 200, 255], [20, 28, 44]], [[200, 200, 220], [30, 30, 40]], [[150, 230, 200], [18, 36, 30]], [[230, 200, 150], [40, 32, 22]])),
  candy: Object.assign({ W: { name: 'WILD', art: ['◖███◗', 'SWEET', '◖███◗'], fg: [255, 255, 255], bg: [255, 90, 180] },
    S: { name: 'BONUS', art: ['✿ ✿ ✿', 'BONUS', '✿ ✿ ✿'], fg: [80, 20, 60], bg: [255, 220, 120] },
    C: { name: 'LOLLY', art: [' ▄█▄ ', ' ▀█▀ ', '  ║  '], fg: [255, 120, 200], bg: [60, 20, 50] },
    G: { name: 'CUPCAKE', art: [' ▄▄▄ ', '▐▓▓▓▌', ' ███ '], fg: [255, 170, 220], bg: [70, 30, 40] },
    O: { name: 'DONUT', art: [' ▄▀▄ ', '█ ◦ █', ' ▀▄▀ '], fg: [255, 200, 120], bg: [60, 30, 20] } },
    ranks([[255, 140, 190], [50, 20, 40]], [[160, 220, 255], [24, 30, 50]], [[220, 170, 255], [36, 24, 50]], [[170, 255, 200], [20, 40, 30]], [[255, 230, 140], [44, 36, 20]])),
  ocean: Object.assign({ W: { name: 'WILD', art: ['≈≈≈≈≈', 'PEARL', '≈≈≈≈≈'], fg: [255, 255, 255], bg: [20, 140, 170] },
    S: { name: 'CHEST', art: ['▄▄▄▄▄', '█$$$█', '▀▀▀▀▀'], fg: [255, 215, 80], bg: [70, 40, 10] },
    C: { name: 'SHARK', art: ['  ▲  ', '▄███▄', 'SHARK'], fg: [200, 220, 240], bg: [10, 40, 70] },
    G: { name: 'OCTO', art: [' ▄█▄ ', '▐███▌', '╱╲╱╲╱'], fg: [255, 120, 160], bg: [40, 10, 50] },
    O: { name: 'FISH', art: ['     ', '◁███▷', '     '], fg: [255, 180, 60], bg: [10, 60, 90] } },
    ranks([[255, 150, 150], [20, 30, 50]], [[120, 220, 255], [10, 34, 54]], [[180, 200, 255], [20, 30, 60]], [[120, 255, 210], [10, 44, 44]], [[255, 230, 160], [30, 40, 50]])),
  samurai: Object.assign({ W: { name: 'WILD', art: ['╲   ╱', 'BLADE', '╱   ╲'], fg: [255, 255, 255], bg: [180, 20, 40] },
    S: { name: 'SAKURA', art: ['❀ ❀ ❀', 'SAKURA', '❀ ❀ ❀'], fg: [255, 200, 220], bg: [80, 20, 50] },
    C: { name: 'MASK', art: ['▄▀▀▀▄', '█◣ ◢█', ' ▀▄▀ '], fg: [255, 80, 80], bg: [30, 10, 10] },
    G: { name: 'FAN', art: ['╲│╱│╲', ' ▀█▀ ', '  ▀  '], fg: [255, 200, 90], bg: [60, 10, 20] },
    O: { name: 'LANTERN', art: [' ▄█▄ ', '▐▓▓▓▌', ' ▀█▀ '], fg: [255, 160, 60], bg: [50, 20, 10] } },
    ranks([[255, 120, 120], [40, 14, 18]], [[230, 230, 240], [30, 30, 36]], [[255, 180, 200], [40, 20, 30]], [[200, 230, 160], [26, 36, 20]], [[255, 210, 140], [44, 30, 18]])),
  saloon: Object.assign({ W: { name: 'WILD', art: [' ▄█▄ ', '▀███▀', 'SHERIFF'.slice(0, 7)], fg: [255, 230, 120], bg: [120, 70, 20] },
    S: { name: 'WANTED', art: ['┌───┐', 'WANTED', '└───┘'], fg: [40, 20, 10], bg: [230, 200, 140] },
    C: { name: 'GOLD', art: [' ▄▄▄ ', '█████', 'NUGGET'.slice(0, 6)], fg: [255, 210, 60], bg: [60, 40, 10] },
    G: { name: 'BOOT', art: [' ██  ', ' ██  ', ' ████'], fg: [200, 140, 80], bg: [40, 24, 12] },
    O: { name: 'CACTUS', art: ['▐ █ ▌', '▀███▀', '  █  '], fg: [120, 220, 100], bg: [50, 40, 20] } },
    ranks([[255, 150, 110], [50, 30, 20]], [[230, 200, 150], [44, 32, 20]], [[255, 220, 170], [50, 36, 24]], [[200, 220, 150], [36, 36, 20]], [[255, 190, 120], [52, 34, 18]])),
  fruit: Object.assign({ W: { name: 'WILD', art: ['7 7 7', 'WILD', '7 7 7'], fg: [255, 255, 255], bg: [220, 30, 50] },
    S: { name: 'STAR', art: ['  ★  ', '★STAR★', '  ★  '], fg: [40, 20, 0], bg: [255, 220, 60] },
    C: { name: 'CHERRY', art: ['  ╱╲ ', ' ●  ●', 'CHERRY'], fg: [255, 60, 80], bg: [40, 10, 20] },
    G: { name: 'MELON', art: ['▄▄▄▄▄', '█▓▓▓█', '▀▀▀▀▀'], fg: [90, 220, 90], bg: [10, 40, 14] },
    O: { name: 'GRAPES', art: [' ●●● ', '  ●● ', '   ● '], fg: [190, 100, 255], bg: [30, 10, 40] } },
    ranks([[255, 240, 90], [40, 40, 10]], [[255, 160, 60], [44, 24, 10]], [[255, 120, 120], [44, 16, 16]], [[150, 240, 120], [20, 40, 16]], [[255, 200, 120], [40, 30, 16]])),
});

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
      wild: 'W', scatter: 'S', wildMult: 3, freeMult: 3,
      pays: { W: { 3: 23.6, 4: 95.3, 5: 553.9 }, C: { 3: 20.7, 4: 67.4, 5: 268.6 }, G: { 3: 15.7, 4: 47.2, 5: 182 }, O: { 3: 12.8, 4: 36.5, 5: 122.4 }, A: { 3: 7.1, 4: 22.2, 5: 86.7 }, K: { 3: 7.1, 4: 19.2, 5: 75.3 }, Q: { 3: 6.4, 4: 15.7, 5: 61.6 }, J: { 3: 4.3, 4: 12.8, 5: 45.8 }, T: { 3: 4.3, 4: 12.8, 5: 36.5 } },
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

  {
    id: 'viking', name: 'Viking Raid', kind: 'video', tag: '5 reels · raid free spins',
    blurb: 'ODIN WILDs double any line they join. 3+ RUNES = a raid of free spins, every win tripled.',
    colors: { cab: [[20, 40, 70], [4, 8, 16]], accent: [140, 210, 255] }, art: ART.viking,
    def: {
      wild: 'W', scatter: 'S', wildMult: 2, freeMult: 3,
      pays: { W: { 3: 63.8, 4: 255.2, 5: 2552 }, C: { 3: 51, 4: 153, 5: 612.5 }, G: { 3: 38.3, 4: 102.1, 5: 382.9 }, O: { 3: 25.6, 4: 76.6, 5: 255.2 }, A: { 3: 12.8, 4: 38.3, 5: 153 }, K: { 3: 12.8, 4: 31.8, 5: 127.7 }, Q: { 3: 10.2, 4: 25.6, 5: 102.1 }, J: { 3: 7.7, 4: 20.4, 5: 76.6 }, T: { 3: 7.7, 4: 20.4, 5: 63.8 } },
      scatterPays: { 3: 2, 4: 10, 5: 50 }, freeSpins: { 3: 10, 4: 15, 5: 25 },
      reels: [0, 1, 2, 3, 4].map(r => ({ W: r === 0 ? 0 : 2, S: 2, C: 3, G: 4, O: 5, A: 7, K: 8, Q: 8, J: 9, T: 9 })),
    },
  },
  {
    id: 'candy', name: 'Sugar Rush', kind: 'video', tag: '5 reels · low risk, sweet',
    blurb: 'Lots of small sweet wins. SWEET WILDs on reels 2-4 fill the whole reel. Free spins pay double.',
    colors: { cab: [[80, 20, 60], [20, 4, 16]], accent: [255, 130, 210] }, art: ART.candy,
    def: {
      wild: 'W', scatter: 'S', expandingWild: true, freeMult: 2,
      pays: { W: { 3: 41, 4: 123, 5: 615.6 }, C: { 3: 32.7, 4: 82.2, 5: 307.8 }, G: { 3: 24.6, 4: 61.7, 5: 225.8 }, O: { 3: 20.5, 4: 51.3, 5: 164.1 }, A: { 3: 12.3, 4: 30.7, 5: 102.6 }, K: { 3: 10.3, 4: 24.6, 5: 82.2 }, Q: { 3: 8.3, 4: 20.5, 5: 71.8 }, J: { 3: 6.2, 4: 16.5, 5: 61.7 }, T: { 3: 6.2, 4: 16.5, 5: 51.3 } },
      scatterPays: { 3: 2, 4: 6, 5: 25 }, freeSpins: { 3: 8, 4: 12, 5: 20 },
      reels: [0, 1, 2, 3, 4].map(r => ({ W: r >= 1 && r <= 3 ? 2 : 0, S: 2, C: 4, G: 5, O: 6, A: 7, K: 7, Q: 8, J: 8, T: 8 })),
    },
  },
  {
    id: 'ocean', name: 'Deep Sea Treasure', kind: 'video', tag: '5 reels · pearl wilds ×3',
    blurb: 'PEARL WILDs triple any line they join. 3+ CHESTS = free spins, every win doubled.',
    colors: { cab: [[10, 50, 80], [2, 10, 20]], accent: [90, 230, 255] }, art: ART.ocean,
    def: {
      wild: 'W', scatter: 'S', wildMult: 3, freeMult: 2,
      pays: { W: { 3: 82.9, 4: 332.1, 5: 3113.7 }, C: { 3: 62.4, 4: 207.6, 5: 830.4 }, G: { 3: 49.7, 4: 145.3, 5: 539.7 }, O: { 3: 33.2, 4: 103.8, 5: 352.9 }, A: { 3: 16.5, 4: 52, 5: 207.6 }, K: { 3: 16.5, 4: 41.4, 5: 166.2 }, Q: { 3: 12.5, 4: 33.2, 5: 132.9 }, J: { 3: 10.4, 4: 26.9, 5: 103.8 }, T: { 3: 10.4, 4: 26.9, 5: 82.9 } },
      scatterPays: { 3: 2, 4: 10, 5: 50 }, freeSpins: { 3: 10, 4: 15, 5: 25 },
      reels: [0, 1, 2, 3, 4].map(r => ({ W: r === 0 ? 0 : 1, S: 2, C: 3, G: 4, O: 5, A: 7, K: 8, Q: 8, J: 9, T: 9 })),
    },
  },
  {
    id: 'samurai', name: 'Samurai Spirit', kind: 'video', tag: '5 reels · blade wilds',
    blurb: 'BLADE WILDs slash down the middle reels and fill them. 3+ SAKURA = free spins, every win tripled.',
    colors: { cab: [[70, 10, 20], [14, 2, 6]], accent: [255, 90, 110] }, art: ART.samurai,
    def: {
      wild: 'W', scatter: 'S', expandingWild: true, freeMult: 3,
      pays: { W: { 3: 44.4, 4: 177.5, 5: 1153.5 }, C: { 3: 39, 4: 124.2, 5: 496.9 }, G: { 3: 31, 4: 97.6, 5: 372.7 }, O: { 3: 24.9, 4: 74.5, 5: 248.4 }, A: { 3: 15.1, 4: 46.2, 5: 186.4 }, K: { 3: 15.1, 4: 39, 5: 155.4 }, Q: { 3: 12.4, 4: 31, 5: 124.2 }, J: { 3: 9, 4: 24.9, 5: 93.2 }, T: { 3: 9, 4: 24.9, 5: 78.1 } },
      scatterPays: { 3: 2, 4: 8, 5: 40 }, freeSpins: { 3: 8, 4: 12, 5: 20 },
      reels: [0, 1, 2, 3, 4].map(r => ({ W: r >= 1 && r <= 3 ? 1 : 0, S: 2, C: 3, G: 4, O: 5, A: 7, K: 8, Q: 8, J: 9, T: 10 })),
    },
  },
  {
    id: 'saloon', name: 'Gold Rush Saloon', kind: 'video', tag: '5 reels · high risk',
    blurb: 'Rare wins, huge hits: five SHERIFFS pay 5,000×. WILDs double lines. 3+ WANTED = free spins ×3.',
    colors: { cab: [[70, 40, 14], [16, 8, 2]], accent: [255, 200, 90] }, art: ART.saloon,
    def: {
      wild: 'W', scatter: 'S', wildMult: 2, freeMult: 3,
      pays: { W: { 3: 155.2, 4: 775.4, 5: 7754.3 }, C: { 3: 93.1, 4: 310.2, 5: 1395.9 }, G: { 3: 62.1, 4: 186, 5: 775.4 }, O: { 3: 38.7, 4: 124, 5: 465.3 }, A: { 3: 15.5, 4: 54.3, 5: 217.2 }, K: { 3: 15.5, 4: 46.5, 5: 186 }, Q: { 3: 12.4, 4: 38.7, 5: 155.2 }, J: { 3: 9.3, 4: 31.1, 5: 124 }, T: { 3: 9.3, 4: 31.1, 5: 108.5 } },
      scatterPays: { 3: 2, 4: 10, 5: 60 }, freeSpins: { 3: 10, 4: 15, 5: 25 },
      reels: [0, 1, 2, 3, 4].map(r => ({ W: r === 0 ? 0 : 1, S: 2, C: 2, G: 3, O: 4, A: 8, K: 9, Q: 9, J: 10, T: 10 })),
    },
  },
  {
    id: 'fruit', name: 'Fruit Frenzy', kind: 'video', tag: '5 reels · 777 wilds',
    blurb: 'An old-school fruit machine with five reels. 777 WILDs, 3+ STARS = free spins, wins doubled.',
    colors: { cab: [[60, 10, 20], [14, 2, 4]], accent: [255, 100, 100] }, art: ART.fruit,
    def: {
      wild: 'W', scatter: 'S', freeMult: 2,
      pays: { W: { 3: 83.4, 4: 348.1, 5: 3480.6 }, C: { 3: 55.7, 4: 167.1, 5: 696.1 }, G: { 3: 41.8, 4: 125.3, 5: 487.3 }, O: { 3: 27.8, 4: 83.4, 5: 306.4 }, A: { 3: 16.6, 4: 50.1, 5: 194.9 }, K: { 3: 16.6, 4: 41.8, 5: 167.1 }, Q: { 3: 14, 4: 33.5, 5: 133.6 }, J: { 3: 11, 4: 27.8, 5: 100.4 }, T: { 3: 11, 4: 27.8, 5: 83.4 } },
      scatterPays: { 3: 3, 4: 12, 5: 60 }, freeSpins: { 3: 10, 4: 15, 5: 25 },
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
