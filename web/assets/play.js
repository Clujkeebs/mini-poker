// Mini Poker in the browser: xterm.js connected to the real game on our server.
// The game sends sound cues (OSC 7771) and this page plays its own synthesized audio.
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
  let token = store('mp-web-token');
  if (!/^[a-f0-9]{32}$/.test(token || '')) { token = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); store('mp-web-token', token); }

  const fontSize = () => Number(store('mp-web-font')) || (innerWidth < 700 ? 9 : innerWidth < 1100 ? 12 : 14);
  const term = new Terminal({
    fontFamily: "'JetBrains Mono', ui-monospace, Menlo, monospace", fontSize: fontSize(), lineHeight: 1.0, letterSpacing: 0,
    cursorBlink: false, cursorStyle: 'bar', cursorInactiveStyle: 'none', allowProposedApi: true, scrollback: 0,
    theme: { background: '#090b14', foreground: '#f0f0eb', cursor: '#090b14' },
  });
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  term.open($('#term'));
  try { if (window.WebglAddon) term.loadAddon(new WebglAddon.WebglAddon()); } catch {}
  const doFit = () => { try { fit.fit(); } catch {} };
  doFit();

  // ── audio ──
  let ctx = null, master = null, musicGain = null, musicSrc = null, musicName = null, wantMusic = null;
  const buffers = new Map(), loading = new Map();
  const muted = { music: store('mp-web-music') === 'off', sfx: store('mp-web-sfx') === 'off' };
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
    const p = fetch(`/audio/${name}.wav`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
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
  function music(name, vol) {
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
      $('#np').textContent = { lounge: '♪ Lounge', floor: '♪ Casino Floor', lofi: '♪ Study Beats', neon: '♪ Neon Nights' }[name] || '♪';
    });
  }
  term.parser.registerOscHandler(7771, data => {
    const [kind, a, b] = data.split(';');
    if (kind === 'sfx') sfx(a, Number(b) || 0.7);
    else if (kind === 'music') music(a, Number(b) || 0.35);
    return true;
  });

  // ── connection ──
  let ws = null, live = false;
  const send = o => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
  function connect() {
    doFit();
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${proto}://${location.host}/play/ws?t=${token}&cols=${term.cols}&rows=${term.rows}`);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => { live = true; document.body.classList.add('live'); term.focus(); };
    ws.onmessage = e => term.write(typeof e.data === 'string' ? e.data : new Uint8Array(e.data));
    ws.onclose = () => {
      live = false; document.body.classList.remove('live');
      music('off', 0);
      $('#over').hidden = false; $('#overtitle').textContent = 'Thanks for playing!'; $('#go').textContent = '▶ Play again';
    };
  }
  term.onData(d => send({ i: d }));
  term.onResize(({ cols, rows }) => send({ r: [cols, rows] }));
  let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(doFit, 120); });

  $('#go').onclick = () => {
    unlock();
    $('#over').hidden = true;
    term.reset();
    connect();
  };

  // ── toolbar ──
  const setBtn = () => { $('#bmusic').classList.toggle('off', muted.music); $('#bsfx').classList.toggle('off', muted.sfx); };
  setBtn();
  $('#bmusic').onclick = () => { unlock(); muted.music = !muted.music; store('mp-web-music', muted.music ? 'off' : 'on'); setBtn(); if (wantMusic) music(wantMusic.name, wantMusic.vol); term.focus(); };
  $('#bsfx').onclick = () => { unlock(); muted.sfx = !muted.sfx; store('mp-web-sfx', muted.sfx ? 'off' : 'on'); setBtn(); term.focus(); };
  $('#bfull').onclick = () => { const el = document.documentElement; (document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen && el.requestFullscreen()); setTimeout(doFit, 300); term.focus(); };
  const zoom = d => { const s = Math.max(7, Math.min(24, term.options.fontSize + d)); term.options.fontSize = s; store('mp-web-font', s); doFit(); term.focus(); };
  $('#bminus').onclick = () => zoom(-1); $('#bplus').onclick = () => zoom(1);

  // ── touch keys (phones and tablets have no arrow keys) ──
  const KEYS = { up: '\x1b[A', down: '\x1b[B', right: '\x1b[C', left: '\x1b[D', enter: '\r', esc: '\x1b', space: ' ', tab: '\t', bksp: '\x7f' };
  document.querySelectorAll('#pad [data-k]').forEach(b => {
    b.addEventListener('pointerdown', e => { e.preventDefault(); unlock(); const k = b.dataset.k; send({ i: KEYS[k] || k }); b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 120); });
  });
  if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
  $('#bkeys').onclick = () => { document.body.classList.toggle('touch'); setTimeout(doFit, 50); };

  // who's playing right now (public tables)
  const showLive = () => fetch('/api/tables').then(r => r.json()).then(j => {
    const busy = (j.tables || []).filter(t => t.players > 0).sort((a, b) => b.players - a.players);
    const el = $('#liveline');
    if (!j.online) { el.innerHTML = '<i></i>Public tables are open · be the first to sit down'; return; }
    el.innerHTML = `<i></i><b>${j.online}</b> playing online now` + (busy[0] ? ` · ${busy[0].name}: ${busy[0].names.map(n => n.replace(/[<>&]/g, '')).join(', ')}` : '');
  }).catch(() => {});
  showLive(); setInterval(() => { if (document.hidden || $('#over').hidden) return; showLive(); }, 8000); // only while the start screen shows

  // floating suits behind the start screen
  const fx = $('#fx');
  for (let i = 0; i < 26; i++) {
    const s = document.createElement('i');
    s.textContent = '♠♥♦♣'[i % 4];
    s.style.left = Math.random() * 100 + '%'; s.style.animationDelay = (-Math.random() * 18) + 's';
    s.style.animationDuration = (12 + Math.random() * 14) + 's'; s.style.fontSize = (14 + Math.random() * 40) + 'px';
    if (i % 4 === 1 || i % 4 === 2) s.className = 'r';
    fx.appendChild(s);
  }
})();
