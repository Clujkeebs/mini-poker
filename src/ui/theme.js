'use strict';
const T = {
  bg: [9, 11, 20],
  bg2: [16, 19, 34],
  feltCenter: [24, 128, 82],
  feltEdge: [8, 64, 44],
  feltText: [150, 220, 170],
  railLight: [128, 74, 40],
  railDark: [58, 30, 16],
  railTrim: [30, 18, 10],
  gold: [255, 204, 92],
  goldDim: [170, 130, 50],
  white: [240, 240, 235],
  gray: [140, 145, 160],
  dim: [90, 95, 110],
  cyan: [90, 220, 255],
  magenta: [255, 90, 200],
  green: [90, 230, 130],
  red: [255, 80, 90],
  orange: [255, 160, 60],
  purple: [170, 120, 255],
  cardFace: [250, 248, 240],
  cardFace2: [226, 222, 210],
  cardEdge: [190, 186, 175],
  suit: [[22, 24, 34], [208, 28, 48], [208, 28, 48], [22, 24, 34]],
  back: null,
  panel: [18, 22, 38],
  panelHi: [40, 46, 80],
  action: {
    FOLD: [130, 130, 140], CHECK: [90, 220, 255], CALL: [90, 230, 130], BET: [255, 160, 60],
    RAISE: [255, 120, 60], 'ALL IN': [255, 70, 110], SB: [170, 170, 190], BB: [170, 170, 190],
  },
};

const FELTS = {
  emerald:  { label: 'Emerald Classic', center: [24, 128, 82], edge: [8, 64, 44], text: [150, 220, 170], rail: [[128, 74, 40], [58, 30, 16]] },
  royal:    { label: 'Royal Blue', center: [32, 92, 176], edge: [10, 34, 86], text: [150, 190, 240], rail: [[60, 60, 70], [16, 16, 20]] },
  crimson:  { label: 'Crimson Velvet', center: [150, 32, 48], edge: [66, 10, 20], text: [240, 160, 170], rail: [[40, 36, 34], [10, 9, 9]] },
  violet:   { label: 'Violet Lounge', center: [104, 56, 160], edge: [38, 14, 70], text: [205, 175, 245], rail: [[150, 115, 50], [70, 48, 18]] },
  midnight: { label: 'Midnight', center: [44, 50, 66], edge: [14, 15, 24], text: [150, 160, 190], rail: [[120, 90, 40], [40, 28, 10]] },
  teal:     { label: 'Ocean Teal', center: [20, 128, 136], edge: [6, 48, 60], text: [150, 225, 225], rail: [[200, 180, 140], [100, 80, 50]] },
};

const BACKS = {
  crimson: { label: 'Crimson Lattice', a: [160, 24, 46], b: [104, 12, 30], line: [240, 170, 150], emblem: [255, 214, 120], pattern: 'lattice' },
  royal:   { label: 'Royal Blue', a: [36, 70, 170], b: [16, 30, 96], line: [160, 190, 255], emblem: [255, 214, 120], pattern: 'lattice' },
  emerald: { label: 'Emerald Check', a: [24, 120, 76], b: [10, 64, 42], line: [180, 230, 190], emblem: [250, 240, 200], pattern: 'checker' },
  onyx:    { label: 'Onyx & Gold', a: [30, 30, 38], b: [12, 12, 16], line: [200, 150, 50], emblem: [255, 205, 80], pattern: 'diamond' },
  neon:    { label: 'Neon Synthwave', a: [170, 30, 190], b: [20, 170, 220], line: [255, 255, 255], emblem: [255, 255, 255], pattern: 'gradient' },
  sunset:  { label: 'Sunset', a: [255, 140, 60], b: [170, 30, 100], line: [255, 230, 200], emblem: [255, 250, 230], pattern: 'gradient' },
};

function applyTheme(cfg) {
  const f = FELTS[cfg.felt] || FELTS.emerald;
  T.feltCenter = f.center; T.feltEdge = f.edge; T.feltText = f.text;
  T.railLight = f.rail[0]; T.railDark = f.rail[1];
  T.back = BACKS[cfg.back] || BACKS.crimson;
  T.suit = cfg.deck === 'four'
    ? [[22, 24, 34], [208, 28, 48], [28, 96, 214], [22, 140, 62]]
    : [[22, 24, 34], [208, 28, 48], [208, 28, 48], [22, 24, 34]];
  T.animations = cfg.animations !== false;
}
applyTheme({});

module.exports = T;
module.exports.FELTS = FELTS;
module.exports.BACKS = BACKS;
module.exports.applyTheme = applyTheme;
