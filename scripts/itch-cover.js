#!/usr/bin/env node
'use strict';
// Renders docs/itch/cover.html to docs/itch/cover.png (630×500 at 2×) for the itch.io page.
// Needs Playwright with Chromium: node scripts/itch-cover.js
const path = require('path');
const { chromium } = require('playwright');
(async () => {
  const dir = path.join(__dirname, '..', 'docs', 'itch');
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 630, height: 500 }, deviceScaleFactor: 2 });
  await p.goto('file://' + path.join(dir, 'cover.html'), { waitUntil: 'networkidle' });
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(dir, 'cover.png') });
  await b.close();
  console.log('wrote docs/itch/cover.png');
})();
