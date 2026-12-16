// /player/:pid — one player's card and ranks.
(function () {
  const el = document.getElementById('pp'); if (!el) return;
  Promise.all([MPCard.catalog(), api('/api/player/' + el.dataset.pid)]).then(([C, p]) => {
    if (p.error) { el.innerHTML = `<div class="skeleton">${MPCard.esc(p.error)}. <a href="/leaderboard">Back to the leaderboard</a></div>`; return; }
    document.title = p.name + ' · Mini Poker';
    const R = p.ranks || {}, lab = { richest: 'Richest', net: 'Net won', level: 'Level', pots: 'Biggest pot', tourneys: 'Tourney wins', casino: 'Casino win', skill: 'Skill rating' };
    const c = p.card || {};
    el.innerHTML = `<div>${MPCard.render(p, C)}</div>
      <div><span class="kicker">${c.owner ? '<span class="housebadge">♛ THE HOUSE</span> Owner & developer · ' : ''}${c.vip ? '★ Supporter · ' : ''}Level ${p.level}${p.src === 'ssh' ? ' · plays over SSH' : ''}</span>
      <h1>${c.tag ? `<span class="ptagchip" style="color:${MPCard.esc(c.tagColor)};font-size:.4em;vertical-align:.5em">${MPCard.esc(c.tag)}</span>` : ''}${MPCard.esc(p.name)}</h1>
      ${c.motto ? `<p class="lede"><em style="font-family:var(--serif)">“${MPCard.esc(c.motto)}”</em></p>` : ''}
      <p class="dim">${MPCard.fmt(p.hands)} hands played · bankroll $${MPCard.fmt(p.bankroll)}</p>
      <div class="ranks">${Object.keys(lab).map(k => R[k] ? `<a href="/leaderboard/${k}"><b>#${R[k]}</b><span>${lab[k]}</span></a>` : `<div><b class="dim">—</b><span>${lab[k]}</span></div>`).join('')}</div>
      <div class="row"><a class="btn ghost" href="/leaderboard">← Leaderboard</a><a class="btn ghost" href="/studio">Design your own card</a></div></div>`;
  }).catch(() => { el.innerHTML = '<div class="skeleton">Couldn\'t load this player.</div>'; });
})();
