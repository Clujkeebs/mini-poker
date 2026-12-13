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
  charcoal: { label: 'Charcoal', center: [62, 66, 72], edge: [22, 24, 28], text: [170, 175, 185], rail: [[90, 70, 50], [30, 22, 16]] },
  sand:     { label: 'Desert Sand', center: [168, 136, 78], edge: [92, 66, 30], text: [250, 230, 180], rail: [[70, 40, 20], [24, 12, 6]] },
  forest:   { label: 'Forest', center: [34, 96, 52], edge: [10, 40, 20], text: [160, 210, 170], rail: [[110, 80, 50], [40, 26, 14]] },
  burgundy: { label: 'Burgundy', center: [112, 24, 44], edge: [44, 6, 16], text: [230, 160, 175], rail: [[200, 160, 80], [96, 66, 22]] },
  rose:     { label: 'Rose Quartz', center: [178, 92, 124], edge: [80, 30, 56], text: [255, 205, 220], rail: [[230, 210, 200], [120, 96, 90]] },
  arctic:   { label: 'Arctic Ice', center: [110, 170, 205], edge: [30, 70, 110], text: [230, 248, 255], rail: [[220, 235, 245], [110, 130, 150]] },
  gilded:   { label: 'Gilded Royale', center: [150, 116, 36], edge: [70, 46, 8], text: [255, 236, 170], rail: [[60, 20, 90], [24, 6, 40]] },
  obsidian: { label: 'Obsidian', center: [26, 26, 30], edge: [6, 6, 8], text: [200, 170, 100], rail: [[230, 190, 90], [120, 90, 30]] },
  diamond:  { label: '★ Black Diamond', center: [34, 40, 52], edge: [8, 10, 16], text: [210, 230, 255], rail: [[200, 220, 245], [90, 110, 140]] },
  aurora:   { label: '★ Aurora', center: [24, 120, 120], edge: [36, 18, 80], text: [190, 255, 230], rail: [[150, 90, 220], [50, 20, 90]] },
  noir:     { label: '★ Velvet Noir', center: [70, 12, 22], edge: [14, 4, 6], text: [255, 200, 120], rail: [[20, 20, 22], [4, 4, 5]] },
  royale:   { label: '★ Casino Royale', center: [16, 84, 60], edge: [4, 30, 22], text: [255, 225, 140], rail: [[240, 200, 100], [130, 90, 30]] },
  // venue-only felts for the hidden casinos (not sold or unlockable)
  dune:     { label: 'Dune', venue: true, center: [190, 112, 52], edge: [96, 48, 18], text: [255, 222, 170], rail: [[110, 70, 36], [50, 28, 12]] },
  sakura:   { label: 'Sakura', venue: true, center: [190, 104, 146], edge: [86, 36, 68], text: [255, 222, 236], rail: [[40, 30, 44], [12, 8, 14]] },
  glacier:  { label: 'Glacier', venue: true, center: [146, 196, 222], edge: [46, 98, 138], text: [240, 250, 255], rail: [[200, 210, 220], [90, 100, 116]] },
  lava:     { label: 'Lava', venue: true, center: [168, 48, 18], edge: [58, 10, 6], text: [255, 200, 150], rail: [[30, 24, 22], [8, 6, 6]] },
  cosmos:   { label: 'Cosmos', venue: true, center: [34, 24, 78], edge: [4, 4, 20], text: [200, 190, 255], rail: [[90, 96, 120], [24, 26, 40]] },
  vault:    { label: 'Vault', venue: true, center: [96, 100, 108], edge: [34, 36, 42], text: [230, 220, 180], rail: [[196, 160, 70], [100, 74, 24]] },
  nebula:   { label: 'Nebula', center: [70, 30, 120], edge: [10, 14, 50], text: [220, 190, 255], rail: [[90, 200, 230], [30, 60, 110]] },
};

const BACKS = {
  crimson: { label: 'Crimson Lattice', a: [160, 24, 46], b: [104, 12, 30], line: [240, 170, 150], emblem: [255, 214, 120], pattern: 'lattice' },
  royal:   { label: 'Royal Blue', a: [36, 70, 170], b: [16, 30, 96], line: [160, 190, 255], emblem: [255, 214, 120], pattern: 'lattice' },
  emerald: { label: 'Emerald Check', a: [24, 120, 76], b: [10, 64, 42], line: [180, 230, 190], emblem: [250, 240, 200], pattern: 'checker' },
  onyx:    { label: 'Onyx & Gold', a: [30, 30, 38], b: [12, 12, 16], line: [200, 150, 50], emblem: [255, 205, 80], pattern: 'diamond' },
  neon:    { label: 'Neon Synthwave', a: [170, 30, 190], b: [20, 170, 220], line: [255, 255, 255], emblem: [255, 255, 255], pattern: 'gradient' },
  sunset:  { label: 'Sunset', a: [255, 140, 60], b: [170, 30, 100], line: [255, 230, 200], emblem: [255, 250, 230], pattern: 'gradient' },
  gold:    { label: 'Gold Leaf', a: [196, 156, 64], b: [120, 88, 28], line: [255, 236, 170], emblem: [255, 250, 220], pattern: 'diamond' },
  carbon:  { label: 'Carbon', a: [44, 44, 50], b: [22, 22, 26], line: [120, 125, 135], emblem: [200, 205, 215], pattern: 'checker' },
  ruby:    { label: 'Ruby', a: [210, 30, 64], b: [92, 8, 36], line: [255, 200, 210], emblem: [255, 240, 245], pattern: 'gradient' },
  ocean:   { label: 'Deep Ocean', a: [20, 150, 180], b: [8, 40, 96], line: [200, 240, 255], emblem: [240, 255, 255], pattern: 'gradient' },
  inferno:   { label: 'Inferno', a: [255, 170, 40], b: [150, 10, 20], line: [255, 230, 160], emblem: [255, 255, 220], pattern: 'gradient' },
  jade:      { label: 'Imperial Jade', a: [40, 160, 110], b: [10, 70, 50], line: [220, 200, 120], emblem: [255, 225, 130], pattern: 'diamond' },
  platinum:  { label: 'Platinum', a: [200, 205, 215], b: [120, 126, 140], line: [255, 255, 255], emblem: [60, 64, 80], pattern: 'lattice' },
  galaxy:    { label: 'Galaxy', a: [110, 40, 200], b: [8, 10, 40], line: [200, 220, 255], emblem: [255, 255, 255], pattern: 'gradient' },
  vip:       { label: '★ VIP Gold', a: [250, 210, 110], b: [150, 100, 20], line: [255, 255, 230], emblem: [40, 20, 0], pattern: 'diamond' },
  holo:      { label: '★ Holographic', a: [120, 240, 255], b: [255, 120, 230], line: [255, 255, 255], emblem: [255, 255, 255], pattern: 'gradient' },
  midnightstar: { label: '★ Midnight Star', a: [20, 24, 60], b: [4, 6, 20], line: [240, 200, 100], emblem: [255, 230, 140], pattern: 'lattice' },
  emberdeck: { label: '★ Ember', a: [60, 10, 6], b: [20, 4, 2], line: [255, 120, 40], emblem: [255, 200, 90], pattern: 'checker' },
  royalgold: { label: 'Royal Flush', a: [90, 20, 130], b: [40, 6, 60], line: [255, 210, 90], emblem: [255, 225, 120], pattern: 'diamond' },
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

// Every venue has its own look; players don't pick it.
const VENUES = {
  menu:       { felt: 'emerald', back: 'crimson', deck: 'two' },
  basement:   { felt: 'charcoal', back: 'carbon', deck: 'two' },
  riverside:  { felt: 'emerald', back: 'royal', deck: 'two' },
  goldcoast:  { felt: 'sand', back: 'gold', deck: 'two' },
  montecarlo: { felt: 'burgundy', back: 'onyx', deck: 'four' },
  yacht:      { felt: 'royal', back: 'neon', deck: 'four' },
  // hidden casinos: each has its own look
  neonalley:  { felt: 'nebula', back: 'neon', deck: 'two' },
  oasis:      { felt: 'dune', back: 'gold', deck: 'two' },
  riverboat:  { felt: 'forest', back: 'crimson', deck: 'two' },
  tokyo:      { felt: 'sakura', back: 'onyx', deck: 'four' },
  alpine:     { felt: 'glacier', back: 'royal', deck: 'two' },
  palace:     { felt: 'gilded', back: 'ruby', deck: 'four' },
  highlimit:  { felt: 'obsidian', back: 'gold', deck: 'four' },
  thevault:   { felt: 'vault', back: 'carbon', deck: 'four' },
  orbital:    { felt: 'cosmos', back: 'galaxy', deck: 'four' },
  legends:    { felt: 'lava', back: 'inferno', deck: 'four' },
  'sng-0':    { felt: 'forest', back: 'emerald', deck: 'two' },
  'sng-1':    { felt: 'violet', back: 'sunset', deck: 'two' },
  'sng-2':    { felt: 'midnight', back: 'ocean', deck: 'two' },
  'sng-3':    { felt: 'crimson', back: 'gold', deck: 'four' },
  'sng-4':    { felt: 'royal', back: 'ruby', deck: 'four' },
  freeroll:   { felt: 'teal', back: 'royal', deck: 'two' },
  spin:       { felt: 'midnight', back: 'neon', deck: 'two' },
  quick:      { felt: 'emerald', back: 'crimson', deck: 'two' },
  blackjack:  { felt: 'royal', back: 'ruby', deck: 'two' },
  baccarat:   { felt: 'burgundy', back: 'gold', deck: 'two' },
  roulette:   { felt: 'forest', back: 'carbon', deck: 'two' },
  videopoker: { felt: 'midnight', back: 'royal', deck: 'four' },
  slots:      { felt: 'violet', back: 'gold', deck: 'two' },
  threecard:  { felt: 'teal', back: 'crimson', deck: 'two' },
  mines:      { felt: 'midnight', back: 'carbon', deck: 'two' },
  hilo:       { felt: 'sand', back: 'royal', deck: 'two' },
  keno:       { felt: 'royal', back: 'ocean', deck: 'two' },
  crash:      { felt: 'midnight', back: 'neon', deck: 'two' },
  dice:       { felt: 'charcoal', back: 'ruby', deck: 'two' },
  plinko:     { felt: 'violet', back: 'sunset', deck: 'two' },
  war:        { felt: 'crimson', back: 'onyx', deck: 'two' },
  bjonline:   { felt: 'teal', back: 'ocean', deck: 'two' },
  public:     { felt: 'violet', back: 'sunset', deck: 'two' },
  private:    { felt: 'teal', back: 'royal', deck: 'two' },
};
// A felt or card back the player equipped (Profile → Unlockables) replaces the venue's own.
// Cash-game casinos always show their own felt and cards: walking into a new casino should look different.
const HOUSE = new Set(['basement', 'riverside', 'goldcoast', 'montecarlo', 'yacht', 'neonalley', 'oasis', 'riverboat', 'tokyo', 'alpine', 'palace', 'highlimit', 'thevault', 'orbital', 'legends']);
function useVenue(id, cfg = {}) {
  const look = Object.assign({}, cfg, VENUES[id] || VENUES.menu);
  if (HOUSE.has(id)) return applyTheme(look);
  if (cfg.myFelt && FELTS[cfg.myFelt]) look.felt = cfg.myFelt;
  if (cfg.myBack && BACKS[cfg.myBack]) look.back = cfg.myBack;
  applyTheme(look);
}

module.exports = T;
module.exports.VENUES = VENUES;
module.exports.useVenue = useVenue;
module.exports.FELTS = FELTS;
module.exports.BACKS = BACKS;
module.exports.applyTheme = applyTheme;
