'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const DIR = path.join(os.homedir(), '.mini-poker');
const SETTINGS = path.join(DIR, 'settings.json');
const PROFILE = path.join(DIR, 'profile.json');
const LEGACY = path.join(os.homedir(), '.mini-poker.json');
// Public server everyone shares by default. Override with --server or HOLDEM_SERVER.
const DEFAULT_SERVER = 'wss://mini-poker.up.railway.app';

const defaults = {
  name: '', bots: 5, startingChips: 2000, smallBlind: 10, server: '',
  odds: false, handHints: true,
  speed: 'normal',        // relaxed | normal | fast | turbo
  foldMode: 'fast',       // watch | fast | skip
  nextHand: 'auto',       // auto | key
  sound: true, volume: 45, turnAlert: true, music: true, musicVolume: 30,
  felt: 'emerald', back: 'crimson', deck: 'two', animations: true,
  colorblind: false,      // blue/orange instead of green/red for wins and losses
  reduceMotion: false,    // no card/chip animation and no idle pulsing or marquees
};

function ensureDir() { try { fs.mkdirSync(DIR, { recursive: true }); } catch {} }
function readJSON(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }
function writeJSON(f, obj) {
  ensureDir();
  const tmp = f + '.tmp';
  try { fs.writeFileSync(tmp, JSON.stringify(obj, null, 2)); fs.renameSync(tmp, f); } catch {}
}

function load() {
  let s = readJSON(SETTINGS);
  if (!s) { s = readJSON(LEGACY) || {}; if (Object.keys(s).length) writeJSON(SETTINGS, s); }
  const cfg = Object.assign({}, defaults, s);
  // v2.26: effects were too loud next to the music. Anyone still on the old default 70% moves to 45%
  if (!cfg.vol2) { if (cfg.volume === 70) cfg.volume = 45; cfg.vol2 = 1; }
  return cfg;
}
function save(cfg) { writeJSON(SETTINGS, cfg); }

function serverUrl(cfg, override) {
  let u = override || process.env.HOLDEM_SERVER || cfg.server || DEFAULT_SERVER;
  if (!/^wss?:\/\//.test(u)) u = (/^(localhost|\d+\.\d+\.\d+\.\d+)(:|$)/.test(u) ? 'ws://' : 'wss://') + u;
  if (/^ws:\/\/[^/:]+$/.test(u)) u += ':7777';
  return u;
}

module.exports = { load, save, serverUrl, readJSON, writeJSON, DEFAULT_SERVER, DIR, PROFILE, SETTINGS };
