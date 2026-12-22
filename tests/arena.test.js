'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { ArenaGame, BANK, CATEGORIES, normalizeAnswer, matchesAnswer, speedPoints } =
  require('../engine/arena.js');

const people = n => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'لاعب' + i, role: 'player' }));
const QS = [
  ['ما عاصمة مصر؟', 'القاهرة'],
  ['كم عدد أيام الأسبوع؟', '7', 'سبعة'],
  ['ما أكبر كوكب؟', 'المشتري'],
  ['من بطل ون بيس؟', 'مونكي دي لوفي', 'لوفي'],
];
const mk = (n = 4, opts = {}) => new ArenaGame(people(n),
  { totalRounds: 2, answerSeconds: 0, questions: QS, rng: () => 0.99, ...opts });

test('question bank: 200+ Arabic questions, categorized, no duplicates, short answers', () => {
  const all = Object.values(BANK).flatMap(c => c.questions);
  assert.ok(all.length >= 200, `bank has ${all.length} questions`);
  assert.ok(CATEGORIES.length >= 9, 'at least 9 categories');
  assert.strictEqual(CATEGORIES.reduce((s, c) => s + c.count, 0), all.length);
  for (const c of Object.values(BANK)) assert.ok(c.questions.length >= 20, c.label);
  assert.strictEqual(new Set(all.map(q => q[0])).size, all.length, 'no duplicate questions');
  for (const q of all) {
    assert.ok(q[0].endsWith('؟'), `question mark: ${q[0]}`);
    assert.ok(q[1] && q[1].split(' ').length <= 4, `short answer: ${q[1]}`);
    assert.ok(!normalizeAnswer(q[0]).includes(normalizeAnswer(q[1])),
      `answer not leaked in question: ${q[0]} / ${q[1]}`);
  }
  const withAliases = all.filter(q => q.length > 2).length;
  assert.ok(withAliases >= 80, `${withAliases} questions carry accepted synonyms`);
});

test('player count must be 2-16 (spectators extra)', () => {
  assert.throws(() => mk(1), /2 لـ16/);
  assert.throws(() => mk(17), /2 لـ16/);
  assert.ok(mk(2)); assert.ok(mk(16));
  const g = new ArenaGame([...people(16), { id: 's1', name: 'مشاهد', role: 'spectator' }],
    { questions: QS, answerSeconds: 0 });
  assert.strictEqual(g.players().length, 16);
});

test('host categories: only chosen categories are drawn; empty = all', () => {
  const g = new ArenaGame(people(3),
    { totalRounds: 30, answerSeconds: 0, categories: ['geography'], rng: Math.random });
  const geo = new Set(BANK.geography.questions.map(q => q[0]));
  for (let i = 0; i < 30; i++) {
    assert.ok(geo.has(g.entry.question), 'geography only');
    g.hostAdvance(true);           // reveal
    if (g.phase === 'reveal') g.nextRound(null, true);
  }
  assert.strictEqual(g.phase, 'matchOver');
  const all = new ArenaGame(people(3), { categories: [], answerSeconds: 0 });
  assert.strictEqual(all.categories.length, CATEGORIES.length, 'empty selection = all categories');
  const bad = new ArenaGame(people(3), { categories: ['nope'], answerSeconds: 0 });
  assert.strictEqual(bad.categories.length, CATEGORIES.length, 'invalid selection = all');
  const two = new ArenaGame(people(3), { categories: ['anime', 'games', 'anime'], answerSeconds: 0 });
  assert.deepStrictEqual(two.categories, ['anime', 'games'], 'multi-select, deduplicated');
});

test('same question for everyone; answer secret until reveal', () => {
  const ps = [...people(4), { id: 's1', name: 'مشاهد', role: 'spectator' }];
  const g = new ArenaGame(ps, { questions: QS, answerSeconds: 0, rng: () => 0.99 });
  const pub = g.publicState();
  assert.strictEqual(pub.answer, null, 'no answer on host display');
  assert.ok(!JSON.stringify(pub).includes(g.entry.answer), 'answer nowhere in public state');
  for (const p of g.players()) {
    assert.strictEqual(g.stateFor(p.id).question, pub.question, 'same question on every phone');
    assert.strictEqual(g.stateFor(p.id).answer, null);
  }
  assert.strictEqual(g.stateFor('s1').answer, null, 'spectator sees no answer');
  // Answering does not leak correctness to the answerer or anyone else.
  g.answer('p0', g.entry.answer);
  assert.strictEqual(g.stateFor('p0').yourAnswer, g.entry.answer);
  assert.strictEqual(g.stateFor('p0').answer, null, 'right/wrong not told early');
  assert.deepStrictEqual(g.publicState().answeredIds, ['p0'], 'only who answered is public');
  assert.ok(!JSON.stringify(g.publicState()).includes(g.entry.answer),
    'submitted correct answer still secret');
});

test('speed scoring: first correct +1000, then less by rank and delay', () => {
  assert.strictEqual(speedPoints(1, 0), 1000);
  assert.strictEqual(speedPoints(1, 25), 1000, 'first correct is always exactly 1000');
  assert.strictEqual(speedPoints(2, 0), 925);
  assert.strictEqual(speedPoints(2, 5), 900);
  assert.strictEqual(speedPoints(16, 120), 100, 'floor of 100 for any correct answer');

  let now = 100000;
  const g = mk(4, { now: () => now });
  const ans = g.entry.answer;
  now += 2000; assert.ok(g.answer('p0', ans).ok);        // first, +2s
  now += 5000; assert.ok(g.answer('p1', ans).ok);        // second, 5s later
  now += 0;    assert.ok(g.answer('p2', 'إجابة غلط').ok);
  assert.strictEqual(g.phase, 'answer', 'waits for everyone');
  now += 0;    assert.ok(g.answer('p3', ans).ok);        // third, same time as p1
  assert.strictEqual(g.phase, 'reveal', 'all answered -> reveal');
  const rows = Object.fromEntries(g.lastResult.rows.map(r => [r.playerId, r]));
  assert.strictEqual(rows.p0.points, 1000);
  assert.strictEqual(rows.p0.rank, 1);
  assert.strictEqual(rows.p1.points, 900, '1000 - 75 (rank) - 25 (5s delay)');
  assert.strictEqual(rows.p3.points, 825, '1000 - 150 (rank 3) - 25 (5s delay)');
  assert.strictEqual(rows.p2.points, 0, 'wrong answer scores 0');
  assert.strictEqual(g.person('p0').score, 1000);
  assert.strictEqual(g.person('p0').fastest, 1);
  assert.strictEqual(g.publicState().answer, ans, 'answer revealed');
  assert.strictEqual(g.publicState().players[0].id, 'p0', 'live ranking sorted by score');
});

test('loose Arabic matching: ال / hamza / ةه / ىي / digits / number words / synonyms', () => {
  const entry = (answer, aliases = []) => ({ answer, aliases });
  assert.ok(matchesAnswer('قاهره', entry('القاهرة')), 'ال + ة/ه');
  assert.ok(matchesAnswer('الأقصر', entry('الأقصر')));
  assert.ok(matchesAnswer('اقصر', entry('الأقصر')), 'hamza + ال');
  assert.ok(matchesAnswer('افريست', entry('إفرست', ['إفريست'])), 'synonym spelling');
  assert.ok(matchesAnswer('موسي', entry('موسى')), 'ى/ي');
  assert.ok(matchesAnswer('٧', entry('7')), 'Arabic-Indic digit');
  assert.ok(matchesAnswer('سبعة', entry('7')), 'number word');
  assert.ok(matchesAnswer('سبع', entry('7')), 'short number word');
  assert.ok(matchesAnswer('تمانية', entry('8')), 'dialect number word');
  assert.ok(matchesAnswer('١٩٤٥', entry('1945')));
  assert.ok(matchesAnswer('مية', entry('100')));
  assert.ok(matchesAnswer('لوفي', entry('مونكي دي لوفي', ['لوفي'])), 'synonym');
  assert.ok(matchesAnswer('عبدالناصر', entry('عبد الناصر')), 'spacing');
  assert.ok(matchesAnswer('h2o', entry('H2O')), 'latin case');
  assert.ok(!matchesAnswer('الإسكندرية', entry('القاهرة')), 'wrong stays wrong');
  assert.ok(!matchesAnswer('', entry('القاهرة')));
  assert.strictEqual(normalizeAnswer('آية الكرسي'), normalizeAnswer('ايه الكرسي'));
});

test('one locked answer each; spectators and empty answers rejected', () => {
  const ps = [...people(3), { id: 's1', name: 'مشاهد', role: 'spectator' }];
  const g = new ArenaGame(ps, { questions: QS, answerSeconds: 0, rng: () => 0.99 });
  assert.strictEqual(g.answer('s1', 'x').ok, false, 'spectator cannot answer');
  assert.strictEqual(g.answer('p0', '   ').ok, false, 'empty rejected');
  assert.ok(g.answer('p0', 'إجابة').ok);
  assert.strictEqual(g.answer('p0', 'إجابة تانية').ok, false, 'locked');
});

test('timer expiry reveals; unanswered score 0; host can reveal early', () => {
  let now = 0;
  const g = mk(3, { answerSeconds: 20, now: () => now });
  g.answer('p0', g.entry.answer);
  now += 21000;
  assert.ok(g.expireTimer().ok);
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(g.person('p0').score, 1000);
  assert.strictEqual(g.person('p1').score, 0, 'silent = 0');
  const row = g.lastResult.rows.find(r => r.playerId === 'p1');
  assert.strictEqual(row.text, null);

  const g2 = mk(3);
  assert.strictEqual(g2.hostAdvance(false).ok, false, 'host only');
  assert.ok(g2.hostAdvance(true).ok);
  assert.strictEqual(g2.phase, 'reveal', 'host reveals early');
});

test('pause blocks answers and paused time never counts as slow', () => {
  let now = 0;
  const g = mk(3, { answerSeconds: 30, now: () => now });
  const ans = g.entry.answer;
  now += 1000; g.answer('p0', ans);                 // first at +1s
  assert.ok(g.pauseTimer(true).ok);
  assert.strictEqual(g.answer('p1', ans).ok, false, 'no answering while paused');
  now += 60000;                                     // a minute paused
  assert.strictEqual(g.expireTimer().ok, false, 'paused timer does not expire');
  assert.ok(g.resumeTimer(true).ok);
  g.answer('p1', ans);                              // immediately after resume
  g.answer('p2', 'غلط');
  assert.strictEqual(g.phase, 'reveal');
  const rows = Object.fromEntries(g.lastResult.rows.map(r => [r.playerId, r]));
  assert.strictEqual(rows.p1.points, 925, 'only rank counts, pause excluded');
});

test('host accepts a near miss after reveal; points re-rank by time', () => {
  let now = 0;
  const g = mk(3, { now: () => now });
  const ans = g.entry.answer;
  now += 1000; g.answer('p0', 'قريبة بس مش مظبوطة');  // wrong, but earliest
  now += 4000; g.answer('p1', ans);                    // correct, 4s later
  g.answer('p2', 'غلط');
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(g.person('p1').score, 1000);
  assert.strictEqual(g.hostAccept(false, 'p0').ok, false, 'host only');
  assert.ok(g.hostAccept(true, 'p0').ok);
  assert.strictEqual(g.person('p0').score, 1000, 'accepted earliest = first');
  assert.strictEqual(g.person('p1').score, 905, 're-ranked: 1000 - 75 - 20 (4s)');
  assert.strictEqual(g.person('p0').correct, 1);
  assert.strictEqual(g.person('p0').fastest, 1);
  assert.strictEqual(g.person('p1').fastest, 0, 'fastest tally moved');
  assert.strictEqual(g.hostAccept(true, 'p0').ok, false, 'only once');
});

test('rounds = questions; scores accumulate; winner and tie', () => {
  const g = mk(3, { totalRounds: 2 });
  for (let r = 0; r < 2; r++) {
    g.answer('p0', g.entry.answer);
    g.answer('p1', 'غلط');
    g.answer('p2', 'غلط');
    assert.strictEqual(g.phase, 'reveal');
    assert.strictEqual(g.nextRound('p1', false).ok, false, 'host only');
    assert.ok(g.nextRound(null, true).ok);
  }
  assert.strictEqual(g.phase, 'matchOver');
  assert.strictEqual(g.person('p0').score, 2000, 'two firsts');
  assert.strictEqual(g.matchWinnerId, 'p0');
  assert.strictEqual(g.history.length, 2);

  const tie = mk(2, { totalRounds: 1 });
  tie.answer('p0', 'غلط'); tie.answer('p1', 'غلط');
  tie.nextRound(null, true);
  assert.strictEqual(tie.phase, 'matchOver');
  assert.strictEqual(tie.drawn, true, 'tie at the top = draw');
  assert.strictEqual(tie.matchWinnerId, null);
});

test('deck does not repeat until exhausted, then reshuffles without immediate repeat', () => {
  const g = new ArenaGame(people(2),
    { totalRounds: 12, answerSeconds: 0, questions: QS, rng: Math.random });
  const seen = [];
  for (let i = 0; i < 12; i++) {
    seen.push(g.entry.question);
    g.hostAdvance(true);
    if (g.phase === 'reveal') g.nextRound(null, true);
  }
  for (let i = 1; i < seen.length; i++)
    assert.notStrictEqual(seen[i], seen[i - 1], 'never the same question twice in a row');
  assert.deepStrictEqual(new Set(seen.slice(0, 4)).size, 4, 'first pass uses the whole deck');
});

test('player leaving mid-question: reveal when the rest answered; below 2 ends match', () => {
  const g = mk(3);
  g.answer('p0', g.entry.answer);
  g.answer('p1', 'غلط');
  assert.ok(g.removePlayer('p2').ok);
  assert.strictEqual(g.phase, 'reveal', 'remaining players all answered');
  assert.strictEqual(g.person('p0').score, 1000);

  const g2 = mk(2, { totalRounds: 5 });
  g2.answer('p0', g2.entry.answer);
  g2.answer('p1', 'غلط');
  g2.nextRound(null, true);
  assert.ok(g2.removePlayer('p1').ok);
  assert.strictEqual(g2.phase, 'matchOver', 'one player left = match over');
  assert.strictEqual(g2.matchWinnerId, 'p0', 'leader wins');
});
