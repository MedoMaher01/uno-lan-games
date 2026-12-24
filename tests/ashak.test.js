'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { AshakGame } = require('../engine/ashak.js');

const P = (...names) => names.map((name, i) => ({ id: 'p' + i, name }));
const rng = seed => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;

test('cards mode: 52 dealt out, RANK claim fixed for the pile (suits play no part)', () => {
  const g = new AshakGame(P('أ', 'ب', 'ج', 'د'), { rng: rng(4) });
  assert.equal(g.players.reduce((s, p) => s + p.hand.length, 0), 52);
  const cur = g.currentPlayer();
  const card = cur.hand[0];
  assert.ok(g.throwItems(cur.id, [card.id], card.rank).ok);
  assert.equal(g.claim, card.rank);
  assert.equal(g.pile.length, 1);
  // next player throws on the same rank claim implicitly
  const next = g.currentPlayer();
  assert.ok(g.throwItems(next.id, [next.hand[0].id]).ok);
  assert.equal(g.pile.length, 2);
});

test('challenge catches a liar: liar takes the whole pile', () => {
  const g = new AshakGame(P('أ', 'ب', 'ج'), { rng: rng(9) });
  const cur = g.currentPlayer();
  const lie = cur.hand[0];
  const wrongRank = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].find(r => r !== lie.rank);
  assert.ok(g.throwItems(cur.id, [lie.id], wrongRank).ok);
  const challenger = g.currentPlayer();
  const before = cur.hand.length;
  const r = g.challenge(challenger.id);
  assert.ok(r.ok && g.lastChallenge.liar === true);
  assert.equal(cur.hand.length, before + 1);
  assert.equal(g.pile.length, 0);
  assert.equal(g.claim, null);
  assert.equal(g.currentPlayer().id, challenger.id);
});

test('challenge on honest throw: challenger takes the pile', () => {
  const g = new AshakGame(P('أ', 'ب', 'ج'), { rng: rng(9) });
  const cur = g.currentPlayer();
  const card = cur.hand[0];
  assert.ok(g.throwItems(cur.id, [card.id], card.rank).ok);
  const challenger = g.currentPlayer();
  const before = challenger.hand.length;
  assert.ok(g.challenge(challenger.id).ok);
  assert.equal(g.lastChallenge.liar, false);
  assert.equal(challenger.hand.length, before + 1);
  assert.equal(g.currentPlayer().id, cur.id);
});

test('empty-hand win needs acceptance: concede or honest challenge', () => {
  const g = new AshakGame(P('أ', 'ب', 'ج'), { rng: rng(3), totalRounds: 1 });
  const cur = g.currentPlayer();
  cur.hand = cur.hand.slice(0, 1);
  assert.ok(g.throwItems(cur.id, [cur.hand[0].id], cur.hand[0].rank).ok);
  assert.equal(g.phase, 'playing'); // not won yet
  assert.equal(g.baseState().pendingWinId, cur.id);
  assert.ok(g.concede(g.currentPlayer().id).ok);
  assert.equal(g.phase, 'matchOver');
  assert.equal(g.winnerId, cur.id);
});

test('domino mode: 28 tiles, claim is a number, either end is honest', () => {
  const g = new AshakGame(P('أ', 'ب', 'ج', 'د'), { rng: rng(5), mode: 'domino' });
  assert.equal(g.players.reduce((s, p) => s + p.hand.length, 0), 28);
  const cur = g.currentPlayer();
  const tile = cur.hand[0];
  assert.ok(g.throwItems(cur.id, [tile.id], tile.a).ok);
  assert.equal(g.claim, tile.a);
  const challenger = g.currentPlayer();
  assert.ok(g.challenge(challenger.id).ok);
  assert.equal(g.lastChallenge.liar, false);
});

test('domino liar: tile without the claimed number on either end', () => {
  const g = new AshakGame(P('أ', 'ب', 'ج'), { rng: rng(5), mode: 'domino' });
  const cur = g.currentPlayer();
  const tile = cur.hand.find(t => t.a !== 6 && t.b !== 6) || cur.hand[0];
  const claim = [0, 1, 2, 3, 4, 5, 6].find(n => n !== tile.a && n !== tile.b);
  assert.ok(g.throwItems(cur.id, [tile.id], claim).ok);
  assert.ok(g.challenge(g.currentPlayer().id).ok);
  assert.equal(g.lastChallenge.liar, true);
});

test('bots finish a full cards match and a domino match', () => {
  for (const mode of ['cards', 'domino']) {
    const g = new AshakGame(P('أ', 'ب', 'ج', 'د').map(p => ({ ...p, isBot: true })), { rng: rng(17), mode, totalRounds: 2 });
    let guard = 0;
    while (g.phase !== 'matchOver' && guard++ < 5000) {
      if (g.phase === 'roundOver') { assert.ok(g.nextRound(null, true).ok); continue; }
      const r = g.botTakeTurn(g.currentPlayer().id);
      assert.ok(r.ok, mode + ': ' + r.error);
    }
    assert.equal(g.phase, 'matchOver', mode);
    assert.ok(g.matchWinnerId, mode);
  }
});

test('state hides hands and pile contents', () => {
  const g = new AshakGame(P('أ', 'ب', 'ج'), { rng: rng(1) });
  const cur = g.currentPlayer();
  g.throwItems(cur.id, [cur.hand[0].id], cur.hand[0].rank);
  const pub = g.publicState();
  assert.equal(pub.me, undefined);
  assert.equal(pub.pileCount, 1);
  assert.ok(pub.players.every(p => p.hand === undefined));
  assert.ok(!JSON.stringify(pub).includes('itemIds'));
});

test('cards honesty is by RANK only: same rank different suit honest, same suit different rank liar', () => {
  const g = new AshakGame(P('أ', 'ب', 'ج'), { rng: rng(9) });
  const cur = g.currentPlayer();
  const card = cur.hand[0];
  // claim the card's rank — honest whatever its suit is
  assert.ok(g.throwItems(cur.id, [card.id], card.rank).ok);
  assert.ok(g.challenge(g.currentPlayer().id).ok);
  assert.equal(g.lastChallenge.honest, true);
  // now lie by rank even though the suit would have matched the old claim
  const cur2 = g.currentPlayer();
  const c2 = cur2.hand[0];
  const wrongRank = c2.rank === 13 ? 12 : c2.rank + 1;
  assert.ok(g.throwItems(cur2.id, [c2.id], wrongRank).ok);
  assert.ok(g.challenge(g.currentPlayer().id).ok);
  assert.equal(g.lastChallenge.honest, false);
  assert.equal(g.lastChallenge.liar, true);
  // suit claims are rejected outright now
  const cur3 = g.currentPlayer();
  assert.equal(g.throwItems(cur3.id, [cur3.hand[0].id], 'hearts').ok, false);
});

test('throw limits: cards max 4, domino max 7', () => {
  const gc = new AshakGame(P('أ', 'ب', 'ج'), { rng: rng(2) });
  const cur = gc.currentPlayer();
  assert.equal(gc.maxThrow(), 4);
  assert.equal(gc.throwItems(cur.id, cur.hand.slice(0, 5).map(c => c.id), 7).ok, false);
  assert.ok(gc.throwItems(cur.id, cur.hand.slice(0, 4).map(c => c.id), 7).ok);
  const gd = new AshakGame(P('أ', 'ب', 'ج'), { rng: rng(2), mode: 'domino' });
  const dcur = gd.currentPlayer();
  assert.equal(gd.maxThrow(), 7);
  assert.ok(dcur.hand.length >= 7);
  assert.ok(gd.throwItems(dcur.id, dcur.hand.slice(0, 7).map(t => t.id), 6).ok);
  assert.equal(gd.pile.length, 7);
});

test('pass: pile starter must throw; others may pass; throw resets the streak', () => {
  const g = new AshakGame(P('أ', 'ب', 'ج'), { rng: rng(4) });
  const cur = g.currentPlayer();
  assert.equal(g.pass(cur.id).ok, false, 'new-pile starter cannot pass');
  assert.ok(g.throwItems(cur.id, [cur.hand[0].id], cur.hand[0].rank).ok);
  const second = g.currentPlayer();
  assert.ok(g.pass(second.id).ok);
  assert.equal(g.passStreak, 1);
  const third = g.currentPlayer();
  assert.ok(g.throwItems(third.id, [third.hand[0].id]).ok);
  assert.equal(g.passStreak, 0, 'a throw resets consecutive passes');
});

test('all pass -> unanimous vote kills the pile permanently; starter begins a new pile', () => {
  const g = new AshakGame(P('أ', 'ب', 'ج'), { rng: rng(4) });
  const cur = g.currentPlayer();
  assert.ok(g.throwItems(cur.id, [cur.hand[0].id], cur.hand[0].rank).ok);
  const pileBefore = g.pile.length;
  let guard = 0;
  while (!g.vote && guard++ < 10) assert.ok(g.pass(g.currentPlayer().id).ok);
  assert.ok(g.vote, 'vote opened after everyone passed');
  assert.equal(g.throwItems(g.currentPlayer().id, [g.currentPlayer().hand[0].id]).ok, false, 'no throws during vote');
  for (const p of g.players) assert.ok(g.votePile(p.id, true).ok);
  assert.equal(g.vote, null);
  assert.equal(g.pile.length, 0, 'pile removed');
  assert.equal(g.deadCount, pileBefore, 'removed permanently');
  assert.equal(g.claim, null);
  const starter = g.currentPlayer();
  assert.equal(g.pass(starter.id).ok, false, 'new-pile starter must throw');
  assert.ok(g.throwItems(starter.id, [starter.hand[0].id], starter.hand[0].rank).ok);
});

test('one rejection keeps the pile and blocks passing until someone throws', () => {
  const g = new AshakGame(P('أ', 'ب', 'ج'), { rng: rng(4) });
  const cur = g.currentPlayer();
  assert.ok(g.throwItems(cur.id, [cur.hand[0].id], cur.hand[0].rank).ok);
  let guard = 0;
  while (!g.vote && guard++ < 10) assert.ok(g.pass(g.currentPlayer().id).ok);
  assert.ok(g.vote);
  assert.ok(g.votePile(g.players[0].id, true).ok);
  assert.ok(g.votePile(g.players[1].id, false).ok);
  assert.ok(g.vote, 'vote waits for everyone');
  assert.ok(g.votePile(g.players[2].id, true).ok, 'one rejection among the votes kills the motion');
  assert.equal(g.vote, null);
  assert.equal(g.pile.length, 1, 'pile stays');
  assert.equal(g.noPass, true);
  const turn = g.currentPlayer();
  assert.equal(g.pass(turn.id).ok, false, 'no passing after rejection');
  assert.ok(g.throwItems(turn.id, [turn.hand[0].id]).ok, 'must throw (or challenge)');
  assert.equal(g.noPass, false, 'passing allowed again after a throw');
  assert.ok(g.pass(g.currentPlayer().id).ok);
});

test('bots vote and pass without stalling a match', () => {
  const g = new AshakGame(
    [{ id: 'h', name: 'بشري' }, { id: 'b1', name: 'بوت1', isBot: true }, { id: 'b2', name: 'بوت2', isBot: true }],
    { rng: rng(11), totalRounds: 1 });
  const cur = g.currentPlayer();
  assert.ok(g.throwItems(cur.id, [cur.hand[0].id], cur.mode === 'cards' ? cur.hand[0].rank : 6).ok);
  let guard = 0;
  while (!g.vote && guard++ < 10) {
    const p = g.currentPlayer();
    assert.ok(g.pass(p.id).ok);
  }
  assert.ok(g.vote);
  // bots already voted on open; only the human vote may be outstanding
  const outstanding = g.players.filter(p => g.vote && g.vote.votes[p.id] === undefined);
  assert.ok(outstanding.every(p => !p.isBot), 'bots vote immediately');
  if (g.vote) assert.ok(g.votePile('h', true).ok);
  assert.equal(g.vote, null, 'vote resolved');
});
