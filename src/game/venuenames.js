'use strict';
// Every casino has its own 100 regulars: 10 nicknames that fit the room × 10 first names
// picked for that room. The same casino always seats the same crowd, so you learn the regulars.
const FIRST = ['Ace', 'Ada', 'Bea', 'Bo', 'Cal', 'Cy', 'Dee', 'Dex', 'Eli', 'Eve', 'Fay', 'Finn', 'Gus', 'Hal', 'Ida', 'Ike', 'Ivy', 'Jax', 'Jo', 'Kai',
  'Kit', 'Lou', 'Lux', 'Mac', 'Mae', 'Max', 'Mo', 'Ned', 'Nia', 'Oz', 'Pam', 'Pip', 'Quin', 'Ray', 'Rex', 'Rosa', 'Roy', 'Sal', 'Sid', 'Sue',
  'Tad', 'Tex', 'Uma', 'Val', 'Vic', 'Wes', 'Wren', 'Xan', 'Yul', 'Zed', 'Zoe', 'Abe', 'Cleo', 'Dot', 'Gil', 'Hank', 'Jet', 'Lola', 'Nell', 'Otis'];

const NICKS = {
  basement: ['Sticky', 'Cheap', 'Loose', 'Dusty', 'Lucky', 'Old', 'Lefty', 'Slim', 'Tiny', 'Big'],
  truckstop: ['Trucker', 'Diesel', 'Highway', 'Rig', 'Road', 'Gravel', 'Coffee', 'Night', 'Mile', 'CB'],
  riverside: ['River', 'Weekend', 'Tourist', 'Lucky', 'Sunny', 'Dock', 'Fishin', 'Lazy', 'Ferry', 'Bait'],
  boardwalk: ['Pier', 'Salty', 'Sandy', 'Taffy', 'Arcade', 'Gull', 'Surf', 'Sunny', 'Corn', 'Prize'],
  goldcoast: ['Golden', 'Regular', 'Sharp', 'Smooth', 'Tan', 'Cool', 'Coast', 'Palm', 'Silk', 'Steady'],
  cityclub: ['Downtown', 'Subway', 'Neon', 'Taxi', 'Corner', 'Uptown', 'Metro', 'Night', 'Suit', 'Rooftop'],
  grandhotel: ['Bellhop', 'Concierge', 'Suite', 'Lobby', 'Velvet', 'Brass', 'Grand', 'Valet', 'Penthouse', 'Doorman'],
  safari: ['Lion', 'Tusk', 'Dusty', 'Savanna', 'Ranger', 'Zebra', 'Jungle', 'Rhino', 'Scout', 'Sunset'],
  montecarlo: ['Count', 'Baron', 'Lady', 'Duke', 'Dapper', 'Royal', 'Riviera', 'Silk', 'Monsieur', 'Madame'],
  yacht: ['Captain', 'Admiral', 'Skipper', 'Deck', 'Harbor', 'Anchor', 'Sail', 'Marina', 'Bow', 'Helm'],
  aurora: ['Frost', 'Glacier', 'Polar', 'Aurora', 'Snowy', 'Ice', 'Northern', 'Fjord', 'Tundra', 'Sleet'],
  dubai: ['Sheikh', 'Tower', 'Sky', 'Desert', 'Gold', 'Falcon', 'Marble', 'Dune', 'Oasis', 'Jewel'],
  castle: ['Laird', 'Knight', 'Lady', 'Squire', 'Baron', 'Tower', 'Moat', 'Highland', 'Piper', 'Thane'],
  island: ['Coconut', 'Lagoon', 'Palm', 'Reef', 'Tiki', 'Sandy', 'Coral', 'Breezy', 'Mango', 'Tide'],
  zeppelin: ['Airship', 'Cloud', 'Pilot', 'Gale', 'Breeze', 'Altitude', 'Propeller', 'Balloon', 'Jetstream', 'Sky'],
  gala: ['Lord', 'Lady', 'Prince', 'Duchess', 'Royal', 'Crown', 'Velvet', 'Tiara', 'Regal', 'Gala'],
  deepsea: ['Diver', 'Abyss', 'Kraken', 'Pearl', 'Sub', 'Trench', 'Coral', 'Sonar', 'Squid', 'Tide'],
  lunar: ['Moon', 'Crater', 'Lunar', 'Astro', 'Comet', 'Orbit', 'Rover', 'Silver', 'Eclipse', 'Tranquil'],
  mars: ['Red', 'Rover', 'Dusty', 'Colony', 'Olympus', 'Rust', 'Crater', 'Pioneer', 'Martian', 'Dome'],
  billion: ['Tycoon', 'Mogul', 'Magnate', 'Baron', 'Heir', 'Banker', 'Gilded', 'Platinum', 'Diamond', 'Ivory'],
  crown: ['Emperor', 'Galaxy', 'Star', 'Nova', 'Cosmic', 'Crown', 'Nebula', 'Solar', 'Stellar', 'Quasar'],
  // hidden casinos
  neonalley: ['Neon', 'Noodle', 'Alley', 'Glitch', 'Pixel', 'Static', 'Volt', 'Laser', 'Chrome', 'Drift'],
  riverboat: ['Paddle', 'Gambler', 'Brass', 'Steamy', 'Colonel', 'Delta', 'Bayou', 'Dixie', 'Ole', 'Banjo'],
  oasis: ['Camel', 'Dune', 'Mirage', 'Sandy', 'Desert', 'Cactus', 'Sunny', 'Scorpion', 'Nomad', 'Palm'],
  tokyo: ['Neon', 'Ramen', 'Midnight', 'Rooftop', 'Ronin', 'Kanji', 'Sakura', 'Drift', 'Arcade', 'Bullet'],
  alpine: ['Fondue', 'Ski', 'Powder', 'Chalet', 'Avalanche', 'Yodel', 'Slope', 'Cocoa', 'Frosty', 'Peak'],
  palace: ['Jade', 'Dragon', 'Lotus', 'Silk', 'Lantern', 'Tiger', 'Pearl', 'Phoenix', 'Golden', 'Bamboo'],
  highlimit: ['Shark', 'Velvet', 'Ice', 'Stone', 'Steel', 'Cold', 'Silent', 'Grinder', 'Razor', 'Whale'],
  thevault: ['Safe', 'Vault', 'Teller', 'Bullion', 'Lock', 'Ledger', 'Combo', 'Steel', 'Gold', 'Bank'],
  orbital: ['Zero-G', 'Orbit', 'Astro', 'Comet', 'Station', 'Rocket', 'Cosmo', 'Satellite', 'Nova', 'Hatch'],
  legends: ['Legend', 'Hall', 'Myth', 'Grand', 'Master', 'Iron', 'Golden', 'Classic', 'Ancient', 'Famous'],
  speakeasy: ['Gin', 'Bootleg', 'Jazz', 'Flapper', 'Dapper', 'Whisper', 'Gatsby', 'Bathtub', 'Hush', 'Ragtime'],
  luckysevens: ['Lucky', 'Seven', 'Jackpot', 'Cherry', 'Bonus', 'Bingo', 'Dice', 'Charm', 'Clover', 'Wild'],
  piratecove: ['Salty', 'Peg-Leg', 'Captain', 'Bilge', 'Parrot', 'Cutlass', 'Plank', 'Skull', 'Rum', 'Hook'],
  moongarden: ['Moon', 'Lily', 'Willow', 'Firefly', 'Lotus', 'Night', 'Silver', 'Dew', 'Owl', 'Starlit'],
  volcano: ['Magma', 'Ember', 'Ash', 'Blaze', 'Cinder', 'Molten', 'Lava', 'Scorch', 'Smoky', 'Inferno'],
};
const DEFAULT = ['Lucky', 'Slim', 'Big', 'Lefty', 'Sharp', 'Quiet', 'Wild', 'Cool', 'Smooth', 'Old'];

const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
const cache = {};
// the 100 names reserved for this casino (always the same 100, in the same order)
function namesFor(venue) {
  if (cache[venue]) return cache[venue];
  const nicks = NICKS[venue] || DEFAULT, pool = FIRST.slice(), firsts = [];
  let h = hash(String(venue));
  while (firsts.length < 10) { h = (Math.imul(h, 1103515245) + 12345) >>> 0; firsts.push(pool.splice(h % pool.length, 1)[0]); }
  const out = [];
  for (const n of nicks) for (const f of firsts) out.push(`${n} ${f}`);
  return (cache[venue] = out);
}

module.exports = { namesFor, NICKS };
