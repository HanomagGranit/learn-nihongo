// Spiellogik ohne Oberfläche. Ein Match ist {cfg, events}; der Spielstand wird
// immer durch Abspielen aller Würfe berechnet. "Rückgängig" entfernt den letzten Wurf.
// Wurf: {n: Feld 0-20|25, m: 1|2|3}   Aufnahme als Summe: {s: Punkte, d: Anzahl Darts}   Überworfen: {bust: true}
const Darts = (() => {
  const CRICKET = [20, 19, 18, 17, 16, 15, 25];
  const CLOCK = [...Array(20).keys()].map(i => i + 1).concat(25);
  const DOUBLES = [20, 16, 8, 12, 10, 18, 4, 6, 2, 14, 9, 7, 5, 3, 1, 11, 13, 15, 17, 19];

  const ALL = [];
  for (let n = 1; n <= 20; n++) for (const m of [1, 2, 3]) ALL.push({ n, m, p: n * m });
  ALL.push({ n: 25, m: 1, p: 25 }, { n: 25, m: 2, p: 50 });

  const HIGH_FIRST = [...ALL].reverse();

  const canEnd = (d, out) => out === 'single' ? d.n > 0 : out === 'master' ? d.m > 1 : d.m === 2;
  const oneDart = (rest, out) => ALL.some(d => d.p === rest && canEnd(d, out));

  // Checkout-Vorschlag: wenige Darts und beliebte Doppel sind "billig".
  const setupCost = d => d.n === 25 ? (d.m === 1 ? 8 : 12) : d.m === 1 ? 1 + (20 - d.n) * .05 : d.m === 3 ? 4 + (20 - d.n) * .7 : 25;
  const endCost = d => d.m === 1 ? 0 : d.m === 3 ? 6 + (20 - d.n) * .3 : d.n === 25 ? 14 : DOUBLES.indexOf(d.n) * .6;
  const memo = {};
  function checkout(rest, darts, out) {
    const key = [rest, darts, out].join();
    if (key in memo) return memo[key];
    let best = null, cost = Infinity;
    const walk = (left, path, c) => {
      for (const d of ALL) if (d.p === left && canEnd(d, out) && c + endCost(d) < cost - 1e-9) {
        cost = c + endCost(d); best = [...path, d];
      }
      if (path.length + 1 < darts) for (const d of HIGH_FIRST) {
        const next = c + 10 + setupCost(d);
        if (d.p < left && next < cost - 1e-9) walk(left - d.p, [...path, d], next);
      }
    };
    if (rest > 0 && rest <= 60 * darts) walk(rest, [], 0);
    return memo[key] = best;
  }

  const sums = new Set([0]);
  for (let i = 0; i < 3; i++) for (const s of [...sums]) for (const d of ALL) sums.add(s + d.p);

  // Prüft eine eingegebene Summe. Liefert Fehlertext oder null.
  function checkSum(st, s) {
    if (!sums.has(s)) return `${s} ist mit drei Darts nicht möglich`;
    const p = st.players[st.cur];
    if (s === p.score && !checkout(s, 3, st.cfg.out)) return `${s} ist mit dieser Regel nicht checkbar`;
    return null;
  }

  const newStats = () => ({ darts: 0, pts: 0, f9d: 0, f9p: 0, hv: 0, hf: 0, c60: 0, c100: 0, c140: 0, c180: 0, opp: 0, co: 0, sum: false, marks: 0, hits: 0, legs: 0 });

  function newLeg(st) {
    for (const p of st.players) {
      p.score = st.cfg.mode === 'x01' ? st.cfg.start : 0;
      p.open = st.cfg.in === 'single';
      p.marks = Object.fromEntries(CRICKET.map(n => [n, 0]));
      p.pos = 0; p.visits = 0; p.last = null; p.log = [];
    }
    beginVisit(st);
  }
  function beginVisit(st) {
    const p = st.players[st.cur];
    st.visit = [];
    st.before = { score: p.score, open: p.open };
  }

  function endVisit(st, { bust = false, darts = st.visit.length, sum = null } = {}) {
    const p = st.players[st.cur], x = p.stats;
    if (st.cfg.mode === 'x01') {
      if (bust) { p.score = st.before.score; p.open = st.before.open; darts = 3; }
      const pts = st.before.score - p.score;
      x.pts += pts;
      if (p.visits < 3) { x.f9d += darts; x.f9p += pts; }
      x.hv = Math.max(x.hv, pts);
      if (pts === 180) x.c180++; else if (pts >= 140) x.c140++; else if (pts >= 100) x.c100++; else if (pts >= 60) x.c60++;
      p.last = { darts: st.visit, pts, bust, sum: sum !== null };
      p.log.push(bust ? '×' : pts);
      st.note = { type: bust ? 'bust' : 'visit', who: st.cur, pts };
    } else {
      p.last = { darts: st.visit };
      st.note = { type: 'visit', who: st.cur };
    }
    x.darts += darts;
    p.visits++;
  }
  function nextPlayer(st) {
    st.cur = (st.cur + 1) % st.players.length;
    beginVisit(st);
  }

  function winLeg(st) {
    const w = st.cur, p = st.players[w], N = st.players.length;
    p.legs++; p.stats.legs++;
    let type = 'leg';
    if (p.legs >= st.cfg.legs) {
      p.sets++; type = 'set';
      if (p.sets >= st.cfg.sets) { st.winner = w; st.note = { type: 'match', who: w }; return; }
      st.players.forEach(q => q.legs = 0);
      st.setStarter = (st.setStarter + 1) % N;
      st.starter = st.setStarter;
    } else st.starter = (st.starter + 1) % N;
    st.cur = st.starter;
    newLeg(st);
    st.note = { type, who: w };
  }

  function apply(st, e) {
    if (st.winner !== null) return;
    const { cfg } = st, p = st.players[st.cur], x = p.stats;
    st.note = null;

    if (e.bust) { x.sum = true; endVisit(st, { bust: true }); return nextPlayer(st); }
    if ('s' in e) {
      x.sum = true;
      const rest = p.score - e.s;
      if (rest < 0 || (rest === 1 && cfg.out !== 'single')) { endVisit(st, { bust: true, sum: e.s }); return nextPlayer(st); }
      p.score = rest;
      if (e.s > 0) p.open = true;
      endVisit(st, { darts: e.d || 3, sum: e.s });
      if (rest === 0) { x.hf = Math.max(x.hf, e.s); x.co++; winLeg(st); } else nextPlayer(st);
      return;
    }

    const d = { n: e.n, m: e.n ? e.m : 1 };
    st.visit.push(d);
    let won = false;

    if (cfg.mode === 'x01') {
      if (p.open && oneDart(p.score, cfg.out)) x.opp++;
      if (!p.open && (d.m === 2 || (d.m === 3 && cfg.in === 'master'))) p.open = true;
      const rest = p.score - (p.open ? d.n * d.m : 0);
      const illegal = rest < 0 || (rest === 1 && cfg.out !== 'single') || (rest === 0 && !canEnd(d, cfg.out));
      if (illegal) { endVisit(st, { bust: true }); return nextPlayer(st); }
      p.score = rest;
      won = rest === 0;
      if (won) { x.co++; x.hf = Math.max(x.hf, st.before.score); }
    } else if (cfg.mode === 'cricket') {
      if (d.n in p.marks) for (let i = 0; i < d.m; i++) {
        if (p.marks[d.n] < 3) { p.marks[d.n]++; x.marks++; continue; }
        const open = st.players.filter(q => q !== p && q.marks[d.n] < 3);
        if (!open.length) break;
        x.marks++;
        if (cfg.cut) open.forEach(q => q.score += d.n); else p.score += d.n;
      }
      won = CRICKET.every(n => p.marks[n] === 3) &&
        st.players.every(q => cfg.cut ? p.score <= q.score : p.score >= q.score);
    } else if (d.n === CLOCK[p.pos]) {
      p.pos++; x.hits++;
      won = p.pos === CLOCK.length;
    }

    if (won) { endVisit(st); winLeg(st); }
    else if (st.visit.length === 3) { endVisit(st); nextPlayer(st); }
  }

  function replay({ cfg, events }) {
    const st = {
      cfg, cur: 0, starter: 0, setStarter: 0, winner: null, note: null,
      players: cfg.players.map(name => ({ name, sets: 0, legs: 0, stats: newStats() })),
    };
    newLeg(st);
    events.forEach(e => apply(st, e));
    return st;
  }

  const dartName = d => !d.n ? '0' : d.n === 25 ? (d.m === 2 ? 'Bull' : '25') : ['', '', 'D', 'T'][d.m] + d.n;
  const label = c => c.mode === 'x01'
    ? `${c.start} · ${{ double: 'Double In · ', master: 'Master In · ' }[c.in] || ''}${{ single: 'Single', double: 'Double', master: 'Master' }[c.out]} Out`
    : c.mode === 'cricket' ? (c.cut ? 'Cricket Cut-Throat' : 'Cricket') : 'Rund um die Uhr';

  return { CRICKET, CLOCK, checkout, checkSum, replay, dartName, label, newStats };
})();
if (typeof module !== 'undefined') module.exports = Darts;
