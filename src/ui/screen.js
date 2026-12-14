'use strict';
// Minimal cell-based canvas with truecolor + 256-color fallback.
const out = process.stdout;
const TRUECOLOR = /truecolor|24bit/i.test(process.env.COLORTERM || '') || /iTerm|WezTerm|vscode|Hyper|ghostty|kitty|Warp/i.test(process.env.TERM_PROGRAM || '') || process.env.HOLDEM_TRUECOLOR === '1';

function to256(r, g, b) {
  // grayscale ramp check
  if (Math.abs(r - g) < 10 && Math.abs(g - b) < 10) {
    if (r < 8) return 16;
    if (r > 248) return 231;
    return Math.round(((r - 8) / 247) * 24) + 232;
  }
  const q = v => (v < 48 ? 0 : v < 115 ? 1 : Math.min(5, Math.floor((v - 35) / 40)));
  return 16 + 36 * q(r) + 6 * q(g) + q(b);
}

const R = Math.round;
function fgCode(c) { return TRUECOLOR ? `38;2;${R(c[0])};${R(c[1])};${R(c[2])}` : `38;5;${to256(R(c[0]), R(c[1]), R(c[2]))}`; }
function bgCode(c) { return TRUECOLOR ? `48;2;${R(c[0])};${R(c[1])};${R(c[2])}` : `48;5;${to256(R(c[0]), R(c[1]), R(c[2]))}`; }

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => [0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * t));
const shade = (c, f) => c.map(v => clamp(Math.round(v * f), 0, 255));

class Canvas {
  constructor(w, h, bg = [10, 12, 20]) {
    this.w = w; this.h = h;
    this.ch = new Array(w * h).fill(' ');
    this.fg = new Array(w * h).fill([220, 220, 220]);
    this.bg = new Array(w * h).fill(bg);
    this.bold = new Uint8Array(w * h);
  }
  inside(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  set(x, y, ch, fg, bg, bold) {
    x = Math.round(x); y = Math.round(y);
    if (!this.inside(x, y)) return;
    const i = y * this.w + x;
    if (ch != null) this.ch[i] = /^[\x00-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(ch) ? ' ' : ch;
    if (fg) this.fg[i] = fg;
    if (bg) this.bg[i] = bg;
    if (bold != null) this.bold[i] = bold ? 1 : 0;
  }
  getBg(x, y) { return this.inside(x, y) ? this.bg[y * this.w + x] : [0, 0, 0]; }
  text(x, y, str, fg, bg, bold) {
    x = Math.round(x);
    const chars = Array.from(String(str));
    for (let k = 0; k < chars.length; k++) this.set(x + k, y, chars[k], fg, bg, bold);
    return chars.length;
  }
  center(y, str, fg, bg, bold, cx = this.w / 2) {
    const len = Array.from(String(str)).length;
    this.text(Math.round(cx - len / 2), y, str, fg, bg, bold);
  }
  fill(x, y, w, h, bg, ch = ' ', fg) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, ch, fg, bg, false);
  }
  tint(x, y, w, h, color, amt) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      if (!this.inside(x + i, y + j)) continue;
      const k = (y + j) * this.w + x + i;
      this.bg[k] = mix(this.bg[k], color, amt);
    }
  }
  box(x, y, w, h, fg, bg, style = 'round') {
    const S = style === 'double' ? '╔╗╚╝═║' : style === 'heavy' ? '┏┓┗┛━┃' : style === 'sharp' ? '┌┐└┘─│' : '╭╮╰╯─│';
    if (bg) this.fill(x, y, w, h, bg);
    this.set(x, y, S[0], fg, bg); this.set(x + w - 1, y, S[1], fg, bg);
    this.set(x, y + h - 1, S[2], fg, bg); this.set(x + w - 1, y + h - 1, S[3], fg, bg);
    for (let i = 1; i < w - 1; i++) { this.set(x + i, y, S[4], fg, bg); this.set(x + i, y + h - 1, S[4], fg, bg); }
    for (let j = 1; j < h - 1; j++) { this.set(x, y + j, S[5], fg, bg); this.set(x + w - 1, y + j, S[5], fg, bg); }
  }
  toString() {
    let s = '\x1b[H';
    let lf = null, lb = null, lbold = -1;
    for (let y = 0; y < this.h; y++) {
      if (y > 0) s += '\r\n';
      for (let x = 0; x < this.w; x++) {
        const i = y * this.w + x;
        const f = this.fg[i], b = this.bg[i], bd = this.bold[i];
        let codes = [];
        if (bd !== lbold) { codes.push(bd ? '1' : '22'); lbold = bd; }
        if (f !== lf) { codes.push(fgCode(f)); lf = f; }
        if (b !== lb) { codes.push(bgCode(b)); lb = b; }
        if (codes.length) s += `\x1b[${codes.join(';')}m`;
        s += this.ch[i];
      }
    }
    return s + '\x1b[0m';
  }
}

let active = false;
// Clickable regions registered while drawing each frame.
let mouse = true;
let hot = [], building = [];
function setMouse(on) {
  mouse = !!on;
  if (active) out.write(on ? '\x1b[?1000h\x1b[?1006h' : '\x1b[?1000l\x1b[?1006l');
}
function beginFrame() { building = []; }
function endFrame() { hot = building; }
function addHot(x, y, w, key, action) { building.push({ x: Math.round(x), y: Math.round(y), w: Math.max(1, Math.round(w)), key, action }); }
function hitTest(x, y) {
  for (let i = hot.length - 1; i >= 0; i--) { const h = hot[i]; if (y === h.y && x >= h.x && x < h.x + h.w) return h; }
  return null;
}

function enter() {
  if (active) return;
  active = true;
  out.write('\x1b[?1049h\x1b[?25l\x1b[2J');
  if (mouse) out.write('\x1b[?1000h\x1b[?1006h');
  if (process.stdin.isTTY) process.stdin.setRawMode(true);
  process.stdin.resume();
}
function leave() {
  if (!active) return;
  active = false;
  out.write('\x1b[?1000l\x1b[?1006l\x1b[0m\x1b[2J\x1b[?25h\x1b[?1049l');
  if (process.stdin.isTTY) process.stdin.setRawMode(false);
}
process.on('exit', leave);

const remoteSize = { w: Number(process.env.COLUMNS) || 80, h: Number(process.env.LINES) || 24 };
if (process.env.HOLDEM_REMOTE) process.on('message', m => { if (m && m.t === 'resize') { remoteSize.w = m.cols; remoteSize.h = m.rows; prev = null; } });
function size() {
  const w = out.columns || remoteSize.w, h = out.rows || remoteSize.h;
  return { w: Math.max(60, Math.min(260, w)), h: Math.max(20, Math.min(90, h)) };
}

// Diff renderer: only send cells that changed since the last frame.
let prev = null;
const same = (a, b) => a === b || (a[0] === b[0] && a[1] === b[1] && a[2] === b[2]);
function draw(cv) {
  if (!prev || prev.w !== cv.w || prev.h !== cv.h) { out.write('\x1b[0m\x1b[2J' + cv.toString()); prev = cv; return; }
  let s = '';
  let lf = null, lb = null, lbold = -1, cursor = -1;
  for (let i = 0; i < cv.ch.length; i++) {
    if (cv.ch[i] === prev.ch[i] && cv.bold[i] === prev.bold[i] && same(cv.bg[i], prev.bg[i]) && (cv.ch[i] === ' ' || same(cv.fg[i], prev.fg[i]))) continue;
    if (cursor !== i) { s += `\x1b[${Math.floor(i / cv.w) + 1};${(i % cv.w) + 1}H`; }
    const codes = [];
    if (cv.bold[i] !== lbold) { codes.push(cv.bold[i] ? '1' : '22'); lbold = cv.bold[i]; }
    if (!lf || !same(cv.fg[i], lf)) { codes.push(fgCode(cv.fg[i])); lf = cv.fg[i]; }
    if (!lb || !same(cv.bg[i], lb)) { codes.push(bgCode(cv.bg[i])); lb = cv.bg[i]; }
    if (codes.length) s += `\x1b[${codes.join(';')}m`;
    s += cv.ch[i];
    cursor = i + 1;
    if (cursor % cv.w === 0) cursor = -1;
  }
  if (s) out.write(s + '\x1b[0m');
  prev = cv;
}
function invalidate() { prev = null; }

module.exports = { Canvas, enter, leave, size, draw, invalidate, mix, shade, clamp, TRUECOLOR, setMouse, beginFrame, endFrame, addHot, hitTest };
