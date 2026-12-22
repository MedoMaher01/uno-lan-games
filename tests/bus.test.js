'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { BusGame, FIELDS, LETTERS, startsWithLetter } = require('../engine/bus.js');

const people = n => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'لاعب' + i, role: 'player' }));
const full = (boy) => ({ boy, girl: 'مريم', animal: 'ماعز', plant: 'مانجو', object: 'مكتب', country: 'مصر', food: 'ملوخية', job: 'مهندس' });
const mk = (n = 3, opts = {}) => new BusGame(people(n), { totalRounds: 2, letter: 'م', rng: () => 0, ...opts });

test('fields and letters', () => {
  assert.strictEqual(FIELDS.length, 8);
  assert.ok(LETTERS.length >= 28);
  assert.ok(startsWithLetter('محمد', 'م'));
  assert.ok(startsWithLetter('الموز', 'م'), 'leading ال ignored');
  assert.ok(startsWithLetter('إبراهيم', 'ا'));
  assert.ok(!startsWithLetter('أحمد', 'م'));
  assert.ok(!startsWithLetter('', 'م'));
});

test('player count 2-12, host letter first, fields toggle + custom', () => {
  assert.throws(() => mk(1), /2 لـ12/);
  assert.throws(() => mk(13), /2 لـ12/);
  const g = mk(3, { fields: { job: false, food: false }, customField: 'أغنية' });
  assert.strictEqual(g.letter, 'م');
  assert.deepStrictEqual(g.fields.map(f => f.id), ['boy', 'girl', 'animal', 'plant', 'object', 'country', 'custom']);
  assert.strictEqual(g.fields[6].label, '⭐ أغنية');
});

test('scoring: unique 10, duplicate 5, empty/wrong 0', () => {
  const g = mk(3);
  const [a, b, c] = g.players();
  g.submit(a.id, full('محمد'));
  g.submit(b.id, full('محمود')); // girl/animal/... duplicates with a
  g.stop(c.id, { boy: 'مصطفى', girl: 'سارة', animal: '', plant: 'موز', object: 'مراية', country: 'المغرب', food: 'مسقعة', job: 'محامي' });
  assert.strictEqual(g.phase, 'review');
  assert.ok(g.hostAdvance(true).ok);
  assert.strictEqual(g.phase, 'reveal');
  // a: boy unique 10 + 7 duplicates x5 = 45
  assert.strictEqual(g.breakdown[a.id].total, 45);
  assert.strictEqual(g.breakdown[b.id].total, 45);
  // c: boy10 girl0(wrong) animal0 plant10 object10 country10(ال) food10 job10 = 60, penalty 2 bad x5=10 -> 50
  assert.strictEqual(g.breakdown[c.id].penalty, 10);
  assert.strictEqual(g.breakdown[c.id].total, 50);
  assert.strictEqual(g.person(c.id).score, 50);
});

test('stopper with complete valid fields: no penalty', () => {
  const g = mk(2);
  const [a, b] = g.players();
  g.submit(b.id, full('محمود'));
  g.stop(a.id, full('محمد'));
  g.hostAdvance(true);
  assert.strictEqual(g.breakdown[a.id].penalty, 0);
});

test('objections: majority of others rejects; judge overrides', () => {
  const g = mk(4);
  const [a, b, c, d] = g.players();
  g.submit(a.id, full('محمد'));
  g.submit(b.id, full('محمود'));
  g.submit(c.id, full('مصطفى'));
  g.stop(d.id, full('ماجد'));
  // animal ماعز for everyone; object to a's animal from b and c (2 of 3 others = majority)
  g.object(b.id, a.id, 'animal');
  assert.strictEqual(g.publicState().validity[a.id].animal, true, '1 of 3 not majority');
  g.object(c.id, a.id, 'animal');
  assert.strictEqual(g.publicState().validity[a.id].animal, false, 'majority rejected');
  // judge restores it
  assert.ok(g.judge(a.id, true, a.id, 'animal', true).ok);
  assert.strictEqual(g.publicState().validity[a.id].animal, true);
  // judge rejects b's boy
  assert.ok(g.judge(a.id, true, b.id, 'boy', false).ok);
  assert.strictEqual(g.publicState().validity[b.id].boy, false);
  assert.strictEqual(g.object(a.id, a.id, 'boy').ok, false, 'no self-objection');
  assert.strictEqual(g.judge(b.id, false, a.id, 'boy', false).ok, false, 'players cannot judge');
});

test('timer expiry goes to review with drafts; letters differ per round', () => {
  let now = 1000;
  const g = mk(3, { writingSeconds: 10, now: () => now });
  const firstLetter = g.letter;
  g.submit(g.players()[0].id, full('محمد'));
  now += 11000;
  assert.ok(g.expireTimer().ok);
  assert.strictEqual(g.phase, 'review');
  g.hostAdvance(true); // score
  assert.ok(g.nextRound(null, true).ok);
  assert.strictEqual(g.round, 2);
  assert.notStrictEqual(g.letter, firstLetter);
});

test('match over and ranking', () => {
  const g = mk(2, { totalRounds: 1 });
  const [a, b] = g.players();
  g.submit(b.id, { boy: 'محمود' });
  g.stop(a.id, full('محمد'));
  g.hostAdvance(true);
  assert.ok(g.nextRound(null, true).ok);
  assert.strictEqual(g.phase, 'matchOver');
  assert.strictEqual(g.matchWinnerId, a.id);
  const ranked = g.publicState().players;
  assert.ok(ranked[0].score >= ranked[1].score);
});

test('answers hidden while writing', () => {
  const g = mk(3);
  g.submit(g.players()[0].id, full('محمد'));
  assert.deepStrictEqual(g.publicState().answers, {});
  assert.deepStrictEqual(g.stateFor(g.players()[1].id).yourAnswers, {});
});
