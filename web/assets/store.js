// /store — redeem an itch.io purchase or a Supporter code for the logged-in player.
(function () {
  const box = document.getElementById('redeemform'); if (!box) return;
  function show() {
    api('/api/me').then(me => {
      if (!me.loggedIn) {
        box.innerHTML = `<p class="dim">Log in first so we know which player to unlock.</p><a class="btn" href="/studio">Log in with your game code</a>`;
        return;
      }
      if (me.vip) { box.innerHTML = `<p class="ok"><b>★ ${MPCard.esc(me.name)} is a Supporter.</b> Thank you! Your perks are unlocked in the game and in the <a href="/studio">Card Studio</a>.</p>`; return; }
      box.innerHTML = `<p class="dim">Redeeming for <b>${MPCard.esc(me.name)}</b>.</p>
        <form class="field"><input placeholder="${box.dataset.itch === '1' ? 'Pack download link or ' : ''}MP-XXXX-XXXX-XXXX" autocomplete="off" spellcheck="false"><button class="btn">Unlock</button></form><div class="err" style="margin-top:8px"></div>`;
      const f = box.querySelector('form'), inp = f.querySelector('input'), err = box.querySelector('.err');
      f.addEventListener('submit', ev => {
        ev.preventDefault(); err.textContent = ''; const btn = f.querySelector('button'); btn.disabled = true;
        api('/api/redeem', { code: inp.value.trim() }).then(r => { btn.disabled = false; if (r.ok) { toast('★ Unlocked! Thank you'); show(); } else err.textContent = r.error || 'That didn\'t work'; });
      });
    });
  }
  show();
})();
