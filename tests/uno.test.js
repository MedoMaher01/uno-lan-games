'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { UnoGame, buildDeck, mulberry32 } = require('../engine/uno.js');

let seq = 1;
const C = (color, kind, value = null) => ({ id: 't' + (seq++), color, kind, value });
const nums = (color, n, v = 5) => Array.from({ length: n }, () => C(color, 'num', v));

function game(n = 3) {
  const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i }));
  const g = new UnoGame(players, { rng: mulberry32(42) });
  // reset to a clean controllable state
  g.pendingStack = null; g.awaiting = null; g.unoVulnerableId = null;
  g.direction = 1; g.phase = 'playing'; g.eliminatedThisRound = 0;
  for (const p of g.players) { p.eliminated = false; p.setAside = []; p.totalScore = 0; }
  return g;
}
function setup(g, { hands, top, color, turn = 0, draw = null }) {
  hands.forEach((h, i) => { g.players[i].hand = h; });
  g.discardPile = [top];
  g.currentColor = color ?? top.color;
  g.turnIdx = turn;
  g.drawPile = draw ?? nums('blue', 60);
}

test('deck: exact 168-card No Mercy composition', () => {
  const d = buildDeck();
  assert.equal(d.length, 168);
  for (const color of ['red', 'yellow', 'green', 'blue']) {
    const cs = d.filter(c => c.color === color);
    assert.equal(cs.length, 36, color);
    for (let v = 0; v <= 9; v++) assert.equal(cs.filter(c => c.kind === 'num' && c.value === v).length, 2, `${color} ${v} x2`);
    assert.equal(cs.filter(c => c.kind === 'num' && c.value === 0).length, 2, 'two 0s per color');
    assert.equal(cs.filter(c => c.kind === 'skip').length, 3);
    assert.equal(cs.filter(c => c.kind === 'reverse').length, 3);
    assert.equal(cs.filter(c => c.kind === 'draw2').length, 3);
    assert.equal(cs.filter(c => c.kind === 'draw4c').length, 2);
    assert.equal(cs.filter(c => c.kind === 'skipAll').length, 2);
    assert.equal(cs.filter(c => c.kind === 'discardAll').length, 3);
  }
  assert.equal(d.filter(c => c.kind === 'wildRev4').length, 8);
  assert.equal(d.filter(c => c.kind === 'roulette').length, 8);
  assert.equal(d.filter(c => c.kind === 'wild6').length, 4);
  assert.equal(d.filter(c => c.kind === 'wild10').length, 4);
});

test('deal: 7 cards each, starting card is never a wild draw/roulette', () => {
  const g = game(4);
  for (const p of g.players) assert.equal(p.hand.length, 7);
  assert.ok(!['wildRev4', 'roulette', 'wild6', 'wild10'].includes(g.topCard().kind));
});

test('stacking: equal-or-higher only, totals accumulate', () => {
  const g = game(3);
  const a2 = C('red', 'draw2'), b2 = C('blue', 'draw2'), a10 = C(null, 'wild10'), bLow = C('green', 'draw2');
  setup(g, { hands: [[a2, ...nums('red', 2)], [b2, bLow, ...nums('blue', 2)], nums('green', 3)], top: C('red', 'num', 4), color: 'red', turn: 0 });
  let r = g.playCard('p0', a2.id, {});
  assert.ok(r.ok); assert.deepEqual(g.pendingStack, { total: 2, minValue: 2, fromId: 'p0' });
  assert.equal(g.currentPlayer().id, 'p1');
  r = g.playCard('p1', b2.id, {}); // +2 on +2 ok
  assert.ok(r.ok); assert.equal(g.pendingStack.total, 4);
  assert.equal(g.currentPlayer().id, 'p2');
  r = g.drawStack('p2'); // p2 has no draw card rigged playable? p2 hand is numbers -> drawStack path
  assert.ok(r.ok); assert.equal(g.players[2].hand.length, 3 + 4);
  // now +6 can only be stacked by +6/+10
  const g2 = game(2);
  const w6 = C(null, 'wild6'), low = C('red', 'draw2'), w10 = C(null, 'wild10');
  setup(g2, { hands: [[w6, ...nums('red', 2)], [low, w10, ...nums('blue', 2)]], top: C('red', 'num', 4), color: 'red', turn: 0 });
  assert.ok(g2.playCard('p0', w6.id, { chosenColor: 'green' }).ok);
  assert.equal(g2.pendingStack.total, 6);
  const bad = g2.playCard('p1', low.id, {});
  assert.equal(bad.ok, false, '+2 cannot stack on +6');
  assert.ok(g2.playCard('p1', w10.id, { chosenColor: 'red' }).ok);
  assert.equal(g2.pendingStack.total, 16); assert.equal(g2.pendingStack.minValue, 10);
});

test('Mercy Rule: full forced draw lands first — 24 + 6 dies with 30 (24+6 in the event)', () => {
  const g = game(3);
  setup(g, { hands: [nums('red', 3), nums('blue', 24), nums('green', 3)], top: C('red', 'num', 4), color: 'red', turn: 1 });
  g.pendingStack = { total: 6, minValue: 2, fromId: 'p0' };
  const r = g.drawStack('p1');
  assert.ok(r.ok);
  const victim = g.players[1];
  assert.equal(victim.eliminated, true);
  assert.equal(victim.hand.length, 0);
  assert.equal(victim.setAside.length, 30, 'drew the whole stack before dying');
  const ko = r.events.find(e => e.type === 'knockout' && e.playerId === 'p1');
  assert.ok(ko);
  assert.equal(ko.beforeCount, 24);
  assert.equal(ko.drawnCount, 6);
  assert.equal(ko.handCount, 30, 'report total = 24+6');
  assert.equal(g.phase, 'playing', 'game continues with 2 active players');
});

test('Color Roulette: wilds do NOT count as the chosen color; victim keeps all drawn cards', () => {
  const g = game(3);
  const roulette = C(null, 'roulette');
  const wild = C(null, 'wild6'); const redC = C('red', 'num', 2); const greenC = C('green', 'num', 8);
  // drawPile pops from the end: wild first, then red, then green (the match)
  setup(g, { hands: [[roulette, ...nums('red', 2)], nums('blue', 2), nums('yellow', 2)], top: C('red', 'num', 4), color: 'red', turn: 0, draw: [...nums('blue', 10), greenC, redC, wild] });
  const before = g.players[1].hand.length;
  const r = g.playCard('p0', roulette.id, { chosenColor: 'green' });
  assert.ok(r.ok);
  const ev = r.events.find(e => e.type === 'roulette');
  assert.equal(ev.revealed.length, 3, 'drew wild + red + green before stopping');
  assert.equal(g.players[1].hand.length, before + 3);
  assert.equal(g.currentPlayer().id, 'p2', 'victim loses their turn');
});

test('Wild Reverse Draw 4 in a 2-player game rebounds onto the player who played it', () => {
  const g = game(2);
  const wr4 = C(null, 'wildRev4');
  setup(g, { hands: [[wr4, ...nums('red', 2)], nums('blue', 3)], top: C('red', 'num', 4), color: 'red', turn: 0 });
  const r = g.playCard('p0', wr4.id, { chosenColor: 'blue' });
  assert.ok(r.ok);
  assert.equal(g.currentPlayer().id, 'p0', 'the +4 comes back to p0');
  assert.equal(g.pendingStack.total, 4);
  assert.equal(g.currentColor, 'blue');
  assert.ok(r.events.some(e => e.type === 'rebound'));
});

test('Wild Reverse Draw 4 in 3+ players reverses direction and targets the next player in the new direction', () => {
  const g = game(3);
  const wr4 = C(null, 'wildRev4');
  setup(g, { hands: [[wr4, ...nums('red', 2)], nums('blue', 3), nums('green', 3)], top: C('red', 'num', 4), color: 'red', turn: 0 });
  assert.ok(g.playCard('p0', wr4.id, { chosenColor: 'red' }).ok);
  assert.equal(g.direction, -1);
  assert.equal(g.currentPlayer().id, 'p2', 'previous player in old direction is the target');
});

test('Discard All sweeps every other card of that color from the hand', () => {
  const g = game(3);
  const da = C('red', 'discardAll');
  setup(g, { hands: [[da, C('red', 'num', 2), C('red', 'skip'), C('blue', 'num', 5), ...nums('yellow', 1)], nums('blue', 3), nums('green', 3)], top: C('red', 'num', 3), color: 'red', turn: 0 });
  const r = g.playCard('p0', da.id, {});
  assert.ok(r.ok);
  assert.deepEqual(g.players[0].hand.map(c => c.color), ['blue', 'yellow']);
  assert.equal(g.topCard().kind, 'discardAll', 'Discard All stays on top');
  assert.ok(r.events.some(e => e.type === 'discardAll' && e.count === 2));
});

test('7 swaps hands with the chosen player; 0 rotates all hands in the play direction', () => {
  const g = game(3);
  const seven = C('red', 'num', 7);
  const hA = [seven, C('red', 'num', 1)]; const hB = nums('blue', 4); const hC = nums('green', 2);
  setup(g, { hands: [hA, hB, hC], top: C('red', 'num', 3), color: 'red', turn: 0 });
  assert.ok(g.playCard('p0', seven.id, { targetId: 'p1' }).ok);
  assert.equal(g.players[0].hand.length, 4);
  assert.equal(g.players[1].hand.length, 1);

  const g2 = game(3);
  const zero = C('red', 'num', 0);
  const A = [zero, C('red', 'num', 9)]; const B = nums('blue', 3); const Cc = nums('green', 5);
  setup(g2, { hands: [A, B, Cc], top: C('red', 'num', 3), color: 'red', turn: 0 });
  assert.ok(g2.playCard('p0', zero.id, {}).ok);
  // direction +1: A's hand -> B, B's -> C, C's -> A
  assert.equal(g2.players[0].hand.length, 5, 'A received C hand');
  assert.equal(g2.players[1].hand.length, 1, 'B received A hand (after playing the 0)');
  assert.equal(g2.players[2].hand.length, 3, 'C received B hand');
});

test('UNO catch: playing to 1 card without calling makes you vulnerable; catch = +2 cards', () => {
  const g = game(3);
  const play = C('red', 'num', 9);
  setup(g, { hands: [[play, C('red', 'num', 3)], nums('blue', 3), nums('green', 3)], top: C('red', 'num', 5), color: 'red', turn: 0 });
  assert.ok(g.playCard('p0', play.id, { calledUno: false }).ok);
  assert.equal(g.unoVulnerableId, 'p0');
  const r = g.catchUno('p1');
  assert.ok(r.ok);
  assert.equal(g.players[0].hand.length, 3, '1 + 2 penalty cards');

  const g2 = game(3);
  const play2 = C('red', 'num', 9);
  setup(g2, { hands: [[play2, C('red', 'num', 3)], nums('blue', 3), nums('green', 3)], top: C('red', 'num', 5), color: 'red', turn: 0 });
  assert.ok(g2.playCard('p0', play2.id, { calledUno: true }).ok);
  assert.equal(g2.unoVulnerableId, null);
  assert.equal(g2.catchUno('p1').ok, false);
});

test('draw-until-you-can-play: keeps drawing and auto-plays the first playable card', () => {
  const g = game(3);
  const dead = C('green', 'num', 8); const playable = C('red', 'num', 9);
  setup(g, {
    hands: [[C('blue', 'num', 7)], nums('blue', 3), nums('green', 3)],
    top: C('red', 'num', 3), color: 'red', turn: 0,
    draw: [...nums('yellow', 10), playable, dead], // pop order: dead, then playable
  });
  const r = g.drawForTurn('p0');
  assert.ok(r.ok);
  assert.equal(g.topCard(), playable, 'the drawn playable card was played immediately');
  assert.equal(g.players[0].hand.length, 2, 'kept the unplayable drawn card + original');
  assert.equal(g.currentPlayer().id, 'p1');
});

test('Skip Everyone: the same player takes another turn', () => {
  const g = game(3);
  const sa = C('red', 'skipAll');
  setup(g, { hands: [[sa, ...nums('red', 2)], nums('blue', 3), nums('green', 3)], top: C('red', 'num', 3), color: 'red', turn: 0 });
  assert.ok(g.playCard('p0', sa.id, {}).ok);
  assert.equal(g.currentPlayer().id, 'p0');
});

test('scoring: winner takes remaining hand points + 250 per Mercy elimination', () => {
  const g = game(3);
  const last = C('red', 'num', 5);
  setup(g, { hands: [[last], [], [C('blue', 'skip'), C('green', 'num', 0)]], top: C('red', 'num', 3), color: 'red', turn: 0 });
  g.players[1].eliminated = true;
  g.players[1].setAside = [C(null, 'wild6'), C('red', 'num', 9)]; // 50 + 9
  g.eliminatedThisRound = 1;
  const r = g.playCard('p0', last.id, {});
  assert.ok(r.ok);
  const end = r.events.find(e => e.type === 'roundEnd');
  assert.equal(end.gained, 59 + 20 + 250);
  assert.equal(g.players[0].totalScore, 329);
});

test('deck exhaustion: discard pile (minus top) + set-aside hands are reshuffled', () => {
  const g = game(3);
  const top = C('red', 'num', 3);
  setup(g, { hands: [nums('red', 2), nums('blue', 2), nums('green', 2)], top, color: 'red', turn: 0, draw: [] });
  g.discardPile = [C('blue', 'num', 1), C('blue', 'num', 2), top];
  const drawn = g.drawCards(g.players[0], 2, []);
  assert.equal(drawn.length, 2);
  assert.equal(g.topCard(), top, 'top card preserved');
});

test('bot can take a full turn without errors', () => {
  const g = game(4);
  g.players[0].isBot = true;
  const r = g.botTakeTurn(g.currentPlayer().id);
  assert.ok(r.ok);
});

test('simulation: a full 4-bot game terminates with a winner and conserved cards', () => {
  const players = Array.from({ length: 4 }, (_, i) => ({ id: 'b' + i, name: 'Bot' + i, isBot: true }));
  const g = new UnoGame(players, { rng: mulberry32(99), mode: 'single' });
  let steps = 0;
  while (g.phase === 'playing' && steps++ < 20000) {
    const actor = g.awaiting ? g.awaiting.playerId : g.currentPlayer().id;
    const r = g.botTakeTurn(actor);
    assert.ok(r.ok, 'bot move failed at step ' + steps);
  }
  assert.notEqual(g.phase, 'playing', 'game ended');
  assert.ok(g.winnerId, 'there is a winner');
  const total = g.players.reduce((s, p) => s + p.hand.length + p.setAside.length, 0) + g.drawPile.length + g.discardPile.length;
  assert.equal(total, 168, 'all 168 cards conserved at game end');
});

test('simulation: match mode accumulates scores across rounds', () => {
  const players = Array.from({ length: 3 }, (_, i) => ({ id: 'm' + i, name: 'M' + i, isBot: true }));
  const g = new UnoGame(players, { rng: mulberry32(7), mode: 'match' });
  let steps = 0;
  while (g.phase === 'playing' && steps++ < 20000) g.botTakeTurn(g.awaiting ? g.awaiting.playerId : g.currentPlayer().id);
  assert.ok(['roundOver', 'matchOver'].includes(g.phase), 'round ended, phase=' + g.phase);
  assert.ok(g.players.some(p => p.totalScore > 0), 'winner scored points');
  if (g.phase === 'matchOver') {
    assert.ok(g.players.some(p => p.totalScore >= 1000), 'match winner reached 1000');
  } else {
    g.startRound();
    assert.equal(g.round, 2);
    assert.equal(g.phase, 'playing');
  }
});

test('15 players (new max): game creates, deals 7 each, 168 cards conserved, public state leaks no hands', () => {
  const players = Array.from({ length: 15 }, (_, i) => ({ id: 'p' + i, name: 'P' + i }));
  const g = new UnoGame(players, { rng: mulberry32(7) });
  assert.equal(g.players.length, 15);
  for (const p of g.players) assert.equal(p.hand.length, 7, 'each player dealt 7');
  const total = g.players.reduce((s, p) => s + p.hand.length, 0) + g.drawPile.length + g.discardPile.length;
  assert.equal(total, 168, 'all 168 cards accounted for');
  assert.equal(g.phase, 'playing');
  const pub = g.publicState();
  assert.equal(pub.players.length, 15);
  assert.ok(pub.players.every(p => p.hand === undefined && p.count === 7), 'host state has counts only, never hands');
  assert.ok(pub.topCard && pub.turnId, 'host state has top card + current turn');
  // a few bot turns at max capacity must not crash
  let steps = 0;
  while (g.phase === 'playing' && steps++ < 60) g.botTakeTurn(g.awaiting ? g.awaiting.playerId : g.currentPlayer().id);
});

test('16 players rejected (over the new max)', () => {
  const players = Array.from({ length: 16 }, (_, i) => ({ id: 'p' + i, name: 'P' + i }));
  assert.throws(() => new UnoGame(players), /2-15/);
});

// ---------- Double Deck mode (ضعف الورق) ----------
test('double deck: buildDeck(true) = 336 cards, exactly two of every card', () => {
  const single = buildDeck(false), dbl = buildDeck(true);
  assert.equal(single.length, 168);
  assert.equal(dbl.length, 336);
  const count = d => { const m = {}; for (const c of d) { const k = `${c.color}|${c.kind}|${c.value}`; m[k] = (m[k] || 0) + 1; } return m; };
  const cs = count(single), cd = count(dbl);
  for (const k of Object.keys(cs)) assert.equal(cd[k], cs[k] * 2, k);
  assert.equal(new Set(dbl.map(c => c.id)).size, 336, 'all card ids unique');
});

test('double deck: mercy limit 35 — full draw lands, death total counts every card', () => {
  const players = [0, 1, 2].map(i => ({ id: 'p' + i, name: 'P' + i }));
  const g = new UnoGame(players, { rng: mulberry32(7), doubleDeck: true });
  assert.equal(g.mercyLimit, 35);
  assert.equal(g.stateFor('p0').mercyLimit, 35);
  assert.equal(g.stateFor('p0').doubleDeck, true);
  assert.equal(g.publicState().mercyLimit, 35);
  // conserved: 336 cards across hands + piles after the deal
  const total = g.players.reduce((s, p) => s + p.hand.length, 0) + g.drawPile.length + g.discardPile.length;
  assert.equal(total, 336);
  // victim draws a huge stack: survives past 25, knocked out exactly at 35
  g.pendingStack = null; g.awaiting = null; g.direction = 1; g.phase = 'playing';
  const victim = g.players[0];
  victim.hand = nums('red', 20);
  g.drawPile = nums('blue', 100);
  g.discardPile = [C('red', 'num', 5)]; g.currentColor = 'red'; g.turnIdx = 0;
  g.pendingStack = { total: 30, minValue: 2, fromId: 'p1' };
  const r = g.drawStack('p0');
  assert.ok(r.ok);
  assert.equal(victim.eliminated, true);
  assert.equal(victim.setAside.length, 50, '20 + full 30 stack, then knockout');
  const ko = r.events.find(e => e.type === 'knockout');
  assert.equal(ko.beforeCount, 20); assert.equal(ko.drawnCount, 30); assert.equal(ko.handCount, 50);
});

test('double deck: 34 cards is NOT a knockout; normal mode still knocks out at 25', () => {
  const mk = doubleDeck => new UnoGame([0, 1].map(i => ({ id: 'p' + i, name: 'P' + i })),
    { rng: mulberry32(3), doubleDeck });
  const gd = mk(true), gn = mk(false);
  assert.equal(gn.mercyLimit, 25);
  for (const [g, handSize, shouldDie] of [[gd, 34, false], [gd, 35, true], [gn, 24, false], [gn, 25, true]]) {
    const p = g.players[0];
    p.eliminated = false; p.hand = nums('red', handSize); p.setAside = [];
    const events = [];
    assert.equal(g.checkMercy(p, events), shouldDie, `limit=${g.mercyLimit} hand=${handSize}`);
  }
});

test('double deck: full 6-bot game terminates, cards conserved at 336', () => {
  const players = Array.from({ length: 6 }, (_, i) => ({ id: 'b' + i, name: 'Bot' + i, isBot: true }));
  const g = new UnoGame(players, { rng: mulberry32(99), doubleDeck: true });
  let turns = 0;
  while (g.phase === 'playing' && turns++ < 5000) {
    const actor = g.awaiting ? g.awaiting.playerId : g.currentPlayer().id;
    const r = g.botTakeTurn(actor);
    assert.ok(r.ok, `bot turn failed: ${r.error}`);
  }
  assert.notEqual(g.phase, 'playing', 'game ended');
  assert.ok(g.winnerId);
  const total = g.players.reduce((s, p) => s + p.hand.length + p.setAside.length, 0)
    + g.drawPile.length + g.discardPile.length;
  assert.equal(total, 336);
});

// ---------- Custom deck mode (مود مخصص) ----------
test('custom mode: host-chosen copies + knockout limit, no practical cap', () => {
  assert.equal(buildDeck(5).length, 840);
  assert.equal(buildDeck(100).length, 16800);
  const players = [0, 1, 2].map(i => ({ id: 'p' + i, name: 'P' + i }));
  const g = new UnoGame(players, { rng: mulberry32(5), deckCopies: 4, mercyLimit: 60 });
  assert.equal(g.deckCopies, 4);
  assert.equal(g.mercyLimit, 60);
  assert.equal(g.stateFor('p0').deckCopies, 4);
  assert.equal(g.publicState().mercyLimit, 60);
  const total = g.players.reduce((s, p) => s + p.hand.length, 0) + g.drawPile.length + g.discardPile.length;
  assert.equal(total, 672, '4 copies x 168 conserved');
  // knockout exactly at the custom limit
  const victim = g.players[0];
  victim.hand = nums('red', 59);
  assert.equal(g.checkMercy(victim, []), false, '59 survives a 60 limit');
  victim.hand = nums('red', 60);
  assert.equal(g.checkMercy(victim, []), true, '60 knocks out');
});

test('custom mode: huge numbers stay sane (copies clamped at technical ceiling)', () => {
  const g = new UnoGame([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }],
    { rng: mulberry32(1), deckCopies: 999999, mercyLimit: 999999 });
  assert.equal(g.deckCopies, 1000, 'clamped to 1000 copies = 168,000 cards');
  assert.equal(g.mercyLimit, 999999);
  const total = g.players.reduce((s, p) => s + p.hand.length, 0) + g.drawPile.length + g.discardPile.length;
  assert.equal(total, 168000);
});

test('custom mode: full bot game with 3 copies / limit 40 terminates, cards conserved', () => {
  const players = Array.from({ length: 5 }, (_, i) => ({ id: 'b' + i, name: 'Bot' + i, isBot: true }));
  const g = new UnoGame(players, { rng: mulberry32(31), deckCopies: 3, mercyLimit: 40 });
  let turns = 0;
  while (g.phase === 'playing' && turns++ < 8000) {
    const actor = g.awaiting ? g.awaiting.playerId : g.currentPlayer().id;
    assert.ok(g.botTakeTurn(actor).ok);
  }
  assert.notEqual(g.phase, 'playing');
  const total = g.players.reduce((s, p) => s + p.hand.length + p.setAside.length, 0)
    + g.drawPile.length + g.discardPile.length;
  assert.equal(total, 504);
});

// ---------- removePlayer: kick / leave / disconnect ----------
test('removePlayer: current player removed mid-turn — turn passes, hand set aside, no mercy bonus', () => {
  const g = game(4);
  setup(g, { hands: [nums('red', 3), nums('blue', 5), nums('green', 3), nums('yellow', 3)], top: C('red', 'num', 4), color: 'red', turn: 1 });
  const r = g.removePlayer('p1', 'kick');
  assert.ok(r.ok);
  assert.equal(g.players[1].removed, true);
  assert.equal(g.players[1].eliminated, true);
  assert.equal(g.players[1].hand.length, 0);
  assert.equal(g.players[1].setAside.length, 5);
  assert.equal(g.currentPlayer().id, 'p2', 'turn passed to next active player');
  assert.equal(g.eliminatedThisRound, 0, 'removal pays no +250 mercy bonus');
  assert.equal(g.phase, 'playing');
  assert.equal(g.removePlayer('p1').ok, false, 'double removal rejected');
});

test('removePlayer: stack target removed — stack passes to the next player', () => {
  const g = game(4);
  setup(g, { hands: [nums('red', 3), nums('blue', 3), nums('green', 3), nums('yellow', 3)], top: C('red', 'draw2'), color: 'red', turn: 1 });
  g.pendingStack = { total: 8, minValue: 2, fromId: 'p0' };
  assert.ok(g.removePlayer('p1', 'leave').ok);
  assert.equal(g.currentPlayer().id, 'p2');
  assert.equal(g.pendingStack.total, 8, 'stack survives and now aims at p2');
});

test('removePlayer: awaiting-choice player removed — drawn card leaves with them', () => {
  const g = game(3);
  setup(g, { hands: [nums('red', 3), nums('blue', 3), nums('green', 3)], top: C('red', 'num', 4), color: 'red', turn: 0 });
  const drawn = C(null, 'roulette');
  g.awaiting = { playerId: 'p0', card: drawn, needsColor: true, needsTarget: false, calledUno: false };
  assert.ok(g.removePlayer('p0', 'disconnect').ok);
  assert.equal(g.awaiting, null);
  assert.ok(g.players[0].setAside.includes(drawn));
  assert.equal(g.currentPlayer().id, 'p1');
});

test('removePlayer: down to one active player ends the round; removed stay out next round', () => {
  const g = game(3);
  setup(g, { hands: [nums('red', 3), nums('blue', 3), nums('green', 3)], top: C('red', 'num', 4), color: 'red', turn: 0 });
  g.removePlayer('p1', 'kick');
  const r = g.removePlayer('p2', 'leave');
  assert.ok(r.ok);
  assert.equal(g.phase, 'roundOver');
  assert.equal(g.winnerId, 'p0');
  g.startRound();
  assert.equal(g.players[1].hand.length, 0, 'removed player is not dealt back in');
  assert.equal(g.players[1].eliminated, true);
  assert.equal(g.players[0].hand.length, 7);
  assert.equal(g.currentPlayer().id, 'p0', 'turn starts on a seated player');
  const st = g.stateFor('p0');
  assert.equal(st.players[1].removed, true, 'state flags removed players');
});

test('convertToBot: disconnected seat becomes a bot and can play its turn', () => {
  const g = game(3);
  setup(g, { hands: [nums('red', 3), [C('red', 'num', 9), ...nums('blue', 2)], nums('green', 3)], top: C('red', 'num', 4), color: 'red', turn: 1 });
  const r = g.convertToBot('p1');
  assert.ok(r.ok);
  assert.equal(g.players[1].isBot, true);
  assert.ok(g.players[1].name.includes('🤖'));
  assert.equal(g.convertToBot('p1').ok, false, 'already a bot');
  assert.ok(g.botTakeTurn('p1').ok, 'bot plays the seat turn');
});

// ---------- Rounds mode (نظام الراوندات) ----------
test('rounds mode: mercy knockout leaves the ROUND only, player returns next round', () => {
  const players = Array.from({ length: 3 }, (_, i) => ({ id: 'r' + i, name: 'R' + i, isBot: true }));
  const g = new UnoGame(players, { rng: mulberry32(11), mode: 'rounds', totalRounds: 3 });
  assert.equal(g.totalRounds, 3);
  // knock r1 out by mercy (hand reaches the limit)
  const events = [];
  g.players[1].hand = nums('red', 25);
  assert.equal(g.checkMercy(g.players[1], events), true);
  assert.equal(g.players[1].eliminated, true);
  // finish the round with bots, then start the next one
  let steps = 0;
  while (g.phase === 'playing' && steps++ < 20000) g.botTakeTurn(g.awaiting ? g.awaiting.playerId : g.currentPlayer().id);
  assert.equal(g.phase, 'roundOver', 'not the final round yet');
  g.startRound();
  assert.equal(g.round, 2);
  assert.equal(g.players[1].eliminated, false, 'knocked-out player is back next round');
  assert.equal(g.players[1].hand.length, 7, 'and dealt a fresh hand');
});

test('rounds mode: game ends after exactly N rounds, highest total score wins', () => {
  const players = Array.from({ length: 4 }, (_, i) => ({ id: 'r' + i, name: 'R' + i, isBot: true }));
  const g = new UnoGame(players, { rng: mulberry32(5), mode: 'rounds', totalRounds: 2 });
  let roundsPlayed = 0;
  while (g.phase !== 'matchOver' && roundsPlayed < 10) {
    let steps = 0;
    while (g.phase === 'playing' && steps++ < 20000) g.botTakeTurn(g.awaiting ? g.awaiting.playerId : g.currentPlayer().id);
    roundsPlayed++;
    if (g.phase === 'roundOver') g.startRound();
  }
  assert.equal(roundsPlayed, 2, 'exactly 2 rounds played');
  assert.equal(g.phase, 'matchOver');
  assert.ok(g.matchWinnerId, 'overall winner declared');
  const top = Math.max(...g.players.map(p => p.totalScore));
  assert.equal(g.playerById(g.matchWinnerId).totalScore, top, 'winner holds the highest accumulated score');
  assert.equal(g.stateFor('r0').totalRounds, 2);
  assert.equal(g.publicState().totalRounds, 2);
});

test('rounds mode: totalRounds clamped, single/match modes unaffected', () => {
  const players = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }];
  assert.equal(new UnoGame(players, { mode: 'rounds', totalRounds: 0 }).totalRounds, 1);
  assert.equal(new UnoGame(players, { mode: 'rounds', totalRounds: 9999 }).totalRounds, 100);
  assert.equal(new UnoGame(players, { mode: 'single' }).totalRounds, null);
  assert.equal(new UnoGame(players, { mode: 'match' }).totalRounds, null);
});

test('color choice: every WILD requires a chosen color and applies it', () => {
  for (const [kind, cardColor] of [['wildRev4', null], ['roulette', null], ['wild6', null], ['wild10', null]]) {
    const g = game(3);
    const card = C(cardColor, kind);
    setup(g, { hands: [[card, ...nums('red', 2)], nums('blue', 3), nums('green', 3)], top: C('red', 'num', 4), color: 'red', turn: 0 });
    assert.equal(g.playCard('p0', card.id, {}).ok, false, kind + ' without a color is rejected');
    assert.equal(g.playCard('p0', card.id, { chosenColor: 'purple' }).ok, false, kind + ' with a bogus color is rejected');
    assert.ok(g.players[0].hand.includes(card), kind + ' stays in hand until a color is chosen');
    const r = g.playCard('p0', card.id, { chosenColor: 'yellow' });
    assert.ok(r.ok, kind + ' plays once a color is chosen');
    assert.equal(g.currentColor, 'yellow', kind + ' applies the chosen color');
    assert.notEqual(g.currentPlayer().id, 'p0', kind + ' passes the turn on');
  }
});

test('color choice: stacking a +10 on a stack still asks for and applies the color', () => {
  const g = game(3);
  const w10 = C(null, 'wild10');
  setup(g, { hands: [nums('red', 3), [w10, ...nums('blue', 2)], nums('green', 3)], top: C('red', 'draw2'), color: 'red', turn: 1 });
  g.pendingStack = { total: 6, minValue: 6, fromId: 'p0' };
  assert.equal(g.playCard('p1', w10.id, {}).ok, false);
  assert.ok(g.playCard('p1', w10.id, { chosenColor: 'blue' }).ok);
  assert.equal(g.currentColor, 'blue');
  assert.equal(g.pendingStack.total, 16);
  assert.equal(g.currentPlayer().id, 'p2');
});

test('color choice: a drawn wild +6/+10 awaits the color choice before resolving', () => {
  for (const [kind, cardColor] of [['wild6', null], ['wild10', null]]) {
    const g = game(3);
    const drawn = C(cardColor, kind);
    // drawPile pops from the end; p0 holds only unplayable blue numbers on red
    setup(g, { hands: [nums('blue', 2), nums('green', 3), nums('yellow', 3)], top: C('red', 'num', 4), color: 'red', turn: 0, draw: [...nums('blue', 10), drawn] });
    const r = g.drawForTurn('p0', {});
    assert.ok(r.ok, kind);
    assert.ok(g.awaiting && g.awaiting.needsColor, kind + ' drawn card awaits a color');
    assert.equal(g.chooseOption('p0', {}).ok, false, kind + ' cannot resolve without a color');
    assert.ok(g.chooseOption('p0', { chosenColor: 'green' }).ok, kind);
    assert.equal(g.currentColor, 'green', kind + ' applies the chosen color');
    assert.equal(g.awaiting, null);
    assert.equal(g.currentPlayer().id, 'p1', kind + ' turn continues to the next player');
  }
});

test('Mercy report example: 24 cards + forced 10 = dies with 34 (24+10)', () => {
  const g = game(3);
  setup(g, { hands: [nums('red', 3), nums('blue', 24), nums('green', 3)], top: C('red', 'num', 4), color: 'red', turn: 1 });
  g.pendingStack = { total: 10, minValue: 2, fromId: 'p0' };
  const r = g.drawStack('p1');
  assert.ok(r.ok);
  const ko = r.events.find(e => e.type === 'knockout' && e.playerId === 'p1');
  assert.ok(ko, 'knockout event emitted for the host report');
  assert.equal(ko.beforeCount, 24);
  assert.equal(ko.drawnCount, 10);
  assert.equal(ko.handCount, 34);
  assert.equal(g.players[1].eliminated, true);
});

test('ordinary coloured +4: NO colour choice — keeps its own colour', () => {
  const g = game(3);
  const plus4 = C('red', 'draw4c');
  setup(g, { hands: [[plus4, ...nums('red', 2)], nums('blue', 3), nums('green', 3)], top: C('red', 'num', 4), color: 'red', turn: 0 });
  const r = g.playCard('p0', plus4.id, {});
  assert.ok(r.ok, 'plays without any chosen colour');
  assert.equal(g.currentColor, 'red', 'colour stays the card colour');
  assert.equal(g.pendingStack.total, 4);
  // even a bogus chosenColor from a client is ignored
  const g2 = game(3);
  const p4b = C('blue', 'draw4c');
  setup(g2, { hands: [[p4b, ...nums('blue', 2)], nums('red', 3), nums('green', 3)], top: C('blue', 'num', 4), color: 'blue', turn: 0 });
  assert.ok(g2.playCard('p0', p4b.id, { chosenColor: 'yellow' }).ok);
  assert.equal(g2.currentColor, 'blue', 'chosen colour ignored for coloured +4');
});

test('ordinary coloured +4 stacking and drawn +4 resolve with no colour choice', () => {
  // stacking a coloured +4 onto a stack
  const g = game(3);
  const plus4 = C('red', 'draw4c');
  setup(g, { hands: [nums('red', 3), [plus4, ...nums('blue', 2)], nums('green', 3)], top: C('red', 'draw2'), color: 'red', turn: 1 });
  g.pendingStack = { total: 2, minValue: 2, fromId: 'p0' };
  assert.ok(g.playCard('p1', plus4.id, {}).ok, 'stacks without colour choice');
  assert.equal(g.pendingStack.total, 6);
  assert.equal(g.currentColor, 'red');
  // drawn coloured +4: auto-resolves, never awaits a colour
  const g2 = game(3);
  const drawn = C('red', 'draw4c');
  setup(g2, { hands: [nums('blue', 2), nums('green', 3), nums('yellow', 3)], top: C('red', 'num', 4), color: 'red', turn: 0, draw: [...nums('blue', 10), drawn] });
  const r = g2.drawForTurn('p0', {});
  assert.ok(r.ok);
  assert.equal(g2.awaiting, null, 'no colour choice awaited');
  assert.equal(g2.currentColor, 'red');
  assert.equal(g2.pendingStack.total, 4, 'next player faces +4');
  assert.equal(g2.currentPlayer().id, 'p1');
});
