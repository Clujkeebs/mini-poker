// Player cards — drawn from the same felt + card-back colors the game uses.
(function () {
  const rgb = c => `rgb(${c[0]},${c[1]},${c[2]})`;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => Number(n || 0).toLocaleString('en-US');
  const short = n => { n = Number(n || 0); const a = Math.abs(n), s = n < 0 ? '-' : ''; return s + '$' + (a >= 1e9 ? (a / 1e9).toFixed(a >= 1e10 ? 0 : 1) + 'B' : a >= 1e6 ? (a / 1e6).toFixed(a >= 1e7 ? 0 : 1) + 'M' : a >= 1e4 ? Math.round(a / 1e3) + 'K' : fmt(a)); };
  let CAT = null;
  const catalog = () => CAT || (CAT = fetch('/api/catalog').then(r => r.json()));

  // the card back as CSS, after the game's back patterns (lattice, checker, diamond, gradient)
  function backCss(b) {
    if (!b) return 'background:#a0182e';
    const A = rgb(b.a), B = rgb(b.b), L = `rgba(${b.line[0]},${b.line[1]},${b.line[2]},.55)`;
    switch (b.pattern) {
      case 'checker': return `background:repeating-conic-gradient(${A} 0 25%, ${B} 0 50%) 0 0/14px 14px`;
      case 'diamond': return `background:linear-gradient(135deg, ${L} 1px, transparent 1px) 0 0/12px 12px, linear-gradient(45deg, ${L} 1px, transparent 1px) 0 0/12px 12px, linear-gradient(160deg, ${A}, ${B})`;
      case 'gradient': return `background:linear-gradient(150deg, ${A}, ${B})`;
      default: return `background:repeating-linear-gradient(45deg, ${L} 0 1px, transparent 1px 8px), repeating-linear-gradient(-45deg, ${L} 0 1px, transparent 1px 8px), ${A}`;
    }
  }
  function vars(card, cat) {
    const f = (cat.felts[card.felt] || cat.felts.emerald);
    return `--felt-c:${rgb(f.center)};--felt-e:${rgb(f.edge)};--rail-a:${rgb(f.rail[0])};--rail-b:${rgb(f.rail[1])};--accent:${card.accent};--tag:${card.tagColor}`;
  }
  // full card. p: {name, level, bankroll, net, biggestPot, sngWins, card}
  function render(p, cat) {
    const c = Object.assign({}, cat.defaults, p.card || {});
    const back = cat.backs[c.back] || cat.backs.crimson;
    const emb = rgb(back.emblem);
    return `<div class="pcard f-${esc(c.frame)}" style="${vars(c, cat)}"><div class="pin">
      <div class="ptop">${c.tag ? `<span class="ptag">${esc(c.tag)}</span>` : '<span></span>'}<span class="plv">LV ${esc(p.level || 1)}</span></div>
      ${p.card && p.card.vip || p.vip ? '<span class="pvip">★ SUPPORTER</span>' : ''}
      <div class="pfig"><div class="pemb b2" style="${backCss(back)}"></div><div class="pemb" style="${backCss(back)}"><span style="color:${emb}">${esc(c.emblem)}</span></div></div>
      <div class="pname">${esc(p.name || 'Player')}</div>
      <div class="pmotto">${esc(c.motto || '')}</div>
      <div class="pstats">
        <div><b>${short(p.bankroll)}</b><span>Bankroll</span></div>
        <div><b>${short(p.net)}</b><span>Net won</span></div>
        <div><b>${short(p.biggestPot)}</b><span>Top pot</span></div>
        <div><b>${fmt(p.sngWins)}</b><span>Tourney wins</span></div>
      </div>
    </div></div>`;
  }
  // small swatch used on leaderboard rows
  function swatch(p, cat) {
    const c = Object.assign({}, cat.defaults, p.card || {});
    const f = cat.felts[c.felt] || cat.felts.emerald, back = cat.backs[c.back] || cat.backs.crimson;
    return `<span class="lbsw" style="background:radial-gradient(circle at 50% 35%, ${rgb(f.center)}, ${rgb(f.edge)});"><span style="color:${rgb(back.emblem)};text-shadow:0 1px 4px rgba(0,0,0,.6)">${esc(c.emblem)}</span></span>`;
  }
  window.MPCard = { render, swatch, backCss, catalog, esc, fmt, short, rgb };
})();
