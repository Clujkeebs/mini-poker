'use strict';
// Cloud save: link the terminal game to a web account (mini-poker.up.railway.app/play)
// so both use the same save. Link once with username + PIN; the server hands back a
// random sync token, kept here in ~/.mini-poker/cloud.json (never in settings.json,
// which is one of the synced files). The PIN itself is never stored.
//
// Sync rule: whichever side changed last wins. Before a download overwrites local
// files they're copied to *.before-cloud.json, so nothing is ever lost.
//
// Also runs as a tiny CLI so the launcher can sync without slowing the game down:
//   node src/cloud.js pull   (before the game starts, waits up to ~4s)
//   node src/cloud.js push   (after the game quits, in the background)
const fs = require('fs');
const path = require('path');
const { DIR, DEFAULT_SERVER } = require('./config');

const FILES = ['profile.json', 'academy.json', 'settings.json'];
const LINK = path.join(DIR, 'cloud.json');
const BASE = (process.env.HOLDEM_CLOUD || DEFAULT_SERVER).replace(/^ws/, 'http').replace(/\/+$/, '');

const readLink = () => { try { const l = JSON.parse(fs.readFileSync(LINK, 'utf8')); return l && l.user && l.token ? l : null; } catch { return null; } };
const writeLink = l => { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(LINK, JSON.stringify(l, null, 2), { mode: 0o600 }); };
const localMtime = () => { try { return fs.statSync(path.join(DIR, 'profile.json')).mtimeMs; } catch { return 0; } };

async function post(route, body, ms = 6000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(`${BASE}/api/save/${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
    const j = await r.json().catch(() => ({ ok: false, error: `server said ${r.status}` }));
    return Object.assign({ status: r.status }, j);
  } catch (e) { return { ok: false, error: e.name === 'AbortError' ? 'The server took too long' : 'Could not reach the server', offline: true }; } finally { clearTimeout(t); }
}

function readFiles() { const out = {}; for (const f of FILES) try { out[f] = fs.readFileSync(path.join(DIR, f), 'utf8'); } catch {} return out; }
function writeFiles(files, mtime) {
  fs.mkdirSync(DIR, { recursive: true });
  for (const f of FILES) {
    if (typeof files[f] !== 'string') continue;
    try { JSON.parse(files[f]); } catch { continue; }
    const p = path.join(DIR, f);
    try { if (fs.existsSync(p)) fs.copyFileSync(p, p.replace(/\.json$/, '.before-cloud.json')); } catch {}
    fs.writeFileSync(p + '.tmp', files[f]); fs.renameSync(p + '.tmp', p);
    if (mtime) try { fs.utimesSync(p, new Date(), new Date(mtime)); } catch {}
  }
}

// Link this computer to a web account. mode: 'upload' (this computer's save goes to the
// web), 'download' (the web save comes here), or 'auto' (newest wins).
async function link(user, pin, { create = false, mode = 'auto' } = {}) {
  const r = await post('link', { user, pin, create });
  if (!r.ok) return r;
  const l = { user: r.user, token: r.token, linked: Date.now(), lastLocal: 0, lastRemote: 0 };
  writeLink(l);
  if (mode === 'none') return { ok: true, user: r.user, direction: 'none', remoteMtime: r.mtime };
  const remoteNewer = r.mtime > localMtime();
  const res = mode === 'download' || (mode === 'auto' && r.mtime && remoteNewer) ? await pull({ force: true }) : await push({ force: true });
  return Object.assign({ user: r.user, direction: res.direction }, res, { ok: res.ok !== false });
}
function unlink() { try { fs.unlinkSync(LINK); } catch {} }

// download the web save if it changed since we last synced and is newer than ours
async function pull({ force = false } = {}) {
  const l = readLink(); if (!l) return { ok: false, error: 'not linked' };
  const r = await post('pull', { user: l.user, token: l.token }, force ? 8000 : 2500);
  if (r.offline) { l.offlineAt = Date.now(); writeLink(l); } else if (l.offlineAt) { delete l.offlineAt; writeLink(l); }
  if (!r.ok) { if (r.status === 403) unlink(); return r; }
  if (!force && !(r.mtime > l.lastRemote + 1000 && r.mtime > localMtime())) return { ok: true, direction: 'none' };
  if (!r.files || !r.files['profile.json']) return { ok: true, direction: 'none', empty: true };
  writeFiles(r.files, r.mtime);
  l.lastRemote = r.mtime; l.lastLocal = localMtime(); writeLink(l);
  return { ok: true, direction: 'down' };
}

// upload ours if it changed since we last synced
async function push({ force = false } = {}) {
  const l = readLink(); if (!l) return { ok: false, error: 'not linked' };
  const lm = localMtime();
  if (!force && lm <= l.lastLocal + 1000) return { ok: true, direction: 'none' };
  const r = await post('push', { user: l.user, token: l.token, files: readFiles() }, 8000);
  if (!r.ok) { if (r.status === 403) unlink(); return r; }
  l.lastLocal = lm; l.lastRemote = r.mtime; writeLink(l);
  return { ok: true, direction: 'up' };
}

// Called by the launcher: a pull that can't hold the game up for long.
// Offline it costs nothing: "Online features" off skips it, and after a failed try
// it waits 10 minutes before trying at launch again (bad Wi-Fi never slows startup).
function pullBeforeStart() {
  const l = readLink();
  if (process.env.HOLDEM_REMOTE || !l) return;
  try { if (JSON.parse(fs.readFileSync(path.join(DIR, 'settings.json'), 'utf8')).online === false) return; } catch {}
  if (l.offlineAt && Date.now() - l.offlineAt < 10 * 60000) return;
  try { require('child_process').execFileSync(process.execPath, [__filename, 'pull'], { stdio: 'ignore', timeout: 3000 }); }
  catch { const now = readLink(); if (now) { now.offlineAt = Date.now(); writeLink(now); } }
}
// Called on quit: push in a detached child so quitting stays instant.
function pushInBackground() {
  if (process.env.HOLDEM_REMOTE || !readLink()) return;
  try { if (JSON.parse(fs.readFileSync(path.join(DIR, 'settings.json'), 'utf8')).online === false) return; } catch {}
  try { const c = require('child_process').spawn(process.execPath, [__filename, 'push'], { stdio: 'ignore', detached: true }); c.unref(); } catch {}
}

module.exports = { link, unlink, pull, push, readLink, pullBeforeStart, pushInBackground, BASE, FILES };

if (require.main === module) {
  const cmd = process.argv[2];
  (cmd === 'pull' ? pull() : cmd === 'push' ? push() : Promise.resolve({ ok: false, error: 'usage: cloud.js pull|push' }))
    .then(r => { if (process.env.CLOUD_DEBUG) console.log(r); process.exit(r && r.ok ? 0 : 1); });
}
