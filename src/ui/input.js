'use strict';
// Raw keypress parsing -> key names
function parseKeys(buf) {
  const s = buf.toString('utf8');
  const keys = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\x1b') {
      const rest = s.slice(i);
      const ms = rest.match(/^\x1b\[<(\d+);(\d+);(\d+)([Mm])/);
      if (ms) {
        const b = +ms[1], x = +ms[2] - 1, y = +ms[3] - 1;
        if (ms[4] === 'M' && (b & 3) === 0 && b < 32) keys.push(`click:${x},${y}`);
        else if (ms[4] === 'M' && b === 64) keys.push('up');
        else if (ms[4] === 'M' && b === 65) keys.push('down');
        i += ms[0].length - 1;
        continue;
      }
      const m = rest.match(/^\x1b\[([0-9;]*)([A-Za-z~])/) || rest.match(/^\x1bO([A-Za-z])/);
      if (m) {
        const code = m[2] || m[1];
        const map = { A: 'up', B: 'down', C: 'right', D: 'left', H: 'home', F: 'end' };
        keys.push(map[code] || (code === '~' ? ({ 3: 'delete', 5: 'pageup', 6: 'pagedown' })[m[1]] || 'unknown' : 'unknown'));
        i += m[0].length - 1;
      } else keys.push('escape');
      continue;
    }
    if (c === '\r' || c === '\n') keys.push('enter');
    else if (c === '\x7f' || c === '\b') keys.push('backspace');
    else if (c === '\x03') keys.push('ctrl-c');
    else if (c === '\t') keys.push('tab');
    else if (c === ' ') keys.push('space');
    else keys.push(c);
  }
  return keys;
}
module.exports = { parseKeys };
