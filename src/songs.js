'use strict';
// The big playlist: original songs written as data and rendered by sound.js (renderSong).
// Every song has a hand-written HOOK (2 bars) and an ANSWER phrase. The hook repeats
// through the song (verse: hook / answer / hook / answer; chorus: the same up high and
// doubled), which is what makes a tune stick in your head.
//
// Notes are scale degrees: 0 = the key's root, 7 = an octave up, negative = below.
// hook/answer entries: [beat (0-8), degree, length in beats].
// Drum strings are 16 steps per bar ('x' hit, 'o' soft hit, '.' rest).
// bass entries: [step (0-15), semitones above the chord root, length in steps].
// prog: one chord per bar (cycled): [scale degree, 7 = add the seventh].

const SONGS = {
  sunny: {
    title: 'Sunny Side Up', bpm: 118, key: 60, mode: 'major', prog: [[0], [4], [5], [3]],
    drums: { k: 'x...x...x...x...', s: '....x.......x...', c: '....x.......x...', h: '..x...x...x...x.' },
    bass: [[0, 0, 2], [3, 12, 1], [4, 0, 2], [7, 12, 1], [8, 0, 2], [11, 7, 1], [12, 0, 2], [14, 12, 2]], bassTone: 'pluck',
    chords: 'stab', stabSteps: [2, 6, 10, 14], lead: 'whistle',
    hook: [[0, 4, 1], [1, 4, 0.5], [1.5, 5, 0.5], [2, 4, 1], [3, 2, 1], [4, 0, 0.5], [4.5, 1, 0.5], [5, 2, 1], [6, 1, 1], [7, 0, 1]],
    answer: [[0, 4, 1], [1, 4, 0.5], [1.5, 5, 0.5], [2, 7, 1], [3, 6, 1], [4, 5, 0.5], [4.5, 4, 0.5], [5, 2, 1], [6, 4, 2]],
  },
  cruise: {
    title: 'Yacht Rock Cruise', bpm: 98, key: 62, mode: 'major', prog: [[0, 7], [5, 7], [1, 7], [4, 7]], swing: 0.05,
    drums: { k: 'x.....x...x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
    bass: [[0, 0, 3], [3, 0, 1], [6, 7, 2], [10, 5, 2], [12, 7, 2], [14, 10, 2]], bassTone: 'synth',
    chords: 'epiano', lead: 'brass',
    hook: [[0, 2, 0.5], [0.5, 4, 0.5], [1, 6, 1.5], [3, 5, 1], [4, 4, 0.5], [4.5, 2, 0.5], [5, 4, 1], [6, 1, 2]],
    answer: [[0, 2, 0.5], [0.5, 4, 0.5], [1, 6, 1], [2, 7, 1], [3, 8, 1], [4, 7, 1], [5, 6, 0.5], [5.5, 5, 0.5], [6, 4, 2]],
  },
  pixel: {
    title: 'Pixel Jackpot', bpm: 140, key: 64, mode: 'major', prog: [[0], [5], [3], [4]],
    drums: { k: 'x...x...x...x...', s: '....x.......x...', h: 'oooooooooooooooo' }, chip: true,
    bass: [[0, 0, 2], [2, 12, 2], [4, 0, 2], [6, 12, 2], [8, 0, 2], [10, 12, 2], [12, 0, 2], [14, 12, 2]], bassTone: 'square',
    chords: 'arp', lead: 'square',
    hook: [[0, 0, 0.5], [0.5, 2, 0.5], [1, 4, 0.5], [1.5, 7, 0.5], [2, 6, 0.5], [2.5, 4, 0.5], [3, 5, 1], [4, 4, 0.5], [4.5, 2, 0.5], [5, 3, 0.5], [5.5, 4, 0.5], [6, 2, 1], [7, 0, 1]],
    answer: [[0, 0, 0.5], [0.5, 2, 0.5], [1, 4, 0.5], [1.5, 7, 0.5], [2, 6, 0.5], [2.5, 4, 0.5], [3, 5, 1], [4, 7, 0.5], [4.5, 9, 0.5], [5, 8, 0.5], [5.5, 7, 0.5], [6, 9, 2]],
  },
  funk: {
    title: 'Full House Funk', bpm: 108, key: 57, mode: 'dorian', prog: [[0, 7], [0, 7], [3, 7], [3, 7]], swing: 0.04,
    drums: { k: 'x..x..x...x..x..', s: '....x.......x...', h: 'x.xxx.xxx.xxx.xx' },
    bass: [[0, 0, 2], [3, 0, 1], [6, 12, 1], [7, 10, 1], [10, 7, 2], [14, 5, 1]], bassTone: 'synth',
    chords: 'stab', stabSteps: [2, 5, 7, 10, 13], stabTone: 'clav', lead: 'brass',
    hook: [[0, 0, 0.5], [0.5, 2, 0.25], [0.75, 3, 0.75], [2, 4, 0.5], [2.5, 3, 0.5], [3, 0, 1], [4, 7, 0.5], [4.5, 6, 0.5], [5, 4, 0.5], [5.5, 3, 0.5], [6, 2, 0.5], [6.5, 0, 1.5]],
    answer: [[0, 4, 0.5], [0.5, 4, 0.25], [0.75, 6, 0.75], [2, 7, 0.5], [2.5, 6, 0.5], [3, 4, 1], [4, 3, 0.5], [4.5, 2, 0.5], [5, 0, 1], [6, -1, 0.5], [6.5, 0, 1.5]],
  },
  island: {
    title: 'Island Hopper', bpm: 100, key: 65, mode: 'major', prog: [[5], [3], [0], [4]],
    drums: { k: 'x...x...x...x...', c: '....x.......x...', h: '..x...x...x...x.', r: '...x..x....x..x.' },
    bass: [[0, 0, 3], [3, 0, 1], [6, 7, 2], [10, 0, 2], [13, 12, 2]], bassTone: 'pluck',
    chords: 'stab', stabSteps: [2, 6, 10, 14], stabTone: 'marimba', pad: true, lead: 'marimba',
    hook: [[0, 4, 0.5], [0.5, 4, 0.5], [1.5, 5, 0.5], [2, 4, 0.5], [2.5, 2, 1], [3.5, 0, 0.5], [4, 1, 0.5], [4.5, 2, 0.5], [5, 4, 0.5], [5.5, 2, 1], [7, 1, 1]],
    answer: [[0, 4, 0.5], [0.5, 4, 0.5], [1.5, 5, 0.5], [2, 4, 0.5], [2.5, 2, 1], [3.5, 0, 0.5], [4, 1, 0.5], [4.5, 2, 0.5], [5, 4, 0.5], [5.5, 5, 0.5], [6, 4, 2]],
  },
  disco: {
    title: 'Disco Diamonds', bpm: 122, key: 57, mode: 'minor', prog: [[0, 7], [6], [5, 7], [6]],
    drums: { k: 'x...x...x...x...', c: '....x.......x...', h: 'x.o.x.o.x.o.x.o.', o: '..x...x...x...x.' },
    bass: [[0, 0, 1], [2, 12, 1], [4, 0, 1], [6, 12, 1], [8, 0, 1], [10, 12, 1], [12, 0, 1], [14, 12, 1]], bassTone: 'synth',
    chords: 'pad', pad: true, stabSteps: [6, 14], stabTone: 'saw', lead: 'saw',
    hook: [[0, 7, 0.5], [0.5, 7, 0.5], [1, 6, 0.5], [1.5, 7, 1], [3, 4, 1], [4, 5, 0.5], [4.5, 5, 0.5], [5, 4, 0.5], [5.5, 5, 1], [7, 2, 1]],
    answer: [[0, 7, 0.5], [0.5, 7, 0.5], [1, 9, 0.5], [1.5, 8, 1], [3, 7, 1], [4, 6, 0.5], [4.5, 5, 0.5], [5, 4, 1], [6, 2, 0.5], [6.5, 0, 1.5]],
  },
  drive: {
    title: 'Midnight Drive', bpm: 88, key: 62, mode: 'minor', prog: [[0], [5], [2], [6]],
    drums: { k: 'x.......x.x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
    bass: [[0, 0, 2], [2, 0, 2], [4, 0, 2], [6, 0, 2], [8, 0, 2], [10, 0, 2], [12, 0, 2], [14, 12, 2]], bassTone: 'synth',
    chords: 'pad', pad: true, lead: 'saw', soft: true,
    hook: [[0, 4, 1], [1, 2, 0.5], [1.5, 4, 1.5], [3, 5, 1], [4, 4, 1.5], [5.5, 2, 0.5], [6, 0, 2]],
    answer: [[0, 4, 1], [1, 5, 0.5], [1.5, 7, 1.5], [3, 6, 1], [4, 5, 1], [5, 4, 1], [6, 2, 2]],
  },
  bossa: {
    title: 'Bossa Royale', bpm: 132, key: 60, mode: 'major', prog: [[1, 7], [4, 7], [0, 7], [0, 7]],
    drums: { k: 'x.....x.x.....x.', r: 'x..x..x...x..x..', h: 'o.o.o.o.o.o.o.o.' },
    bass: [[0, 0, 3], [6, 7, 2], [8, 0, 3], [14, 7, 2]], bassTone: 'pluck',
    chords: 'stab', stabSteps: [0, 3, 6, 10, 12], stabTone: 'nylon', lead: 'whistle',
    hook: [[0, 4, 1.5], [1.5, 2, 0.5], [2, 1, 1], [3, 2, 1], [4, 4, 1], [5, 5, 0.5], [5.5, 4, 0.5], [6, 2, 2]],
    answer: [[0, 4, 1.5], [1.5, 6, 0.5], [2, 5, 1], [3, 4, 1], [4, 2, 1], [5, 1, 1], [6, 0, 2]],
  },
  stakes: {
    title: 'High Stakes', bpm: 140, key: 55, mode: 'minor', prog: [[0], [0], [5], [6]],
    drums: { k: 'x.........x.....', s: '........x.......', h: 'x.x.x.x.x.x.xxxx' },
    bass: [[0, 0, 6], [10, 0, 2], [12, 3, 4]], bassTone: '808',
    chords: 'pad', pad: true, lead: 'bell',
    hook: [[0, 7, 0.5], [0.5, 6, 0.5], [1, 4, 1], [2.5, 3, 0.5], [3, 4, 1], [4, 7, 0.5], [4.5, 6, 0.5], [5, 4, 0.5], [5.5, 6, 0.5], [6, 7, 2]],
    answer: [[0, 7, 0.5], [0.5, 6, 0.5], [1, 4, 1], [2.5, 3, 0.5], [3, 4, 1], [4, 4, 0.5], [4.5, 3, 0.5], [5, 2, 0.5], [5.5, 1, 0.5], [6, 0, 2]],
  },
  bigband: {
    title: 'Big Band Bluff', bpm: 150, key: 58, mode: 'major', prog: [[0, 7], [5, 7], [1, 7], [4, 7]], swing: 0.18,
    drums: { k: 'o.......o.......', s: '....o.......o...', ride: 'x...x.x.x...x.x.' },
    bass: [[0, 0, 4], [4, 4, 4], [8, 7, 4], [12, 9, 4]], bassTone: 'pluck',
    chords: 'stab', stabSteps: [6, 14], stabTone: 'brass', lead: 'brass',
    hook: [[0, 0, 0.5], [0.5, 2, 0.5], [1, 4, 0.5], [1.5, 5, 0.5], [2, 6, 1], [3, 4, 1], [4, 5, 0.5], [4.5, 4, 0.5], [5, 2, 0.5], [5.5, 0, 0.5], [6, 1, 2]],
    answer: [[0, 0, 0.5], [0.5, 2, 0.5], [1, 4, 0.5], [1.5, 5, 0.5], [2, 6, 1], [3, 4, 1], [4, 7, 1], [5, 6, 0.5], [5.5, 4, 0.5], [6, 7, 2]],
  },
  moonlit: {
    title: 'Moonlit', bpm: 76, key: 64, mode: 'major', prog: [[0, 7], [3, 7], [5, 7], [4]],
    drums: { k: 'x.......x.......', r: '....o.......o...', h: 'o.o.o.o.o.o.o.o.' },
    bass: [[0, 0, 8], [8, 0, 8]], bassTone: 'synth',
    chords: 'pad', pad: true, lead: 'bell', soft: true,
    hook: [[0, 4, 1], [1, 6, 1], [2, 7, 2], [4, 6, 1], [5, 4, 1], [6, 2, 2]],
    answer: [[0, 4, 1], [1, 6, 1], [2, 9, 2], [4, 8, 1], [5, 7, 1], [6, 4, 2]],
  },
  anthem: {
    title: 'Royal Flush Anthem', bpm: 126, key: 62, mode: 'major', prog: [[5], [3], [0], [4]],
    drums: { k: 'x...x...x...x...', c: '....x.......x...', h: 'o.x.o.x.o.x.o.x.', o: '..x...x...x...x.' },
    bass: [[0, 0, 2], [2, 0, 2], [4, 0, 2], [6, 0, 2], [8, 0, 2], [10, 0, 2], [12, 0, 2], [14, 0, 2]], bassTone: 'synth',
    chords: 'pad', pad: true, stabSteps: [2, 6, 10, 14], stabTone: 'saw', lead: 'saw',
    hook: [[0, 2, 0.5], [0.5, 2, 0.5], [1, 4, 0.5], [1.5, 2, 0.5], [2, 7, 1], [3, 6, 0.5], [3.5, 4, 0.5], [4, 4, 0.5], [4.5, 4, 0.5], [5, 5, 0.5], [5.5, 4, 0.5], [6, 2, 1], [7, 1, 1]],
    answer: [[0, 2, 0.5], [0.5, 2, 0.5], [1, 4, 0.5], [1.5, 2, 0.5], [2, 7, 1], [3, 6, 0.5], [3.5, 4, 0.5], [4, 4, 0.5], [4.5, 5, 0.5], [5, 4, 0.5], [5.5, 2, 0.5], [6, 4, 2]],
  },
};

// everything that can play, in playlist order: the four originals first
const PLAYLIST = {
  lounge: 'Lounge', floor: 'Casino Floor', lofi: 'Study Beats', neon: 'Neon Nights',
  ...Object.fromEntries(Object.entries(SONGS).map(([id, s]) => [id, s.title])),
};

module.exports = { SONGS, PLAYLIST };
