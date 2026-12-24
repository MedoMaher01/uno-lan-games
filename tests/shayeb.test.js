'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { ShayebGame } = require('../engine/shayeb.js');

const P = (...names) => names.map((name, i) => ({ id: 'p' + i, name }));
const rng = seed => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;

test('49 cards: only شايب الكبة remains, pairs auto-thrown', () => {
  const g = new ShayebGame(P('أ', 'ب', 'ج', 'د'), { rng: rng(4) });
  const inHands = g.players.flatMap(p => p.hand);
  const kings = inHands.filter(c => c.rank === 13);
  assert.ok(kings.length <= 1);
  if (kings.length) assert.equal(kings[0].suit, 'hearts');
  const paired = g.players.reduce((s, p) => s + p.pairs * 2, 0);
  assert.equal(inHands.length + paired, 49);
  for (const p of g.players) {
    const ranks = p.hand.map(c => c.rank);
    assert.equal(new Set(ranks).size, ranks.length, 'no pair left in hand');
  }
});

test('draw from previous player, pair thrown, turn moves on', () => {
  const g = new ShayebGame(P('أ', 'ب', 'ج', 'د'), { rng: rng(8) });
  const cur = g.currentPlayer();
  const from = g.drawFrom(cur);
  assert.ok(from && from.id !== cur.id);
  const before = cur.hand.length + from.hand.length;
  const r = g.drawCard(cur.id, 0);
  assert.ok(r.ok, r.error);
  assert.ok(cur.hand.length + from.hand.length <= before);
  if (g.phase === 'playing') assert.notEqual(g.currentPlayer().id, cur.id);
});

test('full match: loser holds الشايب, points by place, 5 rounds default', () => {
  const g = new ShayebGame(P('أ', 'ب', 'ج', 'د'), { rng: rng(21) });
  let guard = 0;
  while (g.phase !== 'matchOver' && guard++ < 5000) {
    if (g.phase === 'roundOver') { assert.ok(g.nextRound(null, true).ok); continue; }
    assert.ok(g.botTakeTurn(g.currentPlayer().id).ok);
  }
  assert.equal(g.phase, 'matchOver');
  assert.equal(g.round, 5);
  const loser = g.playerById(g.loserId);
  assert.equal(loser.hand.length, 1);
  assert.deepEqual([loser.hand[0].rank, loser.hand[0].suit], [13, 'hearts']);
  assert.ok(g.matchWinnerId);
  const total = g.players.reduce((s, p) => s + p.totalScore, 0);
  assert.equal(total, 5 * (300 + 150 + 75 + 25));
});

test('state: only my hand visible, hasShayeb private', () => {
  const g = new ShayebGame(P('أ', 'ب', 'ج'), { rng: rng(6) });
  const st = g.stateFor('p0');
  assert.ok(Array.isArray(st.me.hand));
  assert.ok(st.players.every(p => p.hand === undefined));
  assert.equal(g.publicState().me, undefined);
  assert.ok(!JSON.stringify(g.publicState()).includes('hasShayeb'));
});

test('spectator does not play; removePlayer keeps game going', () => {
  const g = new ShayebGame([...P('أ', 'ب', 'ج', 'د'), { id: 's1', name: 'مشاهد', role: 'spectator' }], { rng: rng(2) });
  assert.equal(g.players.length, 4);
  const victim = g.players.find(p => p.id !== g.currentPlayer().id);
  assert.ok(g.removePlayer(victim.id).ok);
  assert.equal(g.phase, 'playing');
});
