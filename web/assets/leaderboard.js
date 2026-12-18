// /leaderboard/* — the worldwide boards with everyone's player cards.
(function () {
  const el = document.getElementById('lb'); if (!el) return;
  const cat = el.dataset.cat;
  const val = { bankroll: r => MPCard.short(r.bankroll), net: r => (r.net > 0 ? '+' : '') + MPCard.short(r.net), level: r => (r.prestige ? '✦' + r.prestige + ' ' : '') + 'Lv ' + MPCard.fmt(r.level) + (r.rank ? ` <small>◆ ${MPCard.esc(r.rank)}</small>` : ''), biggestPot: r => MPCard.short(r.biggestPot), sngWins: r => MPCard.fmt(r.sngWins) + (r.sngWins === 1 ? ' win' : ' wins'), casinoBig: r => MPCard.short(r.casinoBig != null ? r.casinoBig : r.slotBiggest), rating: r => { const t = [[2500, 'Legend'], [2200, 'Grandmaster'], [2000, 'Master'], [1800, 'Pro'], [1500, 'Shark'], [1200, 'Grinder'], [900, 'Regular'], [600, 'Rookie'], [0, 'Fish']].find(x => r.rating >= x[0]); return `${r.rating}${r.prov ? '?' : ''} <small>${r.prov ? 'provisional' : t[1]}${r.streak ? ' · ✦' + r.streak : ''}</small>`; } };
  // the search box filters the rows as you type (and ?q= in the address works too)
  const q = document.getElementById('lbq');
  function find() {
    if (!q) return;
    const v = q.value.trim().toLowerCase(); let shown = 0;
    el.querySelectorAll('[data-find]').forEach(row => { const hit = !v || row.dataset.find.includes(v); row.hidden = !hit; if (hit) shown++; });
    let none = el.querySelector('.lbnone');
    if (!shown && v) { if (!none) { none = document.createElement('div'); none.className = 'skeleton lbnone'; el.prepend(none); } none.textContent = 'No match for "' + q.value.trim() + '" in the top 100.'; }
    else if (none) none.remove();
  }
  if (q) { q.value = new URLSearchParams(location.search).get('q') || ''; q.addEventListener('input', find); }
  Promise.all([MPCard.catalog(), api('/api/leaderboard')]).then(([C, d]) => {
    const rows = d[cat] || [];
    const e = MPCard.esc;
    if (!rows.length) { el.innerHTML = cat === 'crews' ? '<div class="skeleton">No crews yet. Start the first one in the game: Profile → Crew.</div>' : '<div class="skeleton">No one here yet. Be the first!</div>'; return; }
    if (cat === 'crews') {
      el.innerHTML = rows.map((g, i) => `<div class="lbrow crew" data-find="${e(g.tag.toLowerCase())}">
        <span class="lbrank">${i + 1}</span><span class="crewtag" style="color:${e(g.tagColor || '#f2c14e')}">${e(g.tag)}</span>
        <span class="lbname">${MPCard.fmt(g.members)} member${g.members === 1 ? '' : 's'} <span class="crewkind">${g.private ? 'Private' : 'Public'}</span><small>top player ${e(g.captain)} · avg Lv ${g.avgLevel}${g.sngWins ? ' · ' + MPCard.fmt(g.sngWins) + ' tourney wins' : ''}</small></span>
        <span class="lbval">${MPCard.short(g.bankroll)}</span></div>`).join('') + `<p class="dim small" style="margin-top:14px">${rows.length} crew${rows.length === 1 ? '' : 's'} · join a public crew or start your own (public or private) in the game: Profile → Crew</p>`;
      return find();
    }
    el.innerHTML = rows.map((r, i) => {
      const c = r.card || {};
      return `<a class="lbrow${r.you ? ' you' : ''}" href="/player/${r.pid}" data-find="${e(((c.tag || '') + ' ' + r.name).toLowerCase())}">
        <span class="lbrank">${i + 1}</span>${MPCard.swatch(r, C)}
        <span class="lbname">${c.tag ? `<span class="ptagchip" style="color:${e(c.tagColor)}">${e(c.tag)}</span>` : ''}${e(r.name)}${c.vip ? '<span class="vipstar" title="Supporter">★</span>' : ''}${c.owner ? '<span class="housebadge" title="The House: owner and developer of Mini Poker">♛ THE HOUSE</span>' : ''}${r.you ? '<small>you</small>' : ''}<small>${r.prestige ? '✦' + r.prestige + ' ' : ''}Lv ${r.level}${r.rank ? ' · ◆ ' + e(r.rank) : ''}${r.src === 'ssh' ? ' · ssh' : ''}</small>${c.motto ? `<span class="motto">${e(c.motto)}</span>` : ''}</span>
        <span class="lbval${cat === 'net' && r.net < 0 ? ' neg' : ''}">${val[cat](r)}</span></a>`;
    }).join('') + `<p class="dim small" style="margin-top:14px">${MPCard.fmt(d.players)} players ranked · updates live as people play</p>`;
    find();
  }).catch(() => { el.innerHTML = '<div class="skeleton">Couldn\'t load the leaderboard. Try refreshing.</div>'; });
})();
