'use strict';
const T = require('./theme');
const { feltPattern } = require('./feltpattern');
const { Canvas, mix, shade, clamp, addHot } = require('./screen');
const { drawCard, drawSlot, SIZES } = require('./cards');
const { evaluate, handName, preflopName, equity, sameCard } = require('../game/cards');

const fmt = n => Math.round(n).toLocaleString('en-US');
const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) ^ 0x5bd1e995; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
const SEAT_ANGLES = [90, 148, 212, 270, 328, 32];
// which of the six spots to use for N players, going clockwise from you at the bottom
const SPREAD = { 1: [0], 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 5], 5: [0, 1, 2, 4, 5], 6: [0, 1, 2, 3, 4, 5] };

function avatarColor(name, isYou, isBot) {
  if (isYou) return [90, 220, 255];
  const P = [[255, 170, 90], [140, 220, 120], [230, 130, 230], [120, 180, 255], [255, 220, 110], [255, 130, 140], [130, 230, 210], [200, 170, 255]];
  let h = 0; for (const c of String(name)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const c = P[h % P.length];
  return isBot ? mix(c, [170, 170, 180], 0.25) : c;
}

// 2.6M, 512K, 950
function shortAmt(n) {
  const a = Math.abs(n);
  if (a >= 1e9) return String(+(n / 1e9).toFixed(a >= 1e10 ? 1 : 2)) + 'B';
  if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (a >= 1e4) return Math.round(n / 1e3) + 'K';
  return fmt(n);
}
// Casino chip colours by value, biggest first
const CHIPS = [
  [1000000, [24, 24, 28], [240, 200, 90]],   // black & gold
  [100000, [30, 180, 200], [220, 250, 255]], // teal
  [25000, [220, 80, 160], [255, 215, 240]],  // pink
  [5000, [245, 120, 30], [255, 225, 190]],   // orange
  [1000, [235, 185, 40], [255, 245, 200]],   // yellow
  [500, [140, 80, 210], [225, 205, 255]],    // purple
  [100, [36, 36, 42], [210, 210, 220]],      // black
  [25, [34, 150, 80], [210, 245, 220]],      // green
  [5, [200, 36, 48], [255, 215, 215]],       // red
  [1, [228, 228, 228], [120, 120, 130]],     // white
];
// the chips that make up an amount (up to 3 denominations); each is [face, ring]
function chipSet(amount) {
  const out = [];
  let a = amount;
  const skin = T.chipSkin; // a collectible chip set recolours the ● chips, nothing else
  CHIPS.forEach(([v, face, ring], i) => { if (out.length < 3 && a >= v) { out.push([skin ? skin[i] : face, ring, Math.min(3, Math.floor(a / v))]); a %= v; } });
  return out.length ? out : [[skin ? skin[9] : CHIPS[9][1], CHIPS[9][2], 1]];
}
function chipColors(amount) { return chipSet(amount).map(c => c[0]); }
// a row of chips: one clean round chip per denomination, sitting right on the felt
function chipRow(cv, x, y, amount) {
  let sx = x;
  for (const [face] of chipSet(amount)) cv.set(sx++, y, '●', face, null, true);
  return sx - x;
}
function chipRowWidth(amount) { return chipSet(amount).length; }

function layout(W, H) {
  const big = W >= 96 && H >= 32;
  const huge = W >= 132 && H >= 42;
  const panelH = 8;
  const tH = H - panelH;
  return {
    big, W, H, tH, panelH,
    cx: W / 2, cy: tH / 2,
    rx: W / 2 - 1, ry: tH / 2 - 0.3,
    boardSize: huge ? 'xl' : big ? 'lg' : 'md', huge,
    seatW: big ? 22 : 18,
  };
}

// superellipse distance (stadium-shaped table)
function sd(dx, dy, n = 2.6) { return Math.pow(Math.pow(Math.abs(dx), n) + Math.pow(Math.abs(dy), n), 1 / n); }

// every casino has its own room around the table (src/ui/rooms.js)
function drawBackground(cv, L) {
  require('./rooms').drawRoom(cv, L, T.venueId || 'quick');
}

function drawTable(cv, L) {
  const now = T.still ? 0 : Date.now() / 1000; // reduce motion: the weave holds still
  const railX = L.rx, railY = L.ry;
  const feltX = railX - (L.big ? 4 : 3), feltY = railY - (L.big ? 2 : 1.6);
  for (let y = 0; y < L.tH; y++) for (let x = 0; x < L.W; x++) {
    const px = x + 0.5 - L.cx, py = y + 0.5 - L.cy;
    const dr = sd(px / railX, py / railY);
    if (dr > 1.0) {
      // drop shadow under the rail
      if (dr < 1.06 && py > 0) cv.set(x, y, null, null, shade(cv.getBg(x, y), 0.5));
      continue;
    }
    const df = sd(px / feltX, py / feltY);
    if (df <= 1) {
      const n = (hash(x, y) - 0.5) * 4;
      let c = mix(T.feltCenter, T.feltEdge, Math.pow(df, 2.2));
      c = mix(c, [60, 170, 110], Math.max(0, -py / feltY) * 0.07);
      // the felt's own weave
      const pat = feltPattern(T.feltPattern, x, y, px, py, now);
      if (pat.d) c = pat.d > 0 ? mix(c, T.feltText, pat.d * 1.25) : shade(c, 1 + pat.d * 1.6);
      // the printed betting line, like a real casino table
      if (L.big && Math.abs(df - 0.74) < 0.018) c = mix(c, T.feltText, 0.16);
      // soft inner shadow cast by the rail
      if (df > 0.93) c = shade(c, 1 - (df - 0.93) * 3);
      const bg = c.map(v => clamp(v + n, 0, 255));
      if (pat.ch && df < 0.9) cv.set(x, y, pat.ch, mix(bg, T.feltText, pat.a || 0.2), bg); else cv.set(x, y, ' ', null, bg);
    } else {
      // padded rail: rim 0 = inner edge (touching felt), 1 = outer edge
      const rim = clamp((1 - dr) > 0 ? (df - 1) / (df - 1 + (1 - dr) * (railX / feltX)) : 1, 0, 1);
      const light = 0.85 + 0.3 * Math.max(0, -py / railY); // lit from above
      let c = mix(T.railLight, T.railDark, Math.pow(Math.abs(rim - 0.4) / 0.6, 0.8));
      c = shade(c, light);
      if (rim < 0.18) c = mix(c, [30, 18, 10], 0.5); // wooden trim inside
      const n = (hash(x + 99, y) - 0.5) * 3;
      cv.set(x, y, ' ', null, c.map(v => clamp(v + n, 0, 255)));
    }
  }
  // watermark
  if (!L.big) return;
  const wy = Math.round(L.cy + 6);
  const name = (T.venueTitle || "Texas Hold'em").toUpperCase().replace(/^THE /, '');
  const wm = L.big && name.length <= 16 ? name.split('').join(' ').replace(/   /g, '   ') : name;
  const len = wm.length, x0 = Math.round(L.cx - len / 2);
  for (let i = 0; i < len; i++) { const b = cv.getBg(x0 + i, wy); cv.set(x0 + i, wy, wm[i], mix(b, T.feltText, 0.28), b); }
}

function seatPos(L, disp) {
  const a = SEAT_ANGLES[disp] * Math.PI / 180;
  const k = L.big ? 0.93 : 0.95;
  return { x: L.cx + Math.cos(a) * L.rx * k, y: L.cy + Math.sin(a) * L.ry * k, a };
}

function drawChips(cv, x, y, amount, center = false) {
  const label = fmt(amount);
  const total = chipRowWidth(amount) + 1 + label.length;
  let sx = Math.round(center ? x - total / 2 : x);
  sx += chipRow(cv, sx, y, amount);
  sx++;
  cv.text(sx, y, label, T.white, null, true);
}

function betPos(L, disp, pos, py, sh, top, by, ch) {
  const t = L.big ? 0.42 : 0.38;
  const x = pos.x + (L.cx - pos.x) * t;
  let y = pos.y + (L.cy - pos.y) * t;
  if (disp === 0) y = Math.min(y, py - 2);
  else if (top) y = Math.max(y, py + sh + (L.big ? 5 : 1));
  else y = Math.min(y, py - (L.big ? 6 : 2));
  if (!L.big && (disp === 1 || disp === 5)) y = Math.max(y, by + ch + 1);
  if (!L.big && (disp === 2 || disp === 4)) y = Math.min(y, by - 1);
  return { x, y: Math.round(y) };
}

function actionLabel(last) {
  if (!last) return null;
  const amt = last.amount != null && last.type !== 'FOLD' && last.type !== 'CHECK' ? ' ' + (last.amount >= 1e6 ? shortAmt(last.amount) : fmt(last.amount)) : '';
  return { text: last.type + (last.type === 'SB' || last.type === 'BB' ? '' : amt), color: T.action[last.type] || T.white };
}

const eqCache = new Map();
function cachedEquity(hands, board) {
  const key = hands.map(h => h.map(c => c.r + '' + c.s).join('')).join('|') + '/' + board.map(c => c.r + '' + c.s).join('');
  if (!eqCache.has(key)) {
    if (eqCache.size > 50) eqCache.clear();
    eqCache.set(key, equity(hands, board, 2500));
  }
  return eqCache.get(key);
}

function render(view, ui, W, H) {
  const cv = new Canvas(W, H, T.bg);
  const L = layout(W, H);
  const now = Date.now();
  drawBackground(cv, L);
  drawTable(cv, L);
  if (!view) { cv.center(Math.round(L.cy), 'Connecting…', T.gray); return cv; }

  const you = view.you;
  const base = you >= 0 ? you : 0;
  const res = view.status === 'hand_done' ? view.result : null;
  const winSet = new Set(res ? res.winnerSeats.map(Number) : []);
  const highlight = [];
  if (res && res.showdown) for (const w of winSet) { const e = res.evals[w]; if (e && e.best) highlight.push(...e.best); }
  const isHi = c => highlight.some(h => sameCard(h, c));

  // all-in equities (TV-style)
  let equities = null;
  const revealed = view.seats.map((s, i) => (s && s.inHand && !s.folded && s.hole.length === 2 && s.hole[0] ? i : -1)).filter(i => i >= 0);
  const othersRevealed = revealed.filter(i => i !== you);
  if (revealed.length >= 2 && othersRevealed.length >= 1 && view.board.length < 5 && view.status !== 'hand_done') {
    const eq = cachedEquity(revealed.map(i => view.seats[i].hole), view.board);
    equities = {};
    revealed.forEach((i, k) => { equities[i] = eq[k]; });
  }

  // ---- board ----
  const bs = L.boardSize;
  const [cw, ch] = SIZES[bs];
  const gap = 1;
  const bw = cw * 5 + gap * 4;
  const bx = Math.round(L.cx - bw / 2), by = Math.round(L.cy - ch / 2) + (L.big ? 0 : 0);
  for (let i = 0; i < 5; i++) {
    const x = bx + i * (cw + gap);
    const c = view.board[i];
    if (!c) {
      const rb = res && !res.showdown && res.rabbit && res.rabbit[i - view.board.length];
      if (rb && now - (ui.payout ? ui.payout.at : 0) > 900) { drawCard(cv, x, by, rb, bs, { dim: true }); if (i === view.board.length) cv.text(x, by + ch, 'rabbit', [150, 160, 170], null); }
      else drawSlot(cv, x, by, bs);
      continue;
    }
    const t0 = ui.boardReveal && ui.boardReveal[i];
    let frame = 'face';
    if (t0) {
      const dt = now - t0;
      if (dt < 0) { drawSlot(cv, x, by, bs); continue; }
      frame = dt < 90 ? 'back' : dt < 150 ? 'half' : dt < 200 ? 'edge' : dt < 260 ? 'half' : 'face';
      if (frame === 'half' && dt >= 200) { drawCard(cv, x, by, c, bs, { frame: 'half' }); continue; }
      if (frame === 'half') { drawCard(cv, x, by, null, bs, { frame: 'half' }); continue; }
    }
    drawCard(cv, x, by, c, bs, { frame, glow: res && res.showdown && isHi(c), dim: res && res.showdown && highlight.length && !isHi(c) });
  }

  // ---- pot ----
  const potY = by - 2;
  const potAmt = view.status === 'hand_done' ? 0 : view.pot;
  if (potAmt > 0) {
    const label = `POT ${fmt(potAmt)}`;
    const tw = label.length + chipRowWidth(view.collected || potAmt) + 1;
    let sx = Math.round(L.cx - tw / 2);
    sx += chipRow(cv, sx, potY, view.collected || potAmt);
    cv.text(sx + 1, potY, label, T.gold, null, true);
  }

  // ---- dealer ticker ----
  const tickY = by + ch + (L.big ? 1 : 1);
  let ticker = '';
  let tickColor = [210, 240, 220];
  if (res) {
    const pots = res.pots.filter(p => !p.uncalled);
    const lines = pots.map(p => {
      const names = p.winners.map(w => view.seats[w] ? (w === you ? 'You' : view.seats[w].name) : '?').join(' & ');
      const ev = res.evals[p.winners[0]];
      return `${names} ${p.winners.length === 1 && p.winners[0] === you ? 'win' : p.winners.length > 1 ? 'split' : 'wins'} ${fmt(p.amount)}${res.showdown && ev ? ' · ' + ev.name : ''}`;
    });
    ticker = lines.slice(0, 2).join('  │  ');
    tickColor = T.gold;
  } else if (view.status === 'waiting') {
    ticker = ui.waitingText || 'Waiting for players…';
  } else {
    const last = [...view.log].reverse().find(l => l.kind !== 'chat');
    if (last) ticker = last.msg;
  }
  if (ticker) {
    if (ticker.length > L.W - 30) ticker = ticker.slice(0, L.W - 31) + '…';
    cv.center(tickY, ticker, tickColor, null, !!res);
  }

  // ---- seats ----
  const anchors = {};
  const nIn = view.seats.filter(x => x && x.inHand).length || 1;
  const stagger = 75;
  const flight = T.animations ? 160 : 0;
  // Spread the players evenly around the table (2 face each other, 3 make a triangle…).
  // Seats are remembered for the whole game, so when someone busts nobody else moves.
  const known = ui._known || (ui._known = new Set());
  view.seats.forEach((x, i) => { if (x) known.add(i); });
  if (you >= 0) known.add(you);
  const order = [...known].sort((a, b) => ((a - base + 6) % 6) - ((b - base + 6) % 6));
  const pat = SPREAD[order.length] || SPREAD[6], slotOf = {};
  order.forEach((st, k) => { slotOf[st] = pat[k]; });
  for (let seat = 0; seat < 6; seat++) {
    const s = view.seats[seat];
    if (!(seat in slotOf)) continue;
    const disp = slotOf[seat];
    const pos = seatPos(L, disp);
    const top = Math.sin(pos.a) < -0.1;
    const isYou = seat === you;
    const sw = L.seatW;
    const sh = 3;
    let px = Math.round(pos.x - sw / 2), py = Math.round(pos.y - 1);
    px = clamp(px, 0, L.W - sw); py = clamp(py, 0, L.tH - sh);
    if (!s) {
      if (!L.big && disp !== 0) continue;
      const lbl = '· empty seat ·';
      cv.text(Math.round(pos.x - lbl.length / 2), Math.round(pos.y), lbl, shade(T.gray, 0.6), null);
      continue;
    }
    const acting = view.toAct === seat;
    const winner = winSet.has(seat);
    let pbg = isYou ? [22, 34, 58] : T.panel;
    if (s.folded && s.inHand || !s.inHand && view.status !== 'waiting') pbg = mix(pbg, [0, 0, 0], 0.35);
    if (acting) pbg = mix(pbg, [80, 70, 20], 0.45 + (T.still ? 0 : 0.15 * Math.sin(now / 180)));
    if (winner) pbg = mix([90, 70, 10], [140, 110, 20], (T.still ? 0.5 : 0.5 + 0.5 * Math.sin(now / 150)));
    // panel with soft shadow
    for (let i = 1; i <= sw; i++) cv.set(px + i, py + sh, null, null, shade(cv.getBg(px + i, py + sh), 0.6));
    cv.fill(px, py, sw, sh, pbg);
    const edge = acting ? T.gold : winner ? T.gold : isYou ? T.cyan : mix(pbg, T.white, 0.25);
    for (let i = 0; i < sw; i++) cv.set(px + i, py, '▔', edge, pbg);
    // name
    const nm = s.name;
    const nameColor = s.disconnected ? T.dim : isYou ? T.cyan : s.folded && s.inHand ? T.gray : nm.startsWith('★ ') ? T.gold : T.white; // special guests in gold
    const av = avatarColor(s.name, isYou, s.isBot);
    const out = s.folded && s.inHand || s.disconnected;
    cv.text(px + 1, py + 1, (s.isBot ? s.name[0] : s.name[0]).toUpperCase(), [12, 12, 16], out ? shade(av, 0.55) : av, true);
    cv.text(px + 3, py + 1, nm.slice(0, sw - (seat === view.dealer || s.style && nm.length < sw - 9 ? 8 : 4)), nameColor, pbg, true);
    // dealer button
    if (seat === view.dealer && view.status !== 'waiting') {
      cv.text(px + sw - 4, py + 1, ' D ', [20, 20, 20], [245, 245, 240], true);
    } else if (s.style && nm.length < sw - 9) cv.text(px + sw - 1 - Math.min(5, s.style.length), py + 1, s.style.slice(0, 5), T.dim, pbg);
    // chips & status
    let status = actionLabel(s.last);
    if (view.positions && view.showPos !== false) status = { text: view.positions[seat] + (s.folded ? ' fold' : ''), color: s.folded ? T.dim : [150, 190, 255] }; // Academy: label every seat's position
    if (s.disconnected) status = { text: 'OFFLINE', color: T.red };
    else if (s.sittingOut || (!s.inHand && view.status !== 'waiting')) status = { text: s.chips === 0 ? 'BUSTED' : 'WAITING', color: T.dim };
    if (s.allIn) status = { text: 'ALL IN', color: T.action['ALL IN'] };
    if (winner && res) status = { text: '+' + fmt(res.winnings[seat] || 0), color: [255, 240, 150] };
    if (equities && equities[seat] != null) status = { text: Math.round(equities[seat] * 100) + '%', color: equities[seat] > 0.5 ? T.green : T.orange };
    // stack size: shortened ($2.6M) when it would run into the status
    let chipStr = '$' + fmt(s.chips);
    if (status && chipStr.length + status.text.length + 3 > sw) chipStr = '$' + shortAmt(s.chips);
    cv.text(px + 1, py + 2, chipStr, s.chips === 0 && !s.allIn ? T.red : T.gold, pbg, true);
    if (status) cv.text(px + sw - 1 - status.text.length, py + 2, status.text, status.color, pbg, true);
    // turn timer
    if (acting && view.turnDeadline) {
      const left = clamp((view.turnDeadline - (now - ui.clockSkew)) / view.turnTimeout, 0, 1);
      const n = Math.round(left * sw);
      const c = mix(T.red, T.green, left);
      for (let i = 0; i < sw; i++) cv.set(px + i, py + sh - 1 + 1, i < n ? '▀' : ' ', c, null);
    }
    // hole cards
    if (s.inHand && s.hole.length) {
      const dealT = ui.dealStart ? now - ui.dealStart : 9999;
      const order = (seat - view.dealer + 6) % 6;
      const landAt = k => (k * nIn + order) * stagger + flight;
      const showN = s.hole.filter((_, k) => dealT > landAt(k)).length;
      for (let k = showN; k < s.hole.length; k++) {
        const t = (dealT - (landAt(k) - flight)) / Math.max(1, flight);
        if (t >= 0 && t < 1) { const p = { x: L.cx + (pos.x - L.cx) * t, y: L.cy + (py - L.cy) * t }; drawCard(cv, Math.round(p.x - 1), Math.round(p.y), null, 'sm'); }
      }
      const handEv = res && res.evals && res.evals[seat];
      if (L.big && !isYou) {
        const cx0 = Math.round(pos.x - 5.5);
        const cy0 = top ? py + sh + 1 : py - 4;
        for (let k = 0; k < showN; k++) {
          const c = s.hole[k];
          drawCard(cv, cx0 + k * 6, cy0, c, 'md', { glow: c && res && res.showdown && isHi(c) && !s.folded, dim: s.folded || (c && res && res.showdown && highlight.length && !isHi(c)) });
        }
        if (handEv && res.showdown && !s.folded) {
          const t = handEv.name;
          const ty = top ? cy0 + 4 : cy0 - 1;
          cv.center(ty, t.length > 24 ? t.slice(0, 24) : t, winner ? T.gold : [220, 230, 220], null, true, pos.x);
        }
      } else if (!isYou) {
        // compact: small cards next to name line
        const cy0 = top ? py + sh : py - 1;
        const cx0 = Math.round(pos.x - 3.5);
        for (let k = 0; k < showN; k++) {
          const c = s.hole[k];
          drawCard(cv, cx0 + k * 4, cy0, c, 'sm', { glow: c && res && res.showdown && isHi(c) && !s.folded, dim: s.folded || (c && res && res.showdown && highlight.length && !isHi(c)) });
        }
        if (handEv && res.showdown && s.hole[0] && !s.folded) {
          let t = handEv.name; if (t.length > 18) t = t.split(',')[0];
          const ty = top ? cy0 + 1 : cy0 - 1;
          if (ty >= 0) cv.center(ty, t, winner ? T.gold : [200, 220, 205], null, true, pos.x);
        }
      }
    }
    // bet chips toward the center
    const bp = betPos(L, disp, pos, py, sh, top, by, ch);
    anchors[seat] = { seat: { x: pos.x, y: py + 1 }, bet: bp };
    if (s.bet > 0) drawChips(cv, bp.x, bp.y, s.bet, true);
  }

  // ---- flying chips: bets swept into the pot, pot pushed to the winner ----
  const potPos = { x: L.cx, y: potY };
  const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const ease = t => 1 - Math.pow(1 - t, 3);
  if (ui.collect && T.animations) {
    const t = (now - ui.collect.at) / 380;
    if (t >= 0 && t < 1) for (const b of ui.collect.bets) {
      const a = anchors[b.seat];
      if (!a) continue;
      const p = lerp(a.bet, potPos, ease(t));
      drawChips(cv, p.x, Math.round(p.y), b.amount, true);
    }
  }
  if (ui.payout && T.animations) {
    const t = (now - ui.payout.at) / 650;
    if (t >= 0 && t < 1) for (const w of ui.payout.winners) {
      const a = anchors[w.seat];
      if (!a) continue;
      const p = lerp(potPos, a.seat, ease(t));
      drawChips(cv, p.x, Math.round(p.y), w.amount, true);
    }
  }

  // ---- HUD: table name / tournament level ----
  if (view.tournament) {
    const t = view.tournament;
    const flash = t.levelUpAt && !T.still && now - t.levelUpAt < 4000 && Math.floor(now / 300) % 2;
    cv.text(1, 0, ` LEVEL ${t.level} `, [10, 10, 10], flash ? T.orange : T.gold, true);
    cv.text(10 + String(t.level).length, 0, ` ${fmt(t.sb)}/${fmt(t.bb)}`, T.white, null, true);
    cv.text(1, 1, `next ${fmt(t.next[0])}/${fmt(t.next[1])} in ${t.handsLeft}`, T.gray);
    cv.text(1, 2, `${t.alive}/${t.entrants} players left`, T.gray);
    if (ui.hud) cv.text(1, 3, ui.hud.slice(0, Math.max(10, Math.round(L.W / 2) - 14)), T.gold);
  } else if (ui.tableName) {
    cv.text(1, 0, ui.tableName, T.feltText, null, true);
    cv.text(1, 1, `blinds ${fmt(view.sb)}/${fmt(view.bb)}`, T.gray);
  }

  drawPanel(cv, L, view, ui, res, isHi, highlight, equities);
  if (ui.overlay) ui.overlay(cv, L);
  return cv;
}

function button(cv, x, y, key, label, color, active = true, bg = T.bg2) {
  const kbg = active ? color : T.dim;
  const w1 = cv.text(x, y, ` ${key} `, [10, 10, 15], kbg, true);
  const w2 = cv.text(x + w1, y, ` ${label} `, active ? T.white : T.dim, mix(bg, kbg, 0.18), true);
  const KEYMAP = { Space: 'space', '⏎': 'enter', Enter: 'enter', Esc: 'escape' };
  const k = KEYMAP[key] || (key.length === 1 ? key.toLowerCase() : null);
  if (active && k) addHot(x, y, w1 + w2, k);
  return w1 + w2 + 1;
}

function drawPanel(cv, L, view, ui, res, isHi, highlight, equities) {
  const y0 = L.tH;
  const W = L.W;
  // panel background w/ top bevel
  for (let j = 0; j < L.panelH; j++) for (let x = 0; x < W; x++) cv.set(x, y0 + j, ' ', null, mix([20, 24, 42], [10, 12, 22], j / L.panelH));
  for (let x = 0; x < W; x++) cv.set(x, y0, '▁', [60, 66, 100], null);

  const you = view.you;
  const me = you >= 0 ? view.seats[you] : null;
  const hsz = L.big ? 'xl' : 'lg';
  const [hw] = SIZES[hsz];
  const hx = 2, hy = y0 + (L.big ? 1 : 2);
  if (me && me.inHand && me.hole.length === 2 && me.hole[0]) {
    const dealT = ui.dealStart ? Date.now() - ui.dealStart : 9999;
    const order = (you - view.dealer + 6) % 6;
    const nIn = view.seats.filter(x => x && x.inHand).length || 1;
    me.hole.forEach((c, k) => {
      const land = (k * nIn + order) * 75 + (T.animations ? 160 : 0);
      if (dealT < land) return;
      const fresh = T.animations && dealT < land + 220;
      drawCard(cv, hx + k * (hw + 1), hy, c, hsz, { frame: fresh ? (dealT < land + 110 ? 'back' : 'half') : undefined, dim: me.folded || (res && res.showdown && highlight.length && !isHi(c)), glow: res && res.showdown && isHi(c) });
    });
  } else {
    drawSlot(cv, hx, hy, hsz); drawSlot(cv, hx + hw + 1, hy, hsz);
  }
  // info column
  const ix = hx + hw * 2 + 4;
  const pan = [16, 19, 34];
  if (me) {
    let hn = '';
    if (me.hole[0]) hn = view.board.length >= 3 ? handName(evaluate([...me.hole, ...view.board])) : preflopName(me.hole);
    if (me.folded && me.inHand) hn = 'Folded';
    cv.text(ix, y0 + 1, me.name, T.cyan, null, true);
    cv.text(ix + me.name.length + 2, y0 + 1, '$' + fmt(me.chips), T.gold, null, true);
    if (hn && (ui.handHints !== false || me.folded)) cv.text(ix, y0 + 2, hn, me.folded ? T.gray : [255, 236, 170], null, true);
    if (ui.showOdds && me.hole[0] && !me.folded && view.status !== 'waiting') {
      const opp = view.seats.filter((s, i) => s && i !== you && s.inHand && !s.folded).length;
      if (opp > 0) {
        const key = JSON.stringify([me.hole, view.board, opp]);
        if (ui._oddsKey !== key) { ui._oddsKey = key; ui._odds = equity([me.hole, ...new Array(opp).fill(null)], view.board, 1500)[0]; }
        const pct = Math.round(ui._odds * 100);
        const barW = L.big ? 12 : 8, n = Math.round(ui._odds * barW);
        cv.text(ix, y0 + 3, 'Win ', T.gray);
        for (let i = 0; i < barW; i++) cv.set(ix + 4 + i, y0 + 3, i < n ? '█' : '░', i < n ? mix(T.orange, T.green, ui._odds) : T.dim, null);
        cv.text(ix + 5 + barW, y0 + 3, `${pct}%`, T.white, null, true);
        cv.text(ix + 7 + barW + String(pct).length, y0 + 3, `vs ${opp}`, T.gray);
      }
    }
  } else {
    cv.text(ix, y0 + 1, 'Spectating', T.gray, null, true);
  }
  // log
  const axCol = W - 35;
  const logW = Math.max(10, Math.min(50, axCol - ix - 2));
  const logY0 = y0 + (ui.showOdds ? 4 : 3);
  const myTurnNow = view.legal && view.toAct === you && view.status === 'betting';
  const note = ui.coachNote && Date.now() - ui.coachNote.at < 7000 ? ui.coachNote : null;
  if (ui.coach && myTurnNow) {
    const key = `${view.handNo}:${view.street}:${view.currentBet}:${view.pot}:${view.board.length}`;
    if (ui._coachKey !== key) {
      ui._coachKey = key;
      try { ui.advice = require('../coach').advise(view, ui.coachOpts ? ui.coachOpts() : {}); } catch { ui.advice = null; }
    }
  } else if (!myTurnNow) ui._coachKey = null;
  const adv = ui.coach && myTurnNow ? ui.advice : null;
  const wrap = (txt, w) => { const out = []; let line = ''; for (const word of String(txt).split(' ')) { if ((line + ' ' + word).trim().length > w) { if (line) out.push(line); line = word; } else line = (line + ' ' + word).trim(); } if (line) out.push(line); return out; };
  if (adv || note) {
    const cy0 = logY0, rows = y0 + 8 - cy0 - 1;
    if (adv) {
      cv.text(ix, cy0, '◆ COACH', T.cyan, null, true);
      cv.text(ix + 8, cy0, adv.label, [255, 236, 170], null, true);
      const lines = wrap(adv.personal || adv.why[adv.why.length - 1], logW);
      lines.slice(0, rows - 2).forEach((l, k) => cv.text(ix, cy0 + 1 + k, l, [190, 215, 235]));
      cv.text(ix, cy0 + Math.min(rows - 1, 1 + Math.min(lines.length, rows - 2)), 'Y = why, step by step', T.dim);
    } else {
      wrap(note.text, logW).slice(0, rows).forEach((l, k) => cv.text(ix, logY0 + k, l, note.ok ? [150, 225, 160] : [255, 200, 140], null, k === 0));
    }
  }
  const logs = adv || note ? [] : view.log.slice(ui.showOdds ? -3 : -4);
  logs.forEach((l, k) => {
    const color = l.kind === 'chat' ? T.magenta : l.kind === 'win' ? T.gold : l.kind === 'street' ? T.cyan : l.kind === 'hand' ? T.dim : [175, 180, 195];
    let msg = l.msg; if (msg.length > logW) msg = msg.slice(0, logW - 1) + '…';
    cv.text(ix, logY0 + k, msg, color, null, l.kind === 'chat');
  });

  // actions
  const ax = axCol;
  const L2 = view.legal;
  const myTurn = L2 && view.toAct === you && view.status === 'betting';
  if (ui.chat != null) {
    cv.text(ax, y0 + 2, 'Say:', T.magenta, null, true);
    cv.fill(ax, y0 + 3, W - ax - 1, 1, [30, 30, 50]);
    cv.text(ax + 1, y0 + 3, (ui.chat + '▌').slice(-(W - ax - 3)), T.white, [30, 30, 50]);
    cv.text(ax, y0 + 5, 'Enter send · Esc cancel', T.dim);
  } else if (myTurn && ui.raising) {
    const amt = ui.raiseAmt;
    cv.text(ax, y0 + 1, L2.currentBet > 0 ? 'RAISE TO' : 'BET', T.orange, null, true);
    cv.text(ax + 10, y0 + 1, fmt(amt), T.white, null, true);
    const sw = W - ax - 3;
    const frac = (amt - L2.minRaiseTo) / Math.max(1, L2.maxRaiseTo - L2.minRaiseTo);
    const n = Math.round(frac * sw);
    for (let i = 0; i < sw; i++) cv.set(ax + i, y0 + 2, i === n ? '◆' : '━', i <= n ? mix(T.orange, T.red, i / sw) : T.dim, null, i === n);
    let x = ax;
    x += button(cv, x, y0 + 3, '1', '½', T.orange);
    x += button(cv, x, y0 + 3, '2', '¾', T.orange);
    x += button(cv, x, y0 + 3, '3', 'Pot', T.orange);
    x += button(cv, x, y0 + 3, '4', 'Max', T.red);
    cv.text(ax, y0 + 5, '←→ ±1 BB · ↑↓ ±5 BB', T.gray);
    x = ax;
    x += button(cv, x, y0 + 6, '⏎', 'Confirm', T.green);
    button(cv, x, y0 + 6, 'Esc', 'Back', T.gray);
  } else if (myTurn) {
    cv.text(ax, y0 + 1, 'YOUR MOVE', T.gold, null, true);
    if (view.turnDeadline) {
      const left = Math.max(0, Math.ceil((view.turnDeadline - (Date.now() - ui.clockSkew)) / 1000));
      cv.text(ax + 11, y0 + 1, `${left}s`, left <= 5 ? T.red : T.gray, null, true);
      if (left <= 5 && left > 0 && ui._timerTick !== left) { ui._timerTick = left; require('../sound').play('timer', { gain: 0.6, minGap: 800 }); }
    }
    let x = ax;
    x += button(cv, x, y0 + 3, 'F', 'Fold', T.action.FOLD);
    if (L2.canCheck) x += button(cv, x, y0 + 3, 'C', 'Check', T.cyan);
    else x += button(cv, x, y0 + 3, 'C', `Call ${fmt(L2.toCall)}`, T.green);
    if (!L2.canCheck && L2.toCall > 0) {
      const need = Math.round((L2.toCall / (view.pot + L2.toCall)) * 100);
      const odds = (view.pot / L2.toCall).toFixed(1);
      let line = `pot odds ${odds}:1 · need ${need}% to call`;
      if (ui.showOdds && ui._odds != null) line += ui._odds * 100 >= need ? '  ✓ good price' : '  ✗ pricey';
      cv.text(ax, y0 + 4, line.slice(0, W - ax - 1), ui._odds != null && ui.showOdds ? (ui._odds * 100 >= need ? T.green : T.orange) : T.gray);
    }
    x = ax;
    if (L2.canRaise) x += button(cv, x, y0 + 5, 'R', L2.currentBet > 0 ? 'Raise' : 'Bet', T.orange);
    if (L2.canRaise || L2.toCall > 0) button(cv, x, y0 + 5, 'A', 'All-in', T.red);
  } else {
    let msg = '', col = T.gray;
    if (view.status === 'betting' && view.toAct >= 0 && view.seats[view.toAct]) {
      const sp = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'[Math.floor(Date.now() / 90) % 10];
      msg = view.toAct === view.you ? `${sp} Your turn…` : `${sp} ${view.seats[view.toAct].name} is thinking…`;
    } else if (view.status === 'hand_done') { msg = 'Next hand coming up…'; col = T.dim; }
    else if (view.status === 'street_done') msg = 'Dealing…';
    else if (view.status === 'waiting') msg = ui.waitingText ? '' : 'Waiting…';
    if (me && me.chips === 0 && !me.inHand) { msg = 'You are busted!'; col = T.red; }
    cv.text(ax, y0 + 2, msg.slice(0, W - ax - 1), col, null, true);
    if (view.heroOut && view.foldMode !== 'watch' && view.status !== 'hand_done' && view.status !== 'waiting' && me && me.inHand) {
      cv.text(ax, y0 + 2, (view.foldMode === 'skip' ? '»» Skipping to the end of the hand' : '»» Fast-forwarding').padEnd(W - ax - 1).slice(0, W - ax - 1), T.cyan, null, true);
    }
    if (view.awaitingDeal) {
      cv.text(ax, y0 + 2, ''.padEnd(W - ax - 1), null, null);
      button(cv, ax, y0 + 3, 'Space', 'Deal next hand', T.gold);
    }
    if (me && me.chips === 0 && (!me.inHand || view.status === 'hand_done') && !view.tournament) button(cv, ax, y0 + 5, 'B', ui.rebuyLabel || `Rebuy ${fmt(view.startingChips || 0)}`, T.green);
    else if (ui.preAction) cv.text(ax, y0 + 4, `Pre-selected: ${ui.preAction}`, T.cyan);
  }
  // help line
  const help = ui.help || 'Esc menu · O odds · G coach · Y why · ? hands · W words · H log' + (ui.online ? ' · T chat' : '');
  cv.text(W - help.length - 1, L.H - 1, help, T.dim);
}

module.exports = { render, layout, button, fmt, chipRow, chipRowWidth, CHIPS };
