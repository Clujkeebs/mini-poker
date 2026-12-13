// Plays back real recordings of the game. The server records them with the game's
// own renderer (src/ui/table.js and the casino screens); this just paints the cells.
(function () {
  const cache = {};
  const load = id => cache[id] || (cache[id] = fetch(id === 'poker' ? '/api/demo' : '/api/screens/' + id).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }));
  // How long each moment of a poker hand stays on screen
  const DUR = { deal: 1300, act: 850, think: 1500, you: 900, street: 1300, result: 3800 };

  // Undo the server's delta encoding (0 = row unchanged since the previous frame)
  function expand(frames) {
    let prev = null;
    return frames.map(f => { const rows = f.rows.map((r, i) => (r === 0 && prev ? prev[i] : r)); prev = rows; return Object.assign({}, f, { rows }); });
  }

  // Block elements are painted as rectangles so they tile perfectly at any size
  const QUAD = { '▘': [1, 0, 0, 0], '▝': [0, 1, 0, 0], '▖': [0, 0, 1, 0], '▗': [0, 0, 0, 1], '▀': [1, 1, 0, 0], '▄': [0, 0, 1, 1], '▌': [1, 0, 1, 0], '▐': [0, 1, 0, 1], '▚': [1, 0, 0, 1], '▞': [0, 1, 1, 0], '▙': [1, 0, 1, 1], '▛': [1, 1, 1, 0], '▜': [1, 1, 0, 1], '▟': [0, 1, 1, 1], '█': [1, 1, 1, 1] };
  const SHADE = { '░': .25, '▒': .5, '▓': .75 };

  function Player(fig) {
    const canvas = fig.querySelector('canvas'), ctx = canvas.getContext('2d'), load_ = fig.querySelector('.termload');
    let data = null, frames = [], fi = 0, timer = 0, scene = null, cw = 0, chh = 0, W = 104, H = 30, visible = true, hand = 0;
    function size() {
      const r = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
      cw = canvas.width / W; chh = canvas.height / H;
      if (frames.length) draw(frames[fi]);
    }
    function draw(f) {
      const pal = data.palette;
      const fontPx = Math.floor(chh * 0.78);
      ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
      for (let y = 0; y < H; y++) {
        const row = f.rows[y]; if (!row) continue;
        let x = 0;
        const y0 = Math.floor(y * chh), y1 = Math.floor((y + 1) * chh), hh = y1 - y0, ym = Math.floor(y * chh + chh / 2);
        for (const [text, fgI, bgI, bold] of row) {
          const bg = pal[bgI], fg = pal[fgI];
          const x0 = Math.floor(x * cw), x1 = Math.floor((x + [...text].length) * cw);
          ctx.fillStyle = bg; ctx.fillRect(x0, y0, x1 - x0, hh);
          ctx.font = (bold ? '700 ' : '400 ') + fontPx + "px 'JetBrains Mono', ui-monospace, Menlo, monospace";
          for (const ch of text) {
            if (ch !== ' ') {
              const cx0 = Math.floor(x * cw), cx1 = Math.floor((x + 1) * cw), cxm = Math.floor(x * cw + cw / 2);
              const q = QUAD[ch];
              if (q) {
                ctx.fillStyle = fg;
                if (q[0]) ctx.fillRect(cx0, y0, cxm - cx0, ym - y0); if (q[1]) ctx.fillRect(cxm, y0, cx1 - cxm, ym - y0);
                if (q[2]) ctx.fillRect(cx0, ym, cxm - cx0, y1 - ym); if (q[3]) ctx.fillRect(cxm, ym, cx1 - cxm, y1 - ym);
              } else if (SHADE[ch]) { ctx.globalAlpha = SHADE[ch]; ctx.fillStyle = fg; ctx.fillRect(cx0, y0, cx1 - cx0, hh); ctx.globalAlpha = 1; }
              else { ctx.fillStyle = fg; ctx.fillText(ch, x * cw + cw / 2, y * chh + chh / 2 + 1); }
            }
            x++;
          }
        }
      }
    }
    function step() {
      clearTimeout(timer);
      if (!frames.length) return;
      if (visible) draw(frames[fi]);
      const f = frames[fi];
      const d = f.d != null ? f.d : DUR[f.k] || 900;
      timer = setTimeout(() => {
        fi++;
        if (fi >= frames.length) {
          if (scene === 'poker' && data.hands && data.hands.length > 1) { hand = (hand + 1) % data.hands.length; frames = expand(data.hands[hand].frames); }
          fi = 0;
        }
        step();
      }, d);
    }
    function play(id) {
      scene = id; clearTimeout(timer); load_.style.display = 'grid'; load_.textContent = 'dealing…';
      load(id).then(d => {
        if (scene !== id) return;
        data = d; W = d.w; H = d.h;
        frames = d.hands ? expand(d.hands[hand % d.hands.length].frames) : expand(d.frames);
        fi = 0; load_.style.display = 'none'; size(); step();
      }).catch(() => { load_.textContent = 'The dealer is shuffling. Refresh in a minute.'; setTimeout(() => { delete cache[id]; if (scene === id) play(id); }, 15000); });
    }
    fig.querySelectorAll('.scenes button').forEach(b => b.addEventListener('click', () => {
      fig.querySelectorAll('.scenes button').forEach(x => x.classList.toggle('on', x === b));
      play(b.dataset.scene);
    }));
    new ResizeObserver(size).observe(canvas);
    if ('IntersectionObserver' in window) new IntersectionObserver(es => { visible = es[0].isIntersecting; }).observe(fig);
    const first = fig.dataset.single || JSON.parse(fig.dataset.scenes || '["poker"]')[0];
    (document.fonts ? document.fonts.load("16px 'JetBrains Mono'").catch(() => {}) : Promise.resolve()).then(() => play(first));
  }
  document.querySelectorAll('figure.term').forEach(Player);
})();
