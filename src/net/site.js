'use strict';
// The public website (served by the game server at "/" for browsers; curl and the
// installers still get plain text). Pages live in /web at the repo root.
const fs = require('fs');
const path = require('path');

const WEB = path.join(__dirname, '..', '..', 'web');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const read = f => { try { return fs.readFileSync(path.join(WEB, f), 'utf8'); } catch { return null; } };
const fmt = n => Number(n || 0).toLocaleString('en-US');

function fill(html, vars) { return html.replace(/\{\{(\w+)\}\}/g, (_, k) => (k in vars ? vars[k] : '')); }

function indexPage({ version, players }) {
  const html = read('index.html');
  if (!html) return '<!doctype html><title>Mini Poker</title><pre>curl -fsSL https://mini-poker.up.railway.app/install | sh</pre>';
  const url = process.env.SUPPORT_URL || '';
  return fill(html, {
    VERSION: esc(version), PLAYERS: esc(fmt(players)),
    SUPPORT_URL: esc(url || '#support'), SUPPORT_PRICE: esc(process.env.SUPPORT_PRICE || '$4.99'),
    SUPPORT_STATE: url ? 'live' : 'soon', TIP_URL: esc(process.env.TIP_URL || ''),
  });
}

function thanksPage(r) {
  const html = read('thanks.html') || '<!doctype html><title>Thanks</title><body>{{BODY}}</body>';
  const body = r.ok
    ? `<h1>You're a Supporter ★</h1><p>Thank you for keeping Mini Poker alive. Here's your code:</p>
       <div class="code" id="code">${esc(r.code)}</div><button class="btn" onclick="navigator.clipboard.writeText('${esc(r.code)}');this.textContent='Copied ✓'">Copy code</button>
       <ol><li>Open the game: <code>mini poker</code></li><li>Go to <b>Profile → Supporter Pack</b></li><li>Enter the code. Your felts, card backs and ★ unlock instantly</li></ol>
       <p class="dim">Save this page: the same link always shows the same code. Lost it? Email the receipt and we'll sort it out.</p>`
    : `<h1>Almost there…</h1><p>${esc(r.error || 'We could not confirm the payment.')}</p><p class="dim">If you were charged, refresh in a minute. Stripe can take a moment to confirm.</p>`;
  return fill(html, { BODY: body });
}

// static assets in /web (favicon, og image, css)
const TYPES = { '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain' };
function serve(url, req, res) {
  if (req.method !== 'GET') return false;
  const m = /^\/(favicon\.svg|og\.svg|robots\.txt)$/.exec(url);
  if (!m) return false;
  const file = path.join(WEB, m[1]);
  try {
    const body = fs.readFileSync(file);
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'public, max-age=3600' });
    res.end(body);
    return true;
  } catch { return false; }
}

module.exports = { indexPage, thanksPage, serve };
