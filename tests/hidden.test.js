'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { HiddenGame, BANK, CATEGORIES } = require('../engine/hidden.js');

const people = n => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'لاعب' + i, role: 'player' }));
// rng fixed at 0: deck stays in order-ish, odd = first of pool.
const mk = (n = 4, opts = {}) => new HiddenGame(people(n), {
  totalRounds: 2, pairs: [['سؤال الأغلبية؟', 'سؤال المختلف؟'], ['سؤال تاني؟', 'مختلف تاني؟'], ['تالت؟', 'مختلف تالت؟']],
  rng: () => 0, ...opts,
});
const answerAll = g => { for (const p of g.players()) g.answer(p.id, 'إجابة ' + p.name); };

test('bank: 10 categories, 200 pairs, all non-empty and different', () => {
  assert.strictEqual(CATEGORIES.length, 10);
  assert.strictEqual(CATEGORIES.reduce((s, c) => s + c.count, 0), 200);
  for (const c of CATEGORIES) {
    assert.strictEqual(c.count, 20, c.id);
    for (const [a, b] of BANK[c.id].pairs) {
      assert.ok(a.trim() && b.trim() && a !== b, c.id + ': ' + a);
    }
  }
});

test('player count must be 3-10', () => {
  assert.throws(() => mk(2), /3 لـ10/);
  assert.throws(() => mk(11), /3 لـ10/);
  assert.ok(mk(3)); assert.ok(mk(10));
});

test('secrecy: odd question/owner hidden from public + others + spectator until reveal', () => {
  const ps = [...people(4), { id: 's1', name: 'مشاهد', role: 'spectator' }];
  const g = new HiddenGame(ps, { totalRounds: 1, pairs: [['أغلبية؟', 'مختلف سر؟']], rng: () => 0 });
  const oddId = g.oddId;
  const pub = JSON.stringify(g.publicState());
  assert.ok(!pub.includes('مختلف سر'), 'odd question not in public state');
  assert.ok(!pub.includes('أغلبية'), 'majority question not in public state either');
  assert.strictEqual(g.publicState().oddId, null);
  for (const p of g.players()) {
    const st = g.stateFor(p.id);
    assert.strictEqual(st.yourQuestion, p.id === oddId ? 'مختلف سر؟' : 'أغلبية؟');
    assert.strictEqual(st.oddId, null);
  }
  assert.strictEqual(g.stateFor('s1').yourQuestion, null, 'spectator sees no question');
});

test('answers hidden until everyone answered, then revealed together', () => {
  const g = mk(4);
  const [a, b, c, d] = g.players();
  assert.ok(g.answer(a.id, 'أيوه').ok);
  assert.deepStrictEqual(g.publicState().answers, {}, 'answers hidden mid-phase');
  assert.strictEqual(g.stateFor(a.id).yourAnswer, 'أيوه');
  assert.strictEqual(g.answer(a.id, 'تاني').ok, false, 'answer locked');
  g.answer(b.id, 'لأ'); g.answer(c.id, 'أيوه');
  assert.strictEqual(g.phase, 'answer');
  g.answer(d.id, 'يمكن');
  assert.strictEqual(g.phase, 'discuss');
  assert.strictEqual(Object.keys(g.publicState().answers).length, 4, 'all answers shown together');
  assert.strictEqual(g.publicState().oddId, null, 'odd still secret during discussion');
});

test('caught: unique top vote on the odd one exposes them, correct voters +50', () => {
  const g = mk(4);
  answerAll(g);
  assert.ok(g.hostAdvance(true).ok); // discuss -> vote
  assert.strictEqual(g.phase, 'vote');
  const odd = g.oddId;
  const others = g.players().filter(p => p.id !== odd);
  assert.strictEqual(g.vote(others[0].id, others[0].id).ok, false, 'no self vote');
  g.vote(others[0].id, odd);
  g.vote(others[1].id, odd);
  assert.deepStrictEqual(g.publicState().votes, {}, 'votes hidden until reveal');
  g.vote(others[2].id, others[1].id);
  assert.strictEqual(g.phase, 'vote', 'waiting for odd one vote');
  g.vote(odd, others[0].id);
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(g.lastResult.caught, true);
  assert.strictEqual(g.person(odd).caught, 1);
  assert.strictEqual(g.person(odd).score, 0);
  assert.strictEqual(g.person(others[0].id).score, 50);
  assert.strictEqual(g.person(others[1].id).score, 50);
  assert.strictEqual(g.person(others[2].id).score, 0);
  assert.strictEqual(g.publicState().oddId, odd, 'odd revealed after vote');
  assert.ok(g.publicState().oddQuestion.includes('مختلف'));
});

test('survived: wrong accusation gives odd +100, correct voters still +50', () => {
  const g = mk(4);
  answerAll(g); g.hostAdvance(true);
  const odd = g.oddId;
  const others = g.players().filter(p => p.id !== odd);
  g.vote(others[0].id, odd);           // correct
  g.vote(others[1].id, others[0].id);  // wrong
  g.vote(others[2].id, others[0].id);  // wrong -> others[0] accused
  g.vote(odd, others[0].id);
  assert.strictEqual(g.lastResult.caught, false);
  assert.strictEqual(g.person(odd).score, 100);
  assert.strictEqual(g.person(odd).survived, 1);
  assert.strictEqual(g.person(others[0].id).score, 50);
});

test('tie at the top = nobody accused, odd survives', () => {
  const g = mk(4);
  answerAll(g); g.hostAdvance(true);
  const odd = g.oddId;
  const [x, y, z] = g.players().filter(p => p.id !== odd);
  g.vote(x.id, odd); g.vote(y.id, x.id); g.vote(z.id, y.id); g.vote(odd, z.id);
  // every target has 1 vote -> tie
  assert.strictEqual(g.lastResult.accusedId, null);
  assert.strictEqual(g.lastResult.caught, false);
  assert.strictEqual(g.person(odd).score, 100);
});

test('rounds accumulate, odd rotates, match over with winner', () => {
  const g = mk(4, { totalRounds: 2 });
  const odd1 = g.oddId;
  answerAll(g); g.hostAdvance(true);
  for (const p of g.players()) g.vote(p.id, g.players().find(x => x.id !== p.id).id);
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(g.nextRound('p0', false).ok, false, 'host only');
  assert.ok(g.nextRound(null, true).ok);
  assert.strictEqual(g.round, 2);
  assert.notStrictEqual(g.oddId, odd1, 'odd one rotates');
  answerAll(g); g.hostAdvance(true);
  for (const p of g.players()) g.vote(p.id, g.players().find(x => x.id !== p.id).id);
  assert.ok(g.nextRound(null, true).ok);
  assert.strictEqual(g.phase, 'matchOver');
  const best = Math.max(...g.players().map(p => p.score));
  if (!g.drawn) assert.strictEqual(g.person(g.matchWinnerId).score, best);
});

test('timers: discuss expiry -> vote, vote expiry resolves, pause/resume', () => {
  let now = 1000000;
  const g = mk(4, { discussSeconds: 60, voteSeconds: 30, now: () => now });
  answerAll(g);
  assert.ok(g.timerEndsAt, 'discuss timer armed');
  assert.ok(g.pauseTimer(true).ok);
  assert.strictEqual(g.timerEndsAt, null);
  now += 5000;
  assert.ok(g.resumeTimer(true).ok);
  now += 61000;
  assert.ok(g.expireTimer().ok);
  assert.strictEqual(g.phase, 'vote');
  const odd = g.oddId;
  const other = g.players().find(p => p.id !== odd);
  g.vote(other.id, odd);
  now += 31000;
  assert.ok(g.expireTimer().ok);
  assert.strictEqual(g.phase, 'reveal', 'vote timer resolves with votes cast');
  assert.strictEqual(g.lastResult.caught, true, 'single vote on odd = accused');
});

test('host advance fills missing answers; spectator cannot answer/vote', () => {
  const ps = [...people(3), { id: 's1', name: 'مشاهد', role: 'spectator' }];
  const g = new HiddenGame(ps, { totalRounds: 1, pairs: [['أ؟', 'ب؟']], rng: () => 0 });
  assert.strictEqual(g.answer('s1', 'x').ok, false);
  g.answer(g.players()[0].id, 'إجابة');
  assert.ok(g.hostAdvance(true).ok);
  assert.strictEqual(g.phase, 'discuss');
  assert.strictEqual(Object.values(g.answers).filter(a => a === '—').length, 2);
});

test('odd one leaving mid-round voids and restarts the round', () => {
  const g = mk(5);
  const odd = g.oddId;
  g.answer(g.players()[0].id, 'x');
  const r = g.removePlayer(odd, 'leave');
  assert.ok(r.ok);
  assert.strictEqual(g.round, 1, 'same round number restarted');
  assert.strictEqual(g.phase, 'answer');
  assert.notStrictEqual(g.oddId, odd);
  assert.deepStrictEqual(g.answers, {}, 'answers reset');
});

test('dropping below 3 players ends the match by score', () => {
  const g = mk(3);
  g.person('p0').score = 100;
  g.removePlayer('p2', 'leave');
  assert.strictEqual(g.phase, 'matchOver');
  assert.strictEqual(g.matchWinnerId, 'p0');
});

test('category selection limits the deck', () => {
  const g = new HiddenGame(people(4), { totalRounds: 1, category: 'food', rng: () => 0.5 });
  assert.ok(BANK.food.pairs.some(([a, b]) => a === g.pair.majority && b === g.pair.odd));
  assert.strictEqual(g.categoryLabel, '🍔 أكل');
  const r = new HiddenGame(people(4), { totalRounds: 1, category: 'random', rng: () => 0.5 });
  assert.strictEqual(r.deck.length, 200);
});
