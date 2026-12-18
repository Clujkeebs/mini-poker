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
  mint:     { label: 'Mint Julep', center: [60, 160, 130], edge: [18, 70, 60], text: [210, 255, 235], rail: [[240, 236, 220], [150, 140, 120]] },
  plum:     { label: 'Plum Velvet', center: [96, 30, 84], edge: [36, 8, 34], text: [240, 190, 230], rail: [[60, 40, 30], [20, 12, 8]] },
  copper:   { label: 'Copper', center: [150, 84, 44], edge: [64, 30, 14], text: [255, 214, 170], rail: [[40, 30, 26], [12, 9, 8]] },
  slate:    { label: 'Slate Blue', center: [60, 80, 110], edge: [20, 28, 44], text: [190, 210, 240], rail: [[180, 150, 100], [90, 70, 40]] },
  emeraldvip: { label: '★ Emerald VIP', center: [10, 110, 70], edge: [2, 36, 24], text: [255, 230, 150], rail: [[30, 30, 32], [8, 8, 9]] },
  ocean2:   { label: '★ Deep Sea', center: [10, 70, 120], edge: [2, 14, 40], text: [170, 230, 255], rail: [[220, 200, 150], [120, 100, 60]] },
  // late-level, prestige and milestone felts
  sapphire:   { label: 'Sapphire Hall', center: [28, 70, 190], edge: [8, 20, 80], text: [180, 210, 255], rail: [[210, 215, 230], [100, 105, 125]] },
  tangerine:  { label: 'Tangerine Lounge', center: [210, 110, 40], edge: [110, 40, 10], text: [255, 225, 190], rail: [[60, 40, 30], [20, 12, 8]] },
  orchid:     { label: 'Orchid Garden', center: [160, 70, 170], edge: [70, 20, 80], text: [250, 205, 250], rail: [[230, 220, 200], [120, 105, 90]] },
  graphite:   { label: 'Graphite', center: [70, 74, 82], edge: [24, 26, 30], text: [215, 220, 230], rail: [[180, 40, 50], [80, 14, 20]] },
  solarflare: { label: '★ Solar Flare', center: [230, 120, 20], edge: [120, 20, 10], text: [255, 240, 190], rail: [[255, 210, 90], [150, 90, 20]] },
  immortal:   { label: '★ Immortal', center: [240, 240, 250], edge: [120, 110, 170], text: [70, 40, 120], rail: [[255, 220, 120], [170, 120, 40]] },
  starforged: { label: '✦ Starforged', center: [50, 20, 90], edge: [8, 4, 24], text: [255, 200, 255], rail: [[255, 120, 220], [110, 30, 90]] },
  chipstack:  { label: '★ Chip Stack', center: [20, 110, 60], edge: [6, 40, 22], text: [255, 230, 140], rail: [[200, 30, 40], [90, 10, 16]] },
  // venue-only felts for the hidden casinos (not sold or unlockable)
  dune:     { label: 'Dune', venue: true, center: [190, 112, 52], edge: [96, 48, 18], text: [255, 222, 170], rail: [[110, 70, 36], [50, 28, 12]] },
  sakura:   { label: 'Sakura', venue: true, center: [190, 104, 146], edge: [86, 36, 68], text: [255, 222, 236], rail: [[40, 30, 44], [12, 8, 14]] },
  glacier:  { label: 'Glacier', venue: true, center: [146, 196, 222], edge: [46, 98, 138], text: [240, 250, 255], rail: [[200, 210, 220], [90, 100, 116]] },
  lava:     { label: 'Lava', venue: true, center: [168, 48, 18], edge: [58, 10, 6], text: [255, 200, 150], rail: [[30, 24, 22], [8, 6, 6]] },
  cosmos:   { label: 'Cosmos', venue: true, center: [34, 24, 78], edge: [4, 4, 20], text: [200, 190, 255], rail: [[90, 96, 120], [24, 26, 40]] },
  vault:    { label: 'Vault', venue: true, center: [96, 100, 108], edge: [34, 36, 42], text: [230, 220, 180], rail: [[196, 160, 70], [100, 74, 24]] },
  jackpot:  { label: '★ Jackpot', center: [120, 30, 150], edge: [40, 8, 60], text: [255, 220, 120], rail: [[255, 205, 90], [140, 90, 20]] },
  speakeasy: { label: 'Speakeasy', venue: true, center: [70, 40, 24], edge: [26, 12, 6], text: [230, 200, 150], rail: [[60, 30, 16], [20, 10, 4]] },
  sevens:    { label: 'Lucky Sevens', venue: true, center: [150, 20, 30], edge: [60, 4, 10], text: [255, 215, 120], rail: [[255, 205, 90], [130, 90, 20]] },
  cove:      { label: "Pirate's Cove", venue: true, center: [20, 90, 100], edge: [6, 30, 40], text: [200, 240, 230], rail: [[120, 80, 40], [50, 30, 12]] },
  moonlit:   { label: 'Moonlight', venue: true, center: [40, 50, 100], edge: [10, 12, 36], text: [220, 225, 255], rail: [[210, 215, 230], [90, 95, 120]] },
  magma:     { label: 'Magma', venue: true, center: [110, 30, 10], edge: [30, 6, 2], text: [255, 190, 120], rail: [[40, 36, 34], [12, 10, 10]] },
  diner:     { label: 'Truck Stop', venue: true, center: [120, 40, 40], edge: [50, 14, 14], text: [255, 220, 200], rail: [[200, 200, 205], [90, 90, 96]] },
  pier:      { label: 'Boardwalk', venue: true, center: [40, 110, 150], edge: [14, 44, 66], text: [220, 245, 255], rail: [[170, 130, 80], [80, 56, 30]] },
  metro:     { label: 'Downtown', venue: true, center: [36, 40, 56], edge: [12, 12, 20], text: [200, 210, 240], rail: [[90, 95, 110], [30, 32, 40]] },
  hotel:     { label: 'Grand Hotel', venue: true, center: [100, 20, 40], edge: [40, 6, 14], text: [255, 220, 180], rail: [[230, 190, 110], [120, 90, 40]] },
  savanna:   { label: 'Savanna', venue: true, center: [150, 110, 50], edge: [70, 46, 16], text: [255, 235, 190], rail: [[90, 60, 30], [40, 24, 10]] },
  highland:  { label: 'Highland', venue: true, center: [30, 80, 50], edge: [10, 30, 18], text: [210, 240, 210], rail: [[110, 110, 115], [50, 50, 54]] },
  clouds:    { label: 'Clouds', venue: true, center: [110, 150, 200], edge: [50, 80, 130], text: [245, 250, 255], rail: [[200, 160, 90], [110, 80, 40]] },
  abyss:     { label: 'Abyss', venue: true, center: [10, 50, 80], edge: [2, 12, 26], text: [150, 230, 255], rail: [[60, 200, 210], [20, 80, 90]] },
  redplanet: { label: 'Red Planet', venue: true, center: [150, 60, 30], edge: [60, 20, 8], text: [255, 210, 180], rail: [[200, 200, 210], [100, 100, 110]] },
  northern: { label: 'Northern Lights', venue: true, center: [22, 92, 84], edge: [8, 24, 44], text: [190, 255, 225], rail: [[170, 225, 255], [60, 90, 130]] },
  skyline:  { label: 'Sky Lounge', venue: true, center: [20, 70, 90], edge: [6, 22, 34], text: [170, 230, 240], rail: [[210, 180, 110], [110, 84, 40]] },
  lagoon:   { label: 'Lagoon', venue: true, center: [30, 160, 160], edge: [8, 70, 90], text: [200, 250, 240], rail: [[230, 210, 160], [150, 120, 70]] },
  regal:    { label: 'Royal Gala', venue: true, center: [90, 24, 90], edge: [34, 6, 40], text: [240, 200, 240], rail: [[230, 200, 120], [130, 96, 30]] },
  lunar:    { label: 'Lunar', venue: true, center: [80, 84, 96], edge: [20, 22, 30], text: [220, 225, 240], rail: [[180, 190, 210], [70, 76, 96]] },
  brilliant: { label: 'Brilliant', venue: true, center: [200, 220, 235], edge: [90, 110, 140], text: [40, 50, 70], rail: [[250, 250, 255], [150, 160, 180]] },
  crown:    { label: 'Galaxy Crown', venue: true, center: [40, 14, 70], edge: [4, 2, 14], text: [255, 220, 140], rail: [[255, 210, 90], [150, 90, 10]] },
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
  // newer patterns
  tide:      { label: 'Tide', a: [16, 90, 140], b: [6, 34, 70], line: [170, 230, 255], emblem: [240, 250, 255], pattern: 'waves', mark: '≈' },
  starlight: { label: 'Starlight', a: [24, 20, 70], b: [6, 6, 24], line: [255, 236, 170], emblem: [255, 240, 190], pattern: 'stars', mark: '✦' },
  koi:       { label: 'Koi Scales', a: [220, 90, 40], b: [120, 30, 20], line: [255, 220, 170], emblem: [255, 245, 220], pattern: 'scales', mark: '●' },
  sunburst:  { label: 'Sunburst', a: [210, 120, 30], b: [120, 50, 10], line: [255, 230, 150], emblem: [255, 250, 220], pattern: 'rays', mark: '☀' },
  circuit:   { label: 'Circuit', a: [10, 40, 30], b: [4, 16, 12], line: [80, 255, 160], emblem: [160, 255, 200], pattern: 'circuit', mark: '◉' },
  baroque:   { label: 'Baroque', a: [70, 14, 30], b: [30, 4, 12], line: [230, 190, 100], emblem: [255, 220, 130], pattern: 'damask', mark: '❦' },
  mint:      { label: 'Mint Waves', a: [110, 210, 180], b: [40, 120, 110], line: [240, 255, 250], emblem: [255, 255, 255], pattern: 'waves' },
  cobalt:    { label: 'Cobalt Rays', a: [30, 60, 200], b: [10, 20, 90], line: [170, 200, 255], emblem: [255, 255, 255], pattern: 'rays', mark: '♠' },
  luckystar: { label: '✦ Lucky Star', a: [90, 30, 150], b: [30, 8, 60], line: [255, 210, 90], emblem: [255, 235, 150], pattern: 'rays', mark: '✦' },
  billionaire: { label: '★ Billionaire', a: [20, 20, 22], b: [4, 4, 6], line: [255, 215, 110], emblem: [255, 230, 150], pattern: 'damask', mark: '$' },
  shark:     { label: '★ Shark Skin', a: [40, 70, 100], b: [14, 26, 40], line: [180, 220, 255], emblem: [230, 245, 255], pattern: 'scales', mark: '▲' },
  // late-level, prestige and milestone backs
  phoenix:    { label: 'Phoenix', a: [220, 80, 20], b: [110, 10, 20], line: [255, 210, 120], emblem: [255, 240, 180], pattern: 'rays', mark: '✶' },
  tiger:      { label: 'Tiger Stripe', a: [230, 140, 30], b: [40, 24, 8], line: [20, 12, 4], emblem: [255, 230, 160], pattern: 'scales', mark: '◆' },
  frost:      { label: 'Frost Wave', a: [190, 230, 250], b: [60, 110, 170], line: [255, 255, 255], emblem: [255, 255, 255], pattern: 'waves', mark: '❄' },
  velvet:     { label: 'Velvet Rope', a: [130, 10, 40], b: [50, 4, 16], line: [255, 190, 120], emblem: [255, 220, 160], pattern: 'damask', mark: '♥' },
  matrix:     { label: 'Matrix', a: [6, 40, 14], b: [0, 10, 4], line: [80, 255, 120], emblem: [160, 255, 180], pattern: 'circuit', mark: '◈' },
  prism:      { label: '✦ Prism', a: [255, 80, 160], b: [40, 200, 255], line: [255, 255, 255], emblem: [255, 255, 255], pattern: 'gradient', mark: '✦' },
  crownjewel: { label: '♛ Crown Jewel', a: [120, 10, 40], b: [30, 2, 12], line: [255, 215, 100], emblem: [255, 235, 150], pattern: 'diamond', mark: '♛' },
  megastar:   { label: '★ Mega Star', a: [255, 190, 40], b: [140, 60, 0], line: [255, 250, 220], emblem: [255, 255, 255], pattern: 'stars', mark: '★' },
  marathon:   { label: 'Marathon', a: [40, 50, 70], b: [12, 16, 26], line: [120, 200, 255], emblem: [200, 235, 255], pattern: 'lattice', mark: '∞' },
  // venue-only backs, each with the casino's own emblem (not sold or unlockable)
  v_basement:  { label: 'Basement', venue: true, a: [70, 60, 50], b: [34, 28, 22], line: [150, 120, 90], emblem: [220, 180, 120], pattern: 'checker', mark: '♣' },
  v_riverside: { label: 'Riverside', venue: true, a: [30, 90, 150], b: [10, 36, 70], line: [170, 210, 240], emblem: [230, 245, 255], pattern: 'waves', mark: '≈' },
  v_goldcoast: { label: 'Gold Coast', venue: true, a: [200, 160, 70], b: [120, 80, 24], line: [255, 236, 170], emblem: [255, 250, 220], pattern: 'rays', mark: '☀' },
  v_monte:     { label: 'Monte Carlo', venue: true, a: [24, 24, 30], b: [8, 8, 12], line: [200, 160, 70], emblem: [255, 210, 100], pattern: 'damask', mark: '♛' },
  v_yacht:     { label: 'Yacht', venue: true, a: [250, 250, 245], b: [30, 60, 130], line: [30, 60, 130], emblem: [30, 60, 130], pattern: 'waves', mark: '⚓' },
  v_neon:      { label: 'Neon Alley', venue: true, a: [255, 40, 160], b: [40, 220, 255], line: [255, 255, 255], emblem: [255, 255, 255], pattern: 'circuit', mark: '☾' },
  v_riverboat: { label: 'Riverboat', venue: true, a: [110, 30, 30], b: [50, 12, 10], line: [220, 180, 110], emblem: [240, 210, 150], pattern: 'diamond', mark: '♦' },
  v_oasis:     { label: 'Oasis', venue: true, a: [230, 170, 90], b: [40, 130, 110], line: [255, 240, 200], emblem: [255, 250, 230], pattern: 'rays', mark: '✺' },
  v_tokyo:     { label: 'Tokyo', venue: true, a: [250, 240, 240], b: [200, 30, 50], line: [200, 30, 50], emblem: [200, 30, 50], pattern: 'scales', mark: '●' },
  v_alpine:    { label: 'Alpine', venue: true, a: [200, 40, 40], b: [240, 240, 240], line: [255, 255, 255], emblem: [255, 255, 255], pattern: 'checker', mark: '▲' },
  v_palace:    { label: 'Jade Palace', venue: true, a: [30, 130, 90], b: [8, 50, 34], line: [230, 200, 110], emblem: [255, 220, 120], pattern: 'damask', mark: '❖' },
  v_highlimit: { label: 'High Limit', venue: true, a: [20, 20, 24], b: [60, 10, 20], line: [200, 30, 50], emblem: [255, 80, 100], pattern: 'diamond', mark: '♠' },
  v_vault:     { label: 'The Vault', venue: true, a: [150, 155, 165], b: [70, 74, 84], line: [230, 200, 110], emblem: [255, 215, 100], pattern: 'circuit', mark: '◉' },
  v_orbital:   { label: 'Orbital', venue: true, a: [10, 10, 30], b: [80, 40, 160], line: [180, 220, 255], emblem: [255, 255, 255], pattern: 'stars', mark: '✦' },
  v_legends:   { label: 'Legends', venue: true, a: [40, 6, 4], b: [200, 90, 20], line: [255, 210, 90], emblem: [255, 230, 140], pattern: 'diamond', mark: '★' },
  v_speakeasy: { label: 'Speakeasy', venue: true, a: [60, 30, 20], b: [20, 10, 6], line: [200, 160, 90], emblem: [240, 210, 150], pattern: 'damask', mark: '☾' },
  v_sevens:    { label: 'Lucky Sevens', venue: true, a: [170, 20, 30], b: [70, 6, 12], line: [255, 210, 100], emblem: [255, 230, 150], pattern: 'rays', mark: '7' },
  v_cove:      { label: "Pirate's Cove", venue: true, a: [30, 60, 70], b: [10, 24, 30], line: [200, 170, 100], emblem: [240, 220, 160], pattern: 'waves', mark: '⚓' },
  v_moon:      { label: 'Moonlight', venue: true, a: [30, 40, 90], b: [8, 10, 30], line: [210, 215, 240], emblem: [245, 245, 255], pattern: 'checker', mark: '◐' },
  v_volcano:   { label: 'Volcano', venue: true, a: [50, 20, 14], b: [16, 6, 4], line: [255, 120, 40], emblem: [255, 180, 90], pattern: 'rays', mark: '▲' },
  v_truck:     { label: 'Truck Stop', venue: true, a: [160, 40, 40], b: [60, 12, 12], line: [240, 240, 240], emblem: [255, 255, 255], pattern: 'checker', mark: '◘' },
  v_pier:      { label: 'Boardwalk', venue: true, a: [60, 140, 190], b: [250, 240, 220], line: [255, 255, 255], emblem: [255, 255, 255], pattern: 'waves', mark: '☀' },
  v_metro:     { label: 'Downtown', venue: true, a: [40, 44, 60], b: [14, 14, 22], line: [240, 200, 80], emblem: [255, 220, 120], pattern: 'circuit', mark: '▦' },
  v_hotel:     { label: 'Grand Hotel', venue: true, a: [110, 20, 40], b: [40, 6, 14], line: [240, 200, 120], emblem: [255, 225, 150], pattern: 'damask', mark: 'H' },
  v_safari:    { label: 'Safari', venue: true, a: [170, 120, 50], b: [60, 36, 12], line: [30, 20, 10], emblem: [40, 26, 12], pattern: 'rays', mark: '☼' },
  v_castle:    { label: 'Castle', venue: true, a: [40, 90, 60], b: [14, 32, 20], line: [200, 200, 205], emblem: [240, 240, 245], pattern: 'checker', mark: '♜' },
  v_zeppelin:  { label: 'Zeppelin', venue: true, a: [130, 170, 220], b: [60, 90, 140], line: [255, 255, 255], emblem: [255, 255, 255], pattern: 'rays', mark: '◓' },
  v_deepsea:   { label: 'Deep Sea', venue: true, a: [10, 60, 100], b: [2, 14, 30], line: [80, 220, 230], emblem: [180, 250, 255], pattern: 'waves', mark: '≋' },
  v_mars:      { label: 'Mars', venue: true, a: [170, 70, 30], b: [60, 20, 8], line: [255, 200, 160], emblem: [255, 230, 200], pattern: 'circuit', mark: '♂' },
  v_aurora:    { label: 'Aurora Room', venue: true, a: [30, 170, 130], b: [60, 40, 140], line: [200, 255, 230], emblem: [230, 255, 245], pattern: 'waves', mark: '✦' },
  v_dubai:     { label: 'Sky Lounge', venue: true, a: [20, 60, 80], b: [200, 170, 100], line: [255, 240, 200], emblem: [255, 240, 200], pattern: 'rays', mark: '▲' },
  v_island:    { label: 'Private Island', venue: true, a: [40, 200, 200], b: [250, 220, 150], line: [255, 255, 255], emblem: [255, 255, 255], pattern: 'waves', mark: '☼' },
  v_gala:      { label: 'Royal Gala', venue: true, a: [100, 20, 100], b: [40, 6, 44], line: [240, 200, 110], emblem: [255, 220, 130], pattern: 'damask', mark: '♛' },
  v_lunar:     { label: 'Lunar Grand', venue: true, a: [190, 195, 210], b: [40, 44, 60], line: [255, 255, 255], emblem: [255, 255, 255], pattern: 'stars', mark: '☾' },
  v_billion:   { label: 'Billion Club', venue: true, a: [240, 245, 255], b: [150, 170, 200], line: [60, 80, 120], emblem: [40, 60, 100], pattern: 'diamond', mark: '◆' },
  v_crown:     { label: 'Galaxy Crown', venue: true, a: [60, 10, 110], b: [250, 200, 80], line: [255, 240, 180], emblem: [255, 250, 220], pattern: 'stars', mark: '♔' },
  royalgold: { label: 'Royal Flush', a: [90, 20, 130], b: [40, 6, 60], line: [255, 210, 90], emblem: [255, 225, 120], pattern: 'diamond' },
};

function applyTheme(cfg) {
  const f = FELTS[cfg.felt] || FELTS.emerald;
  T.feltCenter = f.center; T.feltEdge = f.edge; T.feltText = f.text;
  T.feltPattern = require('./feltpattern').PATTERN[FELTS[cfg.felt] ? cfg.felt : 'emerald'] || 'weave';
  T.railLight = f.rail[0]; T.railDark = f.rail[1];
  T.back = BACKS[cfg.back] || BACKS.crimson;
  T.suit = cfg.deck === 'four'
    ? [[22, 24, 34], [208, 28, 48], [28, 96, 214], [22, 140, 62]]
    : [[22, 24, 34], [208, 28, 48], [208, 28, 48], [22, 24, 34]];
  applyAccess(cfg);
}

// Accessibility settings. Colorblind mode swaps the red/green used for wins and losses
// for blue and orange (the most common confusions are red/green). Reduce motion turns off
// card and chip animations and stops the idle pulsing, marquee and flashing.
const COLORBLIND = { green: [90, 170, 255], red: [255, 150, 40] };
const NORMAL = { green: [90, 230, 130], red: [255, 80, 90] };
function applyAccess(cfg = {}) {
  Object.assign(T, cfg.colorblind ? COLORBLIND : NORMAL);
  T.still = !!cfg.reduceMotion;
  T.animations = cfg.animations !== false && !cfg.reduceMotion;
}
applyTheme({});

// Every venue has its own look; players don't pick it.
const VENUES = {
  menu:       { felt: 'emerald', back: 'crimson', deck: 'two' },
  basement:   { felt: 'charcoal', back: 'v_basement', deck: 'two' },
  riverside:  { felt: 'emerald', back: 'v_riverside', deck: 'two' },
  goldcoast:  { felt: 'sand', back: 'v_goldcoast', deck: 'two' },
  montecarlo: { felt: 'burgundy', back: 'v_monte', deck: 'four' },
  yacht:      { felt: 'royal', back: 'v_yacht', deck: 'four' },
  truckstop:  { felt: 'diner', back: 'v_truck', deck: 'two' },
  boardwalk:  { felt: 'pier', back: 'v_pier', deck: 'two' },
  cityclub:   { felt: 'metro', back: 'v_metro', deck: 'two' },
  grandhotel: { felt: 'hotel', back: 'v_hotel', deck: 'four' },
  safari:     { felt: 'savanna', back: 'v_safari', deck: 'four' },
  castle:     { felt: 'highland', back: 'v_castle', deck: 'four' },
  zeppelin:   { felt: 'clouds', back: 'v_zeppelin', deck: 'four' },
  deepsea:    { felt: 'abyss', back: 'v_deepsea', deck: 'four' },
  mars:       { felt: 'redplanet', back: 'v_mars', deck: 'four' },
  // hidden casinos: each has its own look
  neonalley:  { felt: 'nebula', back: 'v_neon', deck: 'two' },
  oasis:      { felt: 'dune', back: 'v_oasis', deck: 'two' },
  riverboat:  { felt: 'forest', back: 'v_riverboat', deck: 'two' },
  tokyo:      { felt: 'sakura', back: 'v_tokyo', deck: 'four' },
  alpine:     { felt: 'glacier', back: 'v_alpine', deck: 'two' },
  palace:     { felt: 'gilded', back: 'v_palace', deck: 'four' },
  highlimit:  { felt: 'obsidian', back: 'v_highlimit', deck: 'four' },
  thevault:   { felt: 'vault', back: 'v_vault', deck: 'four' },
  orbital:    { felt: 'cosmos', back: 'v_orbital', deck: 'four' },
  legends:    { felt: 'lava', back: 'v_legends', deck: 'four' },
  speakeasy:  { felt: 'speakeasy', back: 'v_speakeasy', deck: 'two' },
  luckysevens: { felt: 'sevens', back: 'v_sevens', deck: 'four' },
  piratecove: { felt: 'cove', back: 'v_cove', deck: 'four' },
  moongarden: { felt: 'moonlit', back: 'v_moon', deck: 'four' },
  volcano:    { felt: 'magma', back: 'v_volcano', deck: 'four' },
  // the high-roller tour above the yacht
  aurora:     { felt: 'northern', back: 'v_aurora', deck: 'four' },
  dubai:      { felt: 'skyline', back: 'v_dubai', deck: 'four' },
  island:     { felt: 'lagoon', back: 'v_island', deck: 'four' },
  gala:       { felt: 'regal', back: 'v_gala', deck: 'four' },
  lunar:      { felt: 'lunar', back: 'v_lunar', deck: 'four' },
  billion:    { felt: 'brilliant', back: 'v_billion', deck: 'four' },
  crown:      { felt: 'crown', back: 'v_crown', deck: 'four' },
  'sng-0':    { felt: 'forest', back: 'emerald', deck: 'two' },
  'sng-1':    { felt: 'violet', back: 'sunset', deck: 'two' },
  'sng-2':    { felt: 'midnight', back: 'ocean', deck: 'two' },
  'sng-3':    { felt: 'crimson', back: 'gold', deck: 'four' },
  'sng-4':    { felt: 'royal', back: 'ruby', deck: 'four' },
  freeroll:   { felt: 'teal', back: 'royal', deck: 'two' },
  spin:       { felt: 'midnight', back: 'neon', deck: 'two' },
  spin25k:    { felt: 'arctic', back: 'ocean', deck: 'four' },
  spin1m:     { felt: 'crown', back: 'gold', deck: 'four' },
  bounty:     { felt: 'copper', back: 'carbon', deck: 'two' },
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
  limbo:      { felt: 'charcoal', back: 'ruby', deck: 'two' },
  cases:      { felt: 'charcoal', back: 'royalgold', deck: 'two' },
  dragontiger: { felt: 'crimson', back: 'royalgold', deck: 'two' },
  reddog:     { felt: 'crimson', back: 'crimson', deck: 'two' },
  plinko:     { felt: 'violet', back: 'sunset', deck: 'two' },
  war:        { felt: 'crimson', back: 'onyx', deck: 'two' },
  bjonline:   { felt: 'teal', back: 'ocean', deck: 'two' },
  public:     { felt: 'violet', back: 'sunset', deck: 'two' },
  private:    { felt: 'teal', back: 'royal', deck: 'two' },
};
// A felt or card back the player equipped (Profile → Unlockables) replaces the venue's own.
// Cash-game casinos always show their own felt and cards: walking into a new casino should look different.
const HOUSE = new Set(['spin1m', 'truckstop', 'boardwalk', 'cityclub', 'grandhotel', 'safari', 'castle', 'zeppelin', 'deepsea', 'mars', 'basement', 'riverside', 'goldcoast', 'montecarlo', 'yacht', 'neonalley', 'oasis', 'riverboat', 'tokyo', 'alpine', 'palace', 'highlimit', 'thevault', 'orbital', 'legends', 'speakeasy', 'luckysevens', 'piratecove', 'moongarden', 'volcano', 'aurora', 'dubai', 'island', 'gala', 'lunar', 'billion', 'crown']);
function useVenue(id, cfg = {}) {
  T.venueId = id; T.venueTitle = null;
  const look = Object.assign({}, cfg, VENUES[id] || VENUES.menu);
  if (HOUSE.has(id)) return applyTheme(look);
  if (cfg.myFelt && FELTS[cfg.myFelt]) look.felt = cfg.myFelt;
  if (cfg.myBack && BACKS[cfg.myBack]) look.back = cfg.myBack;
  applyTheme(look);
}

// Collectible chip sets: the chip stays a plain ●, only its colours change. Ten colours, one per
// denomination from $1M down to $1. 'classic' (null) is the normal casino colours.
const rampC = (a, b, n = 10) => Array.from({ length: n }, (_, i) => a.map((v, k) => Math.round(v + (b[k] - v) * i / (n - 1))));
const alt = (...cs) => Array.from({ length: 10 }, (_, i) => cs[i % cs.length]);
const CHIPSETS = {
  classic: { label: 'Classic Casino', colors: null },
  ruby: { label: 'Ruby', colors: rampC([255, 120, 140], [110, 10, 30]) },
  jade: { label: 'Jade', colors: rampC([170, 255, 200], [10, 90, 50]) },
  midnight: { label: 'Midnight', colors: rampC([150, 170, 255], [20, 24, 60]) },
  aurora: { label: 'Aurora', colors: [[120, 255, 200], [90, 220, 255], [150, 140, 255], [220, 120, 255], [255, 120, 200], [120, 255, 160], [80, 200, 230], [130, 120, 240], [200, 110, 240], [255, 140, 190]] },
  neon: { label: 'Neon', colors: [[255, 60, 200], [60, 255, 240], [255, 240, 60], [120, 255, 60], [255, 120, 40], [180, 80, 255], [60, 160, 255], [255, 60, 90], [60, 255, 140], [240, 240, 255]] },
  lava: { label: 'Lava', colors: rampC([255, 240, 120], [120, 20, 10]) },
  glacier: { label: 'Glacier', colors: rampC([245, 252, 255], [40, 110, 170]) },
  bullion: { label: 'Bullion', colors: rampC([255, 245, 190], [140, 95, 20]) },
  cosmic: { label: 'Cosmic', colors: [[255, 255, 255], [255, 200, 255], [200, 160, 255], [140, 140, 255], [100, 180, 255], [100, 230, 230], [255, 120, 220], [180, 100, 255], [90, 90, 200], [60, 40, 120]] },
  star1: { label: '✦1 Starlight', colors: rampC([255, 255, 230], [200, 170, 90]) },
  star2: { label: '✦2 Nebula', colors: rampC([255, 170, 230], [90, 60, 160]) },
  star3: { label: '✦3 Comet', colors: rampC([200, 240, 255], [30, 90, 150]) },
  star4: { label: '✦4 Eclipse', colors: rampC([255, 210, 120], [40, 36, 50]) },
  star5: { label: '✦5 Supernova', colors: [[255, 255, 255], [255, 240, 160], [255, 200, 80], [255, 150, 40], [255, 100, 40], [240, 60, 60], [200, 40, 100], [150, 40, 140], [100, 40, 160], [60, 30, 120]] },
  star6: { label: '✦6 Quasar', colors: rampC([160, 255, 255], [120, 0, 200]) },
  star7: { label: '✦7 Pulsar', colors: alt([255, 255, 255], [120, 220, 255]) },
  star8: { label: '✦8 Void', colors: rampC([200, 120, 255], [30, 16, 50]) },
  star9: { label: '✦9 Singularity', colors: alt([255, 255, 255], [40, 40, 48], [255, 220, 120], [40, 40, 48], [255, 120, 220]) },
  star10: { label: '✦10 Big Bang', colors: [[255, 255, 255], [255, 240, 120], [255, 160, 60], [255, 80, 80], [255, 80, 200], [180, 90, 255], [90, 140, 255], [60, 220, 255], [80, 255, 160], [200, 255, 90]] },
  goldrank: { label: 'Gold Rank', colors: rampC([255, 236, 150], [170, 120, 20]) },
  diamondrank: { label: 'Diamond Rank', colors: rampC([230, 250, 255], [60, 140, 230]) },
  mythicrank: { label: 'Mythic Rank', colors: alt([255, 120, 220], [255, 255, 255], [255, 200, 120]) },
  vault: { label: 'Vault Gold', colors: alt([255, 200, 60], [170, 100, 255], [255, 90, 190], [120, 230, 255]) },
  crewcolors: { label: 'Crew Colors', colors: alt([255, 107, 107], [255, 255, 255], [80, 170, 255], [242, 193, 78]) },
  royalflush: { label: 'Royal Flush', colors: alt([240, 200, 90], [200, 36, 48], [40, 40, 48]) },
};
T.chipSkin = null;
module.exports = T;
module.exports.CHIPSETS = CHIPSETS;
module.exports.VENUES = VENUES;
module.exports.useVenue = useVenue;
module.exports.FELTS = FELTS;
module.exports.BACKS = BACKS;
module.exports.applyTheme = applyTheme;
module.exports.applyAccess = applyAccess;
