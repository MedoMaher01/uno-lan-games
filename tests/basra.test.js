'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { BasraGame, bestCapture, MIN_PLAYERS, MAX_PLAYERS } = require('../engine/basra.js');

const P = (...names) => names.map((name, i) => ({ id: 'p' + i, name }));
const Pn = n => P(...Array.from({ length: n }, (_, i) => 'لاعب' + i));
const C = (suit, rank, copy) => ({
  id: suit[0] + rank + (copy == null ? '' : '#' + copy), suit, rank,
  ...(copy == null ? {} : { copy }),
});
// deterministic rng
const rng = seed => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const allCards = g => [...g.deck, ...g.table, ...g.players.flatMap(p => [...p.hand, ...p.captured])];
function playBotsToRoundEnd(g, guardMax = 3000) {
  let guard = 0;
  while (g.phase === 'playing' && guard++ < guardMax) {
    const cur = g.currentPlayer();
    assert.ok(!cur.removed && cur.hand.length > 0, 'turn landed on removed/empty-hand player');
    const r = g.botTakeTurn(cur.id);
    assert.ok(r.ok, r.error);
  }
  assert.notEqual(g.phase, 'playing', 'round did not finish');
  return guard;
}

test('deal: 4 each, 4 on table, no ولد/كومي on opening table', () => {
  for (let s = 1; s <= 30; s++) {
    const g = new BasraGame(P('أ', 'ب'), { rng: rng(s) });
    assert.equal(g.players[0].hand.length, 4);
    assert.equal(g.table.length, 4);
    assert.ok(g.table.every(c => c.rank !== 11 && !(c.rank === 7 && c.suit === 'diamonds')));
    const total = g.players.reduce((n, p) => n + p.hand.length, 0) + g.table.length + g.deck.length;
    assert.equal(total, 52);
  }
});

test('capture: same rank + disjoint sums, faces never in sums', () => {
  const table = [C('hearts', 8), C('clubs', 1), C('spades', 7), C('diamonds', 12), C('hearts', 3), C('clubs', 5)];
  const taken = bestCapture(C('diamonds', 8), table).map(c => c.id).sort();
  assert.deepEqual(taken, ['c1', 'c5', 'h3', 'h8', 's7']); // 8 + (1+7) + (3+5), not the بنت
  assert.deepEqual(bestCapture(C('hearts', 12), table).map(c => c.id), ['d12']);
  assert.deepEqual(bestCapture(C('hearts', 13), table), []);
});

test('ولد يقش whole table but never بصرة; كومي بصرة only when numeric sum ≤10', () => {
  const g = new BasraGame(P('أ', 'ب'), { rng: rng(7) });
  const me = g.currentPlayer();
  g.table = [C('hearts', 3)];
  me.hand = [C('spades', 11)];
  let r = g.playCard(me.id, 's11');
  assert.ok(r.ok);
  assert.equal(me.basras, 0);
  assert.equal(me.captured.length, 2);

  const g2 = new BasraGame(P('أ', 'ب'), { rng: rng(7) });
  const m2 = g2.currentPlayer();
  g2.table = [C('hearts', 3), C('clubs', 4)]; // sum 7 ≤ 10
  m2.hand = [C('diamonds', 7)];
  r = g2.playCard(m2.id, 'd7');
  assert.ok(r.ok && r.events.some(e => e.type === 'basra'));
  assert.equal(m2.basras, 1);

  const g3 = new BasraGame(P('أ', 'ب'), { rng: rng(7) });
  const m3 = g3.currentPlayer();
  g3.table = [C('hearts', 9), C('clubs', 4)]; // sum 13 > 10
  m3.hand = [C('diamonds', 7)];
  r = g3.playCard(m3.id, 'd7');
  assert.ok(r.ok);
  assert.equal(m3.basras, 0);
  assert.equal(m3.captured.length, 3);
});

test('بصرة by matching the only table card', () => {
  const g = new BasraGame(P('أ', 'ب'), { rng: rng(3) });
  const me = g.currentPlayer();
  g.table = [C('hearts', 5)];
  me.hand = [C('clubs', 5), C('spades', 2)];
  const r = g.playCard(me.id, 'c5');
  assert.ok(r.events.some(e => e.type === 'basra'));
  assert.equal(g.table.length, 0);
});

test('full round conserves 52 cards and scores majority/specials/basras', () => {
  const g = new BasraGame(P('أ', 'ب'), { rng: rng(42), targetPoints: 1000 });
  playBotsToRoundEnd(g);
  assert.equal(g.phase, 'roundOver');
  const captured = g.players.reduce((n, p) => n + p.captured.length, 0);
  assert.equal(captured, 52);
  const bd = g.lastRound.breakdown;
  const totals = Object.values(bd).reduce((s, b) => s + b.total, 0);
  const basraPts = g.players.reduce((s, p) => s + p.basras, 0) * 10;
  const majorityPts = Object.values(bd).reduce((s, b) => s + b.majority, 0);
  assert.equal(totals, 13 + basraPts + majorityPts); // 4 آص + 4 ولد + 2 + 3 = 13 specials
});

test('4 players play partnerships (seats 1+3 vs 2+4)', () => {
  const g = new BasraGame(P('أ', 'ب', 'ج', 'د'), { rng: rng(9) });
  assert.equal(g.mode, 'teams'); // default unless ffa is passed
  assert.equal(g.teams, true);
  assert.deepEqual(g.players.map(p => p.team), [0, 1, 0, 1]);
  playBotsToRoundEnd(g);
  assert.equal(g.players.reduce((n, p) => n + p.captured.length, 0), 52);
});

test('state hides other hands; public state has no me', () => {
  const g = new BasraGame(P('أ', 'ب'), { rng: rng(5) });
  const st = g.stateFor('p0');
  assert.equal(st.me.hand.length, 4);
  assert.ok(st.players.every(p => p.hand === undefined));
  assert.equal(g.publicState().me, undefined);
});

test('removePlayer mid-game advances turn / ends match at 1 left', () => {
  const g = new BasraGame(P('أ', 'ب', 'ج'), { rng: rng(11) });
  const cur = g.currentPlayer();
  assert.ok(g.removePlayer(cur.id).ok);
  assert.notEqual(g.currentPlayer().id, cur.id);
  const other = g.activePlayers().find(p => p.id !== g.currentPlayer().id);
  assert.ok(g.removePlayer(other.id).ok);
  assert.equal(g.phase, 'matchOver');
});

test('round cap: match ends at cap even below target; exact tie is a shared win', () => {
  for (const [scores, winner] of [[[80, 40], 0], [[40, 80], 1], [[55, 55], null]]) {
    const g = new BasraGame(P('أ', 'ب'), { rng: rng(3), targetPoints: 101, totalRounds: 1 });
    g.scores = { 0: scores[0], 1: scores[1] };
    // force the round to finish: empty hands/deck then score the round
    g.players.forEach(p => { p.hand = []; p.captured = []; p.basras = 0; });
    g.deck = []; g.table = [];
    g.endRound([]);
    assert.equal(g.phase, 'matchOver', JSON.stringify(scores));
    assert.equal(g.matchWinnerTeam, winner, JSON.stringify(scores));
    if (winner === null) assert.equal(g.lastRound.matchTie, true);
  }
  // no cap + below target -> next round as before
  const g = new BasraGame(P('أ', 'ب'), { rng: rng(3), targetPoints: 101 });
  g.scores = { 0: 80, 1: 40 };
  g.players.forEach(p => { p.hand = []; p.captured = []; p.basras = 0; });
  g.deck = []; g.table = [];
  g.endRound([]);
  assert.equal(g.phase, 'roundOver');
  assert.equal(g.baseState().totalRounds, 0);
});

// ---------- expanded: player counts, decks, modes ----------

test('player limits: MIN 2 MAX 12', () => {
  assert.equal(MIN_PLAYERS, 2);
  assert.equal(MAX_PLAYERS, 12);
  assert.throws(() => new BasraGame(Pn(1), { rng: rng(1) }));
  assert.throws(() => new BasraGame(Pn(13), { rng: rng(1) }));
  // spectators do not count towards the limit / deck count
  const g = new BasraGame([...Pn(4), { id: 'spec', name: 'مشاهد', role: 'spectator' }], { rng: rng(1) });
  assert.equal(g.autoDecks, 1);
  assert.equal(g.baseState().players.find(p => p.id === 'spec').team, null);
});

test('autoDecks boundaries 4/5/8/9/12 and baseState deck fields', () => {
  const cases = [[2, 1], [4, 1], [5, 2], [8, 2], [9, 3], [12, 3]];
  for (const [n, decks] of cases) {
    const g = new BasraGame(Pn(n), { rng: rng(n) });
    assert.equal(g.autoDecks, decks, `n=${n}`);
    assert.equal(g.deckCopies, decks, `n=${n}`);
    assert.equal(g.extraDecks, 0);
    assert.equal(g.totalCards, decks * 52);
    assert.ok(g.players.every(p => p.hand.length === 4), `n=${n} hands`);
    assert.equal(g.table.length, 4);
    assert.ok(g.table.every(c => c.rank !== 11 && !(c.rank === 7 && c.suit === 'diamonds')),
      `n=${n} opening table has no ولد/كومي in any copy`);
    assert.equal(allCards(g).length, decks * 52, `n=${n} conservation`);
    const st = g.baseState();
    assert.equal(st.mode, 'teams');
    assert.equal(st.teams, true);
    assert.equal(st.deckCopies, decks);
    assert.equal(st.autoDecks, decks);
    assert.equal(st.extraDecks, 0);
    assert.equal(st.totalCards, decks * 52);
    assert.deepEqual(Object.keys(st.teamScores).sort(), ['0', '1']);
    assert.equal(st.turnOrder.length, n);
  }
});

test('extraDecks adds whole decks and can never go below autoDecks', () => {
  let g = new BasraGame(Pn(4), { rng: rng(2), extraDecks: 2 });
  assert.equal(g.autoDecks, 1);
  assert.equal(g.extraDecks, 2);
  assert.equal(g.deckCopies, 3);
  assert.equal(g.totalCards, 156);
  assert.equal(allCards(g).length, 156);

  g = new BasraGame(Pn(9), { rng: rng(2), extraDecks: -5 });
  assert.equal(g.extraDecks, 0);
  assert.equal(g.deckCopies, 3, 'never below autoDecks');

  g = new BasraGame(Pn(9), { rng: rng(2), extraDecks: 'x', deckCopies: 1 });
  assert.equal(g.deckCopies, 3, 'invalid extraDecks = 0, deckCopies option ignored');

  g = new BasraGame(Pn(5), { rng: rng(2), extraDecks: 1.9 });
  assert.equal(g.extraDecks, 1);
  assert.equal(g.deckCopies, 3);
});

test('card ids are unique per deck copy; single deck keeps plain ids', () => {
  const g = new BasraGame(Pn(9), { rng: rng(4) }); // 3 copies
  const cards = allCards(g);
  assert.equal(cards.length, 156);
  assert.equal(new Set(cards.map(c => c.id)).size, 156, 'all ids unique');
  assert.ok(cards.every(c => /#[0-2]$/.test(c.id) && c.copy >= 0 && c.copy <= 2));
  // the same rank/suit exists once per copy
  assert.equal(cards.filter(c => c.suit === 'diamonds' && c.rank === 7).length, 3);

  const single = new BasraGame(Pn(4), { rng: rng(4) });
  assert.ok(allCards(single).every(c => !c.id.includes('#')));
});

test('ffa: group id = player id, individual scores and winner', () => {
  const g = new BasraGame(Pn(5), { rng: rng(6), mode: 'ffa', totalRounds: 1, targetPoints: 1000 });
  assert.equal(g.mode, 'ffa');
  assert.equal(g.teams, false);
  assert.deepEqual(g.players.map(p => p.team), g.players.map(p => p.id));
  assert.deepEqual(g.baseState().turnOrder, g.players.map(p => p.id), 'seat order');
  assert.deepEqual(Object.keys(g.baseState().teamScores).sort(), g.players.map(p => p.id).sort());
  assert.equal(g.deckCopies, 2);

  playBotsToRoundEnd(g);
  assert.equal(g.phase, 'matchOver', 'round cap ends the match');
  assert.equal(g.players.reduce((n, p) => n + p.captured.length, 0), 104);
  const bd = g.lastRound.breakdown;
  assert.deepEqual(Object.keys(bd).sort(), g.players.map(p => p.id).sort());
  for (const p of g.players) {
    assert.equal(bd[p.id].cards, p.captured.length, 'individual captured count');
    assert.deepEqual(bd[p.id].members, [p.id]);
    assert.equal(g.teamScore(p.id), bd[p.id].total, 'individual score');
    assert.equal(g.baseState().players.find(x => x.id === p.id).totalScore, bd[p.id].total);
  }
  const specials = Object.values(bd).reduce((s, b) => s + b.specials, 0);
  assert.equal(specials, 26, 'specials counted per copy (2 decks x 13)');
  assert.ok(g.matchWinnerTeam === null || g.players.some(p => p.id === g.matchWinnerTeam),
    'matchWinnerTeam is the winning player id in ffa');

  // deterministic winner: preset scores, empty round
  const g2 = new BasraGame(Pn(4), { rng: rng(6), mode: 'ffa', totalRounds: 1 });
  g2.scores = { p0: 10, p1: 90, p2: 30, p3: 0 };
  g2.players.forEach(p => { p.hand = []; p.captured = []; p.basras = 0; });
  g2.deck = []; g2.table = [];
  g2.endRound([]);
  assert.equal(g2.phase, 'matchOver');
  assert.equal(g2.matchWinnerTeam, 'p1');
});

test('teams: 0/1 and A/B normalised, play order alternates preserving seat order', () => {
  const withTeams = teams => teams.map((team, i) => ({ id: 'p' + i, name: 'لاعب' + i, team }));

  // grouped seats A A B B -> order p0 p2 p1 p3
  let g = new BasraGame(withTeams(['A', 'A', 'B', 'B']), { rng: rng(8) });
  assert.deepEqual(g.players.map(p => p.team), [0, 0, 1, 1]);
  assert.deepEqual(g.order.map(p => p.id), ['p0', 'p2', 'p1', 'p3']);
  assert.deepEqual(g.baseState().turnOrder, ['p0', 'p2', 'p1', 'p3']);

  // numeric, team 1 seated first -> team 0 still leads the alternation
  g = new BasraGame(withTeams([1, 1, 0, 0]), { rng: rng(8) });
  assert.deepEqual(g.players.map(p => p.team), [1, 1, 0, 0]);
  assert.deepEqual(g.order.map(p => p.id), ['p2', 'p0', 'p3', 'p1']);

  // turn actually follows the interleaved order
  g = new BasraGame(withTeams(['A', 'A', 'B', 'B']), { rng: rng(8) });
  const seen = [g.currentPlayer().id];
  for (let i = 0; i < 3; i++) {
    assert.ok(g.botTakeTurn(g.currentPlayer().id).ok);
    seen.push(g.currentPlayer().id);
  }
  const start = g.order.findIndex(p => p.id === seen[0]);
  assert.deepEqual(seen, [0, 1, 2, 3].map(k => g.order[(start + k) % 4].id));
  const teamsSeen = seen.map(id => g.playerById(id).team);
  assert.ok(teamsSeen.every((t, i) => i === 0 || t !== teamsSeen[i - 1]), 'teams alternate');
});

test('teams: uneven splits alternate as far as possible; missing teams balanced', () => {
  const withTeams = teams => teams.map((team, i) => ({ id: 'p' + i, name: 'لاعب' + i, team }));

  // 3 vs 2: larger team leads, seat order kept inside each team
  let g = new BasraGame(withTeams(['A', 'A', 'A', 'B', 'B']), { rng: rng(8) });
  assert.deepEqual(g.order.map(p => p.id), ['p0', 'p3', 'p1', 'p4', 'p2']);
  assert.deepEqual(g.order.map(p => p.team), [0, 1, 0, 1, 0]);

  // 2 vs 4 (team B larger): B leads
  g = new BasraGame(withTeams(['A', 'A', 'B', 'B', 'B', 'B']), { rng: rng(8) });
  assert.deepEqual(g.order.map(p => p.id), ['p2', 'p0', 'p3', 'p1', 'p4', 'p5']);
  assert.deepEqual(g.order.map(p => p.team), [1, 0, 1, 0, 1, 1]);

  // partial team input: unassigned go to the smaller team
  g = new BasraGame(withTeams(['A', undefined, undefined, undefined]), { rng: rng(8) });
  assert.deepEqual(g.players.map(p => p.team), [0, 1, 0, 1]);

  // no team input at all: alternating seats
  g = new BasraGame(Pn(6), { rng: rng(8) });
  assert.deepEqual(g.players.map(p => p.team), [0, 1, 0, 1, 0, 1]);
  assert.deepEqual(g.order.map(p => p.id), g.players.map(p => p.id));

  // one-sided explicit assignment is rebalanced by seat
  g = new BasraGame(withTeams(['A', 'A', 'A', 'A']), { rng: rng(8) });
  assert.deepEqual(g.players.map(p => p.team), [0, 1, 0, 1]);
});

test('majority is > half of totalCards with several decks; specials per copy', () => {
  const filler = n => Array.from({ length: n }, (_, i) => C('hearts', 5, i));
  // 5 players ffa = 2 decks = 104 cards, majority needs > 52
  const g = new BasraGame(Pn(5), { rng: rng(10), mode: 'ffa' });
  g.players.forEach(p => { p.hand = []; p.captured = []; p.basras = 0; });
  g.deck = []; g.table = []; g.lastCapturerId = null;
  // p0: 53 cards incl. two copies of every special
  g.players[0].captured = [
    C('diamonds', 10, 0), C('diamonds', 10, 1), // 3+3
    C('clubs', 2, 0), C('clubs', 2, 1),         // 2+2
    C('hearts', 1, 0), C('spades', 1, 1),       // 1+1
    C('hearts', 11, 0), C('spades', 11, 1),     // 1+1
    ...filler(45),
  ];
  g.players[1].captured = filler(52); // exactly half: no majority
  g.endRound([]);
  const bd = g.lastRound.breakdown;
  assert.equal(bd.p0.cards, 53);
  assert.equal(bd.p0.majority, 30);
  assert.equal(bd.p0.specials, 14, 'each copy of a special scores');
  assert.equal(bd.p0.total, 44);
  assert.equal(bd.p1.cards, 52);
  assert.equal(bd.p1.majority, 0, 'exactly half is not a majority');
  assert.equal(g.lastRound.winnerTeam, 'p0');
});

test('partial final deal: remainder one by one after the dealer, empty hands skipped', () => {
  const g = new BasraGame(Pn(6), { rng: rng(12) }); // teams, order = seats
  // Force the endgame: only the current player holds a card, 4 in shoe.
  const cur = g.currentPlayer();
  g.players.forEach(p => { p.hand = []; p.captured = []; p.basras = 0; });
  g.table = [];
  g.dealerIdx = g.order.findIndex(p => p.id === 'p1'); // partial deal starts at p2
  cur.hand = [C('hearts', 9, 0)];
  // popped from the end: p2 gets s9 (will capture), then s5, s4, s3
  g.deck = [C('spades', 3, 0), C('spades', 4, 0), C('spades', 5, 0), C('spades', 9, 0)];
  const r = g.playCard(cur.id, 'h9#0');
  assert.ok(r.ok, r.error);
  const redeal = r.events.find(e => e.type === 'redeal');
  assert.ok(redeal && redeal.partial, 'partial redeal event');
  assert.deepEqual(redeal.dealt, { p2: 1, p3: 1, p4: 1, p5: 1 },
    'one by one in play order starting after the dealer');
  assert.equal(g.deck.length, 0);
  assert.deepEqual(g.players.map(p => p.hand.length), [0, 0, 1, 1, 1, 1]);
  assert.ok(g.currentPlayer().hand.length > 0, 'turn skips empty hands');
  // bots finish: empty-handed p0/p1 never get a turn, round ends
  playBotsToRoundEnd(g);
  assert.equal(g.phase, 'roundOver');
  // 1 thrown + 4 dealt = 5 cards end up captured (leftover to last capturer)
  assert.equal(g.players.reduce((n, p) => n + p.captured.length, 0), 5);
});

test('empty hand is skipped mid-round; round ends when all hands empty', () => {
  const g = new BasraGame(Pn(4), { rng: rng(13) });
  g.players.forEach(p => { p.hand = []; p.captured = []; p.basras = 0; });
  g.deck = []; g.table = [C('hearts', 5, 0)];
  g.turnIdx = 0;
  g.order[0].hand = [C('clubs', 9, 0)];
  g.order[2].hand = [C('clubs', 8, 0)]; // order[1] and order[3] empty
  assert.ok(g.playCard(g.order[0].id, 'c9#0').ok);
  assert.equal(g.currentPlayer().id, g.order[2].id, 'skipped the empty hand');
  assert.ok(g.playCard(g.order[2].id, 'c8#0').ok);
  assert.equal(g.phase, 'roundOver', 'all hands empty + no shoe = round over');
});

test('removed player: skipped, but their captured cards still count for the group', () => {
  const g = new BasraGame(Pn(4), { rng: rng(14) }); // teams 0,1,0,1
  g.players.forEach(p => { p.hand = []; p.captured = []; p.basras = 0; });
  g.deck = []; g.table = []; g.lastCapturerId = null;
  g.players[0].captured = [C('diamonds', 10, 0),
    ...Array.from({ length: 29 }, (_, i) => C('hearts', 5, i))]; // 30 cards, team 0
  g.players[0].basras = 1;
  assert.ok(g.removePlayer('p0').ok);
  g.endRound([]);
  const bd = g.lastRound.breakdown;
  assert.equal(bd[0].cards, 30, 'left player captured still counts for team 0');
  assert.equal(bd[0].majority, 30);
  assert.equal(bd[0].specials, 3);
  assert.equal(bd[0].basraPts, 10);
  assert.equal(g.teamCaptured(0), 30);
  assert.equal(g.teamBasras(0), 1);
});

test('bestCapture on a huge multi-deck table stays fast and exact on pairs', () => {
  // 54 cards: 6 copies of each rank 1..9 — perfect complement pairs exist
  const table = [];
  for (let rank = 1; rank <= 9; rank++)
    for (let copy = 0; copy < 6; copy++) table.push(C('hearts', rank, copy));
  let t0 = Date.now();
  let taken = bestCapture(C('spades', 10), table);
  assert.equal(taken.length, 54, 'whole table captured as pairs');
  assert.equal(new Set(taken.map(c => c.id)).size, 54);
  assert.ok(Date.now() - t0 < 1000, 'did not hang');

  // duplicate-heavy: 12 ones + 12 nines + same-rank 10s + faces
  const table2 = [
    ...Array.from({ length: 12 }, (_, i) => C('hearts', 1, i)),
    ...Array.from({ length: 12 }, (_, i) => C('clubs', 9, i)),
    C('diamonds', 10, 0), C('diamonds', 10, 1), C('spades', 12, 0), C('spades', 13, 0),
  ];
  t0 = Date.now();
  taken = bestCapture(C('hearts', 10), table2);
  assert.equal(taken.length, 26, '24 in pairs + both 10s, faces stay');
  assert.ok(taken.every(c => c.rank <= 10));
  assert.ok(Date.now() - t0 < 1000, 'did not hang');

  // irregular 40-card table: result is a valid packing (pool sum is a
  // multiple of the rank, ids unique) and near-complete
  const counts = [0, 5, 4, 6, 3, 5, 4, 5, 4, 4];
  const table3 = [];
  counts.forEach((n, rank) => {
    for (let i = 0; i < n; i++) table3.push(C('spades', rank, i));
  });
  t0 = Date.now();
  taken = bestCapture(C('hearts', 10), table3);
  assert.equal(new Set(taken.map(c => c.id)).size, taken.length);
  assert.equal(taken.reduce((s, c) => s + c.rank, 0) % 10, 0);
  assert.ok(taken.length >= 38, `captured ${taken.length}/40`);
  assert.ok(Date.now() - t0 < 1000, 'did not hang');
});

test('bots complete rounds: 8 ffa and 6 teams (2 decks each)', () => {
  let g = new BasraGame(Pn(8), { rng: rng(21), mode: 'ffa', targetPoints: 1000 });
  playBotsToRoundEnd(g);
  assert.equal(g.phase, 'roundOver');
  assert.equal(g.players.reduce((n, p) => n + p.captured.length, 0), 104);
  assert.equal(Object.keys(g.lastRound.breakdown).length, 8);
  // next round also completes (dealer rotates, fresh shoe)
  assert.ok(g.hostAdvance(true).ok);
  assert.equal(g.round, 2);
  playBotsToRoundEnd(g);
  assert.equal(g.players.reduce((n, p) => n + p.captured.length, 0), 104);

  g = new BasraGame(Pn(6), { rng: rng(22), targetPoints: 1000 });
  assert.equal(g.mode, 'teams');
  playBotsToRoundEnd(g);
  assert.equal(g.phase, 'roundOver');
  assert.equal(g.players.reduce((n, p) => n + p.captured.length, 0), 104);
  assert.deepEqual(Object.keys(g.lastRound.breakdown).sort(), ['0', '1']);
  const teamCards = [0, 1].map(t => g.teamCaptured(t));
  assert.equal(teamCards[0] + teamCards[1], 104);
});

test('bots complete a 12-player teams round and an extraDecks round', () => {
  const t0 = Date.now();
  let g = new BasraGame(Pn(12), { rng: rng(23), targetPoints: 1000 });
  assert.equal(g.deckCopies, 3);
  playBotsToRoundEnd(g, 5000);
  assert.equal(g.players.reduce((n, p) => n + p.captured.length, 0), 156);
  assert.ok(Date.now() - t0 < 10000, '12-player bot round did not hang');

  g = new BasraGame(Pn(4), { rng: rng(24), extraDecks: 1, targetPoints: 1000 });
  assert.equal(g.deckCopies, 2);
  playBotsToRoundEnd(g);
  assert.equal(g.players.reduce((n, p) => n + p.captured.length, 0), 104);
  const specials = Object.values(g.lastRound.breakdown).reduce((s, b) => s + b.specials, 0);
  assert.equal(specials, 26);
});

test('bots complete a full ffa match to the target', () => {
  const g = new BasraGame(Pn(6), { rng: rng(25), mode: 'ffa', targetPoints: 21 });
  let guard = 0;
  while (g.phase !== 'matchOver' && guard++ < 50) {
    playBotsToRoundEnd(g);
    if (g.phase === 'roundOver') assert.ok(g.hostAdvance(true).ok);
  }
  assert.equal(g.phase, 'matchOver');
  assert.ok(g.players.some(p => p.id === g.matchWinnerTeam), 'winner is a player id');
  assert.ok(g.teamScore(g.matchWinnerTeam) >= 21);
});
