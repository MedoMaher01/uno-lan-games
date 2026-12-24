'use strict';
/** ⚡ مود القوى السرية — catalog, ranking/distribution, secrecy, limits,
 *  representative info/action/passive behavior for every table game,
 *  every handicap, bots, expiry/no-accumulation. */
const { test } = require('node:test');
const assert = require('node:assert');
const { PowersSystem, CATALOG, HANDICAPS, HANDLERS, TABLE_GAMES,
  normalizePowersOptions, rankingGroups, levelForRank, defOf, PASSIVE_SETS } =
  require('../engine/powers.js');
const { UnoGame } = require('../engine/uno.js');
const { DominoGame } = require('../engine/domino.js');
const { BasraGame } = require('../engine/basra.js');
const { ShayebGame } = require('../engine/shayeb.js');
const { AshakGame } = require('../engine/ashak.js');

const rng = seed => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const P = (id, extra = {}) => ({ id, name: id.toUpperCase(), role: 'player', ...extra });
const four = () => [P('a'), P('b'), P('c'), P('d')];

/** Put a system into 'playing' with one forced power (handler/hook tests). */
function arm(game, engine, playerId, powerId, players) {
  const sys = new PowersSystem(game, { powersEnabled: true, rng: rng(11) }, players || four());
  const def = defOf(game, powerId);
  sys.stage = 'playing';
  sys.engine = engine;
  sys.assignments.set(playerId, {
    playerId, isBot: false, level: def.level, options: [], powerId, chosen: true,
    handicapId: null, usesLeft: def.use === 'round1' ? 1 : def.use === 'round2' ? 2 : null,
    lastUsedLap: 0, lastResult: null, pendingPick: null, botAttemptLap: 0,
  });
  engine.onPowerConsumed = (pid, pow) => sys.onPassiveConsumed(pid, pow);
  if (def.kind === 'passive') sys.armPassive(engine, sys.assignments.get(playerId));
  return sys;
}
const byId = (engine, id) => (engine.people || engine.players).find(p => p.id === id);

/* ---------------- catalog ---------------- */
test('catalog: 15 per game / 75 total, 5 large + 5 medium + 5 small, all implemented', () => {
  assert.deepEqual(TABLE_GAMES, ['uno', 'domino', 'basra', 'shayeb', 'ashak']);
  assert.deepEqual(normalizePowersOptions({}, {}), { powersEnabled: false });
  assert.deepEqual(normalizePowersOptions({ powersEnabled: true }, {}), { powersEnabled: true });
  const ids = new Set();
  let total = 0;
  for (const game of TABLE_GAMES) {
    const list = CATALOG[game];
    assert.equal(list.length, 15, `${game} has 15 powers`);
    total += list.length;
    for (const level of ['large', 'medium', 'small'])
      assert.equal(list.filter(d => d.level === level).length, 5, `${game} ${level} x5`);
    const kinds = new Set(list.map(d => d.kind));
    assert.ok(kinds.has('info') && kinds.has('action') && kinds.has('passive'),
      `${game} mixes info/action/passive`);
    for (const def of list) {
      assert.ok(!ids.has(def.id), `unique id ${def.id}`); ids.add(def.id);
      assert.ok(['large', 'medium', 'small'].includes(def.level), def.id);
      assert.ok(['info', 'action', 'passive'].includes(def.kind), def.id);
      assert.ok(['round1', 'round2', 'lap'].includes(def.use), def.id);
      if (def.level === 'large') assert.equal(def.use, 'round1', `${def.id} large = once/round`);
      if (def.level === 'small') assert.equal(def.use, 'lap', `${def.id} small = once/lap`);
      assert.ok(def.nameAr && def.nameEn && def.descAr && def.descEn, `${def.id} ar/en text`);
      assert.ok(/[\u0600-\u06FF]/.test(def.nameAr + def.descAr), `${def.id} Arabic text`);
      if (def.kind === 'passive') assert.ok(PASSIVE_SETS[def.id], `${def.id} passive hook set`);
      else assert.equal(typeof HANDLERS[def.id], 'function', `${def.id} has a handler`);
      const c = def.params && def.params.choice;
      if (c) {
        assert.ok(c.labelAr && c.labelEn, `${def.id} choice labels`);
        if (c.type === 'number') assert.ok(c.min < c.max && c.default >= c.min && c.default <= c.max);
        else assert.ok(c.options.length >= 2 && c.options.every(o => o.labelAr && o.labelEn));
      }
    }
    const h = HANDICAPS[game];
    assert.ok(h && h.id && h.nameAr && h.nameEn && h.descAr && h.descEn, `${game} handicap text`);
  }
  assert.equal(total, 75);
});

/* ---------------- ranking / distribution ---------------- */
test('ranking: UNO winner, then fewest points left, eliminated last; ties share a group', () => {
  const engine = {
    winnerId: 'a',
    lastRoundScores: { breakdown: { b: 30, c: 30, d: 5, e: 0 } },
    players: [
      { id: 'a', role: 'player', hand: [] },
      { id: 'b', role: 'player', hand: [{}] },
      { id: 'c', role: 'player', hand: [{}] },
      { id: 'd', role: 'player', hand: [{}] },
      { id: 'e', role: 'player', hand: [], eliminated: true },
      { id: 'spec', role: 'spectator', hand: [] },
    ],
  };
  const groups = rankingGroups('uno', engine);
  assert.deepEqual(groups.map(g => g.members.map(m => m.id)),
    [['a'], ['d'], ['b', 'c'], ['e']]);
  assert.equal(levelForRank(0, 4), 'large');
  assert.equal(levelForRank(1, 4), 'medium');
  assert.equal(levelForRank(2, 4), 'small');
  assert.equal(levelForRank(3, 4), 'handicap');
  assert.equal(levelForRank(1, 2), 'handicap', 'two groups: large + handicap');
  assert.equal(levelForRank(1, 3), 'medium', 'three groups: large/medium/handicap');
});

test('ranking: Basra teams rank by team; Shayeb finishing order, loser last', () => {
  const basra = {
    lastRound: { breakdown: { A: { total: 40 }, B: { total: 55 } } },
    players: [
      { id: 'a', role: 'player', team: 'A', hand: [] },
      { id: 'b', role: 'player', team: 'B', hand: [] },
      { id: 'c', role: 'player', team: 'A', hand: [] },
      { id: 'd', role: 'player', team: 'B', hand: [] },
    ],
  };
  assert.deepEqual(rankingGroups('basra', basra).map(g => g.members.map(m => m.id).sort()),
    [['b', 'd'], ['a', 'c']]);
  const shayeb = {
    finished: ['c', 'a'], loserId: 'b',
    players: ['a', 'b', 'c'].map(id => ({ id, role: 'player', hand: [] })),
  };
  assert.deepEqual(rankingGroups('shayeb', shayeb).map(g => g.members[0].id), ['c', 'a', 'b']);
});

test('distribution: 1st picks 1 of 3, 2nd 1 of 2, middle small, last handicap; secrecy', () => {
  const players = [...four(), P('spec', { role: 'spectator' })];
  const sys = new PowersSystem('uno', { powersEnabled: true, rng: rng(3) }, players);
  assert.equal(sys.stage, 'idle', 'round 1 clean: nothing dealt');
  const engine = {
    phase: 'roundOver', round: 1, winnerId: 'a',
    lastRoundScores: { breakdown: { b: 10, c: 20, d: 40 } },
    players: players.map(p => ({ ...p, hand: [] })),
  };
  const dist = sys.prepareDistribution(engine, players);
  assert.ok(dist.distributed && dist.needsChoice);
  assert.equal(sys.stage, 'choosing');
  assert.equal(sys.privateState('a', engine).options.length, 3, 'large: choose 1 of 3');
  assert.ok(sys.privateState('a', engine).options.every(d => d.level === 'large'));
  assert.equal(sys.privateState('b', engine).options.length, 2, 'medium: choose 1 of 2');
  const cPriv = sys.privateState('c', engine);
  assert.ok(cPriv.power && cPriv.power.level === 'small' && !cPriv.options.length,
    'middle: random small assigned');
  const dPriv = sys.privateState('d', engine);
  assert.ok(dPriv.handicap && !dPriv.power, 'last: handicap, no power');
  assert.equal(sys.privateState('spec', engine).power, undefined, 'spectator gets nothing');
  // Secrecy: public state and other phones never carry names/options/results.
  const pubJson = JSON.stringify(sys.publicState(engine));
  for (const def of CATALOG.uno) assert.ok(!pubJson.includes(def.nameAr), 'public leaks no power name');
  const bJson = JSON.stringify(sys.privateState('b', engine));
  for (const opt of sys.privateState('a', engine).options)
    assert.ok(!bJson.includes(opt.id), "b cannot see a's options");
  assert.ok(!bJson.includes(HANDICAPS.uno.nameAr), "b cannot see d's handicap");
  // Choice validation + completion.
  assert.equal(sys.choose('a', 'unoTopDrawColor').ok, false, 'not among options');
  assert.ok(sys.choose('a', sys.privateState('a', engine).options[0].id).ok);
  assert.equal(sys.stage, 'choosing', 'still waiting on b');
  const done = sys.choose('b', sys.privateState('b', engine).options[0].id);
  assert.ok(done.ok && done.complete && sys.stage === 'ready');
});

test('distribution: all tied = nothing; bots auto-choose; host force completes', () => {
  const players = [P('a'), P('bot', { isBot: true }), P('c')];
  const sys = new PowersSystem('domino', { powersEnabled: true, rng: rng(5) }, players);
  const tied = {
    phase: 'roundOver', round: 1, winnerId: null,
    lastRound: { breakdown: { a: 10, bot: 10, c: 10 } },
    players: players.map(p => ({ ...p, hand: [] })),
  };
  assert.deepEqual(sys.prepareDistribution(tied, players),
    { distributed: false, needsChoice: false, reason: 'tie' });
  assert.equal(sys.stage, 'idle');
  const ranked = {
    phase: 'roundOver', round: 2, winnerId: 'bot',
    lastRound: { breakdown: { a: 5, c: 20 } },
    players: players.map(p => ({ ...p, hand: [] })),
  };
  const dist = sys.prepareDistribution(ranked, players);
  assert.ok(dist.distributed);
  const botPriv = sys.privateState('bot', ranked);
  assert.ok(botPriv.power && botPriv.power.level === 'large', 'bot chose automatically');
  assert.equal(sys.privateState('a', ranked).options.length, 2);
  assert.ok(sys.privateState('c', ranked).handicap);
  assert.ok(sys.forceChoose().ok && sys.stage === 'ready', 'host force completes choice');
  assert.ok(sys.privateState('a', ranked).power, 'forced pick assigned');
});

test('expiry + no accumulation + reset; final round distributes nothing', () => {
  const sys = new PowersSystem('uno', { powersEnabled: true, rng: rng(9) }, four());
  const engine = new UnoGame(four(), { rng: rng(9), mode: 'rounds', totalRounds: 3 });
  armInto(sys, engine, 'a', 'unoWildSense');
  engine.phase = 'roundOver';
  const priv = sys.privateState('a', engine);
  assert.equal(priv.stage, 'idle');
  assert.equal(priv.power, undefined, 'power expired at round end');
  assert.equal(sys.publicState(engine).active, false);
  const final = { phase: 'matchOver', round: 3, winnerId: 'a',
    lastRoundScores: { breakdown: { b: 1, c: 2, d: 3 } },
    players: four().map(p => ({ ...p, hand: [] })) };
  assert.equal(sys.prepareDistribution(final, four()).distributed, false,
    'nothing after the final round');
  sys.reset();
  assert.equal(sys.stage, 'idle');
  assert.equal(sys.assignments.size, 0, 'new match starts clean');
});
function armInto(sys, engine, playerId, powerId) {
  const def = defOf(sys.game, powerId);
  sys.stage = 'playing'; sys.engine = engine;
  sys.assignments.set(playerId, {
    playerId, isBot: false, level: def.level, options: [], powerId, chosen: true,
    handicapId: null, usesLeft: 1, lastUsedLap: 0, lastResult: null,
    pendingPick: null, botAttemptLap: 0,
  });
}

/* ---------------- UNO behavior ---------------- */
const unoCard = (id, color, kind, value = null) => ({ id, color, kind, value });
function unoEngine() {
  const e = new UnoGame(four(), { rng: rng(21), mode: 'rounds', totalRounds: 3 });
  e.turnIdx = 0; e.phase = 'playing'; e.pendingStack = null; e.awaiting = null;
  return e;
}

test('uno info: wild sense counts only, generic notice, private result, any-time', () => {
  const e = unoEngine();
  byId(e, 'b').hand = [unoCard('w1', null, 'wild'), unoCard('w2', null, 'wild4'),
    unoCard('r5', 'red', 'num', 5)];
  e.turnIdx = 1; // b's turn — information still works for a
  const sys = arm('uno', e, 'a', 'unoWildSense');
  const r = sys.use('a', e, { targetId: 'b' }, four());
  assert.ok(r.ok);
  assert.deepEqual(r.events[0], { type: 'powerUsed', playerId: 'a' },
    'public event is ONLY the generic notice');
  assert.equal(r.events[1].type, 'powerResult');
  assert.equal(r.events[1].privateTo, 'a');
  assert.ok(r.events[1].ar.includes('2'), 'two wilds counted');
  assert.ok(!JSON.stringify(sys.privateState('b', e)).includes('وايلد'),
    "target's phone shows nothing about it");
  assert.equal(sys.use('a', e, { targetId: 'b' }, four()).ok, false, 'large = once per round');
  assert.equal(sys.use('a', e, { targetId: 'a' }, four()).ok, false, 'no self target');
});

test('uno lap limit: small power once per lap, refreshes when everyone played', () => {
  const e = unoEngine();
  e.drawPile.push(unoCard('top', 'green', 'num', 3));
  const sys = arm('uno', e, 'a', 'unoTopDrawColor');
  assert.ok(sys.use('a', e, {}, four()).ok);
  assert.equal(sys.use('a', e, {}, four()).ok, false, 'same lap blocked');
  sys.lastTurnId = 'a';
  for (const idx of [1, 2, 3, 0]) { e.turnIdx = idx; sys.observe(e); }
  assert.equal(sys.lap, 2, 'lap completed after all active players had a turn');
  assert.ok(sys.use('a', e, {}, four()).ok, 'usable again next lap');
});

test('uno action: draw two keep one (pending pick), discard guard, swap random', () => {
  const e = unoEngine();
  const a = byId(e, 'a'), b = byId(e, 'b');
  a.hand = [unoCard('a1', 'red', 'num', 1), unoCard('a2', 'blue', 'num', 2)];
  e.drawPile = [unoCard('deep', 'red', 'num', 9), unoCard('x1', 'green', 'num', 4),
    unoCard('x2', 'yellow', 'skip')];
  const sys = arm('uno', e, 'a', 'unoDrawTwoKeepOne');
  const r = sys.use('a', e, {}, four());
  assert.ok(r.ok && sys.hasPendingPick('a'));
  assert.equal(a.hand.length, 2, 'nothing kept yet');
  assert.equal(sys.use('a', e, {}, four()).ok, false, 'must pick first');
  const picked = sys.pick('a', e, 'x2');
  assert.ok(picked.ok);
  assert.ok(a.hand.some(c => c.id === 'x2'), 'kept the chosen card');
  assert.equal(e.drawPile[0].id, 'x1', 'the other is buried under the pile');

  const sys2 = arm('uno', e, 'a', 'unoDiscardOne');
  assert.equal(sys2.use('a', e, { itemId: 'a1' }, four()).ok, true, 'hand of 3 may discard');
  assert.equal(a.hand.length, 2);
  const sys3 = arm('uno', e, 'a', 'unoDiscardOne');
  assert.equal(sys3.use('a', e, { itemId: 'a2' }, four()).ok, false, 'must keep at least 2');
  e.turnIdx = 1;
  const sys4 = arm('uno', e, 'a', 'unoDiscardOne');
  assert.equal(sys4.use('a', e, { itemId: 'a2' }, four()).ok, false, 'action only on own turn');
  e.turnIdx = 0;
  b.hand = [unoCard('b1', 'red', 'num', 7)];
  const sys5 = arm('uno', e, 'a', 'unoSwapRandom');
  assert.ok(sys5.use('a', e, { targetId: 'b' }, four()).ok);
  assert.equal(a.hand.length, 2); assert.equal(b.hand.length, 1);
  assert.ok(a.hand.some(c => c.id === 'b1') || b.hand.some(c => c.id !== 'b1'),
    'a card actually changed hands');
});

test('uno passives: stack shield halves, catch shield cancels, roulette caps at 3', () => {
  const e = unoEngine();
  const a = byId(e, 'a'), b = byId(e, 'b');
  a.hand = [unoCard('a1', 'red', 'num', 1)];
  e.pendingStack = { total: 6, minValue: 2, fromId: 'b' };
  const sys = arm('uno', e, 'a', 'unoStackShield');
  assert.equal(sys.use('a', e, {}, four()).ok, false, 'passive cannot be fired manually');
  const r = e.drawStack('a');
  assert.ok(r.ok);
  assert.equal(a.hand.length, 1 + 3, 'stack of 6 halved to 3');
  assert.ok(r.events.some(ev => ev.type === 'powerUsed' && ev.playerId === 'a'));
  assert.equal(sys.assignments.get('a').usesLeft, 0, 'shield consumed');

  b.hand = [unoCard('b1', 'red', 'num', 1)];
  e.unoVulnerableId = 'b';
  arm('uno', e, 'b', 'unoCatchShield');
  const caught = e.catchUno('a');
  assert.ok(caught.ok);
  assert.equal(b.hand.length, 1, 'catch cancelled, no +2');
  assert.ok(caught.events.some(ev => ev.type === 'powerUsed' && ev.playerId === 'b'));

  b.hand = [unoCard('b1', 'red', 'num', 1)];
  e.drawPile = [unoCard('deep-red', 'red', 'num', 5), unoCard('g', 'green', 'num', 1),
    unoCard('y', 'yellow', 'num', 2), unoCard('bl', 'blue', 'num', 3)];
  arm('uno', e, 'b', 'unoRouletteShield');
  const events = [];
  const revealed = e.resolveRoulette(b, 'red', events);
  assert.equal(revealed.length, 3, 'roulette stopped after 3 cards');
  assert.ok(events.some(ev => ev.type === 'powerUsed' && ev.playerId === 'b'));
});

test('uno handicap: last place starts with +3 cards, generic notice only', () => {
  const e = unoEngine();
  const before = byId(e, 'd').hand.length;
  const sys = new PowersSystem('uno', { powersEnabled: true, rng: rng(4) }, four());
  sys.stage = 'ready';
  sys.assignments.set('d', {
    playerId: 'd', isBot: false, level: 'handicap', options: [], powerId: null,
    chosen: true, handicapId: HANDICAPS.uno.id, usesLeft: null, lastUsedLap: 0,
    lastResult: null, pendingPick: null, botAttemptLap: 0,
  });
  const events = sys.activate(e, four());
  assert.equal(byId(e, 'd').hand.length, before + 3);
  assert.deepEqual(events, [{ type: 'powerUsed', playerId: 'd' }]);
  assert.ok(sys.privateState('d', e).handicap, 'owner sees the handicap');
  assert.ok(!JSON.stringify(sys.privateState('a', e)).includes(HANDICAPS.uno.nameAr),
    'others do not');
});

/* ---------------- Domino behavior ---------------- */
const tile = (id, a, b) => ({ id, a, b });
function dominoEngine() {
  const e = new DominoGame(four(), { rng: rng(31) });
  e.phase = 'playing'; e.turnIdx = 0;
  e.chain = [tile('chain', 6, 3)]; // left end 6, right end 3
  return e;
}

test('domino: peek/swap boneyard, double hunter, close end, pass shield, no-doubles handicap', () => {
  const e = dominoEngine();
  e.boneyard = [tile('deep', 0, 1), tile('top', 5, 4)];
  byId(e, 'a').hand = [tile('a1', 6, 1), tile('a2', 2, 2)];
  byId(e, 'c').hand = [tile('c1', 5, 5), tile('c2', 0, 4)];
  byId(e, 'b').hand = []; byId(e, 'd').hand = [];
  let sys = arm('domino', e, 'a', 'domPeekBoneyard3');
  let r = sys.use('a', e, {}, four());
  assert.ok(r.ok && r.events[1].ar.includes('[5|4]'), 'sees top boneyard tile');
  sys = arm('domino', e, 'a', 'domSwapBoneyard');
  r = sys.use('a', e, { itemId: 'a2' }, four());
  assert.ok(r.ok && byId(e, 'a').hand.some(t => t.id === 'top'), 'swapped with boneyard top');
  assert.equal(e.boneyard[e.boneyard.length - 1].id, 'a2');
  sys = arm('domino', e, 'a', 'domDoubleHunter');
  r = sys.use('a', e, { choice: 5 }, four());
  assert.ok(r.ok && r.events[1].ar.includes('C'), 'learns who holds [5|5]');

  sys = arm('domino', e, 'a', 'domCloseEnd');
  r = sys.use('a', e, { choice: 'left' }, four());
  assert.ok(r.ok);
  const b = byId(e, 'b');
  b.hand = [tile('b1', 6, 1), tile('b2', 3, 2)];
  assert.deepEqual(e.legalPlays(b).map(x => x.tileId), ['b2'],
    'left end closed to opponents');
  assert.ok(e.legalPlays(byId(e, 'a')).some(x => x.ends.includes('left')),
    'owner may still play on the closed end');
  assert.equal(e.playTile('b', 'b1', 'left').ok, false, 'server-side enforcement');

  e.powerClosedEnd = null;
  e.turnIdx = 1;
  b.hand = [tile('b1', 1, 2)]; // nothing matches 6/3
  assert.equal(e.canPass(b), false, 'boneyard has tiles: must draw normally');
  arm('domino', e, 'b', 'domPassShield');
  assert.equal(e.canPass(b), true, 'pass shield allows passing');
  const passed = e.pass('b');
  assert.ok(passed.ok && passed.events.some(ev => ev.type === 'powerUsed' && ev.playerId === 'b'));

  b.hand = [tile('bd', 6, 6), tile('bn', 6, 1)];
  e.powerNoDoublesIds = new Set(['b']); e.powerLap = 1;
  assert.deepEqual(e.legalPlays(b).map(x => x.tileId), ['bn'],
    'handicap: no doubles in the first lap');
  e.powerLap = 2;
  assert.equal(e.legalPlays(b).length, 2, 'doubles legal again from lap 2');
});

test('bots use powers safely on their turn and do not stall or repeat', () => {
  const e = dominoEngine();
  byId(e, 'b').isBot = true;
  byId(e, 'a').hand = [tile('a1', 6, 6), tile('a2', 1, 1), tile('a3', 2, 3)];
  const players = [P('a'), P('b', { isBot: true }), P('c'), P('d')];
  const sys = arm('domino', e, 'b', 'domDoublesCount', players);
  e.turnIdx = 1;
  const events = sys.botUse('b', e, players);
  assert.ok(events.some(ev => ev.type === 'powerUsed' && ev.playerId === 'b'));
  assert.ok(events.some(ev => ev.type === 'powerResult' && ev.privateTo === 'b'));
  assert.deepEqual(sys.botUse('b', e, players), [], 'no repeat use in the same lap');
});

/* ---------------- Basra behavior ---------------- */
const std = (id, rank, suit) => ({ id, rank, suit });
function basraEngine() {
  const e = new BasraGame(four(), { rng: rng(41), mode: 'ffa' });
  e.phase = 'playing';
  e.turnIdx = e.order.findIndex(p => p.id === 'a');
  return e;
}

test('basra: glimpse, jack/koomi sense, peek + swap deck', () => {
  const e = basraEngine();
  byId(e, 'b').hand = [std('j1', 11, 'hearts'), std('koomi', 7, 'diamonds'),
    std('ace', 1, 'clubs'), std('two', 2, 'spades')];
  let sys = arm('basra', e, 'a', 'basGlimpseHand2');
  let r = sys.use('a', e, { targetId: 'b' }, four());
  assert.ok(r.ok && r.events[1].privateTo === 'a');
  sys = arm('basra', e, 'a', 'basJackKoomiSense');
  r = sys.use('a', e, { targetId: 'b' }, four());
  assert.ok(r.ok && /1/.test(r.events[1].ar), 'counts jack + koomi');
  e.deck = [std('deep', 3, 'clubs'), std('top1', 9, 'hearts'), std('top2', 12, 'spades')];
  sys = arm('basra', e, 'a', 'basPeekDeck2');
  r = sys.use('a', e, {}, four());
  assert.ok(r.ok && r.events[1].ar.includes('بنت'), 'sees top deck card (queen)');
  byId(e, 'a').hand = [std('mine', 4, 'clubs'), std('keep', 6, 'hearts')];
  sys = arm('basra', e, 'a', 'basSwapDeck');
  r = sys.use('a', e, { itemId: 'mine' }, four());
  assert.ok(r.ok);
  assert.ok(byId(e, 'a').hand.some(c => c.id === 'top2'), 'took the deck top');
  assert.equal(e.deck[e.deck.length - 1].id, 'mine', 'surrendered card went on top');
  assert.ok(r.events[1].ar.includes('بنت'), 'result names the exact received card');
});

test('basra passives: capture bonus lands in breakdown; basra shield blocks +10', () => {
  const e = basraEngine();
  for (const p of e.players) p.hand = [std(p.id + 'x', 2, 'clubs'), std(p.id + 'y', 3, 'clubs')];
  byId(e, 'a').hand = [std('a5', 5, 'clubs'), std('a9', 9, 'clubs')];
  e.table = [std('t5', 5, 'hearts'), std('t8', 8, 'spades')];
  arm('basra', e, 'a', 'basCaptureBonus');
  const r = e.playCard('a', 'a5');
  assert.ok(r.ok);
  assert.equal(byId(e, 'a').powerBonusPoints, 5, 'first capture +5');
  assert.ok(r.events.some(ev => ev.type === 'powerUsed' && ev.playerId === 'a'));
  const events = [];
  e.endRound(events);
  const groups = Object.values(e.lastRound.breakdown);
  assert.ok(groups.some(g => g.bonus === 5), 'bonus appears in round breakdown');
  assert.ok(groups.every(g => g.total === g.majority + g.specials + g.basraPts + g.bonus));

  const e2 = basraEngine();
  for (const p of e2.players) p.hand = [std(p.id + 'x', 2, 'clubs'), std(p.id + 'y', 3, 'clubs')];
  byId(e2, 'a').hand = [std('a5', 5, 'clubs'), std('a9', 9, 'clubs')];
  e2.table = [std('t5', 5, 'hearts')];
  arm('basra', e2, 'b', 'basBasraShield');
  const r2 = e2.playCard('a', 'a5'); // captures the whole table = basra
  assert.ok(r2.ok);
  assert.equal(byId(e2, 'a').basras, 0, 'shielded basra earns no +10');
  assert.ok(r2.events.some(ev => ev.type === 'powerUsed' && ev.playerId === 'b'));
  assert.ok(r2.events.some(ev => ev.type === 'basra' && ev.basraShielded));
});

test('basra handicap: first deal 3 cards instead of 4, redeals normal', () => {
  const e = new BasraGame(four(), { rng: rng(43), mode: 'ffa' });
  const sys = new PowersSystem('basra', { powersEnabled: true, rng: rng(43) }, four());
  sys.stage = 'ready';
  sys.assignments.set('d', {
    playerId: 'd', isBot: false, level: 'handicap', options: [], powerId: null,
    chosen: true, handicapId: HANDICAPS.basra.id, usesLeft: null, lastUsedLap: 0,
    lastResult: null, pendingPick: null, botAttemptLap: 0,
  });
  sys.beforeRoundStart(e);
  e.startRound();
  assert.equal(byId(e, 'd').hand.length, 3, 'short first deal');
  for (const id of ['a', 'b', 'c']) assert.equal(byId(e, id).hand.length, 4);
  e.dealHands();
  assert.equal(byId(e, 'd').hand.length, 4, 'redeal is a normal 4');
});

/* ---------------- Shayeb behavior ---------------- */
function shayebEngine() {
  const e = new ShayebGame(four(), { rng: rng(51) });
  e.phase = 'playing'; e.turnIdx = 0;
  for (const p of e.players) { p.finishedPlace = null; p.hand = [std(p.id + '9', 9, 'clubs')]; }
  return e;
}

test('shayeb: sense, peek locks the fan, extra draw, draw from anyone', () => {
  const e = shayebEngine();
  byId(e, 'b').hand = [std('shayeb', 13, 'hearts'), std('b2', 2, 'clubs')];
  let sys = arm('shayeb', e, 'a', 'shyShayebSense');
  let r = sys.use('a', e, { targetId: 'b' }, four());
  assert.ok(r.ok && r.events[1].privateTo === 'a');
  sys = arm('shayeb', e, 'a', 'shyShayebSense');
  r = sys.use('a', e, { targetId: 'c' }, four());
  assert.ok(r.ok);
  assert.notEqual(r.events[1].ar, undefined);

  // Peek position 1 of d's fan (a draws from d), then draw exactly it.
  byId(e, 'a').hand = [std('a9', 9, 'clubs')];
  byId(e, 'd').hand = [std('d2', 2, 'hearts'), std('d3', 3, 'hearts'),
    std('d4', 4, 'hearts'), std('d5', 5, 'hearts')];
  sys = arm('shayeb', e, 'a', 'shyPeekPosition');
  r = sys.use('a', e, { targetId: 'd', choice: 1 }, four());
  assert.ok(r.ok, JSON.stringify(r));
  const drawn = e.drawCard('a', 1);
  assert.ok(drawn.ok);
  assert.ok(byId(e, 'a').hand.some(c => c.id === 'd3'),
    'fan stayed locked: drew the peeked card, no reshuffle');

  // Extra draw: two cards this turn.
  e.turnIdx = 0;
  byId(e, 'a').hand = [std('a9', 9, 'clubs')];
  byId(e, 'd').hand = [std('d2', 2, 'hearts'), std('d3', 3, 'hearts'),
    std('d4', 4, 'hearts'), std('d6', 6, 'hearts')];
  sys = arm('shayeb', e, 'a', 'shyExtraDraw');
  assert.ok(sys.use('a', e, {}, four()).ok);
  assert.ok(e.drawCard('a', 0).ok);
  assert.equal(byId(e, 'a').hand.length, 3, 'drew twice this turn');
  assert.equal(byId(e, 'd').hand.length, 2);

  // Draw from a chosen player instead of the previous one.
  e.turnIdx = 0;
  byId(e, 'a').hand = [std('a9', 9, 'clubs')];
  byId(e, 'c').hand = [std('c7', 7, 'spades'), std('c8', 8, 'spades')];
  sys = arm('shayeb', e, 'a', 'shyDrawFromAny');
  assert.ok(sys.use('a', e, { targetId: 'c' }, four()).ok);
  assert.equal(e.drawFrom(byId(e, 'a')).id, 'c');
  assert.ok(e.drawCard('a', 0).ok);
  assert.ok(byId(e, 'a').hand.some(c => c.id === 'c7' || c.id === 'c8'));
});

test('shayeb passives + handicap: safe-draw shield, pair bonus, held first pair', () => {
  const e = shayebEngine();
  byId(e, 'a').hand = [std('a9', 9, 'clubs')];
  byId(e, 'd').hand = [std('shayeb', 13, 'hearts'), std('d2', 2, 'hearts')];
  e.powerFanLocks.set('a', { fromId: 'd', index: 0 }); // deterministic fan
  arm('shayeb', e, 'a', 'shySafeDrawShield');
  const r = e.drawCard('a', 0); // would draw الشايب itself
  assert.ok(r.ok);
  assert.ok(byId(e, 'a').hand.some(c => c.id === 'd2'), 'drew another card instead');
  assert.ok(byId(e, 'd').hand.some(c => c.id === 'shayeb'), 'الشايب went back');
  assert.ok(r.events.some(ev => ev.type === 'powerUsed' && ev.playerId === 'a'));

  const a = byId(e, 'a');
  a.hand = [std('p1', 5, 'hearts'), std('p2', 5, 'clubs'), std('a9', 9, 'clubs')];
  arm('shayeb', e, 'a', 'shyPairBonus');
  const events = [];
  assert.equal(e.throwPairs(a, events), 1);
  assert.equal(a.powerBonusPoints, 10, 'first pair +10 round points');
  assert.ok(events.some(ev => ev.type === 'powerUsed' && ev.playerId === 'a'));

  // Held first pair: stays in hand through the deal, released after 1st turn.
  let held = null;
  for (let seed = 1; seed < 60 && !held; seed++) {
    const g = new ShayebGame(four(), { rng: rng(seed) });
    const sys = new PowersSystem('shayeb', { powersEnabled: true, rng: rng(seed) }, four());
    sys.stage = 'ready';
    sys.assignments.set('d', {
      playerId: 'd', isBot: false, level: 'handicap', options: [], powerId: null,
      chosen: true, handicapId: HANDICAPS.shayeb.id, usesLeft: null, lastUsedLap: 0,
      lastResult: null, pendingPick: null, botAttemptLap: 0,
    });
    sys.beforeRoundStart(g);
    g.startRound();
    if (g.powerHeldPair && g.powerHeldPair.has('d')) held = g;
  }
  assert.ok(held, 'found a deal where d has a pair to hold');
  const heldIds = [...held.powerHeldPair.get('d')];
  const dHand = byId(held, 'd').hand.map(c => c.id);
  assert.ok(heldIds.every(id => dHand.includes(id)),
    'held pair was NOT thrown at the deal');
  held.turnIdx = held.players.findIndex(p => p.id === 'd');
  assert.ok(held.drawCard('d', 0).ok);
  assert.ok(!held.powerHeldPair.has('d'), 'released after the first turn');
});

/* ---------------- Ashak behavior ---------------- */
function ashakEngine() {
  const e = new AshakGame(four(), { rng: rng(61), mode: 'cards' });
  e.phase = 'playing'; e.turnIdx = 0; e.claim = 5;
  for (const p of e.players) p.hand = [std(p.id + '1', 2, 'clubs'), std(p.id + '2', 3, 'clubs'),
    std(p.id + '3', 4, 'clubs'), std(p.id + '4', 6, 'clubs')];
  return e;
}
function setPile(e, older, thrown, thrower = 'b') {
  e.pile = [...older, ...thrown];
  e.lastThrow = { playerId: thrower, count: thrown.length, itemIds: thrown.map(c => c.id) };
}

test('ashak info/action: truth sense, glimpse, honest counts, pile cut, slip-in', () => {
  const e = ashakEngine();
  setPile(e, [std('o1', 5, 'clubs')], [std('t1', 5, 'hearts'), std('t2', 5, 'spades')]);
  let sys = arm('ashak', e, 'a', 'ashTruthSense');
  let r = sys.use('a', e, {}, four());
  assert.ok(r.ok && r.events[1].privateTo === 'a');
  const honestText = r.events[1].ar;
  setPile(e, [std('o1', 5, 'clubs')], [std('t1', 5, 'hearts'), std('t2', 3, 'spades')]);
  sys = arm('ashak', e, 'a', 'ashTruthSense');
  r = sys.use('a', e, {}, four());
  assert.ok(r.ok && r.events[1].ar !== honestText, 'honest vs lying reads differ');
  sys = arm('ashak', e, 'a', 'ashHonestInPile');
  r = sys.use('a', e, {}, four());
  assert.ok(r.ok && r.events[1].ar.includes('2'), 'two honest items in the pile');

  setPile(e, [std('o1', 1, 'clubs'), std('o2', 2, 'clubs'), std('o3', 3, 'clubs'),
    std('o4', 4, 'clubs')], [std('t1', 5, 'hearts'), std('t2', 5, 'spades')]);
  const deadBefore = e.deadCount;
  sys = arm('ashak', e, 'a', 'ashPileCut');
  r = sys.use('a', e, {}, four());
  assert.ok(r.ok);
  assert.ok(e.pile.length < 6 && e.deadCount > deadBefore, 'older half left the game');
  assert.deepEqual(e.pile.slice(-2).map(c => c.id), ['t1', 't2'],
    'last throw preserved on top for a challenge');

  const pileBefore = e.pile.length;
  sys = arm('ashak', e, 'a', 'ashDiscardToPile');
  r = sys.use('a', e, { itemId: 'a1' }, four());
  assert.ok(r.ok);
  assert.equal(byId(e, 'a').hand.length, 3);
  assert.equal(e.pile.length, pileBefore + 1);
  assert.deepEqual(e.pile.slice(-2).map(c => c.id), ['t1', 't2'],
    'slipped in UNDER the last throw');
});

test('ashak passives + handicap: challenge shield, penalty reducer, free pass, no-challenge lap', () => {
  const e = ashakEngine();
  // Wrong challenge into a 6-pile with the shield: take half, rest dies.
  setPile(e, [std('o1', 1, 'c'), std('o2', 2, 'c'), std('o3', 3, 'c'),
    std('o4', 4, 'c'), std('o5', 6, 'c')], [std('t1', 5, 'hearts')]);
  const handBefore = byId(e, 'a').hand.length;
  arm('ashak', e, 'a', 'ashChallengeShield');
  let r = e.challenge('a');
  assert.ok(r.ok);
  assert.equal(byId(e, 'a').hand.length, handBefore + 3, 'took half the pile');
  assert.equal(e.deadCount, 3, 'the other half left the game');
  assert.ok(r.events.some(ev => ev.type === 'powerUsed' && ev.playerId === 'a'));

  // Penalty reducer on an 8-pile: 3 die, take 5.
  const e2 = ashakEngine();
  setPile(e2, Array.from({ length: 7 }, (_, i) => std('o' + i, 1, 'clubs')),
    [std('t1', 5, 'hearts')]);
  const before2 = byId(e2, 'a').hand.length;
  arm('ashak', e2, 'a', 'ashReducePenalty');
  r = e2.challenge('a');
  assert.ok(r.ok);
  assert.equal(byId(e2, 'a').hand.length, before2 + 5);
  assert.equal(e2.deadCount, 3);

  // Free pass through a rejected pile-death vote.
  const e3 = ashakEngine();
  setPile(e3, [std('o1', 1, 'clubs')], [std('t1', 5, 'hearts')]);
  e3.noPass = true;
  assert.equal(e3.pass('a').ok, false, 'passing locked normally');
  arm('ashak', e3, 'a', 'ashFreePass');
  r = e3.pass('a');
  assert.ok(r.ok && r.events.some(ev => ev.type === 'powerUsed' && ev.playerId === 'a'));

  // Handicap: no challenging during the first lap.
  const e4 = ashakEngine();
  setPile(e4, [std('o1', 1, 'clubs')], [std('t1', 3, 'hearts')]); // a lie
  e4.powerNoChallengeIds = new Set(['a']); e4.powerLap = 1;
  assert.equal(e4.challenge('a').ok, false, 'blocked in lap 1');
  e4.powerLap = 2;
  assert.ok(e4.challenge('a').ok, 'allowed from lap 2');
});

/* ---------------- every handler actually runs ---------------- */
function richState(game) {
  const players = four();
  let e;
  if (game === 'uno') {
    e = unoEngine();
    byId(e, 'a').hand = [unoCard('a1', 'red', 'num', 5), unoCard('a2', 'blue', 'skip'),
      unoCard('a3', null, 'wild'), unoCard('a4', 'green', 'draw2'), unoCard('a5', 'red', 'num', 5)];
    byId(e, 'b').hand = [unoCard('b1', null, 'wild4'), unoCard('b2', 'red', 'reverse'),
      unoCard('b3', 'yellow', 'num', 9), unoCard('b4', 'red', 'draw2')];
    e.drawPile = Array.from({ length: 20 }, (_, i) =>
      unoCard('dp' + i, ['red', 'blue', 'green', 'yellow'][i % 4], 'num', i % 10));
    e.discardPile = [unoCard('top', 'red', 'num', 5)];
    e.currentColor = 'red';
  } else if (game === 'domino') {
    e = dominoEngine();
    byId(e, 'a').hand = [tile('a1', 6, 1), tile('a2', 3, 3), tile('a3', 0, 5)];
    byId(e, 'b').hand = [tile('b1', 6, 6), tile('b2', 3, 0), tile('b3', 5, 5)];
    byId(e, 'c').hand = [tile('c1', 1, 2)];
    byId(e, 'd').hand = [tile('d1', 4, 4)];
    e.boneyard = [tile('y1', 0, 0), tile('y2', 1, 6), tile('y3', 2, 3), tile('y4', 4, 5)];
  } else if (game === 'basra') {
    e = basraEngine();
    byId(e, 'a').hand = [std('a1', 5, 'clubs'), std('a2', 11, 'hearts'),
      std('a3', 7, 'diamonds'), std('a4', 1, 'spades')];
    byId(e, 'b').hand = [std('b1', 11, 'spades'), std('b2', 7, 'diamonds'),
      std('b3', 1, 'hearts'), std('b4', 12, 'clubs')];
    byId(e, 'b').captured = [std('cap1', 10, 'diamonds'), std('cap2', 2, 'clubs')];
    byId(e, 'b').basras = 1;
    e.table = [std('t1', 5, 'hearts'), std('t2', 3, 'spades'), std('t3', 8, 'clubs')];
    e.deck = Array.from({ length: 16 }, (_, i) => std('dk' + i, (i % 13) + 1, 'clubs'));
  } else if (game === 'shayeb') {
    e = shayebEngine();
    byId(e, 'a').hand = [std('a2', 2, 'clubs'), std('a3', 3, 'clubs'),
      std('a4', 4, 'clubs'), std('a6', 6, 'clubs')];
    byId(e, 'b').hand = [std('shayeb', 13, 'hearts'), std('b5', 5, 'hearts'),
      std('b5b', 5, 'spades'), std('b7', 7, 'hearts')];
    byId(e, 'c').hand = [std('c8', 8, 'clubs'), std('c9', 9, 'clubs')];
    byId(e, 'd').hand = [std('d2', 2, 'hearts'), std('d3', 3, 'hearts'),
      std('d4', 4, 'hearts'), std('d6', 6, 'hearts'), std('d7', 7, 'hearts')];
  } else {
    e = ashakEngine();
    for (const p of e.players)
      p.hand = [std(p.id + '5', 5, 'clubs'), std(p.id + '2', 2, 'clubs'),
        std(p.id + '3', 3, 'clubs'), std(p.id + '9', 9, 'clubs'), std(p.id + '5b', 5, 'spades')];
    setPile(e, [std('o1', 5, 'diamonds'), std('o2', 1, 'clubs'), std('o3', 5, 'hearts'),
      std('o4', 2, 'clubs')], [std('t1', 5, 'hearts'), std('t2', 3, 'spades')]);
  }
  return { engine: e, players };
}

test('every power in the catalog really executes on a rich state (no dead text)', () => {
  let ran = 0;
  for (const game of TABLE_GAMES) {
    for (const def of CATALOG[game]) {
      const { engine, players } = richState(game);
      const sys = arm(game, engine, 'a', def.id, players);
      if (def.kind === 'passive') {
        assert.ok(engine[PASSIVE_SETS[def.id]].has('a'), `${def.id} armed in engine`);
        ran++;
        continue;
      }
      const params = {};
      if (def.params.target)
        params.targetId = (def.id === 'shyPeekPosition' || def.id === 'shySafePositionSense')
          ? 'd' : 'b';
      if (def.params.item) params.itemId = byId(engine, 'a').hand[0].id;
      if (def.params.choice) params.choice = def.params.choice.default;
      const r = sys.use('a', engine, params, players);
      assert.ok(r.ok, `${def.id} executes: ${r.error || ''}`);
      assert.deepEqual(r.events[0], { type: 'powerUsed', playerId: 'a' },
        `${def.id} generic notice only`);
      assert.equal(r.events[1].privateTo, 'a', `${def.id} result is private`);
      assert.ok(r.events[1].ar && r.events[1].en, `${def.id} bilingual result`);
      if (sys.hasPendingPick('a')) {
        const items = sys.assignments.get('a').pendingPick.items;
        assert.ok(sys.pick('a', engine, items[0].id).ok, `${def.id} pick completes`);
      }
      ran++;
    }
  }
  assert.equal(ran, 75, 'all 75 powers exercised');
});
