#!/usr/bin/env node
'use strict';
// Builds the itch.io cover (630×500, saved at 2×) from the game's own parts: the sign-in
// screen's logo, suits, colors and box (src/net/loginui.js), plus the install commands.
// Writes docs/itch/cover.html and docs/itch/cover.png. Needs Playwright: node scripts/itch-cover.js
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const { gameLogo } = require('../src/net/site');
const dir = path.join(__dirname, '..', 'docs', 'itch');
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;width:630px;height:500px;overflow:hidden;color:#f0f0eb;font:11px/1.5 Menlo,Monaco,'SF Mono',Consolas,'DejaVu Sans Mono','Liberation Mono',monospace;
  background:radial-gradient(60% 70% at 50% 45%,#0c2d24 0%,#0a1a1b 45%,#0a0d17 80%),#08090f}
.top{position:absolute;top:34px;left:0;right:0;text-align:center}
.logo svg{display:block;width:46ch;margin:0 auto}
.logosuits{display:flex;justify-content:center;gap:3ch;margin-top:11px;font-weight:700}
.tag{margin-top:9px;color:#abe3bb}
.box{position:absolute;left:50%;top:214px;transform:translateX(-50%);width:62ch;padding:16px 3ch 12px;background:#121624;border:1px solid #4c5477;border-radius:6px}
.boxt{position:absolute;top:-.8em;left:50%;transform:translateX(-50%);padding:0 1ch;background:#121624;color:#ffcc5c;font-weight:700;white-space:pre}
.lab{color:#8c92a5;font-weight:700} .lab+.cmd{margin-bottom:9px}
.cmd{background:#2c365c;padding:0 1ch;white-space:nowrap;font-weight:700;position:relative} .cmd::before{content:'▌';color:#ffcc5c;position:absolute;left:-1.1ch}
.then{color:#8c92a5;margin-top:2px} .then b{color:#f0f0eb}
.foot{position:absolute;left:0;right:0;bottom:30px;text-align:center}
.url{color:#ffcc5c;font-weight:700;font-size:13px} .keys{color:#8c92a5;margin-top:6px}
.s1,.s2{position:absolute;white-space:pre;color:#2c3446}.s2{color:#5a2830}
</style></head><body>
<div class="s1" style="left:34px;top:70px">♠︎\n\n\n♣︎\n\n♦︎</div><div class="s2" style="right:38px;top:120px">♥︎\n\n\n\n♦︎</div>
<div class="top">${gameLogo()}<div class="tag">T E X A S &nbsp; H O L D ' E M &nbsp; · &nbsp; T E R M I N A L &nbsp; E D I T I O N</div></div>
<div class="box"><span class="boxt"> Install in one line </span>
<div class="lab">macOS / Linux</div><div class="cmd">curl -fsSL https://mini-poker.up.railway.app/install | sh</div>
<div class="lab">Windows (PowerShell)</div><div class="cmd">irm https://mini-poker.up.railway.app/install.ps1 | iex</div>
<div class="then">then open a new terminal and type <b>mini poker</b></div></div>
<div class="foot"><div class="url">mini-poker.up.railway.app</div><div class="keys">play in your browser · free · play money only</div></div>
</body></html>`;
fs.writeFileSync(path.join(dir, 'cover.html'), html);
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 630, height: 500 }, deviceScaleFactor: 2 });
  await p.goto('file://' + path.join(dir, 'cover.html'), { waitUntil: 'load' });
  await p.screenshot({ path: path.join(dir, 'cover.png') });
  await b.close();
  console.log('wrote docs/itch/cover.png');
})();
