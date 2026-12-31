{
  const { CRICKET, CLOCK, checkout, checkSum, replay, dartName, label } = Darts;
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const dec = (a, b, f = 1, n = 1) => b ? (a / b * f).toFixed(n).replace('.', ',') : '–';

  /* ---------- Speicher ---------- */
  const KEY = 'darts-zaehler-v1';
  let db = {
    roster: ['Spieler 1', 'Spieler 2'], picked: ['Spieler 1', 'Spieler 2'],
    cfg: { mode: 'x01', start: 501, in: 'single', out: 'double', legs: 1, sets: 1, cut: false },
    input: { x01: 'board', cricket: 'pad', clock: 'board' }, voice: true, match: null, history: [],
  };
  try { db = { ...db, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch {}
  let saveFailed = false;
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(db)); }
    catch { if (!saveFailed) toast('Speichern ist in diesem Browser nicht möglich'); saveFailed = true; }
  };

  let view = 'setup', mult = 1, typed = '';
  let st = db.match ? replay(db.match) : null;

  /* ---------- Hinweise und Ansage ---------- */
  let timer;
  function toast(text) {
    const t = $('#toast');
    t.textContent = text; t.classList.add('show');
    clearTimeout(timer); timer = setTimeout(() => t.classList.remove('show'), 1900);
  }
  function say(text) {
    if (!db.voice || !('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'de-DE';
    speechSynthesis.speak(u);
  }
  let lock = null;
  async function keepAwake() {
    if (view !== 'game') { lock?.release().catch(() => {}); lock = null; return; }
    if (lock && !lock.released) return;
    try { lock = await navigator.wakeLock.request('screen'); } catch {}
  }

  /* ---------- Spielablauf ---------- */
  function start(cfg) {
    db.match = { id: Date.now(), cfg, events: [] };
    st = replay(db.match);
    typed = ''; mult = 1; view = 'game';
    save(); render(); scrollTo(0, 0);
    say(`${cfg.players[0]} beginnt`);
  }

  function push(e) {
    if (!st || st.winner !== null) return;
    db.match.events.push(e);
    st = replay(db.match);
    typed = ''; mult = 1;
    const n = st.note, who = n && st.players[n.who].name;
    if (n?.type === 'bust') { toast('Überworfen'); say('Überworfen'); }
    else if (n?.type === 'leg') { toast(`Leg für ${who}`); say(`Leg für ${who}`); }
    else if (n?.type === 'set') { toast(`Satz für ${who}`); say(`Satz für ${who}`); }
    else if (n?.type === 'match') say(`Spiel gewonnen, ${who}`);
    else if (n?.type === 'visit' && st.cfg.mode === 'x01') {
      const p = st.players[st.cur];
      say(n.pts + (checkout(p.score, 3, st.cfg.out) ? `. ${p.name}, Rest ${p.score}` : ''));
    }
    record(); save(); render();
  }

  function undo() {
    if (!db.match?.events.length) return;
    db.match.events.pop();
    st = replay(db.match);
    typed = ''; mult = 1;
    record(); save(); render();
  }

  // Beendete Spiele stehen im Verlauf; Rückgängig nimmt sie wieder heraus.
  function record() {
    const { id, cfg } = db.match;
    db.history = db.history.filter(h => h.id !== id);
    if (st.winner !== null) db.history.unshift({
      id, date: Date.now(), mode: cfg.mode, label: label(cfg), winner: st.winner, setsPlayed: cfg.sets > 1,
      players: st.players.map(p => ({ name: p.name, sets: p.sets, legs: p.stats.legs, stats: p.stats })),
    });
  }

  function sumEnter(value) {
    const s = value ?? Number(typed || 0);
    if (st.visit.length) return toast('Erst die laufende Aufnahme beenden');
    const err = checkSum(st, s);
    if (err) { typed = ''; render(); return toast(err); }
    if (s !== st.players[st.cur].score) return push({ s, d: 3 });
    const min = [1, 2, 3].find(n => checkout(s, n, st.cfg.out));
    ask(`Checkout ${s}!`, '<p>Wie viele Darts hast du gebraucht?</p>',
      [1, 2, 3].filter(n => n >= min).map(n => [String(n), () => push({ s, d: n }), 'go']).concat([['Abbrechen', () => {}]]));
  }

  /* ---------- Dialog ---------- */
  let dlgActs = [];
  function ask(title, body, acts) {
    dlgActs = acts;
    const d = $('#dlg');
    d.innerHTML = `<h1>${esc(title)}</h1>${body}<div class="row">${acts.map(([t, , c], i) => `<button data-a="dlg" data-v="${i}" class="${c || ''}">${esc(t)}</button>`).join('')}</div>`;
    if (!d.open) d.showModal();
  }
  // Das Endergebnis braucht eine Entscheidung, Escape schließt es nicht.
  $('#dlg').addEventListener('cancel', e => { if (view === 'game' && st?.winner !== null) e.preventDefault(); });

  /* ---------- Statistik ---------- */
  const avg = x => dec(x.pts, x.darts, 3);
  const mpr = x => dec(x.marks, x.darts, 3, 2);
  const quote = x => x.sum || !x.opp ? '–' : `${dec(x.co, x.opp, 100, 0)} %`;
  const COLS = {
    x01: [['Ø 3 Darts', avg], ['Ø erste 9', x => dec(x.f9p, x.f9d, 3)], ['Beste Aufn.', x => x.hv], ['Bestes Finish', x => x.hf || '–'], ['Checkout', quote], ['60+', x => x.c60 || 0], ['100+', x => x.c100], ['140+', x => x.c140], ['180', x => x.c180], ['Darts', x => x.darts]],
    cricket: [['Marks / Aufn.', mpr], ['Marks', x => x.marks], ['Darts', x => x.darts]],
    clock: [['Trefferquote', x => x.darts ? dec(x.hits, x.darts, 100, 0) + ' %' : '–'], ['Treffer', x => x.hits], ['Darts', x => x.darts]],
  };
  // Zeilen sind Kennzahlen, Spalten sind Spieler: so passt es aufs Handy.
  const matchTable = (mode, players) => `<div class="scroll"><table><tr><th></th>${players.map(p => `<th>${esc(p.name)}</th>`).join('')}</tr>
    <tr><td>Legs gewonnen</td>${players.map(p => `<td>${p.stats.legs}</td>`).join('')}</tr>
    ${COLS[mode].map(([t, f]) => `<tr><td>${t}</td>${players.map(p => `<td>${f(p.stats)}</td>`).join('')}</tr>`).join('')}</table></div>`;

  function totals(mode) {
    const all = new Map();
    for (const h of db.history.filter(h => h.mode === mode)) h.players.forEach((p, i) => {
      const t = all.get(p.name) || { name: p.name, games: 0, wins: 0, played: 0, stats: Darts.newStats() };
      t.games++; if (i === h.winner) t.wins++;
      for (const k in t.stats) t.stats[k] = k === 'sum' ? t.stats.sum || p.stats.sum
        : k === 'hv' || k === 'hf' ? Math.max(t.stats[k], p.stats[k]) : t.stats[k] + (p.stats[k] || 0); // ältere Spiele kennen neue Werte nicht
      t.played += h.players.reduce((a, q) => a + q.stats.legs, 0);
      all.set(p.name, t);
    });
    return [...all.values()].sort((a, b) => b.wins - a.wins || a.games - b.games);
  }

  /* ---------- Startseite ---------- */
  const MODES = { x01: 'X01', cricket: 'Cricket', clock: 'Rund um die Uhr' };
  const nav = () => `<header class="top"><h1>Darts Zähler</h1><nav class="row">${[['setup', 'Spiel'], ['stats', 'Statistik'], ['history', 'Verlauf']]
    .map(([v, t]) => `<button data-a="view" data-v="${v}" aria-pressed="${view === v}">${t}</button>`).join('')}</nav></header>`;
  const choice = (title, key, opts) => `<div class="opt"><span class="dim">${title}</span><div class="row" role="group" aria-label="${title}">${opts
    .map(([v, t = v]) => `<button data-a="cfg" data-k="${key}" data-v='${JSON.stringify(v)}' aria-pressed="${db.cfg[key] === v}">${t}</button>`).join('')}</div></div>`;

  function setupView() {
    const c = db.cfg, open = st && st.winner === null;
    return `<div class="page">${nav()}
    ${open ? `<section class="resume"><p><b>Laufendes Spiel</b><br>${esc(label(st.cfg))} mit ${esc(st.cfg.players.join(', '))}</p><div class="row"><button class="flat" data-a="drop">Verwerfen</button><button class="go" data-a="resume">Weiterspielen</button></div></section>` : ''}
    <div class="setup"><section><h2>Wer spielt?</h2>
      <div class="row">${db.roster.map((n, i) => {
        const k = db.picked.indexOf(n);
        return `<span class="chip"><button data-a="pick" data-v="${i}" aria-pressed="${k >= 0}">${k >= 0 ? `<i>${k + 1}.</i>` : ''}${esc(n)}</button>${k < 0 ? `<button data-a="del" data-v="${i}" aria-label="${esc(n)} löschen">×</button>` : ''}</span>`;
      }).join('')}</div>
      <form class="add" id="add"><input id="name" maxlength="16" placeholder="Neuer Name" aria-label="Neuer Name" autocomplete="off"><button>Hinzufügen</button></form>
      <div class="row"><button data-a="shuffle" ${db.picked.length < 2 ? 'disabled' : ''}>Reihenfolge auslosen</button></div>
      <p class="dim" style="margin-top:12px">Die Nummer zeigt die Wurfreihenfolge. Bis zu 8 Spieler.</p>
    </section><section><h2>Was spielt ihr?</h2>
      ${choice('Spielart', 'mode', Object.entries(MODES))}
      ${c.mode === 'x01' ? choice('Startpunkte', 'start', [[101], [301], [401], [501], [601], [701], [801], [901], [1001]]) + choice('Beginnen mit', 'in', [['single', 'Beliebig'], ['double', 'Double In'], ['master', 'Master In']]) + choice('Beenden mit', 'out', [['single', 'Beliebig'], ['double', 'Double Out'], ['master', 'Master Out']]) : ''}
      ${c.mode === 'cricket' ? choice('Punkte', 'cut', [[false, 'Standard'], [true, 'Cut-Throat']]) + `<p class="dim" style="margin-bottom:16px">${c.cut ? 'Punkte bekommen die Gegner, die das Feld noch offen haben. Wenigste Punkte gewinnen.' : '20 bis 15 und Bull je dreimal treffen. Danach zählen Punkte, solange ein Gegner das Feld offen hat.'}</p>` : ''}
      ${c.mode === 'clock' ? '<p class="dim" style="margin-bottom:16px">Der Reihe nach 1 bis 20 und Bull treffen. Doppel und Triple zählen als Treffer.</p>' : ''}
      ${choice('Legs zum Satzgewinn', 'legs', [[1], [2], [3], [4], [5]])}${choice('Sätze zum Sieg', 'sets', [[1], [2], [3]])}
      <button class="go start" data-a="start" ${db.picked.length ? '' : 'disabled'}>${db.picked.length ? 'Game on' : 'Wähle mindestens einen Spieler'}</button>
    </section></div></div>`;
  }

  let statMode = db.cfg.mode;
  const pageStats = () => {
    const rows = totals(statMode);
    return `<div class="page">${nav()}<div class="row" style="margin-bottom:16px">${Object.entries(MODES).map(([v, t]) => `<button data-a="smode" data-v="${v}" aria-pressed="${statMode === v}">${t}</button>`).join('')}</div>
    ${rows.length ? `<div class="scroll"><table><tr><th>Spieler</th><th>Siege</th><th>Spiele</th><th>Legquote</th>${COLS[statMode].map(c => `<th>${c[0]}</th>`).join('')}</tr>${rows.map(r => `<tr><td>${esc(r.name)}</td><td>${r.wins}</td><td>${r.games}</td><td>${dec(r.stats.legs, r.played, 100, 0)} %</td>${COLS[statMode].map(c => `<td>${c[1](r.stats)}</td>`).join('')}</tr>`).join('')}</table></div>` : `<p class="empty">Noch kein beendetes Spiel in ${MODES[statMode]}. Nach dem ersten Sieg stehen hier Siege und Durchschnittswerte aller Spieler.</p>`}</div>`;
  };
  const pageHistory = () => `<div class="page">${nav()}${db.history.length ? db.history.map(h => `<article class="hist"><div><b>${esc(h.players[h.winner].name)} gewinnt</b><br><span class="dim">${esc(h.label)} · ${h.players.map(p => `${esc(p.name)} ${h.setsPlayed ? p.sets : p.legs}`).join(' : ')} · ${new Date(h.date).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: 'numeric' })}</span></div><button data-a="detail" data-v="${h.id}">Details</button></article>`).join('') + '<p style="margin-top:20px"><button class="flat" data-a="clear">Verlauf löschen</button></p>' : '<p class="empty">Beendete Spiele erscheinen hier mit Ergebnis und allen Werten.</p>'}</div>`;

  /* ---------- Spielansicht ---------- */
  const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  const R = [30, 88, 116, 150, 178]; // Doppel- und Triplering breiter als echt, damit man sie trifft
  const pt = (r, deg) => { const a = (deg - 90) * Math.PI / 180; return `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`; };
  const ring = (i, r0, r1) => { const a = i * 18 - 9, b = a + 18; return `M${pt(r0, a)}L${pt(r1, a)}A${r1} ${r1} 0 0 1 ${pt(r1, b)}L${pt(r0, b)}A${r0} ${r0} 0 0 0 ${pt(r0, a)}Z`; };
  function board() {
    const { mode } = st.cfg, p = st.players[st.cur];
    const dim = n => mode === 'cricket' ? !CRICKET.includes(n) : mode === 'clock' ? n !== CLOCK[p.pos] : false;
    const cls = n => dim(n) ? ' class="off"' : '';
    return `<svg class="board" viewBox="-208 -208 416 416" role="group" aria-label="Dartscheibe zum Antippen. Der Zahlenring zählt als Fehlwurf.">
      <circle r="207" fill="var(--black)" data-n="0" data-m="1"/>
      ${ORDER.map((n, i) => {
        const a = i % 2 ? 'var(--cream)' : '#23201c', b = i % 2 ? 'var(--green)' : 'var(--red)';
        return `<g${cls(n)}>${[[R[0], R[1], 1, a], [R[1], R[2], 3, b], [R[2], R[3], 1, a], [R[3], R[4], 2, b]].map(([x, y, m, f]) => `<path d="${ring(i, x, y)}" fill="${f}" stroke="#9c9482" stroke-width=".8" data-n="${n}" data-m="${m}"/>`).join('')}</g><text${cls(n)} x="${pt(193, i * 18).replace(' ', '" y="')}">${n}</text>`;
      }).join('')}
      <g${cls(25)}><circle r="30" fill="var(--green)" stroke="#9c9482" data-n="25" data-m="1"/><circle r="15" fill="var(--red)" stroke="#9c9482" data-n="25" data-m="2"/></g></svg>`;
  }
  function pad() {
    const nums = st.cfg.mode === 'cricket' ? CRICKET.slice(0, 6) : [...Array(20).keys()].map(i => i + 1);
    return `<div class="pad ${st.cfg.mode}"><button class="mul w" data-a="mult" data-v="2" aria-pressed="${mult === 2}">Double</button><button class="mul w" data-a="mult" data-v="3" aria-pressed="${mult === 3}">Triple</button><button data-n="0" data-m="1">Miss</button>
      ${nums.map(n => `<button data-n="${n}">${['', '', 'D', 'T'][mult === 1 ? 0 : mult]}${n}</button>`).join('')}
      <button class="bull" data-n="25" ${mult === 3 ? 'disabled' : ''}>${mult === 2 ? 'Bull 50' : 'Bull 25'}</button></div>`;
  }
  const sumPad = () => `<div class="pad sum"><output>${typed || '0'}</output><div class="quick">${[26, 41, 45, 60, 85, 100, 140, 180].map(n => `<button data-a="quick" data-v="${n}">${n}</button>`).join('')}</div>
    ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-a="digit" data-v="${n}">${n}</button>`).join('')}<button data-a="back" aria-label="Ziffer löschen">←</button><button data-a="digit" data-v="0">0</button><button class="go" data-a="enter">OK</button></div>`;

  const MARK = ['', '<path d="M4 18 18 4"/>', '<path d="M4 18 18 4M4 4l14 14"/>', '<path d="M6 16 16 6M6 6l10 10"/><circle cx="11" cy="11" r="9.5"/>'];
  const crTable = () => `<table class="cr"><tr><th></th>${st.players.map((p, i) => `<th class="${i === st.cur ? 'on' : ''}">${esc(p.name)}</th>`).join('')}</tr>${CRICKET.map(n => `<tr class="${st.players.every(p => p.marks[n] === 3) ? 'shut' : ''}"><td>${n === 25 ? 'Bull' : n}</td>${st.players.map((p, i) => `<td class="${i === st.cur ? 'on' : ''}"><svg viewBox="0 0 22 22" role="img" aria-label="${p.marks[n]} Treffer">${MARK[p.marks[n]]}</svg></td>`).join('')}</tr>`).join('')}</table>`;

  // X01: die letzten Aufnahmen des Legs, neueste rechts, × = überworfen
  const lastText = p => !p.last ? '' : st.cfg.mode === 'x01' ? p.log.slice(st.players.length > 2 ? -3 : -6).join('  ') : p.last.darts.map(dartName).join(' ');

  function gameView() {
    const { cfg, players } = st, N = players.length, me = players[st.cur], x01 = cfg.mode === 'x01';
    const mode = !x01 && db.input[cfg.mode] === 'sum' ? 'pad' : db.input[cfg.mode];
    const way = x01 && me.open ? checkout(me.score, 3 - st.visit.length, cfg.out) : null;
    const info = x01
      ? (!me.open ? `<b>${cfg.in === 'master' ? 'Master In</b>erst Doppel oder Triple treffen' : 'Double In</b>erst ein Doppel treffen'}` : way ? `<b>${way.map(dartName).join('  ')}</b>Checkout-Weg` : `<b>${st.before.score - me.score}</b>diese Aufnahme`)
      : cfg.mode === 'clock' ? `<b>${me.pos === 20 ? 'Bull' : me.pos + 1}</b>nächstes Feld` : `<b>${esc(me.name)}</b>ist dran`;
    const card = (p, i) => {
      const big = cfg.mode === 'clock' ? (p.pos >= 20 ? (p.pos > 20 ? '✓' : 'Bull') : p.pos + 1) : p.score;
      const won = [cfg.sets > 1 && `Sätze ${p.sets}`, cfg.legs > 1 && `Legs ${p.legs}`].filter(Boolean).join(' · ');
      const val = x01 ? `Ø ${avg(p.stats)}` : cfg.mode === 'cricket' ? `MPR ${mpr(p.stats)}` : `Darts ${p.stats.darts}`;
      return `<div class="card ${i === st.cur ? 'on' : ''}" ${i === st.cur ? 'aria-current="true"' : ''}><b>${esc(p.name)}</b><span class="num">${big}</span>${won ? `<small>${won}</small>` : ''}<small>${val}</small><small>${lastText(p) || '&nbsp;'}</small></div>`;
    };
    return `<div class="game"><header class="bar"><button class="flat" data-a="view" data-v="setup">Menü</button><p class="dim">${esc(label(cfg))}</p><button class="flat" data-a="voice">Ansage ${db.voice ? 'an' : 'aus'}</button><button data-a="undo" ${db.match.events.length ? '' : 'disabled'}>Wurf zurück</button></header>
      <div class="left"><div class="cards ${N > 2 ? 'many' : ''}" style="--c:${N > 4 ? 4 : N}">${players.map(card).join('')}</div>${cfg.mode === 'cricket' ? crTable() : ''}</div>
      <div class="right"><div class="visit">${[0, 1, 2].map(i => `<span class="${st.visit[i] ? 'in' : ''}">${st.visit[i] ? dartName(st.visit[i]) : ''}</span>`).join('')}<p>${info}</p></div>
      <div class="tabs">${[['board', 'Scheibe'], ['pad', 'Tasten'], ...(x01 ? [['sum', 'Summe']] : [])].map(([v, t]) => `<button data-a="input" data-v="${v}" aria-pressed="${mode === v}">${t}</button>`).join('')}</div>
      ${mode === 'board' ? board() : mode === 'pad' ? pad() : sumPad()}
      ${mode === 'sum' ? '<button data-a="bust">Überworfen</button>' : '<button data-a="miss">Restliche Darts daneben</button>'}</div></div>`;
  }

  /* ---------- Darstellung und Bedienung ---------- */
  function render() {
    $('#app').innerHTML = { setup: setupView, stats: pageStats, history: pageHistory, game: gameView }[view]();
    keepAwake();
    if (view === 'game' && st.winner !== null) {
      const cfg = st.cfg;
      ask(`${st.players[st.winner].name} gewinnt!`, matchTable(cfg.mode, st.players), [
        ['Revanche', () => start({ ...cfg, players: [...cfg.players.slice(1), cfg.players[0]] }), 'go'],
        ['Menü', () => { view = 'setup'; render(); }],
        ['Letzten Wurf zurück', undo],
      ]);
    }
  }

  const acts = {
    view: v => { view = v; render(); scrollTo(0, 0); },
    resume: () => { view = 'game'; render(); scrollTo(0, 0); },
    drop: () => ask('Spiel verwerfen?', '<p>Der Spielstand geht verloren.</p>', [['Verwerfen', () => { db.match = st = null; save(); render(); }, 'go'], ['Behalten', () => {}]]),
    cfg: (v, b) => { db.cfg = { ...db.cfg, [b.dataset.k]: JSON.parse(v) }; save(); render(); },
    pick: v => {
      const n = db.roster[v];
      if (db.picked.includes(n)) db.picked = db.picked.filter(x => x !== n);
      else if (db.picked.length < 8) db.picked.push(n);
      else return toast('Höchstens 8 Spieler');
      save(); render();
    },
    del: v => { db.roster.splice(v, 1); save(); render(); },
    shuffle: () => {
      const a = db.picked;
      for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
      save(); render(); toast(`${a[0]} fängt an`);
    },
    start: () => {
      const go = () => start({ ...db.cfg, players: [...db.picked] });
      if (st && st.winner === null && db.match.events.length) ask('Neues Spiel starten?', '<p>Das laufende Spiel wird verworfen.</p>', [['Neu starten', go, 'go'], ['Abbrechen', () => {}]]);
      else go();
    },
    smode: v => { statMode = v; render(); },
    detail: v => { const h = db.history.find(h => h.id === +v); ask(`${h.players[h.winner].name} gewinnt`, matchTable(h.mode, h.players), [['Schließen', () => {}]]); },
    clear: () => ask('Verlauf löschen?', '<p>Alle Spiele und Statistiken werden entfernt.</p>', [['Löschen', () => { db.history = []; save(); render(); }, 'go'], ['Behalten', () => {}]]),
    dlg: v => { const f = dlgActs[v][1]; $('#dlg').close(); f(); },
    undo,
    voice: () => { db.voice = !db.voice; if (!db.voice) window.speechSynthesis?.cancel(); save(); render(); },
    input: v => {
      if (v === 'sum' && st.visit.length) return toast('Erst die laufende Aufnahme beenden');
      db.input = { ...db.input, [st.cfg.mode]: v }; typed = ''; mult = 1; save(); render();
    },
    mult: v => { mult = mult === +v ? 1 : +v; render(); },
    digit: v => { const t = String(Number(typed + v)); if (+t <= 180) { typed = t; render(); } },
    back: () => { typed = typed.slice(0, -1); render(); },
    quick: v => sumEnter(+v),
    enter: () => sumEnter(),
    bust: () => st.visit.length ? toast('Erst die laufende Aufnahme beenden') : push({ bust: true }),
    miss: () => { for (let i = st.visit.length; i < 3; i++) push({ n: 0, m: 1 }); },
  };

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-a],[data-n]');
    if (!b || b.disabled) return;
    $('#toast').classList.remove('show');
    if (b.dataset.n) return push({ n: +b.dataset.n, m: +b.dataset.m || mult });
    acts[b.dataset.a](b.dataset.v, b);
  });
  document.addEventListener('submit', e => {
    e.preventDefault();
    const name = $('#name').value.trim();
    if (!name) return;
    if (db.roster.some(n => n.toLowerCase() === name.toLowerCase())) return toast(`${name} gibt es schon`);
    db.roster.push(name);
    if (db.picked.length < 8) db.picked.push(name);
    save(); render(); $('#name').focus();
  });
  document.addEventListener('keydown', e => {
    if (view !== 'game' || $('#dlg').open || e.ctrlKey || e.metaKey || e.altKey || st.cfg.mode !== 'x01' || db.input.x01 !== 'sum') return;
    if (/^\d$/.test(e.key)) acts.digit(e.key);
    else if (e.key === 'Backspace') acts.back();
    else if (e.key === 'Enter' && typed) { e.preventDefault(); acts.enter(); }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) keepAwake(); });

  if (st && st.winner === null) view = 'game';
  render();

  // Offline-Betrieb und Installation, nur wenn die App als eigene Seite läuft.
  if ('serviceWorker' in navigator && window.top === window) navigator.serviceWorker.register('sw.js').catch(() => {});
}
