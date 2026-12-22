'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { ForbiddenGame, CHALLENGES, POINTS, classifyAnswer, normChallenge } =
  require('../engine/forbidden.js');
const { normalizeAnswer } = require('../engine/arena.js');

const people = n => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'لاعب' + i, role: 'player' }));
const CS = [
  ['مشروب ساخن', 'شاي كرك|كرك', ['قهوة', 'شاي', 'يانسون', 'قرفة', 'سحلب', 'زنجبيل']],
  ['خضار', 'خيار', ['طماطم|بندورة', 'بطاطس|بطاطا', 'جزر', 'بصل', 'كوسة', 'فلفل']],
  ['حيوان أليف', 'قطة|قط', ['كلب', 'أرنب', 'هامستر', 'ببغاء', 'سلحفاة', 'كناري']],
];
const mk = (n = 4, opts = {}) => new ForbiddenGame(people(n),
  { totalRounds: 2, answerSeconds: 0, challenges: CS, rng: () => 0.99, ...opts });

test('challenge bank: 150+ Arabic challenges, forbidden + 10+ accepted each, no clashes', () => {
  assert.ok(CHALLENGES.length >= 150, `bank has ${CHALLENGES.length} challenges`);
  assert.strictEqual(new Set(CHALLENGES.map(c => c[0])).size, CHALLENGES.length, 'no duplicate prompts');
  let acceptedTotal = 0;
  for (const c of CHALLENGES) {
    const e = normChallenge(c);
    assert.ok(e.prompt && e.forbidden.length >= 1, `prompt + forbidden: ${c[0]}`);
    assert.ok(e.accepted.length >= 10, `${c[0]} has ${e.accepted.length} accepted answers`);
    acceptedTotal += e.accepted.length;
    // Every forbidden spelling is really forbidden; every accepted
    // spelling (incl. synonyms) is really correct — never both.
    for (const f of e.forbidden)
      assert.strictEqual(classifyAnswer(f, e).status, 'forbidden', `${c[0]}: «${f}»`);
    const seen = new Map();
    e.accepted.forEach((vars, i) => {
      for (const v of vars) {
        assert.strictEqual(classifyAnswer(v, e).status, 'correct', `${c[0]}: «${v}»`);
        const k = normalizeAnswer(v).replace(/ /g, '');
        assert.ok(!seen.has(k) || seen.get(k) === i, `${c[0]}: «${v}» accepted twice`);
        seen.set(k, i);
      }
    });
  }
  assert.ok(acceptedTotal >= 1500, `${acceptedTotal} accepted answers in the bank`);
});

test('player count must be 2-16 (spectators extra)', () => {
  assert.throws(() => mk(1), /2 لـ16/);
  assert.throws(() => mk(17), /2 لـ16/);
  assert.ok(mk(2)); assert.ok(mk(16));
  const g = new ForbiddenGame([...people(16), { id: 's1', name: 'مشاهد', role: 'spectator' }],
    { challenges: CS, answerSeconds: 0 });
  assert.strictEqual(g.players().length, 16);
});

test('same challenge + forbidden for everyone; answers secret until reveal', () => {
  const ps = [...people(4), { id: 's1', name: 'مشاهد', role: 'spectator' }];
  const g = new ForbiddenGame(ps, { challenges: CS, answerSeconds: 0, rng: () => 0.99 });
  const pub = g.publicState();
  assert.strictEqual(pub.prompt, g.entry.prompt);
  assert.strictEqual(pub.forbidden, g.entry.forbiddenLabel, 'forbidden answer is public');
  assert.strictEqual(pub.lastResult, null, 'no reveal yet');
  // The accepted list never leaks: no accepted answer appears in state
  // (the forbidden label and prompt are the only challenge text sent).
  const pubJson = JSON.stringify(pub);
  assert.ok(!('accepted' in pub), 'no accepted list in public state');
  for (const vars of g.entry.accepted)
    if (!pub.prompt.includes(vars[0]) && !pub.forbidden.includes(vars[0]))
      assert.ok(!pubJson.includes(vars[0]), `accepted «${vars[0]}» not in public state`);
  for (const p of g.players()) {
    assert.strictEqual(g.stateFor(p.id).prompt, pub.prompt, 'same challenge on every phone');
    assert.strictEqual(g.stateFor(p.id).forbidden, pub.forbidden);
  }
  const secret = g.entry.accepted.map(v => v[0]).find(v => !pubJson.includes(v));
  g.answer('p0', secret);
  assert.strictEqual(g.stateFor('p0').yourAnswer, secret);
  assert.deepStrictEqual(g.publicState().answeredIds, ['p0'], 'only who answered is public');
  assert.ok(!JSON.stringify(g.publicState()).includes(secret),
    'submitted answer still secret before reveal');
});

test('scoring: unique +100, fastest unique +50 bonus, duplicate +25, forbidden/wrong 0', () => {
  assert.deepStrictEqual(POINTS, { unique: 100, duplicate: 25, fastestBonus: 50, forbidden: 0, wrong: 0 });
  let now = 100000;
  const g = mk(5, { now: () => now });
  const [a, b] = [g.entry.accepted[0][0], g.entry.accepted[1][0]];
  now += 1000; g.answer('p0', a);                        // unique, earliest
  now += 1000; g.answer('p1', b);                        // duplicated with p2
  now += 1000; g.answer('p2', b);                        // duplicated with p1
  now += 1000; g.answer('p3', g.entry.forbiddenLabel);   // fell into the trap
  assert.strictEqual(g.phase, 'answer', 'waits for everyone');
  now += 1000; g.answer('p4', 'حاجة مش من التصنيف');    // wrong
  assert.strictEqual(g.phase, 'reveal', 'all answered -> reveal');
  const rows = Object.fromEntries(g.lastResult.rows.map(r => [r.playerId, r]));
  assert.strictEqual(rows.p0.points, 150, 'unique 100 + fastest-unique bonus 50');
  assert.strictEqual(rows.p0.unique, true);
  assert.strictEqual(rows.p0.fastestUnique, true);
  assert.strictEqual(rows.p1.points, 25, 'duplicated correct = +25 (chosen rule)');
  assert.strictEqual(rows.p2.points, 25);
  assert.deepStrictEqual(rows.p1.duplicateWith, ['لاعب2'], 'reveal names who duplicated whom');
  assert.deepStrictEqual(rows.p2.duplicateWith, ['لاعب1']);
  assert.strictEqual(rows.p3.status, 'forbidden');
  assert.strictEqual(rows.p3.points, 0, 'forbidden answer scores 0');
  assert.strictEqual(rows.p4.status, 'wrong');
  assert.strictEqual(rows.p4.points, 0);
  assert.strictEqual(g.person('p0').score, 150);
  assert.strictEqual(g.person('p0').unique, 1);
  assert.strictEqual(g.person('p1').duplicates, 1);
  assert.strictEqual(g.person('p3').forbiddenHits, 1);
  assert.strictEqual(g.publicState().players[0].id, 'p0', 'live ranking sorted by score');
});

test('fastest bonus goes to the fastest UNIQUE answer, not a fast duplicate', () => {
  let now = 0;
  const g = mk(4, { now: () => now });
  const [a, b] = [g.entry.accepted[0][0], g.entry.accepted[1][0]];
  now += 500; g.answer('p0', a);    // fastest overall, but duplicated below
  now += 500; g.answer('p1', a);    // duplicate of p0
  now += 500; g.answer('p2', b);    // unique, slower
  now += 500; g.answer('p3', 'غلط');
  const rows = Object.fromEntries(g.lastResult.rows.map(r => [r.playerId, r]));
  assert.strictEqual(rows.p0.points, 25, 'fast duplicate keeps only +25');
  assert.strictEqual(rows.p0.fastestUnique, false);
  assert.strictEqual(rows.p2.points, 150, 'fastest unique takes the bonus');
});

test('loose Arabic matching: ال / hamza / ةه / ىي / synonyms collide as duplicates', () => {
  const e = normChallenge(['خضار', 'خيار', ['بطاطس|بطاطا', 'طماطم|بندورة', 'كوسة', 'باذنجان']]);
  assert.strictEqual(classifyAnswer('البطاطس', e).status, 'correct', 'ال ignored');
  assert.strictEqual(classifyAnswer('بطاطا', e).key, classifyAnswer('بطاطس', e).key,
    'synonyms share one canonical key = duplicate');
  assert.strictEqual(classifyAnswer('بندوره', e).key, classifyAnswer('طماطم', e).key, 'ة/ه + synonym');
  assert.strictEqual(classifyAnswer('كوسه', e).status, 'correct');
  assert.strictEqual(classifyAnswer('بتنجان', e).status, 'wrong', 'unlisted dialect stays wrong (host may accept)');
  const hot = normChallenge(CS[0]);
  assert.strictEqual(classifyAnswer('كرك', hot).status, 'forbidden', 'forbidden synonym');
  assert.strictEqual(classifyAnswer('الشاي الكرك', hot).status, 'forbidden', 'ال on forbidden');
  assert.strictEqual(classifyAnswer('شاي', hot).status, 'correct', 'plain tea is not the forbidden karak');
  assert.strictEqual(classifyAnswer('', hot).status, 'wrong');
});

test('one locked answer each; spectators and empty answers rejected', () => {
  const ps = [...people(3), { id: 's1', name: 'مشاهد', role: 'spectator' }];
  const g = new ForbiddenGame(ps, { challenges: CS, answerSeconds: 0, rng: () => 0.99 });
  assert.strictEqual(g.answer('s1', 'x').ok, false, 'spectator cannot answer');
  assert.strictEqual(g.answer('p0', '   ').ok, false, 'empty rejected');
  assert.ok(g.answer('p0', 'إجابة').ok);
  assert.strictEqual(g.answer('p0', 'إجابة تانية').ok, false, 'locked');
});

test('timer expiry reveals; silent scores 0; host can reveal early', () => {
  let now = 0;
  const g = mk(3, { answerSeconds: 15, now: () => now });
  now += 1000; g.answer('p0', g.entry.accepted[0][0]);
  now += 1000; g.answer('p1', g.entry.accepted[1][0]);
  now += 16000;
  assert.ok(g.expireTimer().ok);
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(g.person('p0').score, 150, 'unique + fastest bonus');
  assert.strictEqual(g.person('p1').score, 100, 'unique, no bonus');
  assert.strictEqual(g.person('p2').score, 0, 'silent = 0');
  assert.strictEqual(g.lastResult.rows.find(r => r.playerId === 'p2').status, 'silent');

  const g2 = mk(3);
  assert.strictEqual(g2.hostAdvance(false).ok, false, 'host only');
  assert.ok(g2.hostAdvance(true).ok);
  assert.strictEqual(g2.phase, 'reveal', 'host reveals early');
});

test('pause blocks answers and paused time never counts toward the bonus', () => {
  let now = 0;
  const g = mk(3, { answerSeconds: 30, now: () => now });
  now += 1000; g.answer('p0', g.entry.accepted[0][0]);
  assert.ok(g.pauseTimer(true).ok);
  assert.strictEqual(g.answer('p1', g.entry.accepted[1][0]).ok, false, 'no answering while paused');
  now += 60000;
  assert.strictEqual(g.expireTimer().ok, false, 'paused timer does not expire');
  assert.ok(g.resumeTimer(true).ok);
  now += 1000; g.answer('p1', g.entry.accepted[1][0]);
  g.answer('p2', 'غلط');
  const rows = Object.fromEntries(g.lastResult.rows.map(r => [r.playerId, r]));
  assert.strictEqual(rows.p1.elapsedMs, 2000, 'pause excluded from elapsed time');
  assert.strictEqual(rows.p0.points, 150);
  assert.strictEqual(rows.p1.points, 100);
});

test('host accepts a near miss after reveal; points recompute, forbidden never accepted', () => {
  let now = 0;
  const g = mk(4, { now: () => now });
  const a = g.entry.accepted[0][0];
  now += 500; g.answer('p0', 'إجابة قريبة مش في البنك'); // wrong, earliest
  now += 500; g.answer('p1', a);                          // unique for now
  now += 500; g.answer('p2', g.entry.forbiddenLabel);     // forbidden
  now += 500; g.answer('p3', 'غلط تانية');
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(g.person('p1').score, 150, 'unique + bonus before judging');
  assert.strictEqual(g.hostAccept(false, 'p0').ok, false, 'host only');
  assert.strictEqual(g.hostAccept(true, 'p2').ok, false, 'forbidden can never be accepted');
  assert.ok(g.hostAccept(true, 'p0').ok);
  assert.strictEqual(g.person('p0').score, 150, 'accepted earliest unique takes the bonus');
  assert.strictEqual(g.person('p1').score, 100, 'bonus moved, unique kept');
  assert.strictEqual(g.person('p0').unique, 1);
  assert.strictEqual(g.person('p1').fastest, 0, 'fastest tally moved');
  assert.strictEqual(g.hostAccept(true, 'p0').ok, false, 'only once');
  // Accepting an answer identical to another accepted one makes both duplicates.
  const g2 = mk(3, { now: () => now });
  g2.answer('p0', 'نفس الإجابة القريبة');
  g2.answer('p1', 'نفس الإجابة القريبة');
  g2.answer('p2', g2.entry.accepted[0][0]);
  assert.strictEqual(g2.person('p2').score, 150);
  g2.hostAccept(true, 'p0');
  assert.strictEqual(g2.person('p0').score, 150, 'first accepted copy is unique + bonus');
  g2.hostAccept(true, 'p1');
  assert.strictEqual(g2.person('p0').score, 25, 'second identical acceptance -> both duplicate +25');
  assert.strictEqual(g2.person('p1').score, 25);
  assert.strictEqual(g2.person('p2').score, 150, 'bonus returns to the remaining unique');
});

test('rounds are host-chosen; scores accumulate; winner and tie', () => {
  let tick = 0;
  const g = mk(3, { totalRounds: 2, now: () => (tick += 1000) });
  for (let r = 0; r < 2; r++) {
    g.answer('p0', g.entry.accepted[0][0]);
    g.answer('p1', g.entry.accepted[1][0]);
    g.answer('p2', g.entry.forbiddenLabel);
    assert.strictEqual(g.phase, 'reveal');
    assert.strictEqual(g.nextRound('p1', false).ok, false, 'host only');
    assert.ok(g.nextRound(null, true).ok);
  }
  assert.strictEqual(g.phase, 'matchOver');
  assert.strictEqual(g.person('p0').score, 300, 'two fastest uniques');
  assert.strictEqual(g.person('p1').score, 200);
  assert.strictEqual(g.person('p2').forbiddenHits, 2);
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
  const g = new ForbiddenGame(people(2),
    { totalRounds: 12, answerSeconds: 0, challenges: CS, rng: Math.random });
  const seen = [];
  for (let i = 0; i < 12; i++) {
    seen.push(g.entry.prompt);
    g.hostAdvance(true);
    if (g.phase === 'reveal') g.nextRound(null, true);
  }
  for (let i = 1; i < seen.length; i++)
    assert.notStrictEqual(seen[i], seen[i - 1], 'never the same challenge twice in a row');
  assert.strictEqual(new Set(seen.slice(0, 3)).size, 3, 'first pass uses the whole deck');
});

test('player leaving mid-challenge: reveal when the rest answered; below 2 ends match', () => {
  const g = mk(3);
  g.answer('p0', g.entry.accepted[0][0]);
  g.answer('p1', g.entry.accepted[0][0]); // would duplicate with p0…
  assert.ok(g.removePlayer('p1').ok);     // …but p1 leaves, answer dropped
  assert.strictEqual(g.phase, 'answer', 'p2 still to answer');
  g.answer('p2', 'غلط');
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(g.person('p0').score, 150, 'unique again after the duplicate left');

  const g2 = mk(2, { totalRounds: 5 });
  g2.answer('p0', g2.entry.accepted[0][0]);
  g2.answer('p1', 'غلط');
  g2.nextRound(null, true);
  assert.ok(g2.removePlayer('p1').ok);
  assert.strictEqual(g2.phase, 'matchOver', 'one player left = match over');
  assert.strictEqual(g2.matchWinnerId, 'p0', 'leader wins');
});
