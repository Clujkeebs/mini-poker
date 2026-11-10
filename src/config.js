'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const FILE = path.join(os.homedir(), '.mini-poker.json');
// Public server everyone shares by default. Override with --server or HOLDEM_SERVER.
const DEFAULT_SERVER = 'wss://mini-poker-server.up.railway.app';
const defaults = { name: '', bots: 5, startingChips: 2000, smallBlind: 10, server: '', odds: false };
function load() {
  try { return Object.assign({}, defaults, JSON.parse(fs.readFileSync(FILE, 'utf8'))); } catch { return Object.assign({}, defaults); }
}
function save(cfg) { try { fs.writeFileSync(FILE, JSON.stringify(cfg, null, 2)); } catch {} }
function serverUrl(cfg, override) {
  let u = override || process.env.HOLDEM_SERVER || cfg.server || DEFAULT_SERVER;
  if (!/^wss?:\/\//.test(u)) u = (/^(localhost|\d+\.\d+\.\d+\.\d+)(:|$)/.test(u) ? 'ws://' : 'wss://') + u;
  if (/^ws:\/\/[^/:]+$/.test(u)) u += ':7777';
  return u;
}
module.exports = { load, save, serverUrl, DEFAULT_SERVER, FILE };
