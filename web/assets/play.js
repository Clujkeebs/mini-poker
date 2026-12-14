// Mini Poker in the browser: xterm.js connected to the real game on our server.
// The game sends sound cues (OSC 7771) and this page plays its own synthesized audio.
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  // On our own site the server is this page's host. The itch.io build sets MP_SERVER to our address.
  const BASE = String(window.MP_SERVER || '').replace(/\/$/, '');
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
  let token = store('mp-web-token');
  if (!/^[a-f0-9]{32}$/.test(token || '')) { token = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); store('mp-web-token', token); }

  const fontSize = () => Number(store('mp-web-size')) || (innerWidth < 700 ? 9 : innerWidth < 1100 ? 12 : 14);
  const term = new Terminal({
    fontFamily: "Menlo, Monaco, 'SF Mono', Consolas, 'DejaVu Sans Mono', 'Liberation Mono', monospace", fontSize: fontSize(), lineHeight: 1.0, letterSpacing: 0,
    customGlyphs: true, drawBoldTextInBrightColors: false, minimumContrastRatio: 1,
    cursorBlink: false, cursorStyle: 'bar', cursorInactiveStyle: 'none', allowProposedApi: true, scrollback: 0,
    theme: { background: '#0c0c0c', foreground: '#e6e6e6', cursor: '#0c0c0c' },
  });
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  term.open($('#term'));
  try { if (window.WebglAddon) term.loadAddon(new WebglAddon.WebglAddon()); } catch {}
  // Auto size: the biggest text that still gives the game its full-size table
  // (about 132x42 cells). Small screens get the most cells they can show at a
  // readable size. Ctrl +/- picks a size by hand; Ctrl 0 goes back to auto.
  const GOAL = { cols: 132, rows: 42 };
  // measure the font once: how wide and tall one cell is per pixel of font size
  const metric = (() => {
    const el = document.createElement('span');
    el.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;font-size:100px;line-height:normal;font-family:' + term.options.fontFamily;
    el.textContent = 'W'.repeat(20);
    document.body.appendChild(el);
    const r = { w: el.getBoundingClientRect().width / 20 / 100, h: el.getBoundingClientRect().height / 100 };
    el.remove();
    return r.w > 0 && r.h > 0 ? r : { w: 0.6, h: 1.2 };
  })();
  const autoSize = () => {
    if (Number(store('mp-web-size'))) return;
    const box = $('#term').getBoundingClientRect();
    // the terminal rounds each cell up to whole pixels, so check whole cells
    let f = 7;
    for (let t = 30; t >= 7; t -= 0.5) if (Math.floor(box.width / (t * metric.w)) >= GOAL.cols && Math.floor(box.height / Math.ceil(t * metric.h + 0.5)) >= GOAL.rows) { f = t; break; }
    // can't reach the goal (phone, small window): stay readable rather than tiny
    const size = Math.max(innerWidth < 700 ? 8 : 10, Math.min(30, f));
    if (term.options.fontSize !== size) term.options.fontSize = size;
  };
  // fit now, and again once the new font size has been measured by the renderer
  const doFit = () => { try { autoSize(); fit.fit(); } catch {} requestAnimationFrame(() => requestAnimationFrame(() => { try { fit.fit(); } catch {} })); };
  doFit();

  // ── audio ──
  let ctx = null, master = null, musicGain = null, musicSrc = null, musicName = null, wantMusic = null;
  const buffers = new Map(), loading = new Map();
  const muted = { music: false, sfx: false }; // volume and music are set inside the game, like in the terminal
  function unlock() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    musicGain = ctx.createGain(); musicGain.gain.value = 0; musicGain.connect(master);
    if (wantMusic) music(wantMusic.name, wantMusic.vol);
  }
  function load(name) {
    if (buffers.has(name)) return Promise.resolve(buffers.get(name));
    if (loading.has(name)) return loading.get(name);
    const p = fetch(`${BASE}/audio/${name}.wav`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then(a => new Promise((res, rej) => ctx.decodeAudioData(a, res, rej)))
      .then(b => { buffers.set(name, b); loading.delete(name); return b; })
      .catch(() => { loading.delete(name); return null; });
    loading.set(name, p);
    return p;
  }
  function sfx(name, vol) {
    if (!ctx || muted.sfx) return;
    load(name).then(b => {
      if (!b) return;
      const s = ctx.createBufferSource(), g = ctx.createGain();
      s.buffer = b; g.gain.value = Math.min(1, vol); s.connect(g); g.connect(master); s.start();
    });
  }
  function music(name, vol, title) {
    wantMusic = { name, vol };
    if (!ctx) return;
    const target = muted.music || name === 'off' ? 0 : Math.min(1, vol * 0.8);
    if (name === musicName && musicSrc) { musicGain.gain.setTargetAtTime(target, ctx.currentTime, 0.4); return; }
    const old = musicSrc; musicSrc = null; musicName = name;
    musicGain.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
    if (old) setTimeout(() => { try { old.stop(); } catch {} }, 900);
    if (name === 'off') return;
    load('music2_' + name).then(b => {
      if (!b || musicName !== name) return;
      const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.connect(musicGain); s.start();
      musicSrc = s;
      musicGain.gain.cancelScheduledValues(ctx.currentTime);
      musicGain.gain.setTargetAtTime(target, ctx.currentTime + 0.3, 0.6);
    });
  }
  term.parser.registerOscHandler(7771, data => {
    const [kind, a, b, c] = data.split(';');
    if (kind === 'sfx') sfx(a, Number(b) || 0.7);
    else if (kind === 'music') music(a, Number(b) || 0.35, c);
    return true;
  });

  // ── connection: starts right away, like opening a terminal ──
  let ws = null, retry = 0;
  const msg = t => { const m = $('#msg'); if (t) { m.textContent = t; m.hidden = false; } else m.hidden = true; };
  const send = o => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
  function connect() {
    doFit(); msg(''); term.reset();
    const at = BASE ? new URL(BASE) : location;
    const proto = at.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${at.host}/play/ws?t=${token}&cols=${term.cols}&rows=${term.rows}`);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => { retry = 0; term.focus(); doFit(); send({ r: [term.cols, term.rows] }); setTimeout(() => send({ r: [term.cols, term.rows] }), 300); };
    ws.onmessage = e => term.write(typeof e.data === 'string' ? e.data : new Uint8Array(e.data));
    ws.onclose = () => { music('off', 0); ws = null; msg('[session ended]\npress any key to start again'); };
  }
  term.onData(d => { unlock(); if (!ws) return connect(); send({ i: d }); });
  term.onResize(({ cols, rows }) => send({ r: [cols, rows] }));
  let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(doFit, 120); });
  // browsers only allow sound after a key or click
  addEventListener('pointerdown', () => { unlock(); term.focus(); });
  addEventListener('keydown', () => unlock(), { once: true });
  // Ctrl/Cmd +/- resizes the text
  addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || !['=', '+', '-', '0'].includes(e.key)) return;
    e.preventDefault();
    if (e.key === '0') { store('mp-web-size', '0'); return doFit(); }
    const s = Math.max(7, Math.min(30, term.options.fontSize + (e.key === '-' ? -1 : 1)));
    term.options.fontSize = s; store('mp-web-size', s); doFit();
  }, true);

  // ── touch keys (phones and tablets have no arrow keys) ──
  const KEYS = { up: '\x1b[A', down: '\x1b[B', right: '\x1b[C', left: '\x1b[D', enter: '\r', esc: '\x1b', space: ' ' };
  document.querySelectorAll('#pad [data-k]').forEach(b => {
    b.addEventListener('pointerdown', e => { e.preventDefault(); unlock(); if (!ws) return connect(); const k = b.dataset.k; send({ i: KEYS[k] || k }); b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 120); });
  });
  if (matchMedia('(pointer: coarse)').matches) { document.body.classList.add('touch'); setTimeout(doFit, 50); }

  connect();
})();
