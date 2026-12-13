'use strict';
// Hand history: turns a finished table view into a plain record, a replay, and a text file.
// Works the same for solo and online tables because it only reads the public view.
const fs = require('fs');
const path = require('path');
const { cardStr } = require('./game/cards');

const MAX_HANDS = 300; // kept in memory for this session

// Build a record from a view whose status is 'hand_done'.
function recordHand(v, when = Date.now()) {
  const want = `── Hand #${v.handNo} `.replace(/,/g, '');
  const log = v.log || [];
  let start = -1;
  // log numbers get thousands separators (#1,000), so compare without commas
  for (let i = log.length - 1; i >= 0; i--) {
    if (log[i].kind === 'hand' && log[i].msg.replace(/,/g, '').startsWith(want)) { start = i; break; }
  }
  const lines = (start >= 0 ? log.slice(start) : log).map(l => l.msg);
  const winnings = (v.result && v.result.winnings) || {};
  const players = v.seats
    .map((s, i) => (s && s.inHand ? {
      seat: i, name: s.name, folded: !!s.folded, won: winnings[i] || 0,
      hole: s.hole && s.hole.length === 2 && s.hole.every(Boolean) ? s.hole.map(cardStr).join(' ') : null,
    } : null))
    .filter(Boolean);
  return {
    no: v.handNo, when, sb: v.sb, bb: v.bb,
    board: v.board.map(cardStr),
    showdown: !!(v.result && v.result.showdown),
    players, lines,
    pots: ((v.result && v.result.pots) || []).map(p => ({ amount: p.amount, label: p.label, uncalled: !!p.uncalled })),
  };
}

// Header + board + players + the action log, as plain lines (replay screen and export).
function handLines(r) {
  const out = [`Hand #${r.no}  ·  blinds ${r.sb}/${r.bb}`];
  out.push(r.board.length ? `Board: ${r.board.join(' ')}` : 'Board: no cards dealt (everyone folded)');
  for (const p of r.players) {
    const hole = p.hole ? p.hole : (p.folded ? 'folded' : 'hidden');
    const won = p.won ? `  won $${p.won.toLocaleString('en-US')}` : '';
    out.push(`  ${p.name.padEnd(12)} ${hole}${won}`);
  }
  out.push('');
  for (const l of r.lines) out.push(l);
  return out;
}

function formatHand(r) { return handLines(r).join('\n'); }

function exportText(records, now = new Date()) {
  const head = [
    'Mini Poker hand history',
    `Exported ${now.toISOString().replace('T', ' ').slice(0, 19)} UTC · ${records.length} hand${records.length === 1 ? '' : 's'}`,
    '',
  ];
  const body = records.map(formatHand).join('\n\n' + '-'.repeat(40) + '\n\n');
  return head.join('\n') + '\n' + body + '\n';
}

// Writes the export into dir and returns the file path.
function writeExport(records, dir, now = new Date()) {
  fs.mkdirSync(dir, { recursive: true });
  const stamp = now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
  const file = path.join(dir, `hands-${stamp}.txt`);
  fs.writeFileSync(file, exportText(records, now));
  return file;
}

// Keeps the newest MAX_HANDS records.
function pushHand(list, rec) {
  list.push(rec);
  if (list.length > MAX_HANDS) list.splice(0, list.length - MAX_HANDS);
  return list;
}

module.exports = { recordHand, handLines, formatHand, exportText, writeExport, pushHand, MAX_HANDS };
