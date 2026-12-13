'use strict';
const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
const T = require('./ui/theme');
const { Canvas, mix, shade, clamp, addHot } = require('./ui/screen');
const { drawCard, drawSlot, SIZES } = require('./ui/cards');
const { button, fmt } = require('./ui/table');
const { Blackjack, handValue, isBlackjack, basicStrategy, perfectPairs, twentyOnePlus3, hiLo } = require('./game/blackjack');
const sound = require('./sound');
const tutorial = require('./ui/tutorial');

const BET_STEPS = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000, 250000, 500000];
const CHIP_DENOMS = [[100000, [40, 40, 44], [255, 215, 90]], [25000, [235, 120, 30], [255, 255, 255]], [5000, [150, 60, 200], [255, 230, 120]], [1000, [240, 190, 50], [30, 30, 30]], [500, [130, 70, 200], [255, 255, 255]], [100, [30, 30, 36], [255, 255, 255]], [25, [30, 160, 80], [255, 255, 255]], [5, [205, 35, 50], [255, 255, 255]], [1, [235, 235, 235], [40, 90, 200]]];
const MOVE = { H: 'Hit', S: 'Stand', D: 'Double down', P: 'Split', R: 'Surrender' };
const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) ^ 0x5bd1e995; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };

function chipStack(cv, cx, baseY, amount, maxRows = 6) {
  const chips = [];
  let a = amount;
  for (const [v, col, stripe] of CHIP_DENOMS) while (a >= v && chips.length < 30) { chips.push([col, stripe]); a -= v; }
  const shown = chips.slice(0, maxRows).reverse();
  shown.forEach(([col, stripe], k) => {
    const y = baseY - k;
    for (let i = 0; i < 5; i++) cv.set(cx - 2 + i, y, i % 2 ? '▐' : '▌', mix(stripe, col, 0.15), shade(col, k === shown.length - 1 ? 1.1 : 0.85 + k * 0.03));
  });
  if (chips.length > maxRows) cv.text(cx + 3, baseY - maxRows + 1, '+', T.gold, null, true);
}

class BlackjackScreen {
  constructor({ profile, cfg, onExit, toast, speed = 1, academy = null }) {
    Object.assign(this, { profile, cfg, onExit, toast, speed, academy });
    this.g = new Blackjack();
    this.bet = Math.min(100, Math.max(10, this.maxBet()));
    this.anim = new Map();
    this.lastAt = 0;
    this.coach = cfg.bjCoach !== false;
    // card counting: 0 off, 1 show the count, 2 test me (hidden; asked every few rounds)
    this.countMode = cfg.bjCount === true ? 1 : +cfg.bjCount || 0;
    this.rounds = 0;
    this.sidePP = false; this.side21 = false;
    this.streak = 0;
    this.live = true;
    this.message = null;
    this.menu = null;
    this.tutorialId = 'blackjack';
    this.session = { start: profile.bankroll, rounds: 0 };
    this.settled = true;
    this.nextDealerStep = 0;
    this.tick = setInterval(() => this.update(), 60);
  }
  sideAmount() { return Math.max(5, Math.round(this.bet / 5 / 5) * 5); }
  // house limit per hand (doubles and splits can go past it)
  maxBet() { return Math.min(10000, this.profile.bankroll); }
  stepBet(d) {
    let i = BET_STEPS.findIndex(s => s >= this.bet);
    if (i < 0) i = BET_STEPS.length - 1;
    i = clamp(i + d, 0, BET_STEPS.length - 1);
    while (i > 0 && BET_STEPS[i] > this.maxBet()) i--;
    this.bet = BET_STEPS[i];
    sound.play('chip', { gain: 0.5, minGap: 30 });
  }
  pay(n) { this.profile.bankroll -= n; this.profile.inPlay += n; this.profile.save(); }
  busy() { return Date.now() < this.lastAt + 260; }

  // schedule animations for any newly visible card
  syncAnim() {
    const now = Date.now();
    const keys = [];
    this.g.dealer.forEach((c, i) => keys.push(['d' + i, i === 1 && this.g.holeHidden ? 'hidden' : 'face']));
    this.g.hands.forEach((h, hi) => h.cards.forEach((c, ci) => keys.push([`h${hi}:${ci}:${c.r}${c.s}`, 'face'])));
    for (const [k, mode] of keys) {
      const prev = this.anim.get(k);
      if (!prev) {
        const at = Math.max(now, this.lastAt + 230 * this.speed);
        this.anim.set(k, { at, mode, flipAt: mode === 'face' ? at : null });
        this.lastAt = at;
        setTimeout(() => sound.play('deal', { minGap: 20 }), Math.max(0, at - now));
      } else if (prev.mode === 'hidden' && mode === 'face') {
        const at = Math.max(now, this.lastAt + 200 * this.speed);
        prev.mode = 'face'; prev.flipAt = at; this.lastAt = at;
        setTimeout(() => sound.play('card', { minGap: 20 }), Math.max(0, at - now));
      }
    }
  }

  update() {
    if (this.menu) return;
    const g = this.g, now = Date.now();
    if (g.state === 'dealer' && !this.busy() && now >= this.nextDealerStep) {
      g.dealerStep();
      this.nextDealerStep = now + 650 * this.speed;
      this.syncAnim();
    }
    if (g.state === 'done' && !this.settled && !this.busy()) this.settle();
  }

  deal() {
    if (this.bet > this.profile.bankroll || this.bet < 10) {
      this.flash(this.profile.bankroll < 10 ? 'Out of chips! Your bankroll refills daily' : 'Not enough chips for that bet');
      return;
    }
    if (this.g.shoe.length < this.g.cutCard) { sound.play('shuffle'); this.flash('Shuffling a fresh 6-deck shoe…'); }
    this.anim.clear(); this.lastAt = Date.now();
    const side = this.sideAmount();
    const sides = (this.sidePP ? side : 0) + (this.side21 ? side : 0);
    if (this.bet + sides > this.profile.bankroll) { this.flash('Not enough chips for the bet plus side bets'); return; }
    this.pay(this.bet);
    this.g.deal(this.bet);
    this.settled = false;
    this.lastBet = this.bet;
    // side bets resolve immediately on the first two cards (+ dealer up-card)
    this.sideResults = [];
    if (sides) {
      const cards = this.g.hands[0].cards, up = this.g.dealer[0];
      let paid = 0;
      if (this.sidePP) { const m = perfectPairs(cards); this.sideResults.push({ name: 'Perfect Pairs', mult: m, win: m ? side * m : -side }); paid += m ? side * (m + 1) : 0; }
      if (this.side21) { const m = twentyOnePlus3([cards[0], cards[1], up]); this.sideResults.push({ name: '21+3', mult: m, win: m ? side * m : -side }); paid += m ? side * (m + 1) : 0; }
      this.profile.bankroll += paid - sides;
      this.profile.stats.bjNet = (this.profile.stats.bjNet || 0) + paid - sides;
      this.profile.save();
      if (paid > sides) setTimeout(() => sound.play(paid >= sides * 10 ? 'bigwin' : 'win'), 600);
      if (this.sideResults.some(r => r.mult >= 25)) this.profile.unlock('h_sidebet');
    }
    this.syncAnim();
  }

  settle() {
    const g = this.g, p = this.profile, s = p.stats;
    this.settled = true;
    const paid = g.totalPayout(), staked = g.totalBet();
    p.bankroll += paid; p.inPlay = 0;
    const net = paid - staked;
    s.bjHands = (s.bjHands || 0) + 1;
    p.event('bjHand');
    require('./casino/base').trackGame(p, 'bj');
    s.casinoRounds = (s.casinoRounds || 0) + 1;
    if (s.casinoRounds >= 500) p.unlock('casino_500');
    if (s.casinoRounds >= 5000) p.unlock('casino_5000');
    if (paid - staked >= 25000) p.unlock('casino_25k');
    if (paid - staked >= 250000) p.unlock('casino_250k');
    s.bjNet = (s.bjNet || 0) + net;
    s.netWon += net;
    p.casinoXp('blackjack', null, 0, 1);
    let won = 0, lost = 0;
    for (const h of g.hands) {
      if (['win', 'blackjack'].includes(h.result)) won++;
      if (['lose', 'bust', 'surrender'].includes(h.result)) lost++;
      if (h.result === 'blackjack') { s.bjNaturals = (s.bjNaturals || 0) + 1; p.unlock('bj_natural'); }
      if (h.result === 'win' && h.doubled) p.unlock('bj_double');
      if (h.cards.length >= 5 && handValue(h.cards).total === 21) p.unlock('bj_charlie');
    }
    if (g.hands.length > 1 && g.hands.every(h => h.result === 'win')) p.unlock('bj_split');
    if (g.insuranceWin > 0) p.unlock('h_insurance');
    const dv = handValue(g.dealer).total;
    this.dealerBusts = dv > 21 ? (this.dealerBusts || 0) + 1 : 0;
    if (this.dealerBusts >= 3) p.unlock('h_dealerbust3');
    if (net > 0) { p.event('bjWin'); p.event('casinoWin'); s.bjWins = (s.bjWins || 0) + 1; this.streak++; s.bjBiggestWin = Math.max(s.bjBiggestWin || 0, net); s.casinoBiggest = Math.max(s.casinoBiggest || 0, net); p.casinoXp('blackjack', null, 0, 1.5); }
    else if (net < 0) this.streak = 0;
    if (this.streak >= 7) p.unlock('bj_streak');
    if (net >= 10000) p.unlock('bj_whale');
    p.checkBankroll(); p.save();
    this.session.rounds++;
    const bj = g.hands.some(h => h.result === 'blackjack');
    if (bj) sound.play('bigwin');
    else if (net > 0) sound.play(net >= staked * 1.5 ? 'bigwin' : 'win');
    else if (net === 0) sound.play('check');
    else sound.play('lose', { gain: 0.6 });
    this.result = { net, at: Date.now(), won, lost };
    // count test: every 4th round, ask for the running count
    this.rounds++;
    if (this.countMode === 2 && this.rounds % 4 === 0 && this.g.dealt.length) {
      const rc = this.g.dealt.reduce((a, c) => a + hiLo(c), 0);
      const opts = [...new Set([rc, rc - 2, rc - 1, rc + 1, rc + 2, rc + 3, -rc])].filter(x => x !== rc).sort(() => Math.random() - 0.5).slice(0, 3);
      const choices = [rc, ...opts].sort((a, b) => a - b);
      this.countQ = { rc, choices, answer: choices.indexOf(rc), seen: this.g.dealt.length };
    }
    if (this.bet > p.bankroll) this.bet = BET_STEPS.slice().reverse().find(b => b <= p.bankroll) || 10;
  }

  countKey(K) {
    const q = this.countQ;
    if (q.picked != null) { if (K === 'enter' || K === 'space' || K === 'escape') this.countQ = null; return; }
    if (!/^[1-4]$/.test(K) || +K > q.choices.length) return;
    q.picked = +K - 1;
    const ok = q.picked === q.answer;
    sound.play(ok ? 'win' : 'error', { gain: 0.7 });
    if (this.academy) {
      const d = this.academy.rate('pro', 1100 + Math.min(400, q.seen * 8), ok, 0.5);
      this.academy.emit({ type: 'decision', verdict: ok ? 'good' : 'bad', why: 'Card count', delta: d, game: 'blackjack' });
      this.academy.save();
      q.delta = d;
    }
  }
  drawCountQ(cv, W, H) {
    const q = this.countQ, w = 52, h = 9, x = Math.round(W / 2 - w / 2), y = Math.round(H / 2 - h / 2) - 2;
    cv.fill(x, y, w, h, [16, 20, 36]);
    cv.center(y + 1, 'COUNT CHECK', T.gold, [16, 20, 36], true);
    cv.center(y + 2, `${q.seen} cards dealt since the shuffle. Running count?`, T.white, [16, 20, 36]);
    let bx = x + 4;
    q.choices.forEach((c, j) => {
      let bg = [40, 46, 80];
      if (q.picked != null) bg = j === q.answer ? [24, 70, 40] : j === q.picked ? [80, 24, 30] : [26, 30, 46];
      const t = ` ${j + 1}  ${signed(c)} `; cv.text(bx, y + 4, t, T.white, bg, true); bx += t.length + 3;
    });
    if (q.picked != null) {
      const ok = q.picked === q.answer;
      cv.center(y + 6, `${ok ? 'Correct!' : `It was ${signed(q.rc)}.`}${q.delta != null ? `  Skill ${this.academy.rating} (${signed(Math.round(q.delta))})` : ''}`, ok ? T.green : T.red, [16, 20, 36], true);
      cv.center(y + 7, 'Enter to continue', T.dim, [16, 20, 36]);
    } else cv.center(y + 7, '2-6 = +1 · 7-9 = 0 · 10-A = −1', T.dim, [16, 20, 36]);
  }
  flash(msg) { this.message = { msg, at: Date.now() }; }

  act(move) {
    const g = this.g, c = g.can(), h = g.hand();
    if (g.state !== 'player' || this.busy()) return;
    // the skill rating grades every move against basic strategy
    const before = { cards: h.cards.slice(), up: g.upCard(), can: { canDouble: c.double && this.profile.bankroll >= h.bet, canSplit: c.splitOk && this.profile.bankroll >= h.bet, canSurrender: c.surrender } };
    if (move === 'H' && c.hit) g.hit();
    else if (move === 'S') { g.stand(); sound.play('check', { gain: 0.6 }); }
    else if (move === 'D') {
      if (!c.double) return this.flash('You can only double on your first two cards');
      if (this.profile.bankroll < h.bet) return this.flash('Not enough chips to double');
      this.pay(h.bet); g.double(); sound.play('bet');
    } else if (move === 'P') {
      if (!c.splitOk) return this.flash('You can only split a pair');
      if (this.profile.bankroll < h.bet) return this.flash('Not enough chips to split');
      this.pay(h.bet); g.split(); sound.play('bet');
    } else if (move === 'R') {
      if (!c.surrender) return this.flash('Surrender is only allowed on your first two cards');
      g.surrender(); sound.play('fold');
    }
    if (this.academy && !(move === 'H' && !c.hit)) {
      const r = this.academy.noteBlackjack(move, before.cards, before.up, before.can);
      if (r) this.grade = { at: Date.now(), ok: r.ok, text: `${r.ok ? '✓' : '✗'} ${r.why}   Skill ${this.academy.rating} (${signed(Math.round(r.delta))})` };
    }
    this.nextDealerStep = Date.now() + 500 * this.speed;
    this.syncAnim();
  }

  key(k) {
    const K = k.length === 1 ? k.toLowerCase() : k;
    const g = this.g;
    if (this.menu) return this.menuKey(K);
    if (K === 'escape' || K === 'q') { this.menu = { sel: 0 }; sound.play('select'); return; }
    if (K === '?') { tutorial.open('blackjack'); return; }
    if (K === 'c' && g.state !== 'insurance') { this.coach = !this.coach; this.cfg.bjCoach = this.coach; return; }
    if (this.countQ) return this.countKey(K);
    if (K === 'k') { this.countMode = (this.countMode + 1) % 3; this.cfg.bjCount = this.countMode; this.flash(['Card counting off', 'Card counting: showing the Hi-Lo count', 'Count test: keep the Hi-Lo count yourself, I ask every 4 rounds'][this.countMode]); return; }
    if (g.state === 'betting' || g.state === 'done') {
      if (!this.settled || this.busy()) return;
      if (K === 'left' || K === 'down') this.stepBet(-1);
      else if (K === 'right' || K === 'up') this.stepBet(1);
      else if (K === 'enter' || K === 'space' || K === 'd') this.deal();
      else if (K === '1') { this.sidePP = !this.sidePP; sound.play('chip'); }
      else if (K === '2') { this.side21 = !this.side21; sound.play('chip'); }
      else if (K === 'm') { this.bet = BET_STEPS.slice().reverse().find(b => b <= this.maxBet()) || 10; sound.play('bet'); }
      return;
    }
    if (g.state === 'insurance') {
      if (this.busy()) return;
      if (K === 'y') {
        const cost = Math.floor(g.hands[0].bet / 2);
        if (this.profile.bankroll < cost) { this.flash('Not enough chips for insurance'); g.takeInsurance(false); }
        else { this.pay(cost); g.takeInsurance(true); sound.play('chip'); }
      } else if (K === 'n' || K === 'enter') g.takeInsurance(false);
      this.syncAnim();
      return;
    }
    const map = { h: 'H', space: 'H', s: 'S', enter: 'S', d: 'D', p: 'P', r: 'R', x: 'R' };
    if (map[K]) this.act(map[K]);
  }

  menuItems() {
    return [
      { label: 'Resume', action: () => { this.menu = null; } },
      { label: () => `Strategy coach: ${this.coach ? 'On' : 'Off'}`, action: () => { this.coach = !this.coach; this.cfg.bjCoach = this.coach; } },
      { label: () => `Sound: ${this.cfg.sound ? this.cfg.volume + '%' : 'Off'}`, action: () => { this.cfg.sound = !this.cfg.sound; sound.init(this.cfg); } },
      { label: 'How to play', action: () => { this.menu = null; tutorial.open('blackjack'); } },
      { label: 'Leave table', action: () => this.leave(), danger: true },
    ];
  }
  menuKey(K) {
    const items = this.menuItems();
    if (K === 'up') this.menu.sel = (this.menu.sel + items.length - 1) % items.length;
    else if (K === 'down') this.menu.sel = (this.menu.sel + 1) % items.length;
    else if (K === 'enter' || K === 'space') items[this.menu.sel].action();
    else if (K === 'escape' || K === 'q') this.menu = null;
  }
  leave() {
    const g = this.g;
    // Your hands are finished once the dealer is playing: finish the dealer's hand and pay out
    if (g.state === 'dealer') while (g.dealerStep());
    // Leaving mid-hand forfeits the hand (chips already on the table stay there)
    if (g.state !== 'betting' && g.state !== 'done') { this.profile.inPlay = 0; }
    if (!this.settled && g.state === 'done') this.settle();
    this.profile.inPlay = 0;
    this.profile.stats.sessions++;
    this.profile.save();
    clearInterval(this.tick);
    this.onExit(this.profile.bankroll - this.session.start, this.session.rounds);
  }

  // ───────────────────────────── drawing ─────────────────────────────
  draw(cv) {
    const W = cv.w, H = cv.h, now = Date.now();
    const big = W >= 90 && H >= 30;
    const size = big ? 'xl' : 'lg';
    const [cw, ch] = SIZES[size];
    const fan = big ? 5 : 4;
    const panelH = 6, tH = H - panelH;
    const cx = W / 2;
    // felt + rail (half-moon table, dealer at the top)
    for (let y = 0; y < tH; y++) for (let x = 0; x < W; x++) {
      const dx = (x + 0.5 - cx) / (W / 2 - 1), dy = (y + 0.5) / (tH - 0.5);
      const d = Math.sqrt(dx * dx + dy * dy);
      let c;
      if (d <= 0.97) {
        c = mix(T.feltCenter, T.feltEdge, Math.pow(Math.sqrt(dx * dx * 0.7 + Math.pow(dy - 0.45, 2)), 1.6));
        const n = (hash(x, y) - 0.5) * 4;
        c = c.map(v => clamp(v + n, 0, 255));
      } else if (d <= 1.04) {
        const r = (d - 0.97) / 0.07;
        c = shade(mix(T.railLight, T.railDark, Math.abs(r - 0.4) * 1.6), 0.95);
      } else c = mix([6, 7, 14], [16, 18, 32], 1 - (y / tH));
      cv.set(x, y, ' ', null, c);
    }
    // printed table text
    const ty = big ? Math.round(tH * 0.42) : 1 + ch;
    const ink = mix(T.feltCenter, T.gold, 0.55);
    const ink2 = mix(T.feltCenter, [255, 255, 255], 0.35);
    cv.center(ty, big ? 'B L A C K J A C K   P A Y S   3   T O   2' : 'BLACKJACK PAYS 3 TO 2', ink, null, true);
    cv.center(ty + 1, 'Dealer must stand on all 17s · Insurance pays 2 to 1', ink2);
    // shoe (top right) and discard tray (top left)
    const shoeX = W - 13;
    cv.fill(shoeX, 0, 11, 3, [24, 24, 30]);
    for (let i = 0; i < 9; i++) cv.set(shoeX + 1 + i, 1, i % 2 ? '▚' : '▞', T.back.b, T.back.a);
    cv.text(shoeX + 1, 2, `shoe ${Math.round((1 - this.g.penetration()) * 100)}%`.padEnd(9), T.gray, [24, 24, 30]);
    // dealer
    const g = this.g;
    const dealerY = 1;
    const dW = cw + Math.max(0, g.dealer.length - 1) * fan;
    const dX = Math.round(cx - dW / 2);
    if (!g.dealer.length) { drawSlot(cv, Math.round(cx - cw / 2), dealerY, size); }
    g.dealer.forEach((c, i) => this.drawAnimated(cv, `d${i}`, dX + i * fan, dealerY, c, size, i === 1 && g.holeHidden, shoeX, now));
    const dealerVisibleDone = g.dealer.length && !this.pending('d');
    if (g.dealer.length && dealerVisibleDone) {
      const v = g.holeHidden ? handValue([g.dealer[0]]) : handValue(g.dealer);
      const label = g.holeHidden ? `${v.total}` : v.total > 21 ? `BUST ${v.total}` : isBlackjack(g.dealer) ? 'BLACKJACK' : `${v.soft && v.total < 21 ? 'soft ' : ''}${v.total}`;
      this.badge(cv, dX + dW + 2, dealerY + 1, label, v.total > 21 ? T.red : T.white);
    }
    cv.text(dX - 8 < 1 ? 1 : dX - 8, dealerY + 1, 'DEALER', ink2, null, true);
    // player hands
    const handsY = tH - ch - (big ? 7 : 4);
    const n = Math.max(1, g.hands.length);
    const slot = Math.max(cw + fan * 3 + 6, 18);
    const totalW = n * slot;
    g.hands.forEach((h, hi) => {
      const hx = Math.round(cx - totalW / 2 + hi * slot + (slot - (cw + (h.cards.length - 1) * fan)) / 2);
      const active = g.state === 'player' && hi === g.active;
      if (active) cv.tint(hx - 1, handsY - 1, cw + (h.cards.length - 1) * fan + 2, ch + 2, T.gold, 0.25 + 0.12 * Math.sin(now / 170));
      h.cards.forEach((c, ci) => this.drawAnimated(cv, `h${hi}:${ci}:${c.r}${c.s}`, hx + ci * fan, handsY, c, size, false, shoeX, now, g.state === 'done' && ['lose', 'bust', 'surrender'].includes(h.result)));
      // value badge
      if (!this.pending(`h${hi}:`)) {
        const v = handValue(h.cards);
        const lbl = isBlackjack(h.cards) && !h.fromSplit ? 'BLACKJACK' : v.total > 21 ? `BUST ${v.total}` : `${v.soft && v.total < 21 ? 'soft ' : ''}${v.total}`;
        this.badge(cv, hx, handsY - 1, lbl, v.total > 21 ? T.red : v.total === 21 ? T.gold : T.white);
      }
      // bet stack + amount
      const by = handsY + ch + (big ? 3 : 1);
      chipStack(cv, hx + 2, by, h.bet, big ? 3 : 1);
      cv.text(hx + 6, by, '$' + fmt(h.bet) + (h.doubled ? ' ×2' : ''), T.gold, null, true);
      // result
      if (g.state === 'done' && this.settled && h.result) {
        const R = { win: ['WIN +' + fmt(h.payout - h.bet), T.green], blackjack: ['PAYS 3:2  +' + fmt(h.payout - h.bet), T.gold], push: ['PUSH', T.cyan], lose: ['LOSE', T.red], bust: ['BUST', T.red], surrender: ['SURRENDER', T.gray] }[h.result];
        const flash = h.result === 'blackjack' || h.result === 'win' ? 0.2 * Math.sin(now / 120) : 0;
        const lblX = hx + Math.min(12, String(handValue(h.cards).total).length + 9);
        cv.text(lblX, handsY - 1, ` ${R[0]} `, [10, 10, 10], mix(R[1], [255, 255, 255], flash), true);
      }
    });
    if (!g.hands.length || g.state === 'betting') {
      // empty betting circle with pending bet
      const bx = Math.round(cx);
      const by = handsY + Math.floor(ch / 2);
      const ring = mix(T.feltCenter, [255, 255, 255], 0.3);
      cv.text(bx - 6, by - 2, '╭──────────╮', ring); cv.text(bx - 6, by + 2, '╰──────────╯', ring);
      for (let j = -1; j <= 1; j++) { cv.set(bx - 6, by + j, '│', ring); cv.set(bx + 5, by + j, '│', ring); }
      chipStack(cv, bx, by + 1, this.bet, 3);
      cv.center(by + 3, `$${fmt(this.bet)}`, T.gold, null, true, bx);
    }
    // insurance prompt
    if (g.state === 'insurance' && !this.busy()) {
      const w = 40, x = Math.round(cx - w / 2), y = ty - 3;
      cv.box(x, y, w, 5, T.gold, [20, 24, 36]);
      cv.center(y + 1, 'Dealer shows an Ace. Insurance?', T.white, [20, 24, 36], true, cx);
      cv.center(y + 2, `costs $${fmt(Math.floor(g.hands[0].bet / 2))} · pays 2 to 1`, T.gray, [20, 24, 36], false, cx);
      let bx = x + 9;
      bx += button(cv, bx, y + 3, 'Y', 'Yes', T.green, true, [20, 24, 36]);
      button(cv, bx, y + 3, 'N', 'No thanks', T.gray, true, [20, 24, 36]);
    }
    this.drawPanel(cv, tH, panelH, W);
    if (this.grade && now - this.grade.at < 3200) cv.center(tH - 2, ` ${this.grade.text} `, this.grade.ok ? [200, 255, 210] : [255, 215, 215], this.grade.ok ? [20, 70, 40] : [90, 26, 34], true);
    if (this.message && now - this.message.at < 2600) cv.center(tH - 1, ` ${this.message.msg} `, T.white, [120, 30, 40], true);
    if (this.menu) this.drawMenu(cv);
  }

  pending(prefix) {
    const now = Date.now();
    for (const [k, a] of this.anim) if (k.startsWith(prefix) && (now < a.at || (a.flipAt && now < a.flipAt + 200))) return true;
    return false;
  }

  drawAnimated(cv, key, x, y, card, size, hidden, shoeX, now, dim) {
    const a = this.anim.get(key);
    if (!a) return;
    const flight = T.animations ? 170 * this.speed : 0;
    if (now < a.at - flight) return;
    if (now < a.at) {
      const t = 1 - (a.at - now) / Math.max(1, flight);
      const fx = shoeX + (x - shoeX) * t, fy = 1 + (y - 1) * t;
      drawCard(cv, Math.round(fx), Math.round(fy), null, size);
      return;
    }
    if (hidden || a.mode === 'hidden') { drawCard(cv, x, y, null, size); return; }
    const ft = a.flipAt ? now - a.flipAt : 999;
    if (T.animations && ft < 0) { drawCard(cv, x, y, null, size); return; }
    if (T.animations && ft < 200) {
      const frame = ft < 70 ? 'half' : ft < 120 ? 'edge' : 'half';
      drawCard(cv, x, y, ft < 70 ? null : card, size, { frame });
      return;
    }
    drawCard(cv, x, y, card, size, { dim });
  }

  badge(cv, x, y, label, color) {
    cv.text(x, y, ` ${label} `, [10, 10, 14], color, true);
  }

  drawPanel(cv, y0, ph, W) {
    for (let j = 0; j < ph; j++) for (let x = 0; x < W; x++) cv.set(x, y0 + j, ' ', null, mix([20, 24, 42], [10, 12, 22], j / ph));
    for (let x = 0; x < W; x++) cv.set(x, y0, '▁', [60, 66, 100], null);
    const p = this.profile, g = this.g;
    cv.text(2, y0 + 1, 'BLACKJACK', T.gold, null, true);
    cv.text(13, y0 + 1, `Bankroll $${fmt(p.bankroll)}`, T.white, null, true);
    const sess = p.bankroll + p.inPlay - this.session.start;
    cv.text(2, y0 + 2, `Session ${sess >= 0 ? '+' : ''}${fmt(sess)}`, sess >= 0 ? T.green : T.red, null, true);
    if (this.streak >= 2) cv.text(20, y0 + 2, `▲ ${this.streak} win streak`, T.orange, null, true);
    if (this.result && g.state === 'done' && this.settled) {
      const r = this.result;
      cv.text(2, y0 + 3, r.net > 0 ? `You won $${fmt(r.net)}!` : r.net < 0 ? `You lost $${fmt(-r.net)}` : 'Push: bet returned', r.net > 0 ? T.gold : r.net < 0 ? T.red : T.cyan, null, true);
    }
    // coach
    if (this.coach && g.state === 'player' && !this.busy()) {
      const c = g.can(), h = g.hand();
      const m = basicStrategy(h.cards, g.upCard(), { canDouble: c.double && p.bankroll >= h.bet, canSplit: c.splitOk && p.bankroll >= h.bet, canSurrender: c.surrender });
      cv.text(2, y0 + 4, `Coach says: ${MOVE[m]}`, T.cyan, null, true);
    }
    const ax = Math.max(34, W - 44);
    const st = g.state;
    if (st === 'betting' || (st === 'done' && this.settled)) {
      cv.text(ax, y0 + 1, 'PLACE YOUR BET', T.gold, null, true);
      cv.text(ax + 16, y0 + 1, `$${fmt(this.bet)}`, T.white, null, true);
      let x = ax;
      x += button(cv, x, y0 + 3, '←→', 'Bet size', T.orange);
      x += button(cv, x, y0 + 3, 'M', 'Max', T.orange);
      let sx2 = ax + 0;
      const side = this.sideAmount();
      sx2 += button(cv, sx2, y0 + 2, '1', `Pairs $${fmt(side)}${this.sidePP ? ' ✓' : ''}`, this.sidePP ? T.purple : T.dim);
      button(cv, sx2, y0 + 2, '2', `21+3${this.side21 ? ' ✓' : ''}`, this.side21 ? T.purple : T.dim);
      button(cv, ax, y0 + 4 + 0, 'Space', st === 'done' ? 'Deal again' : 'Deal', T.green);
    } else if (st === 'player' && !this.busy()) {
      const c = g.can(), h = g.hand();
      cv.text(ax, y0 + 1, g.hands.length > 1 ? `HAND ${g.active + 1} OF ${g.hands.length}` : 'YOUR MOVE', T.gold, null, true);
      let x = ax;
      x += button(cv, x, y0 + 2, 'H', 'Hit', T.green, c.hit);
      x += button(cv, x, y0 + 2, 'S', 'Stand', T.cyan, true);
      x = ax;
      x += button(cv, x, y0 + 3, 'D', 'Double', T.orange, c.double && p.bankroll >= h.bet);
      x += button(cv, x, y0 + 3, 'P', 'Split', T.purple, c.splitOk && p.bankroll >= h.bet);
      button(cv, ax, y0 + 4, 'R', 'Surrender', T.gray, c.surrender);
    } else if (st === 'dealer' || this.busy()) {
      const sp = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'[Math.floor(Date.now() / 90) % 10];
      cv.text(ax, y0 + 2, `${sp} ${st === 'dealer' ? 'Dealer plays…' : 'Dealing…'}`, T.gray, null, true);
    }
    // card-count trainer
    if (this.countMode === 2) cv.text(2, y0 + 4, 'Count test: keep the Hi-Lo count in your head', T.gray, null, true);
    if (this.countMode === 1) {
      const visible = g.dealt.filter((c, i) => !(g.holeHidden && g.dealer[1] === c));
      const rc = visible.reduce((a, c) => a + hiLo(c), 0);
      const decks = Math.max(0.5, g.shoe.length / 52);
      const tc = rc / decks;
      cv.text(2, y0 + 4, `Count ${signed(rc)} · true ${tc >= 0 ? '+' : '−'}${Math.abs(tc).toFixed(1)} · ${tc >= 2 ? 'bet bigger!' : tc <= -1 ? 'bet small' : 'neutral'}`, tc >= 2 ? T.green : tc <= -1 ? T.orange : T.gray, null, true);
    }
    // side bet results
    if (this.sideResults && this.sideResults.length && g.state !== 'betting') {
      let sx = 34;
      for (const r of this.sideResults) { const t = `${r.name} ${r.win > 0 ? '+' + fmt(r.win) : '✗'}`; cv.text(sx, y0 + 2, t, r.win > 0 ? T.gold : T.dim, null, r.win > 0); sx += t.length + 2; if (sx > ax - 4) break; }
    }
    const help = 'Esc menu · C coach · K counting';
    cv.text(W - help.length - 1, y0 + ph - 1, help, T.dim);
    if (this.countQ) this.drawCountQ(cv, W, y0);
  }

  drawMenu(cv) {
    for (let j = 0; j < cv.h; j++) for (let i = 0; i < cv.w; i++) cv.set(i, j, null, null, shade(cv.getBg(i, j), 0.55));
    const items = this.menuItems();
    const w = 36, h = items.length + 4;
    const x = Math.round(cv.w / 2 - w / 2), y = Math.round(cv.h / 2 - h / 2);
    const bg = [16, 18, 32];
    cv.box(x, y, w, h, T.gold, bg);
    cv.center(y, ' BLACKJACK ', T.gold, bg, true, x + w / 2);
    items.forEach((it, i) => {
      const on = i === this.menu.sel, b = on ? [40, 46, 84] : bg;
      cv.fill(x + 2, y + 2 + i, w - 4, 1, b);
      if (on) cv.text(x + 2, y + 2 + i, '▶', T.gold, b, true);
      const label = typeof it.label === 'function' ? it.label() : it.label;
      cv.text(x + 4, y + 2 + i, label, it.danger ? T.red : on ? T.white : T.gray, b, on);
      addHot(x + 2, y + 2 + i, w - 4, null, () => { this.menu.sel = i; it.action(); });
    });
  }
}

module.exports = { BlackjackScreen };
