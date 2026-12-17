// /leaderboard/* — the worldwide boards with everyone's player cards.
(function () {
  const el = document.getElementById('lb'); if (!el) return;
  const cat = el.dataset.cat;
  const val = { bankroll: r => MPCard.short(r.bankroll), net: r => (r.net > 0 ? '+' : '') + MPCard.short(r.net), level: r => (r.prestige ? '✦' + r.prestige + ' ' : '') + 'Lv ' + r.level, biggestPot: r => MPCard.short(r.biggestPot), sngWins: r => MPCard.fmt(r.sngWins) + (r.sngWins === 1 ? ' win' : ' wins'), casinoBig: r => MPCard.short(r.casinoBig != null ? r.casinoBig : r.slotBiggest), rating: r => { const t = [[2500, 'Legend'], [2200, 'Grandmaster'], [2000, 'Master'], [1800, 'Pro'], [1500, 'Shark'], [1200, 'Grinder'], [900, 'Regular'], [600, 'Rookie'], [0, 'Fish']].find(x => r.rating >= x[0]); return `${r.rating}${r.prov ? '?' : ''} <small>${r.prov ? 'provisional' : t[1]}${r.streak ? ' · ✦' + r.streak : ''}</small>`; } };
  Promise.all([MPCard.catalog(), api('/api/leaderboard')]).then(([C, d]) => {
    const rows = d[cat] || [];
    if (!rows.length) { el.innerHTML = '<div class="skeleton">No one here yet. Be the first!</div>'; return; }
    const e = MPCard.esc;
    el.innerHTML = rows.map((r, i) => {
      const c = r.card || {};
      return `<a class="lbrow${r.you ? ' you' : ''}" href="/player/${r.pid}">
        <span class="lbrank">${i + 1}</span>${MPCard.swatch(r, C)}
        <span class="lbname">${c.tag ? `<span class="ptagchip" style="color:${e(c.tagColor)}">${e(c.tag)}</span>` : ''}${e(r.name)}${c.vip ? '<span class="vipstar" title="Supporter">★</span>' : ''}${c.owner ? '<span class="housebadge" title="The House: owner and developer of Mini Poker">♛ THE HOUSE</span>' : ''}${r.you ? '<small>you</small>' : ''}<small>Lv ${r.level}${r.src === 'ssh' ? ' · ssh' : ''}</small>${c.motto ? `<span class="motto">${e(c.motto)}</span>` : ''}</span>
        <span class="lbval${cat === 'net' && r.net < 0 ? ' neg' : ''}">${val[cat](r)}</span></a>`;
    }).join('') + `<p class="dim small" style="margin-top:14px">${MPCard.fmt(d.players)} players ranked · updates live as people play</p>`;
  }).catch(() => { el.innerHTML = '<div class="skeleton">Couldn\'t load the leaderboard. Try refreshing.</div>'; });
})();
