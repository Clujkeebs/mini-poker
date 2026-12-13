// Shared bits for every page: install tabs, copy, toasts, scroll reveals, the home podium.
(function () {
  const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
  window.toast = (msg, ms = 2600) => { const t = $('#toast'); if (!t) return; t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms); };
  window.api = (url, body) => fetch(url, body === undefined ? { credentials: 'same-origin' } : { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok && !('ok' in j)) j.ok = false; return j; });

  // install tabs
  const tabs = $$('.itabs button'), cmd = $('#cmd'), then = $('#then'), thencmd = $('#thencmd');
  const guess = /Win/.test(navigator.platform || navigator.userAgent) ? 1 : 0;
  function pick(i) {
    tabs.forEach((b, k) => b.setAttribute('aria-selected', k === i ? 'true' : 'false'));
    const b = tabs[i]; if (!b) return;
    cmd.textContent = b.dataset.cmd; then.textContent = b.dataset.then; thencmd.style.display = b.dataset.nothen ? 'none' : '';
  }
  tabs.forEach((b, i) => b.addEventListener('click', () => pick(i)));
  if (tabs.length) pick(guess);
  const copy = $('#copy');
  if (copy) copy.addEventListener('click', () => { navigator.clipboard.writeText(cmd.textContent).then(() => { copy.textContent = 'Copied ✓'; toast('Copied. Paste it into your terminal'); setTimeout(() => (copy.textContent = 'Copy'), 1800); }); });

  // reveal on scroll
  const io = 'IntersectionObserver' in window && new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
  $$('.tile, .sechead, .split > *, .pack, .redeem, .faq details').forEach((el, i) => { if (!io) return; el.classList.add('rv'); el.style.transitionDelay = (i % 4) * 60 + 'ms'; io.observe(el); });

  // soon-buttons (store not configured yet)
  $$('[data-soon]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); toast('The Supporter Pack opens on itch.io very soon!'); }));

  // home: top-3 podium with real player cards, live stats
  if (window.MP_HOME) {
    Promise.all([MPCard.catalog(), api('/api/leaderboard')]).then(([cat, d]) => {
      const el = $('#podium'); if (!el || !d.bankroll) return;
      const top = d.bankroll.slice(0, 3);
      const order = [top[1], top[0], top[2]].filter(Boolean);
      el.innerHTML = order.map(p => `<div><a href="/player/${p.pid}">${MPCard.render(p, cat)}</a></div>`).join('');
    }).catch(() => {});
    setInterval(() => api('/api/stats').then(s => { $$('[data-stat=players]').forEach(e => (e.textContent = MPCard.fmt(s.players))); $$('[data-stat=rooms]').forEach(e => (e.textContent = MPCard.fmt(s.rooms))); }).catch(() => {}), 30000);
  }
})();
// cookie notice: one essential login cookie, no tracking. Remember the dismissal.
(function () {
  const bar = document.getElementById('cookiebar'); if (!bar) return;
  let seen = false; try { seen = localStorage.getItem('mp_cookie_ok') === '1'; } catch {}
  if (seen) return;
  bar.hidden = false;
  document.getElementById('cookieok').addEventListener('click', () => { try { localStorage.setItem('mp_cookie_ok', '1'); } catch {} bar.hidden = true; });
})();
