'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { InsightGame, BANK, BATTLE, PUNISHMENTS, CATEGORIES } = require('../engine/insight.js');

const people = n => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'لاعب' + i, role: 'player' }));
const mk = (n = 4, opts = {}) => new InsightGame(people(n), {
  totalRounds: 2, questions: ['إيه فيلم {name} المفضل؟', 'إيه أكلة {name}؟', 'سؤال تالت عن {name}؟'],
  rng: () => 0, ...opts,
});

test('bank: 5 modes x32 Arabic questions, battle 40, punishments 24', () => {
  assert.strictEqual(CATEGORIES.length, 5);
  for (const c of CATEGORIES) {
    assert.strictEqual(c.count, 32, c.id);
    for (const q of BANK[c.id].questions) assert.ok(q.trim().length > 5 && q.includes('{name}'), q);
  }
  assert.strictEqual(BATTLE.length, 40);
  assert.strictEqual(PUNISHMENTS.length, 24);
});

test('player count must be 3-10', () => {
  assert.throws(() => mk(2), /3 لـ10/);
  assert.throws(() => mk(11), /3 لـ10/);
  assert.ok(mk(3)); assert.ok(mk(10));
});

test('classic: subject answers secretly, picks anonymous best, author +100', () => {
  const g = mk(4, { flow: 'classic' });
  const subject = g.subjectId;
  assert.ok(g.question.includes(g.person(subject).name), 'question names the subject');
  for (const p of g.players()) g.answer(p.id, p.id === subject ? 'الحقيقية' : 'إجابة ' + p.name);
  assert.strictEqual(g.phase, 'pick');
  const pub = g.publicState();
  assert.strictEqual(pub.anonymousAnswers.length, 3, 'subject own answer not pickable');
  assert.ok(!JSON.stringify(pub.anonymousAnswers).includes('الحقيقية'), 'subject secret answer hidden');
  assert.deepStrictEqual(pub.answers, {}, 'authors hidden while picking');
  const other = g.players().find(p => p.id !== subject);
  assert.strictEqual(g.pick(other.id, 0).ok, false, 'only subject picks');
  const key = g.answerOrder.indexOf(other.id);
  assert.ok(g.pick(subject, key).ok);
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(g.person(other.id).score, 100);
  assert.strictEqual(g.lastResult.subjectAnswer, 'الحقيقية');
});

test('classic bonus: picked answer matching subject own answer = +150', () => {
  const g = mk(4, { flow: 'classic' });
  const subject = g.subjectId;
  const other = g.players().find(p => p.id !== subject);
  for (const p of g.players()) g.answer(p.id, p.id === subject || p.id === other.id ? 'البيتزا' : 'غيرها ' + p.name);
  g.pick(subject, g.answerOrder.indexOf(other.id));
  assert.strictEqual(g.person(other.id).score, 150);
  assert.strictEqual(g.lastResult.bonus, 50);
});

test('blackout: chooser cannot answer, picks best, wheel punishes a non-winner', () => {
  const g = mk(4, { flow: 'blackout' });
  const chooser = g.subjectId;
  assert.strictEqual(g.answer(chooser, 'أنا').ok, false, 'chooser does not answer');
  for (const p of g.players().filter(x => x.id !== chooser)) g.answer(p.id, 'إجابة ' + p.name);
  assert.strictEqual(g.phase, 'pick');
  assert.strictEqual(g.publicState().anonymousAnswers.length, 3);
  const winner = g.answerOrder[0];
  assert.ok(g.pick(chooser, 0).ok);
  assert.strictEqual(g.phase, 'wheel');
  assert.strictEqual(g.person(winner).score, 100);
  assert.ok(g.wheel.punishment && PUNISHMENTS.includes(g.wheel.punishment));
  assert.notStrictEqual(g.wheel.targetId, winner, 'winner is not punished');
  assert.strictEqual(g.person(g.wheel.targetId).punished, 1);
  assert.ok(g.nextRound(null, true).ok);
  assert.strictEqual(g.round, 2);
  assert.notStrictEqual(g.subjectId, chooser, 'chooser rotates');
});

test('battle: everyone completes, anonymous vote, no self-vote, winner +100', () => {
  const g = mk(4, { flow: 'battle', questions: BATTLE.slice(0, 3) });
  assert.strictEqual(g.subjectId, null);
  for (const p of g.players()) g.answer(p.id, 'تكملة ' + p.name);
  assert.strictEqual(g.phase, 'vote');
  const pub = g.publicState();
  assert.strictEqual(pub.anonymousAnswers.length, 4);
  assert.deepStrictEqual(pub.answers, {}, 'authors hidden while voting');
  const champ = g.players()[1];
  assert.strictEqual(g.vote(champ.id, g.answerOrder.indexOf(champ.id)).ok, false, 'no self-vote');
  for (const p of g.players()) {
    const target = p.id === champ.id ? g.players()[0].id : champ.id;
    assert.ok(g.vote(p.id, g.answerOrder.indexOf(target)).ok);
  }
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(g.person(champ.id).score, 100);
  assert.deepStrictEqual(g.lastResult.winners, [champ.id]);
});

test('battle tie: +50 each', () => {
  const g = mk(4, { flow: 'battle', questions: BATTLE.slice(0, 3) });
  for (const p of g.players()) g.answer(p.id, 'تكملة ' + p.name);
  const [a, b, c, d] = g.players();
  g.vote(a.id, g.answerOrder.indexOf(b.id));
  g.vote(b.id, g.answerOrder.indexOf(a.id));
  g.vote(c.id, g.answerOrder.indexOf(a.id));
  g.vote(d.id, g.answerOrder.indexOf(b.id));
  assert.strictEqual(g.person(a.id).score, 50);
  assert.strictEqual(g.person(b.id).score, 50);
});

test('rounds, match over, ranking sorted by score', () => {
  const g = mk(3, { flow: 'classic', totalRounds: 1 });
  const subject = g.subjectId;
  for (const p of g.players()) g.answer(p.id, 'إجابة ' + p.name);
  g.pick(subject, 0);
  assert.ok(g.nextRound(null, true).ok);
  assert.strictEqual(g.phase, 'matchOver');
  const ranked = g.publicState().players;
  assert.ok(ranked[0].score >= ranked[1].score && ranked[1].score >= ranked[2].score);
  assert.strictEqual(g.matchWinnerId, ranked[0].id);
});

test('timers: answer expiry fills blanks, pick expiry auto-picks', () => {
  let now = 1000;
  const g = mk(4, { flow: 'classic', answerSeconds: 10, pickSeconds: 10, now: () => now });
  g.answer(g.players()[0].id, 'واحدة');
  now += 11000;
  assert.ok(g.expireTimer().ok);
  assert.strictEqual(g.phase, 'pick');
  now += 11000;
  assert.ok(g.expireTimer().ok);
  assert.strictEqual(g.phase, 'reveal');
});

test('subject leaving mid-round voids and restarts the round', () => {
  const g = mk(4, { flow: 'classic' });
  const subject = g.subjectId;
  g.answer(g.players().find(p => p.id !== subject).id, 'إجابة');
  assert.ok(g.removePlayer(subject).ok);
  assert.strictEqual(g.round, 1);
  assert.strictEqual(g.phase, 'answer');
  assert.notStrictEqual(g.subjectId, subject);
});

test('spectator sees question but cannot answer', () => {
  const ps = [...people(3), { id: 's1', name: 'مشاهد', role: 'spectator' }];
  const g = new InsightGame(ps, { flow: 'classic', questions: ['سؤال عن {name}؟'], rng: () => 0 });
  assert.ok(g.stateFor('s1').question);
  assert.strictEqual(g.answer('s1', 'x').ok, false);
});
