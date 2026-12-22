'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { WinkGame } = require('../engine/wink.js');

const people = n => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'لاعب' + i, role: 'player' }));
const mk = (n = 6, opts = {}) => new WinkGame(people(n), { totalRounds: 2, rng: () => 0, ...opts });
const killer = g => g.players().find(p => p.gameRole === 'killer');
const innocents = g => g.players().filter(p => p.gameRole !== 'killer');

test('player count must be 5-15, one referee max', () => {
  assert.throws(() => mk(4), /5 لـ15/);
  assert.throws(() => mk(16), /5 لـ15/);
  assert.ok(mk(5)); assert.ok(mk(15));
  const ps = [...people(5), { id: 'r1', name: 'حكم', role: 'referee' }, { id: 'r2', name: 'حكم2', role: 'referee' }];
  assert.throws(() => new WinkGame(ps, {}), /حكم واحد/);
});

test('secrecy: roles hidden from public + others + spectator until reveal', () => {
  const ps = [...people(6), { id: 's1', name: 'مشاهد', role: 'spectator' }];
  const g = new WinkGame(ps, { detective: true, rng: () => 0 });
  const pub = g.publicState();
  assert.ok(pub.players.every(p => p.gameRole === null), 'no roles on host display');
  assert.strictEqual(pub.lastResult, null);
  for (const p of g.players()) {
    const st = g.stateFor(p.id);
    assert.ok(st.yourRole, 'own role visible');
    assert.ok(st.players.every(x => x.gameRole === null), 'others roles hidden');
  }
  assert.strictEqual(g.stateFor('s1').yourRole, null);
});

test('victim announces own death; parity gives killers the round', () => {
  const g = mk(5); // 1 killer, 4 innocents
  const k = killer(g);
  const inn = innocents(g);
  assert.ok(g.die(inn[0].id).ok);
  assert.strictEqual(g.phase, 'playing');
  assert.strictEqual(g.die(inn[0].id).ok, false, 'dead cannot die again');
  g.die(inn[1].id); g.die(inn[2].id); // 1 innocent vs 1 killer
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(g.lastResult.winner, 'killers');
  assert.strictEqual(g.person(k.id).score, 100);
  assert.deepStrictEqual(g.publicState().lastResult.killerIds, [k.id], 'killer revealed after round');
});

test('correct accusation exposes killer, accuser +50, innocents +100', () => {
  const g = mk(6);
  const k = killer(g);
  const accuser = innocents(g)[0];
  assert.ok(g.accuse(accuser.id, k.id).ok);
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(g.lastResult.winner, 'innocents');
  assert.strictEqual(g.person(accuser.id).score, 150, '+50 catch +100 alive innocent');
  assert.strictEqual(g.person(k.id).alive, false);
});

test('wrong accusation eliminates the accuser', () => {
  const g = mk(6);
  const inn = innocents(g);
  assert.ok(g.accuse(inn[0].id, inn[1].id).ok);
  assert.strictEqual(g.phase, 'playing');
  assert.strictEqual(g.person(inn[0].id).alive, false, 'accuser out');
  assert.strictEqual(g.person(inn[1].id).alive, true);
  assert.strictEqual(g.accuse(inn[0].id, killer(g).id).ok, false, 'dead cannot accuse');
  assert.strictEqual(g.accuse(inn[1].id, inn[1].id).ok, false, 'no self-accuse');
});

test('multiple killers know each other; all must be caught', () => {
  const g = mk(8, { killerCount: 2 });
  const ks = g.players().filter(p => p.gameRole === 'killer');
  assert.strictEqual(ks.length, 2);
  assert.deepStrictEqual(g.stateFor(ks[0].id).fellowKillers, [ks[1].name]);
  const inn = innocents(g);
  g.accuse(inn[0].id, ks[0].id);
  assert.strictEqual(g.phase, 'playing', 'one killer still free');
  g.accuse(inn[1].id, ks[1].id);
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(g.lastResult.winner, 'innocents');
});

test('detective checks once secretly', () => {
  const g = mk(6, { detective: true });
  const det = g.players().find(p => p.gameRole === 'detective');
  assert.ok(det);
  const k = killer(g);
  assert.strictEqual(g.pick(innocents(g).find(p => p.id !== det.id).id, k.id).ok, false, 'only detective checks');
  const r = g.pick(det.id, k.id);
  assert.ok(r.ok);
  assert.strictEqual(r.events[0].privateTo, det.id);
  assert.strictEqual(g.stateFor(det.id).checkResult.isKiller, true);
  assert.strictEqual(g.stateFor(k.id).checkResult, null, 'result private to detective');
  assert.strictEqual(g.pick(det.id, innocents(g)[0].id).ok, false, 'once per round');
});

test('host/referee announces death; players cannot', () => {
  const ps = [...people(6), { id: 'r1', name: 'حكم', role: 'referee' }];
  const g = new WinkGame(ps, { rng: () => 0 });
  const inn = innocents(g);
  assert.strictEqual(g.hostDie(false, inn[0].id, inn[1].id).ok, false);
  assert.ok(g.hostDie(false, inn[0].id, 'r1').ok, 'referee announces');
  assert.ok(g.hostDie(true, inn[1].id, null).ok, 'host announces');
});

test('timer expiry = killers survived; rounds and match over', () => {
  let now = 1000;
  const g = mk(5, { totalRounds: 1, roundSeconds: 10, now: () => now });
  now += 11000;
  assert.ok(g.expireTimer().ok);
  assert.strictEqual(g.lastResult.winner, 'killers');
  assert.ok(g.nextRound(null, true).ok);
  assert.strictEqual(g.phase, 'matchOver');
  assert.strictEqual(g.matchWinnerId, killer(g).id);
});

test('killer leaving mid-round resolves the round', () => {
  const g = mk(6);
  assert.ok(g.removePlayer(killer(g).id).ok);
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(g.lastResult.winner, 'innocents');
});
