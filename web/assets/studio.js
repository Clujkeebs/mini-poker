// /studio — log in with a code from the game, then design your player card.
(function () {
  const root = document.getElementById('studio'); if (!root) return;
  const e = s => MPCard.esc(s);

  // shared login box (also used by the store page)
  window.MPLogin = function (el, done, why) {
    el.innerHTML = `<div class="loginbox"><span class="kicker">Log in</span><h2>Link your game</h2>
      <p class="dim">${why || 'Your card is tied to your save in the game. No passwords, no email.'}</p>
      <ol class="steps"><li>Open Mini Poker and go to <b>Profile → Card Studio</b>.</li><li>It shows a 6-letter code. Type it here.</li></ol>
      <form class="codein"><input maxlength="6" autocomplete="off" spellcheck="false" placeholder="K7QX2M" aria-label="Login code"><button class="btn big">Log in</button></form>
      <div class="err"></div>
      <p class="dim small">Don't have the game yet? <a href="/#install">Install it</a>. It takes 20 seconds.</p></div>`;
    const f = el.querySelector('form'), inp = f.querySelector('input'), err = el.querySelector('.err');
    inp.focus();
    inp.addEventListener('input', () => { inp.value = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
    f.addEventListener('submit', ev => {
      ev.preventDefault(); err.textContent = '';
      api('/api/login', { code: inp.value }).then(r => { if (r.ok) { toast('Logged in ✓'); done(); } else err.textContent = r.error || 'Login failed'; });
    });
  };

  function boot() {
    Promise.all([MPCard.catalog(), api('/api/me')]).then(([C, me]) => {
      if (!me.loggedIn) return MPLogin(root, boot);
      editor(C, me);
    });
  }

  function editor(C, me) {
    const own = new Set(me.owned), vip = me.vip;
    let card = Object.assign({}, C.defaults, me.card);
    const unlockFor = (kind, key) => C.unlocks.find(u => u.kind === kind && u.key === key) || {};
    const why = (kind, key) => { const u = unlockFor(kind, key); return u.supporter ? 'Supporter Pack' : u.ach ? 'Unlocked by an achievement' : u.level ? `Reach level ${u.level}` : ''; };
    const rgb = MPCard.rgb;
    root.innerHTML = `<div class="studio">
      <div class="stage"><div id="preview"></div>
        <div class="savebar"><button class="btn big" id="save">Save card</button><a class="btn big ghost" href="/player/${me.pid}">View</a></div>
        <p class="dim small">Logged in as <b>${e(me.name)}</b> · <a href="#" id="logout">log out</a></p></div>
      <div>
        <div class="ctrl"><h3>Tag <small>2–${vip ? 5 : 4} letters or numbers · shows on every leaderboard</small></h3><input type="text" id="tag" maxlength="${vip ? 5 : 4}" placeholder="ACE" value="${e(card.tag)}"></div>
        <div class="ctrl"><h3>Tag color</h3><div class="swatches" id="tagColor"></div></div>
        <div class="ctrl"><h3>Motto <small>up to 40 characters</small></h3><input type="text" class="motto" id="motto" maxlength="40" placeholder="Never fold a suited ace." value="${e(card.motto)}"></div>
        <div class="ctrl"><h3>Felt <small>unlock more by leveling up in the game</small></h3><div class="swatches" id="felt"></div></div>
        <div class="ctrl"><h3>Card back</h3><div class="swatches" id="back"></div></div>
        <div class="ctrl"><h3>Emblem</h3><div class="swatches" id="emblem"></div></div>
        <div class="ctrl"><h3>Frame</h3><div class="swatches" id="frame"></div></div>
        <div class="ctrl"><h3>Stat color</h3><div class="swatches" id="accent"></div></div>
        ${vip ? '' : '<p class="dim small">★ items come with the <a href="/store">Supporter Pack</a>, a one-time purchase that keeps Mini Poker free.</p>'}
      </div></div>`;
    const prev = root.querySelector('#preview');
    const paint = () => { prev.innerHTML = MPCard.render(Object.assign({}, me, { card: Object.assign({}, card, { vip }) }), C); };
    function group(id, items, render) {
      const g = root.querySelector('#' + id);
      g.innerHTML = items.map(it => render(it)).join('');
      g.addEventListener('click', ev => {
        const b = ev.target.closest('.sw'); if (!b) return;
        if (b.classList.contains('locked')) return toast(b.title || 'Locked');
        card[id] = b.dataset.v; g.querySelectorAll('.sw').forEach(x => x.classList.toggle('on', x === b)); paint();
      });
    }
    const sw = (id, v, style, inner, locked, title, prem, cls = '') => `<button type="button" class="sw ${cls}${card[id] === v ? ' on' : ''}${locked ? ' locked' : ''}${prem ? ' prem' : ''}" data-v="${e(v)}" title="${e(title)}" style="${style}">${inner || ''}</button>`;
    group('tagColor', C.tagColors, c => sw('tagColor', c, `background:${c}`, '', false, c, false, 'dot'));
    group('accent', C.tagColors, c => sw('accent', c, `background:${c}`, '', false, c, false, 'dot'));
    group('felt', Object.keys(C.felts), k => { const f = C.felts[k], ok = own.has('felt:' + k); return sw('felt', k, `background:radial-gradient(circle at 50% 35%, ${rgb(f.center)}, ${rgb(f.edge)})`, '', !ok, f.label.replace('★ ', '') + (ok ? '' : ' · ' + why('felt', k)), unlockFor('felt', k).supporter); });
    group('back', Object.keys(C.backs), k => { const b = C.backs[k], ok = own.has('back:' + k); return sw('back', k, MPCard.backCss(b), '', !ok, b.label.replace('★ ', '') + (ok ? '' : ' · ' + why('back', k)), unlockFor('back', k).supporter); });
    group('emblem', C.emblems, m => { const p = C.premiumEmblems.includes(m); return sw('emblem', m, '', e(m), p && !vip, p && !vip ? 'Supporter Pack' : m, p, 'emb'); });
    group('frame', Object.keys(C.frames), k => { const f = C.frames[k]; return sw('frame', k, '', e(f.label), f.premium && !vip, f.premium && !vip ? 'Supporter Pack' : f.label, f.premium, 'frame'); });
    const tag = root.querySelector('#tag'), motto = root.querySelector('#motto');
    tag.addEventListener('input', () => { tag.value = tag.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); card.tag = tag.value; paint(); });
    motto.addEventListener('input', () => { card.motto = motto.value; paint(); });
    root.querySelector('#save').addEventListener('click', ev => {
      const btn = ev.currentTarget; btn.disabled = true;
      api('/api/me/card', { card }).then(r => { btn.disabled = false; if (r.ok) { card = r.card; toast('Saved ✓ Your card is live on the leaderboard'); } else toast(r.error || 'Could not save'); });
    });
    root.querySelector('#logout').addEventListener('click', ev => { ev.preventDefault(); api('/api/logout', {}).then(boot); });
    paint();
  }
  boot();
})();
