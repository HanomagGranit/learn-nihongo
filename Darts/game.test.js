// Start: node --test Darts/
const test = require('node:test'), eq = require('node:assert').deepStrictEqual;
const D = require('./game.js');
const cfg = o => ({ mode: 'x01', start: 501, in: 'single', out: 'double', legs: 1, sets: 1, players: ['A', 'B'], ...o });
const parse = s => s.split(' ').filter(Boolean).map(t => t[0] === '=' ? { s: +t.slice(1).split('/')[0], d: +t.split('/')[1] || 3 }
  : { n: +t.replace(/\D/, ''), m: { D: 2, T: 3 }[t[0]] || 1 });
const run = (o, s) => D.replay({ cfg: cfg(o), events: parse(s) });
const out = (r, n = 3, o = 'double') => D.checkout(r, n, o)?.map(D.dartName).join(' ') ?? null;

test('180 und Spielerwechsel', () => {
  const s = run({}, 'T20 T20 T20');
  eq([s.players[0].score, s.cur, s.players[0].stats.c180], [321, 1, 1]);
});
test('Neundarter gewinnt', () => {
  const s = run({}, 'T20 T20 T20 0 0 0 T20 T20 T20 0 0 0 T20 T19 D12');
  eq([s.winner, s.players[0].stats.darts, s.players[0].stats.pts, s.players[0].stats.hf], [0, 9, 501, 141]);
});
test('Überworfen: zu viel, Rest 1, ohne Doppel', () => {
  for (const t of ['1 T20', '20 20', '19 20 1'].map((x, i) => [x, [40, 41, 40][i]])) {
    const s = run({ start: t[1] }, t[0]);
    eq([s.players[0].score, s.cur, s.players[0].last.bust], [t[1], 1, true]);
  }
});
test('Single Out darf auf 1 stehen, Master Out mit Triple', () => {
  eq(run({ start: 21, out: 'single' }, '20 1').winner, 0);
  eq(run({ start: 60, out: 'master' }, 'T20').winner, 0);
  eq(run({ start: 20, out: 'master' }, '20').winner, null);
});
test('Double In, auch nach Überwerfen wieder geschlossen', () => {
  eq(run({ in: 'double' }, 'T20 D20 20').players[0].score, 441);
  const s = run({ in: 'double', start: 40 }, 'D10 T20');
  eq([s.players[0].score, s.players[0].open], [40, false]);
});
test('Summeneingabe', () => {
  eq(run({}, '=100').players[0].score, 401);
  eq(run({ start: 40 }, '=39').players[0].last.bust, true);
  eq(run({ start: 40 }, '=40/1').players[0].stats.darts, 1);
  const s = run({ start: 169 }, '');
  eq([!!D.checkSum(s, 179), !!D.checkSum(s, 169), D.checkSum(s, 180), D.checkSum(s, 0)], [true, true, null, null]);
});
test('Legs, Sätze und Anwurf wechseln', () => {
  let s = run({ start: 40, legs: 2, sets: 2 }, 'D20');
  eq([s.players[0].legs, s.cur, s.note.type], [1, 1, 'leg']);
  s = run({ start: 40, legs: 2, sets: 2 }, 'D20 0 0 0 D20');
  eq([s.players[0].sets, s.players[0].legs, s.cur, s.winner], [1, 0, 1, null]);
});
test('Cricket: Punkte, Schließen, Sieg', () => {
  let s = run({ mode: 'cricket' }, 'T20 T20 20');
  eq([s.players[0].score, s.players[0].stats.marks], [80, 7]);
  s = run({ mode: 'cricket', cut: true }, 'T20 20 0');
  eq([s.players[0].score, s.players[1].score], [0, 20]);
  s = run({ mode: 'cricket' }, 'T20 T19 T18 0 0 0 T17 T16 T15 0 0 0 D25 25');
  eq(s.winner, 0);
  s = run({ mode: 'cricket' }, 'T20 20 0 T20 T19 20 0 0 0');
  eq(s.players[1].score, 0); // 20 ist bei beiden zu
});
test('Cricket: alles zu, aber Punkterückstand gewinnt nicht', () => {
  const s = run({ mode: 'cricket' }, '0 0 0 T20 20 0 T20 T19 T18 0 0 0 T17 T16 T15 0 0 0 D25 25');
  eq(s.winner, null);
});
test('Rund um die Uhr', () => {
  eq(run({ mode: 'clock' }, '1 D2 5').players[0].pos, 2);
  eq(run({ mode: 'clock', players: ['A'] }, D.CLOCK.join(' ')).winner, 0);
});
test('Checkout-Wege', () => {
  eq([170, 167, 161, 100, 60, 50, 40, 32, 3].map(r => out(r)),
    ['T20 T20 Bull', 'T20 T19 Bull', 'T20 T17 Bull', 'T20 D20', '20 D20', '10 D20', 'D20', 'D16', '1 D1']);
  eq([169, 168, 166, 165, 163, 162, 159, 171, 1].map(r => out(r)), Array(9).fill(null));
  eq([out(100, 1), out(50, 1), out(180, 3, 'single')], [null, 'Bull', 'T20 T20 T20']);
  for (let r = 2; r <= 158; r++) eq(D.checkout(r, 3, 'double').reduce((a, d) => a + d.p, 0), r);
});
test('Checkoutquote', () => {
  const x = run({ start: 40 }, '0 20 D10').players[0].stats;
  eq([x.opp, x.co], [3, 1]);
});
test('Master In, Überworfen-Taste, letzte Aufnahmen', () => {
  eq(run({ in: 'master' }, '20 T20 20').players[0].score, 421);
  const s = D.replay({ cfg: cfg({ players: ['A'] }), events: [{ s: 60, d: 3 }, { bust: true }, { s: 100, d: 3 }] });
  eq([s.players[0].score, s.players[0].log, s.players[0].stats.darts, s.players[0].stats.c60], [341, [60, '×', 100], 9, 1]);
});
