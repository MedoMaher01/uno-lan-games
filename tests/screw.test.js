'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { ScrewGame, CARD_TYPES, VERSIONS, buildDeck, makeCard, basraMatch, handTotal, mulberry32 } = require('../engine/screw.js');

const mk = n => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'لاعب' + i }));

/** Start a game, finish the peek phase, then rig exact hands/piles for a scenario. */
function rigGame(n, opts = {}) {
  const g = new ScrewGame(mk(n), { rng: mulberry32(opts.seed ?? 7), version: opts.version, deckConfig: opts.deckConfig, matchTarget: opts.matchTarget });
  for (const p of g.players) { g.peek(p.id, 0); g.peek(p.id, 1); }
  assert.equal(g.phase, 'playing');
  if (opts.hands) {
    opts.hands.forEach((types, i) => { g.players[i].hand = types.map(t => makeCard(t)); });
  }
  if (opts.discard) g.discardPile = opts.discard.map(t => makeCard(t));
  if (opts.draw) g.drawPile = opts.draw.map(t => makeCard(t)); // last element = top
  if (opts.turn !== undefined) g.turnIdx = opts.turn;
  return g;
}
const cur = g => g.currentPlayer();
function finishPeek(g) { for (const p of g.players) { g.peek(p.id, 0); g.peek(p.id, 1); } }

// ---------------------------------------------------------------- deck config
test('deck presets: version decks build; custom config counts respected; excluded card never appears', () => {
  for (const [v, info] of Object.entries(VERSIONS)) {
    const deck = buildDeck(info.deck);
    assert.equal(deck.length, Object.values(info.deck).reduce((a, b) => a + b, 0), v);
  }
  const custom = { num1: 7, cmd7: 0, screwGreen: 3 };
  const deck = buildDeck(custom);
  assert.equal(deck.filter(c => c.type === 'num1').length, 7);
  assert.equal(deck.filter(c => c.type === 'cmd7').length, 0, 'excluded card absent');
  assert.equal(deck.filter(c => c.type === 'screwGreen').length, 3);
  // a full game on a deck with no commands/specials at all
  const g = new ScrewGame(mk(4), { rng: mulberry32(3), deckConfig: { num1: 10, num2: 10, num3: 10, num4: 10, num5: 10, num6: 10 } });
  const all = [...g.players.flatMap(p => p.hand), ...g.drawPile, ...g.discardPile];
  assert.ok(all.every(c => c.kind === 'num'), 'only number cards exist');
});

test('saheb needs >= 4 players; screw needs 2-10', () => {
  assert.throws(() => new ScrewGame(mk(3), { version: 'saheb' }), /at least 4/);
  assert.throws(() => new ScrewGame(mk(1), {}), /2-10/);
  assert.throws(() => new ScrewGame(mk(11), {}), /2-10/);
  const g = new ScrewGame(mk(4), { version: 'saheb', rng: mulberry32(1) });
  assert.deepEqual(g.players.map(p => p.team), [0, 1, 0, 1], 'alternating teams');
});

// ---------------------------------------------------------------- deal & peek
test('deal: 4 cards each; peek exactly 2; third peek rejected; peeked cards known only to owner', () => {
  const g = new ScrewGame(mk(4), { rng: mulberry32(11) });
  assert.equal(g.phase, 'peek');
  for (const p of g.players) assert.equal(p.hand.length, 4);
  const a = g.players[0];
  assert.ok(g.peek(a.id, 0).ok);
  assert.ok(g.peek(a.id, 1).ok);
  assert.equal(g.peek(a.id, 2).ok, false, 'third peek rejected');
  assert.equal(g.phase, 'peek', 'phase waits for everyone');
  const stA = g.stateFor(a.id);
  assert.equal(stA.me.hand[0].known, true);
  assert.equal(stA.me.hand[2].known, false);
  const stB = g.stateFor(g.players[1].id);
  assert.equal(stB.players[0].cards[0].known, false, 'opponent cannot see my peeked card');
  finishPeek(g);
  assert.equal(g.phase, 'playing');
});

// ---------------------------------------------------------------- turn options
test('turn option 1a: draw from deck and swap in — old card becomes the top discard', () => {
  const g = rigGame(4, { hands: [['num1', 'num2', 'num3', 'num4'], ['num5', 'num6', 'num1', 'num2'], ['num3', 'num4', 'num5', 'num6'], ['num1', 'num1', 'num2', 'num2']], draw: ['num6'], discard: ['num2'], turn: 0 });
  const me = cur(g);
  assert.ok(g.drawDeck(me.id).ok);
  assert.equal(g.stateFor(me.id).drawn.type, 'num6', 'drawer sees the drawn card');
  assert.equal(g.stateFor(g.players[1].id).drawn.known, undefined, 'others do not see it');
  assert.ok(g.swapDrawn(me.id, 0).ok);
  assert.equal(me.hand[0].type, 'num6');
  assert.equal(g.topDiscard().type, 'num1', 'swapped-out card is face-up on top');
  assert.equal(cur(g).id, g.players[1].id, 'turn advanced');
});

test('turn option 1b: draw and throw the drawn card away', () => {
  const g = rigGame(4, { draw: ['plus20'], discard: ['num2'], turn: 0 });
  const me = cur(g);
  g.drawDeck(me.id);
  assert.ok(g.discardDrawn(me.id).ok);
  assert.equal(g.topDiscard().type, 'plus20');
  assert.equal(me.hand.length, 4);
});

test('turn option 2: take the face-up discard into your hand', () => {
  const g = rigGame(4, { hands: [['num6', 'num2', 'num3', 'num4'], ['num5', 'num6', 'num1', 'num2'], ['num3', 'num4', 'num5', 'num6'], ['num1', 'num1', 'num2', 'num2']], discard: ['num1'], turn: 0 });
  const me = cur(g);
  assert.ok(g.takeDiscard(me.id, 0).ok);
  assert.equal(me.hand[0].type, 'num1', 'took the face-up 1');
  assert.equal(g.topDiscard().type, 'num6', 'my old card is now on top');
});

test('turn option 3: basra matches by card TYPE; red<->green screws cross-match; wrong card rejected', () => {
  const g = rigGame(4, { hands: [['num3', 'num2', 'num3', 'num4'], ['num5', 'num6', 'num1', 'num2'], ['num3', 'num4', 'num5', 'num6'], ['num1', 'num1', 'num2', 'num2']], discard: ['num3'], turn: 0 });
  const me = cur(g);
  assert.equal(g.basra(me.id, 1).ok, false, 'a 2 does not match a 3');
  assert.ok(g.basra(me.id, 0).ok);
  assert.equal(me.hand.length, 3);
  assert.equal(g.topDiscard().type, 'num3');
  // red on green and green on red
  const g2 = rigGame(4, { hands: [['screwRed', 'num2', 'num3', 'num4'], ['num5', 'num6', 'num1', 'num2'], ['num3', 'num4', 'num5', 'num6'], ['num1', 'num1', 'num2', 'num2']], discard: ['screwGreen'], turn: 0 });
  assert.ok(g2.basra(cur(g2).id, 0).ok, 'red screw basras on green screw');
  const g3 = rigGame(4, { hands: [['screwGreen', 'num2', 'num3', 'num4'], ['num5', 'num6', 'num1', 'num2'], ['num3', 'num4', 'num5', 'num6'], ['num1', 'num1', 'num2', 'num2']], discard: ['screwRed'], turn: 0 });
  assert.ok(g3.basra(cur(g3).id, 0).ok, 'green screw basras on red screw');
  // basra is by card identity, NOT by point value: خد بس does NOT basra on
  // خد وهات even though both are worth 10 (explicit ruling from the show)
  const g4 = rigGame(4, { hands: [['cmdGive', 'num2', 'num3', 'num4'], ['num5', 'num6', 'num1', 'num2'], ['num3', 'num4', 'num5', 'num6'], ['num1', 'num1', 'num2', 'num2']], discard: ['cmdSwap'], turn: 0 });
  assert.equal(g4.basra(cur(g4).id, 0).ok, false, 'خد بس does not basra on خد وهات');
  const g5 = rigGame(4, { hands: [['cmdSwap', 'num2', 'num3', 'num4'], ['num5', 'num6', 'num1', 'num2'], ['num3', 'num4', 'num5', 'num6'], ['num1', 'num1', 'num2', 'num2']], discard: ['cmdSwap'], turn: 0 });
  assert.ok(g5.basra(cur(g5).id, 0).ok, 'the same card type basras fine');
});

// ---------------------------------------------------------------- commands
test('commands activate ONLY from a deck draw; a drawn number cannot activate; swapped-in command stays inert', () => {
  const g = rigGame(4, { draw: ['num4'], discard: ['num2'], turn: 0 });
  const me = cur(g);
  g.drawDeck(me.id);
  assert.equal(g.activateDrawn(me.id).ok, false, 'numbers have no command');
  g.discardDrawn(me.id);
  // now rig a command draw
  g.drawPile = [makeCard('cmd9')];
  const me2 = cur(g);
  g.drawDeck(me2.id);
  assert.ok(g.activateDrawn(me2.id).ok);
  assert.equal(g.awaiting.cmd, 'peekOther');
  // resolve: peek at player 0's first card
  const target = g.players.find(p => p.id !== me2.id);
  assert.ok(g.command(me2.id, { targetId: target.id, targetIndex: 0 }).ok);
  assert.ok(target.hand[0].knownBy.has(me2.id));
  assert.equal(g.stateFor(me2.id).players.find(p => p.id === target.id).cards[0].known, true);
  assert.equal(g.stateFor(g.players.find(p => p.id !== me2.id && p.id !== target.id).id).players.find(p => p.id === target.id).cards[0].known, false, 'peek is private');
  // a command swapped INTO the hand does not create an awaiting state
  const g2 = rigGame(4, { draw: ['cmd7'], discard: ['num2'], turn: 0 });
  const m = cur(g2);
  g2.drawDeck(m.id);
  assert.ok(g2.swapDrawn(m.id, 0).ok);
  assert.equal(g2.awaiting, null);
  assert.equal(m.hand[0].type, 'cmd7');
});

function rigDraw(g, type) { g.drawPile = [makeCard(type)]; const me = cur(g); assert.ok(g.drawDeck(me.id).ok); assert.ok(g.activateDrawn(me.id).ok); return me; }

test('command peekOwn (7/8): reveals one of my cards to me', () => {
  const g = rigGame(4, { turn: 0 });
  const me = rigDraw(g, 'cmd7');
  assert.ok(g.command(me.id, { ownIndex: 3 }).ok);
  assert.ok(me.hand[3].knownBy.has(me.id));
});

test('command swap (خد وهات): blind swap — cards exchange, receivers learn nothing', () => {
  const g = rigGame(4, { hands: [['num1', 'num2', 'num3', 'num4'], ['num6', 'num5', 'num4', 'num3'], ['num1', 'num1', 'num1', 'num1'], ['num2', 'num2', 'num2', 'num2']], turn: 0 });
  const me = rigDraw(g, 'cmdSwap');
  const other = g.players[1];
  assert.ok(g.command(me.id, { targetId: other.id, targetIndex: 0, ownIndex: 0 }).ok);
  assert.equal(me.hand[0].type, 'num6');
  assert.equal(other.hand[0].type, 'num1');
  assert.equal(me.hand[0].knownBy.has(me.id), false, 'received card is unknown to me');
  assert.equal(other.hand[0].knownBy.has(other.id), false, 'received card is unknown to them');
});

test('command give (خد بس): my hand shrinks, target grows, receiver does not see the card', () => {
  const g = rigGame(4, { turn: 0 });
  const me = rigDraw(g, 'cmdGive');
  const other = g.players[2];
  const givenType = me.hand[1].type;
  assert.ok(g.command(me.id, { targetId: other.id, ownIndex: 1 }).ok);
  assert.equal(me.hand.length, 3);
  assert.equal(other.hand.length, 5);
  assert.equal(other.hand[4].type, givenType);
  assert.equal(other.hand[4].knownBy.has(other.id), false);
});

test('command peekAll (كعب داير): one card of every opponent, or two of mine', () => {
  const g = rigGame(4, { turn: 0 });
  const me = rigDraw(g, 'cmdPeekAll');
  const picks = {}; for (const p of g.players) if (p.id !== me.id) picks[p.id] = 2;
  assert.ok(g.command(me.id, { mode: 'others', picks }).ok);
  for (const p of g.players) if (p.id !== me.id) assert.ok(p.hand[2].knownBy.has(me.id), p.name);
  const g2 = rigGame(4, { turn: 0 });
  const me2 = rigDraw(g2, 'cmdPeekAll');
  assert.ok(g2.command(me2.id, { mode: 'self', ownIndices: [0, 3] }).ok);
  assert.ok(me2.hand[0].knownBy.has(me2.id) && me2.hand[3].knownBy.has(me2.id));
});

test('command basra (بصرة): throw any card regardless of the top discard', () => {
  const g = rigGame(4, { hands: [['plus20', 'num2', 'num3', 'num4'], ['num5', 'num6', 'num1', 'num2'], ['num3', 'num4', 'num5', 'num6'], ['num1', 'num1', 'num2', 'num2']], discard: ['num5'], turn: 0 });
  const me = rigDraw(g, 'cmdBasra');
  assert.ok(g.command(me.id, { ownIndex: 0 }).ok);
  assert.equal(me.hand.length, 3);
  assert.equal(g.topDiscard().type, 'cmdBasra', 'the command card itself lands on top after resolving');
});

test('command kingSwap: look first — keep swaps with the seen card; reject forces a blind swap with someone else', () => {
  const g = rigGame(4, { hands: [['num6', 'num2', 'num3', 'num4'], ['minus1', 'num5', 'num4', 'num3'], ['num1', 'num1', 'num1', 'num1'], ['num2', 'num2', 'num2', 'num2']], turn: 0 });
  const me = rigDraw(g, 'cmdKingSwap');
  const t = g.players[1];
  assert.ok(g.command(me.id, { targetId: t.id, targetIndex: 0 }).ok, 'step 1: look');
  assert.equal(g.awaiting.step, 'decide');
  assert.ok(t.hand[0].knownBy.has(me.id), 'I saw the -1');
  assert.ok(g.command(me.id, { decision: 'keep', ownIndex: 0 }).ok);
  assert.equal(me.hand[0].type, 'minus1');
  assert.equal(t.hand[0].type, 'num6');
  // reject path
  const g2 = rigGame(4, { hands: [['num6', 'num2', 'num3', 'num4'], ['plus20', 'num5', 'num4', 'num3'], ['num1', 'num1', 'num1', 'num1'], ['num2', 'num2', 'num2', 'num2']], turn: 0 });
  const me2 = rigDraw(g2, 'cmdKingSwap');
  const t2 = g2.players[1], t3 = g2.players[2];
  g2.command(me2.id, { targetId: t2.id, targetIndex: 0 }); // see the +20 — no thanks
  assert.equal(g2.command(me2.id, { decision: 'reject', targetId: t2.id, targetIndex: 1, ownIndex: 0 }).ok, false, 'cannot reject-swap with the same player');
  assert.ok(g2.command(me2.id, { decision: 'reject', targetId: t3.id, targetIndex: 0, ownIndex: 0 }).ok);
  assert.equal(me2.hand[0].type, 'num1', 'blind-swapped with the third player');
  assert.equal(me2.hand[0].knownBy.has(me2.id), false, 'reject swap is blind');
});

test('command wild (على كيفك): copies only a command already played this round', () => {
  // nothing played yet -> the wild cannot even be activated
  const g0 = rigGame(4, { turn: 0 });
  const m0 = cur(g0);
  g0.drawPile = [makeCard('cmdWild')];
  assert.ok(g0.drawDeck(m0.id).ok);
  assert.equal(g0.activateDrawn(m0.id).ok, false, 'wild needs a previously played command');
  assert.ok(g0.discardDrawn(m0.id).ok);
  // after a peekOwn was played, the wild can copy it — but not an unplayed command
  const g = rigGame(4, { turn: 0 });
  g.playedCommands.add('peekOwn');
  const me = rigDraw(g, 'cmdWild');
  assert.equal(g.awaiting.cmd, 'wild');
  assert.equal(g.command(me.id, { as: 'swap', targetId: g.players[1].id, targetIndex: 0, ownIndex: 0 }).ok, false, 'swap was not played yet');
  assert.ok(g.command(me.id, { as: 'peekOwn', ownIndex: 2 }).ok);
  assert.ok(me.hand[2].knownBy.has(me.id));
});

test('ping skips one opponent (teammate plays next); pong skips two', () => {
  const g = rigGame(4, { version: 'saheb', turn: 0 });
  const me = rigDraw(g, 'ping'); // player 0 (team 0); next would be p1 (team 1)
  assert.equal(cur(g).id, g.players[2].id, 'p1 skipped — my teammate p2 plays');
  const g2 = rigGame(4, { version: 'saheb', turn: 0 });
  rigDraw(g2, 'pong');
  assert.equal(cur(g2).id, g2.players[3].id, 'p1 and p2 skipped');
});

// ---------------------------------------------------------------- specials
test('special values: +20, -1, red screw 25, green screw 0; life jacket copies the lowest other card', () => {
  assert.equal(handTotal([makeCard('plus20'), makeCard('num1')]), 21);
  assert.equal(handTotal([makeCard('minus1'), makeCard('num6')]), 5);
  assert.equal(handTotal([makeCard('screwRed')]), 25);
  assert.equal(handTotal([makeCard('screwGreen')]), 0);
  assert.equal(handTotal([makeCard('lifeJacket'), makeCard('num1'), makeCard('num5')]), 1 + 1 + 5, 'jacket copies the 1');
  assert.equal(handTotal([makeCard('lifeJacket'), makeCard('minus1'), makeCard('num5')]), -1 + -1 + 5, 'jacket copies the -1');
  assert.equal(handTotal([makeCard('lifeJacket'), makeCard('plus20'), makeCard('screwRed')]), 20 + 20 + 25, 'jacket copies the +20 when it is the lowest — dangerous!');
  assert.equal(handTotal([makeCard('lifeJacket')]), 0, 'alone it counts 0');
  assert.equal(handTotal([makeCard('cmd7'), makeCard('thief')]), 20, 'commands and thief are 10 in hand');
});

test('life jacket cannot be taken from the discard pile', () => {
  const g = rigGame(4, { version: 'oscar', discard: ['lifeJacket'], turn: 0 });
  assert.equal(g.takeDiscard(cur(g).id, 0).ok, false);
});

// ---------------------------------------------------------------- screw call & scoring
function playUntilRoundOver(g, driver) {
  let guard = 0;
  while (g.phase === 'playing' && guard++ < 3000) driver(g);
  assert.equal(g.phase, 'roundOver', 'round finished');
}

test('screw call: caller sits out, everyone else gets one last turn, lowest scores 0', () => {
  const g = rigGame(4, {
    hands: [['num1', 'num1', 'num2', 'num2'], ['num6', 'num6', 'num6', 'num6'], ['num5', 'num5', 'num5', 'num5'], ['num4', 'num4', 'num4', 'num4']],
    draw: ['num6', 'num6', 'num6', 'num6', 'num6', 'num6'], turn: 0,
  });
  const caller = g.players[0];
  assert.ok(g.callScrew(caller.id).ok);
  assert.equal(cur(g).id, g.players[1].id);
  // each remaining player draws + discards
  for (let k = 0; k < 3; k++) { const p = cur(g); g.drawDeck(p.id); g.discardDrawn(p.id); }
  assert.equal(g.phase, 'roundOver');
  const lr = g.lastRound;
  assert.deepEqual(lr.winners, [caller.id]);
  assert.equal(lr.roundScores[caller.id], 0, 'winner scores 0');
  assert.equal(lr.roundScores[g.players[1].id], 24);
  assert.equal(g.players[1].totalScore, 24, 'cumulative updated');
});

test('classic doubling: a caller who is NOT lowest is doubled; harami has no doubling', () => {
  const setup = version => rigGame(4, {
    version,
    hands: [['num6', 'num6', 'num6', 'num6'], ['num1', 'num1', 'num1', 'num1'], ['num5', 'num5', 'num5', 'num5'], ['num4', 'num4', 'num4', 'num4']],
    draw: ['num6', 'num6', 'num6'], turn: 0,
  });
  const g = setup('classic');
  g.callScrew(g.players[0].id); // caller has 24, p1 has 4 -> caller not lowest
  for (let k = 0; k < 3; k++) { const p = cur(g); g.drawDeck(p.id); g.discardDrawn(p.id); }
  assert.equal(g.phase, 'roundOver');
  assert.equal(g.lastRound.doubled, true);
  assert.equal(g.lastRound.roundScores[g.players[0].id], 48, '24 doubled to 48');
  const g2 = setup('harami');
  g2.callScrew(g2.players[0].id, g2.players[1].id); // harami callers must name a guess
  for (let k = 0; k < 3; k++) { const p = cur(g2); g2.drawDeck(p.id); g2.discardDrawn(p.id); }
  assert.equal(g2.lastRound.doubled, false);
  assert.equal(g2.lastRound.roundScores[g2.players[0].id], 24, 'no doubling in harami');
});

// ---------------------------------------------------------------- harami thief
test('harami thief: steals (swaps) the caller\'s round score; a correct guess cancels it', () => {
  const setup = () => rigGame(4, {
    version: 'harami',
    hands: [['num1', 'num1', 'num1', 'num1'], ['num6', 'num6', 'num6', 'num6'], ['thief', 'num5', 'num5', 'num5'], ['num4', 'num4', 'num4', 'num4']],
    draw: ['num6', 'num6', 'num6'], turn: 0,
  });
  // a guess is mandatory in harami; a WRONG guess -> p2 (thief, total 25)
  // swaps with the caller (who would have won with 0)
  let g = setup();
  assert.equal(g.callScrew(g.players[0].id).ok, false, 'harami screw call without a guess is rejected');
  g.callScrew(g.players[0].id, g.players[1].id); // wrong guess: the thief is p2
  for (let k = 0; k < 3; k++) { const p = cur(g); g.drawDeck(p.id); g.discardDrawn(p.id); }
  assert.equal(g.lastRound.thief.stolen, true);
  assert.equal(g.lastRound.roundScores[g.players[0].id], 25, 'caller takes the thief\'s 25');
  assert.equal(g.lastRound.roundScores[g.players[2].id], 0, 'thief takes the caller\'s 0');
  // correct guess -> no steal
  g = setup();
  g.callScrew(g.players[0].id, g.players[2].id);
  for (let k = 0; k < 3; k++) { const p = cur(g); g.drawDeck(p.id); g.discardDrawn(p.id); }
  assert.equal(g.lastRound.thief.stolen, false);
  assert.equal(g.lastRound.roundScores[g.players[0].id], 0);
  assert.equal(g.lastRound.roundScores[g.players[2].id], 25);
});

test('harami thief: forced screw (caller emptied their hand) cannot be stolen', () => {
  const g = rigGame(4, {
    version: 'harami',
    hands: [['num3'], ['thief', 'num5', 'num5', 'num5'], ['num4', 'num4', 'num4', 'num4'], ['num2', 'num2', 'num2', 'num2']],
    discard: ['num3'], draw: ['num6', 'num6', 'num6'], turn: 0,
  });
  const caller = g.players[0];
  assert.ok(g.basra(caller.id, 0).ok, 'basra the last card -> forced screw');
  assert.equal(g.screwCallerId, caller.id);
  assert.equal(g.screwForced, true);
  let guard = 0;
  while (g.phase === 'playing' && guard++ < 50) { const p = cur(g); if (g.drawDeck(p.id).ok) g.discardDrawn(p.id); else break; }
  assert.equal(g.phase, 'roundOver');
  assert.equal(g.lastRound.thief, null, 'no steal on a forced screw');
  assert.equal(g.lastRound.roundScores[caller.id], 0);
});

// ---------------------------------------------------------------- oscar cards
test('oscar boom: when a boom card is thrown, every other player must throw a card too', () => {
  const g = rigGame(4, {
    version: 'oscar',
    hands: [['boom', 'num2', 'num3', 'num4'], ['num5', 'num6', 'num1', 'num2'], ['num3', 'num4', 'num5', 'num6'], ['num1', 'num1', 'num2', 'num2']],
    draw: ['num1'], discard: ['num2'], turn: 0,
  });
  const me = g.players[0];
  g.drawDeck(me.id);
  assert.ok(g.swapDrawn(me.id, 0).ok, 'swap out the boom -> it detonates');
  assert.equal(g.awaitingBoom, true);
  assert.equal(cur(g).id, me.id, 'turn does not advance during the blast');
  // the other three throw a card each, in seat order
  for (const idx of [1, 2, 3]) {
    const victim = g.players[idx];
    assert.equal(g.boomQueue[0], victim.id);
    const before = victim.hand.length;
    assert.ok(g.boomDiscard(victim.id, 0).ok);
    assert.equal(victim.hand.length, before - 1);
  }
  assert.equal(g.awaitingBoom, false);
  assert.equal(cur(g).id, g.players[1].id, 'turn advanced after the blast');
});

test('oscar scream: playing it annuls the round — fresh deal, peek again, same round number, scores untouched', () => {
  const g = rigGame(4, { version: 'oscar', hands: [['oscarScream', 'num2', 'num3', 'num4'], ['num5', 'num6', 'num1', 'num2'], ['num3', 'num4', 'num5', 'num6'], ['num1', 'num1', 'num2', 'num2']], turn: 0 });
  g.players[0].totalScore = 30;
  const roundBefore = g.round;
  assert.ok(g.playOscar(g.players[0].id).ok);
  assert.equal(g.phase, 'peek', 'back to the peek phase');
  assert.equal(g.round, roundBefore, 'annulled round keeps its number');
  assert.equal(g.players[0].totalScore, 30, 'no scores from the annulled round');
  for (const p of g.players) assert.equal(p.hand.length, 4, 'fresh 4 cards');
  finishPeek(g);
  assert.equal(g.phase, 'playing');
  assert.equal(cur(g).id, g.players[1].id, 'play resumes with the player after the screamer');
});

// ---------------------------------------------------------------- full simulations
function randomCommandPayload(g, me) {
  const others = g.players.filter(p => p.id !== me.id);
  const rnd = a => a[Math.floor(g.rng() * a.length)];
  const other = () => rnd(others);
  const idxOf = p => Math.floor(g.rng() * p.hand.length);
  let cmd = g.awaiting.cmd;
  let prefix = {};
  if (cmd === 'wild') { // copy a command that was already played this round
    const playable = [...g.playedCommands].filter(c => ['peekOwn', 'peekOther', 'swap', 'give', 'peekAll', 'basra', 'kingSwap'].includes(c));
    cmd = playable[0];
    prefix = { as: cmd };
  }
  const merge = p => ({ ...prefix, ...p });
  switch (cmd) {
    case 'peekOwn': return merge({ ownIndex: idxOf(me) });
    case 'peekOther': { const t = other(); return merge({ targetId: t.id, targetIndex: idxOf(t) }); }
    case 'swap': { const t = other(); return merge({ targetId: t.id, targetIndex: idxOf(t), ownIndex: idxOf(me) }); }
    case 'give': { const t = other(); return merge({ targetId: t.id, ownIndex: idxOf(me) }); }
    case 'peekAll': {
      if (g.rng() < 0.5) { const picks = {}; for (const p of others) picks[p.id] = idxOf(p); return merge({ mode: 'others', picks }); }
      const a = idxOf(me); let b = idxOf(me); if (b === a) b = (b + 1) % me.hand.length;
      return merge({ mode: 'self', ownIndices: [a, b] });
    }
    case 'basra': return merge({ ownIndex: idxOf(me) });
    case 'khashaf': return { pickIndex: 0 };
    case 'madfaa': { const t = other(); return { targetId: t.id }; }
    case 'kingSwap': {
      if (g.awaiting.step === 'choose') { const t = other(); return merge({ targetId: t.id, targetIndex: idxOf(t) }); }
      if (g.rng() < 0.5) return merge({ decision: 'keep', ownIndex: idxOf(me) });
      const seen = g.awaiting.data.targetId;
      const seenIdx = g.awaiting.data.targetIndex;
      const alts = others.filter(p => p.id !== seen);
      if (!alts.length) { // 2-player game: reject swaps with a different card of the same opponent
        const t = others[0];
        let ti = idxOf(t); if (ti === seenIdx) ti = (ti + 1) % t.hand.length;
        return merge({ decision: 'reject', targetId: t.id, targetIndex: ti, ownIndex: idxOf(me) });
      }
      const t = rnd(alts);
      return merge({ decision: 'reject', targetId: t.id, targetIndex: idxOf(t), ownIndex: idxOf(me) });
    }
    default: return {};
  }
}

function simulateGame(n, version, seed) {
  const g = new ScrewGame(mk(n), { version, rng: mulberry32(seed) });
  finishPeek(g);
  let steps = 0;
  while (g.phase === 'playing' && steps++ < 20000) {
    if (g.awaitingBoom) {
      const victim = g.playerById(g.boomQueue[0]);
      assert.ok(g.boomDiscard(victim.id, Math.floor(g.rng() * victim.hand.length)).ok, 'boom discard works');
      continue;
    }
    if (g.awaiting) {
      const me = g.playerById(g.awaiting.playerId);
      const r = g.command(me.id, randomCommandPayload(g, me));
      assert.ok(r.ok, `command ${g.awaiting && g.awaiting.cmd} resolves: ${r.error || ''}`);
      continue;
    }
    if (g.drawn) { // should not persist, but be safe
      const me = g.playerById(g.drawn.playerId);
      g.discardDrawn(me.id);
      continue;
    }
    const me = cur(g);
    if (!me || me.hand.length === 0) break;
    const roll = g.rng();
    if (!g.screwCallerId && roll < 0.06) {
      const guess = g.version === 'harami' ? g.players[Math.floor(g.rng() * n)].id : (g.rng() < 0.5 ? g.players[Math.floor(g.rng() * n)].id : null);
      g.callScrew(me.id, guess); continue;
    }
    if (roll < 0.12) { // try a basra
      const top = g.topDiscard();
      const idx = me.hand.findIndex(c => basraMatch(c, top, me.hand));
      if (idx >= 0) { assert.ok(g.basra(me.id, idx).ok); continue; }
    }
    if (roll < 0.18 && g.topDiscard()) {
      if (g.takeDiscard(me.id, Math.floor(g.rng() * me.hand.length)).ok) continue;
    }
    const dr = g.drawDeck(me.id);
    if (!dr.ok) break;
    if (g.phase !== 'playing') break;
    const drawnCard = g.drawn.card;
    if (drawnCard.type === 'oscarScream' && g.rng() < 0.5) { g.activateDrawn(me.id); continue; }
    const wildUseless = drawnCard.cmd === 'wild' && ![...g.playedCommands].some(c => ['peekOwn', 'peekOther', 'swap', 'give', 'peekAll', 'basra', 'kingSwap'].includes(c));
    if (drawnCard.kind === 'cmd' && !wildUseless && g.rng() < 0.6) {
      assert.ok(g.activateDrawn(me.id).ok, 'activate drawn command');
      continue; // command resolution happens at the top of the loop (or was instant for ping/pong)
    }
    if (g.rng() < 0.5) g.swapDrawn(me.id, Math.floor(g.rng() * me.hand.length));
    else g.discardDrawn(me.id);
  }
  assert.equal(g.phase, 'roundOver', `${version} with ${n} players finished (steps=${steps})`);
  // score consistency: cumulative totals equal the round scores of round 1
  for (const p of g.players) assert.equal(p.totalScore, g.lastRound.roundScores[p.id], `${p.name} cumulative matches`);
  const minTotal = Math.min(...g.players.map(p => g.lastRound.totals[p.id]));
  for (const wid of g.lastRound.winners) assert.equal(g.lastRound.totals[wid], minTotal);
  return g;
}

test('full simulated games end cleanly: classic 2p & 10p, harami 4p, saheb 10p, oscar 4p, mesaharaty 6p', () => {
  simulateGame(2, 'classic', 101);
  simulateGame(10, 'classic', 102);
  simulateGame(4, 'harami', 103);
  simulateGame(10, 'saheb', 104);
  simulateGame(4, 'oscar', 105);
  simulateGame(6, 'mesaharaty', 106);
  simulateGame(10, 'oscar', 107);
  simulateGame(2, 'harami', 108);
});

test('preset counts grounded in the videos: king swap x1, خد بس x1, خد وهات >=3, numbers >=4; mesaharaty preset has its 3 cards + chained thief', () => {
  const classic = buildDeck(VERSIONS.classic.deck);
  const count = (deck, t) => deck.filter(c => c.type === t).length;
  assert.equal(count(classic, 'cmdKingSwap'), 1, 'the show: مافيش منه غير كارت واحد');
  assert.equal(count(classic, 'cmdGive'), 1, 'خد بس: مافيش منه كارت واحد');
  assert.ok(count(classic, 'cmdSwap') >= 3, 'three خد وهات were played in one episode stretch');
  assert.ok(count(classic, 'num6') >= 4, 'four 6s were discarded in one episode stretch');
  const mesa = buildDeck(VERSIONS.mesaharaty.deck);
  for (const t of ['mesaharaty', 'khashaf', 'madfaa', 'thief']) assert.ok(count(mesa, t) >= 1, 'mesaharaty deck has ' + t);
});

test('deck scaling: preset doubles for 5+ players (كوتشينتين); an explicit config is used as-is', () => {
  const g6 = new ScrewGame(mk(6), { version: 'classic', rng: mulberry32(5) });
  assert.equal(g6.deckConfig.cmdKingSwap, 2, 'preset doubled for 6 players');
  const total6 = g6.players.reduce((s, p) => s + p.hand.length, 0) + g6.drawPile.length + g6.discardPile.length;
  assert.equal(total6, Object.values(VERSIONS.classic.deck).reduce((a, b) => a + b, 0) * 2);
  const gCustom = new ScrewGame(mk(6), { rng: mulberry32(5), deckConfig: { num1: 30, num2: 30 } });
  assert.equal(gCustom.deckConfig.num1, 30, 'explicit config not doubled');
});

test('mesaharaty card: drawing it calls a forced screw instantly (no doubling, thief chained)', () => {
  const g = rigGame(4, {
    version: 'mesaharaty',
    hands: [['num6', 'num6', 'num6', 'num6'], ['num1', 'num1', 'num1', 'num1'], ['thief', 'num5', 'num5', 'num5'], ['num4', 'num4', 'num4', 'num4']],
    draw: ['num6', 'num6', 'num6', 'mesaharaty'], turn: 0, // top of pile = mesaharaty
  });
  const me = cur(g);
  assert.ok(g.drawDeck(me.id).ok);
  assert.equal(g.drawn.card.type, 'mesaharaty');
  assert.ok(g.activateDrawn(me.id).ok);
  assert.equal(g.screwCallerId, me.id, 'the drawer becomes the screw caller');
  assert.equal(g.screwForced, true);
  for (let k = 0; k < 3; k++) { const p = cur(g); g.drawDeck(p.id); g.discardDrawn(p.id); }
  assert.equal(g.phase, 'roundOver');
  assert.equal(g.lastRound.doubled, false, 'forced screw is never doubled');
  assert.equal(g.lastRound.roundScores[me.id], 24, 'caller keeps his own 24 (p1 wins with 4)');
  assert.equal(g.lastRound.thief, null, 'the thief is chained in Ramadan — no stealing');
});

test('khashaf: draw 4, keep 1 as your drawn card, the other 3 go back into the deck', () => {
  const g = rigGame(4, { version: 'mesaharaty', turn: 0, draw: ['num1', 'num2', 'num3', 'num4'] }); // top = num4
  const me = cur(g);
  g.drawPile.push(makeCard('khashaf')); // top of the pile now
  assert.ok(g.drawDeck(me.id).ok);
  assert.ok(g.activateDrawn(me.id).ok);
  assert.equal(g.awaiting.cmd, 'khashaf');
  const stMe = g.stateFor(me.id);
  assert.equal(stMe.awaiting.options.length, 4, 'the 4 drawn cards are shown to the drinker');
  assert.equal(stMe.awaiting.options[0].type, 'num4', 'first drawn = old top of the pile');
  const stOther = g.stateFor(g.players[1].id);
  assert.equal(stOther.awaiting.options, undefined, 'nobody else sees the 4 cards');
  const pileBefore = g.drawPile.length;
  assert.ok(g.command(me.id, { pickIndex: 0 }).ok);
  assert.equal(g.drawn.card.type, 'num4', 'the kept card becomes the drawn card');
  assert.equal(g.drawPile.length, pileBefore + 3, 'the other 3 went back into the deck');
  assert.ok(g.discardDrawn(me.id).ok, 'and it can be thrown away like any drawn card');
});

test('madfaa: the target\'s cards are revealed to everyone until he swaps them away', () => {
  const g = rigGame(4, {
    version: 'mesaharaty',
    hands: [['num1', 'num2', 'num3', 'num4'], ['num5', 'num6', 'num1', 'num2'], ['num3', 'num4', 'num5', 'num6'], ['num1', 'num1', 'num2', 'num2']],
    draw: ['num6', 'num6', 'madfaa'], turn: 0, // top = madfaa
  });
  const me = cur(g);
  const victim = g.players[2];
  assert.ok(g.drawDeck(me.id).ok);
  assert.ok(g.activateDrawn(me.id).ok);
  assert.ok(g.command(me.id, { targetId: victim.id }).ok);
  const stThird = g.stateFor(g.players[3].id);
  const victimView = stThird.players.find(p => p.id === victim.id);
  assert.ok(victimView.cards.every(c => c.known), 'all the victim\'s cards are public now');
  // the victim swaps a revealed card away on his turn — the card he receives is hidden again
  const p1 = cur(g); g.drawDeck(p1.id); g.discardDrawn(p1.id);
  const p2 = cur(g); assert.equal(p2.id, victim.id);
  g.drawDeck(p2.id);
  assert.ok(g.swapDrawn(p2.id, 0).ok);
  assert.equal(victim.hand[0].faceUp, false, 'the newly received card is hidden');
});

test('match target: reaching the target ends the match — highest total is the screwed one', () => {
  const g = rigGame(4, {
    matchTarget: 10,
    hands: [['num1', 'num1', 'num1', 'num1'], ['num6', 'num6', 'num6', 'num6'], ['num5', 'num5', 'num5', 'num5'], ['num4', 'num4', 'num4', 'num4']],
    draw: ['num6', 'num6', 'num6'], turn: 0,
  });
  g.callScrew(g.players[0].id);
  for (let k = 0; k < 3; k++) { const p = cur(g); g.drawDeck(p.id); g.discardDrawn(p.id); }
  assert.equal(g.phase, 'roundOver');
  assert.ok(g.matchOver, 'match ended at the target');
  assert.deepEqual(g.matchOver.winnerIds, [g.players[0].id], 'lowest total wins the match');
  assert.deepEqual(g.matchOver.loserIds, [g.players[1].id], 'highest total (24) is screwed');
  assert.equal(g.nextRound().ok, false, 'no more rounds after the match ends');
  assert.ok(g.stateFor(g.players[0].id).matchOver, 'match result is in the state');
});

test('next round: host can start round 2 with rotated starter and kept cumulative scores', () => {
  const g = simulateGame(4, 'classic', 201);
  const before = g.players.map(p => p.totalScore);
  assert.ok(g.nextRound().ok);
  assert.equal(g.round, 2);
  assert.equal(g.phase, 'peek');
  assert.deepEqual(g.players.map(p => p.totalScore), before);
});
