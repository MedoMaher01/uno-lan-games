'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { DominoGame, buildSet, dealSpec, handPips } = require('../engine/domino.js');

let seed = 7;
const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const mk = (n, opts = {}) => new DominoGame(
  Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i })),
  { rng, ...opts });
const T = (a, b) => ({ id: `d${Math.min(a, b)}-${Math.max(a, b)}`, a: Math.min(a, b), b: Math.max(a, b) });

/** Reset to a fully controlled position. */
function setup(g, { hands, chain = [], boneyard = [], turn = 0 }) {
  hands.forEach((h, i) => { g.players[i].hand = h; });
  g.chain = chain;
  g.boneyard = boneyard;
  g.turnIdx = turn;
  g.phase = 'playing';
  g.consecutivePasses = 0;
  return g;
}
const totalTiles = g =>
  g.players.reduce((s, p) => s + p.hand.length, 0) + g.chain.length + g.boneyard.length;

test('set: double-six = 28 unique tiles', () => {
  const s = buildSet();
  assert.equal(s.length, 28);
  assert.equal(new Set(s.map(t => t.id)).size, 28);
  assert.ok(s.some(t => t.a === 0 && t.b === 0));
  assert.ok(s.some(t => t.a === 6 && t.b === 6));
});

test('deal 2 players: 7 each + 14 boneyard', () => {
  const g = mk(2);
  assert.deepEqual(g.players.map(p => p.hand.length), [7, 7]);
  assert.equal(g.boneyard.length, 14);
  assert.equal(totalTiles(g), 28);
});

test('deal 3 players: 9 each, blank [0|0] removed, no boneyard', () => {
  const g = mk(3);
  assert.deepEqual(g.players.map(p => p.hand.length), [9, 9, 9]);
  assert.equal(g.boneyard.length, 0);
  const all = g.players.flatMap(p => p.hand);
  assert.ok(!all.some(t => t.a === 0 && t.b === 0), 'blank removed');
  assert.equal(totalTiles(g), 27);
});

test('deal 4 players: 7 each, no boneyard, blank in play', () => {
  const g = mk(4);
  assert.deepEqual(g.players.map(p => p.hand.length), [7, 7, 7, 7]);
  assert.equal(g.boneyard.length, 0);
  assert.equal(totalTiles(g), 28);
});

test('player count limits: 1 and 5 rejected', () => {
  assert.throws(() => mk(1));
  assert.throws(() => mk(5));
  assert.throws(() => dealSpec(5));
});

test('first starter holds the highest double dealt', () => {
  for (let i = 0; i < 30; i++) {
    const g = mk(4);
    const starter = g.currentPlayer();
    const doubles = g.players.flatMap(p => p.hand.filter(t => t.a === t.b).map(t => t.a));
    const highest = Math.max(...doubles);
    assert.ok(starter.hand.some(t => t.a === t.b && t.a === highest),
      `starter ${starter.id} holds [${highest}|${highest}]`);
  }
});

test('play: chain grows on left/right ends only, tiles oriented to match', () => {
  const g = setup(mk(2), {
    hands: [[T(6, 6), T(2, 6)], [T(6, 1), T(1, 3)]],
    turn: 0,
  });
  assert.ok(g.playTile('p0', 'd6-6').ok);
  assert.deepEqual([g.leftEnd(), g.rightEnd()], [6, 6]);
  // p1 plays [6|1] on the right -> right end becomes 1
  assert.ok(g.playTile('p1', 'd1-6', 'right').ok);
  assert.deepEqual(g.chain.map(t => [t.a, t.b]), [[6, 6], [6, 1]]);
  assert.equal(g.rightEnd(), 1);
  // p0 cannot play [2|6] on the right (1), can on the left (6)
  assert.equal(g.playTile('p0', 'd2-6', 'right').ok, false);
  assert.ok(g.playTile('p0', 'd2-6', 'left').ok);
  assert.deepEqual(g.chain.map(t => [t.a, t.b]), [[2, 6], [6, 6], [6, 1]]);
  assert.equal(g.leftEnd(), 2);
  // chain invariant: adjacent faces always match (single line, no branches)
  for (let i = 0; i + 1 < g.chain.length; i++) assert.equal(g.chain[i].b, g.chain[i + 1].a);
});

test('play: non-matching tile and wrong turn rejected', () => {
  const g = setup(mk(2), {
    hands: [[T(3, 4)], [T(0, 1), T(2, 2)]],
    chain: [{ id: 'd5-5', a: 5, b: 5 }],
    turn: 0,
  });
  assert.equal(g.playTile('p1', 'd2-2', 'left').ok, false); // not p1's turn
  assert.equal(g.playTile('p0', 'd3-4', 'left').ok, false); // 3/4 vs ends 5/5
  assert.equal(g.playTile('p0', 'd0-0', 'left').ok, false); // not in hand
});

test('draw: only with no playable tile, one at a time from boneyard', () => {
  const g = setup(mk(2), {
    hands: [[T(3, 4)], [T(5, 5)]],
    chain: [{ id: 'd5-6', a: 5, b: 6 }],
    boneyard: [T(0, 2), T(4, 5)],
    turn: 0,
  });
  // p0 has nothing for 5/6 -> draws (top of boneyard = last element)
  assert.ok(g.drawTile('p0').ok);
  assert.equal(g.boneyard.length, 1);
  assert.equal(g.currentPlayer().id, 'p0', 'still p0 turn after drawing');
  // now holds [4|5] which plays on the left (5): drawing again refused
  assert.equal(g.drawTile('p0').ok, false);
  assert.equal(g.pass('p0').ok, false);
  assert.ok(g.playTile('p0', 'd4-5', 'left').ok);
  assert.equal(g.currentPlayer().id, 'p1');
});

test('pass: refused while boneyard has tiles or a play exists', () => {
  const g = setup(mk(2), {
    hands: [[T(3, 4)], [T(5, 5)]],
    chain: [{ id: 'd5-6', a: 5, b: 6 }],
    boneyard: [T(0, 2)],
    turn: 0,
  });
  assert.equal(g.pass('p0').ok, false, 'must draw first');
  g.boneyard = [];
  assert.ok(g.pass('p0').ok);
  assert.equal(g.currentPlayer().id, 'p1');
});

test('turn order: one fixed direction around the seats', () => {
  const g = setup(mk(4), {
    hands: [[T(0, 1)], [T(0, 2)], [T(0, 3)], [T(0, 4)]],
    chain: [{ id: 'd5-5', a: 5, b: 5 }],
    boneyard: [],
    turn: 2,
  });
  const seen = [];
  for (let i = 0; i < 3; i++) { seen.push(g.currentPlayer().id); g.pass(g.currentPlayer().id); }
  assert.deepEqual(seen, ['p2', 'p3', 'p0']);
});

test('round end by emptying hand: winner collects losers pips', () => {
  const g = setup(mk(3), {
    hands: [[T(5, 6)], [T(0, 2), T(3, 3)], [T(1, 1)]],
    chain: [{ id: 'd5-5', a: 5, b: 5 }],
    turn: 0,
  });
  const r = g.playTile('p0', 'd5-6', 'right');
  assert.ok(r.ok);
  assert.equal(g.phase, 'roundOver');
  assert.equal(g.winnerId, 'p0');
  // losers: p1 = 2+6=8, p2 = 2 -> gained 10
  assert.equal(g.lastRound.gained, 10);
  assert.equal(g.players[0].totalScore, 10);
  assert.equal(g.players[0].roundsWon, 1);
});

test('round winner starts the next round', () => {
  const g = setup(mk(3, { mode: 'rounds', totalRounds: 3 }), {
    hands: [[T(0, 1)], [T(5, 6)], [T(2, 2)]],
    chain: [{ id: 'd5-5', a: 5, b: 5 }],
    turn: 1,
  });
  g.playTile('p1', 'd5-6', 'left');
  assert.equal(g.phase, 'roundOver');
  g.startRound();
  assert.equal(g.round, 2);
  assert.equal(g.currentPlayer().id, 'p1', 'winner p1 starts round 2');
  assert.equal(g.starterId, 'p1');
  assert.deepEqual(g.players.map(p => p.hand.length), [9, 9, 9], 'redealt for 3 players');
});

test('blocked game: lowest pips in hand wins and collects losers pips', () => {
  const g = setup(mk(3), {
    hands: [[T(1, 2)], [T(3, 4), T(0, 6)], [T(2, 2)]],
    chain: [{ id: 'd5-5', a: 5, b: 5 }],
    boneyard: [],
    turn: 0,
  });
  g.pass('p0'); g.pass('p1');
  assert.equal(g.phase, 'playing');
  g.pass('p2'); // everyone passed -> blocked
  assert.equal(g.phase, 'roundOver');
  assert.equal(g.lastRound.blocked, true);
  // pips: p0=3 (lowest), p1=13, p2=4 -> p0 gains 17
  assert.equal(g.winnerId, 'p0');
  assert.equal(g.lastRound.gained, 17);
  assert.equal(g.players[0].totalScore, 17);
});

test('blocked tie for lowest: drawn round, no points, start rotates', () => {
  const g = setup(mk(2, { mode: 'rounds', totalRounds: 2 }), {
    hands: [[T(1, 2)], [T(0, 3)]],
    chain: [{ id: 'd5-5', a: 5, b: 5 }],
    boneyard: [],
    turn: 0,
  });
  g.starterId = 'p0';
  g.pass('p0'); g.pass('p1');
  assert.equal(g.phase, 'roundOver');
  assert.equal(g.lastRound.drawn, true);
  assert.equal(g.winnerId, null);
  assert.deepEqual(g.players.map(p => p.totalScore), [0, 0]);
  g.startRound();
  assert.equal(g.currentPlayer().id, 'p1', 'start rotates after a drawn round');
});

test('rounds mode: match ends after exactly N rounds, highest score wins', () => {
  const g = mk(2, { mode: 'rounds', totalRounds: 2 });
  // round 1: p0 empties, gains p1's 9 pips
  setup(g, { hands: [[T(5, 6)], [T(3, 6)]], chain: [{ id: 'd5-5', a: 5, b: 5 }], turn: 0 });
  g.playTile('p0', 'd5-6', 'right');
  assert.equal(g.phase, 'roundOver');
  g.startRound();
  // round 2: p1 empties, gains only 4 -> p0 still ahead 9 vs 4
  setup(g, { hands: [[T(0, 4)], [T(5, 6)]], chain: [{ id: 'd5-5', a: 5, b: 5 }], turn: 1 });
  g.playTile('p1', 'd5-6', 'right');
  assert.equal(g.phase, 'matchOver');
  assert.equal(g.matchWinnerId, 'p0');
  assert.deepEqual(g.players.map(p => p.totalScore), [9, 4]);
});

test('points mode: match ends when a player reaches the target', () => {
  const g = mk(2, { mode: 'points', targetPoints: 20 });
  setup(g, { hands: [[T(5, 6)], [T(6, 6), T(5, 5)]], chain: [{ id: 'd5-5', a: 5, b: 5 }], turn: 0 });
  g.playTile('p0', 'd5-6', 'right'); // gains 12+10=22 >= 20
  assert.equal(g.phase, 'matchOver');
  assert.equal(g.matchWinnerId, 'p0');
  assert.equal(g.players[0].totalScore, 22);
});

test('points mode: below target keeps playing rounds', () => {
  const g = mk(2, { mode: 'points', targetPoints: 100 });
  setup(g, { hands: [[T(5, 6)], [T(3, 6)]], chain: [{ id: 'd5-5', a: 5, b: 5 }], turn: 0 });
  g.playTile('p0', 'd5-6', 'right');
  assert.equal(g.phase, 'roundOver');
  assert.equal(g.matchWinnerId, null);
});

test('removePlayer mid-game: turn advances, tiles leave, last one wins', () => {
  const g = setup(mk(3), {
    hands: [[T(0, 1)], [T(0, 2)], [T(0, 3)]],
    chain: [{ id: 'd5-5', a: 5, b: 5 }],
    turn: 1,
  });
  assert.ok(g.removePlayer('p1', 'leave').ok);
  assert.equal(g.currentPlayer().id, 'p2', 'turn moved past removed player');
  assert.equal(g.players[1].hand.length, 0);
  assert.ok(g.removePlayer('p2', 'disconnect').ok);
  assert.equal(g.phase, 'matchOver');
  assert.equal(g.matchWinnerId, 'p0');
});

test('stateFor: own hand + legal plays only on my turn; publicState hides hands', () => {
  const g = setup(mk(2), {
    hands: [[T(5, 6), T(0, 1)], [T(2, 3)]],
    chain: [{ id: 'd5-5', a: 5, b: 5 }],
    boneyard: [T(0, 0)],
    turn: 0,
  });
  const mine = g.stateFor('p0');
  assert.equal(mine.me.hand.length, 2);
  assert.deepEqual(mine.legalPlays, [{ tileId: 'd5-6', ends: ['left', 'right'] }]);
  assert.equal(mine.canDraw, false);
  assert.equal(mine.canPass, false);
  const other = g.stateFor('p1');
  assert.deepEqual(other.legalPlays, []);
  assert.equal(other.me.hand.length, 1);
  const pub = g.publicState();
  assert.equal(pub.me, undefined);
  assert.ok(pub.players.every(p => p.hand === undefined && typeof p.count === 'number'));
  assert.equal(pub.leftEnd, 5);
  assert.equal(pub.boneyardCount, 1);
});

test('full simulated rounds conserve tiles and always terminate', () => {
  for (const n of [2, 3, 4]) {
    const g = mk(n, { mode: 'rounds', totalRounds: 3 });
    const expected = n === 3 ? 27 : 28;
    let guard = 0;
    while (g.phase !== 'matchOver' && guard++ < 5000) {
      if (g.phase === 'roundOver') { g.startRound(); continue; }
      assert.equal(totalTiles(g), expected, `tile conservation (${n}p)`);
      const cur = g.currentPlayer();
      const legal = g.legalPlays(cur);
      if (legal.length) {
        const pick = legal[0];
        assert.ok(g.playTile(cur.id, pick.tileId, pick.ends[0]).ok);
      } else if (g.boneyard.length) assert.ok(g.drawTile(cur.id).ok);
      else assert.ok(g.pass(cur.id).ok);
      // chain invariant after every move
      for (let i = 0; i + 1 < g.chain.length; i++)
        assert.equal(g.chain[i].b, g.chain[i + 1].a, 'adjacent faces match');
    }
    assert.equal(g.phase, 'matchOver', `${n}-player match finished`);
    assert.ok(g.matchWinnerId);
  }
});

test('handPips sums both faces', () => {
  assert.equal(handPips([T(6, 6), T(0, 5), T(1, 2)]), 20);
  assert.equal(handPips([]), 0);
});

test('bots: legal moves only, full match completes (rounds + points)', () => {
  for (const opts of [{ mode: 'rounds', totalRounds: 2 }, { mode: 'points', targetPoints: 50 }]) {
    seed = 99;
    const g = new DominoGame(
      [0, 1, 2].map(i => ({ id: 'p' + i, name: 'Bot' + i, isBot: true })),
      { rng, ...opts });
    let guard = 0;
    while (g.phase !== 'matchOver' && guard++ < 5000) {
      if (g.phase === 'roundOver') { g.startRound(); continue; }
      const before = totalTiles(g);
      const r = g.botTakeTurn(g.currentPlayer().id);
      assert.ok(r.ok, JSON.stringify(opts) + ': ' + r.error);
      assert.equal(totalTiles(g), before, 'tiles conserved — move was legal');
    }
    assert.equal(g.phase, 'matchOver', JSON.stringify(opts));
    assert.ok(g.matchWinnerId);
    assert.ok(g.players.every(p => p.isBot));
    assert.ok(g.publicState().players.every(p => p.isBot), 'bot flag reaches clients');
  }
});

test('points mode maxRounds cap: match ends at cap or target, whichever first', () => {
  seed = 5;
  const g = new DominoGame(
    [0, 1].map(i => ({ id: 'p' + i, name: 'Bot' + i, isBot: true })),
    { rng, mode: 'points', targetPoints: 100000, maxRounds: 2 });
  let guard = 0;
  while (g.phase !== 'matchOver' && guard++ < 5000) {
    if (g.phase === 'roundOver') { g.startRound(); continue; }
    assert.ok(g.botTakeTurn(g.currentPlayer().id).ok);
  }
  assert.equal(g.phase, 'matchOver');
  assert.equal(g.round, 2, 'ended at the round cap, not the unreachable target');
  assert.ok(g.matchWinnerId);
  assert.equal(g.publicState().maxRounds, 2);
});
