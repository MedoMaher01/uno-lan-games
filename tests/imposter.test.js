'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { ImposterGame, BANK, CATEGORIES, INK_PER_TURN, normalizeWord } = require('../engine/imposter.js');

const people = n => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'لاعب' + i, role: 'player' }));
const mk = (n = 5, opts = {}) => new ImposterGame(people(n), { totalRounds: 2, drawSeconds: 0, words: [['هرم', 'الأهرامات'], 'أسد', 'بيتزا'], rng: () => 0, ...opts });
const imposter = g => g.person(g.imposterId);
const others = g => g.players().filter(p => p.id !== g.imposterId);

/** Draw (tiny segment) + end turn until the vote phase. */
function drawAll(g) {
  let guard = 0;
  while (g.phase === 'draw' && guard++ < 100) {
    const t = g.turnId();
    assert.ok(g.stroke(t, [[10, 10], [60, 10]], true).ok);
    assert.ok(g.endTurn(t).ok);
  }
  assert.strictEqual(g.phase, 'vote');
}

test('word bank: 150+ drawable words, categorized, no duplicates', () => {
  const all = Object.values(BANK).flatMap(c => c.words.map(w => Array.isArray(w) ? w[0] : w));
  assert.ok(all.length >= 150, `bank has ${all.length} words`);
  assert.strictEqual(new Set(all).size, all.length, 'no duplicate words');
  assert.ok(CATEGORIES.length >= 6);
  assert.strictEqual(CATEGORIES.reduce((s, c) => s + c.count, 0), all.length);
  for (const c of Object.values(BANK)) assert.ok(c.words.length >= 15, c.label);
});

test('player count must be 4-10', () => {
  assert.throws(() => mk(3), /4 لـ10/);
  assert.throws(() => mk(11), /4 لـ10/);
  assert.ok(mk(4)); assert.ok(mk(10));
});

test('secrecy: word + imposter hidden from public, imposter and spectators', () => {
  const ps = [...people(5), { id: 's1', name: 'مشاهد', role: 'spectator' }];
  const g = new ImposterGame(ps, { words: ['هرم'], drawSeconds: 0, rng: () => 0 });
  const pub = g.publicState();
  assert.strictEqual(pub.word, null, 'no word on host display');
  assert.strictEqual(pub.imposterId, null, 'no imposter on host display');
  assert.ok(pub.roundCategoryLabel, 'category is public');
  assert.strictEqual(g.stateFor(g.imposterId).yourWord, null, 'imposter sees ؟');
  assert.strictEqual(g.stateFor(g.imposterId).isImposter, true);
  for (const p of others(g)) {
    assert.strictEqual(g.stateFor(p.id).yourWord, 'هرم');
    assert.strictEqual(g.stateFor(p.id).isImposter, false);
  }
  assert.strictEqual(g.stateFor('s1').yourWord, null, 'spectator sees no word');
  assert.ok(!JSON.stringify(pub).includes('هرم'), 'word nowhere in public state');
});

test('only the current drawer draws; strokes carry their colour', () => {
  const g = mk(5);
  const turn = g.turnId();
  const notTurn = g.players().find(p => p.id !== turn);
  assert.strictEqual(g.stroke(notTurn.id, [[0, 0], [50, 0]], true).ok, false, 'not your turn');
  assert.strictEqual(g.endTurn(notTurn.id).ok, false);
  const r = g.stroke(turn, [[100, 100], [200, 100], [200, 200]], true);
  assert.ok(r.ok);
  assert.strictEqual(r.events[0].type, 'imposterStroke');
  assert.strictEqual(r.events[0].color, g.person(turn).color);
  assert.strictEqual(g.strokes.length, 1);
  assert.deepStrictEqual(g.publicState().strokes[0].points, [[100, 100], [200, 100], [200, 200]],
    'canvas is public (host screen + late joiners)');
  const colors = new Set(g.players().map(p => p.color));
  assert.strictEqual(colors.size, 5, 'one colour per player');
});

test('ink is limited per turn: segment truncated at the limit, turn auto-ends', () => {
  const g = mk(4);
  const turn = g.turnId();
  // One huge line, far beyond the ink budget.
  const r = g.stroke(turn, [[0, 0], [1000, 0], [1000, 750], [0, 750]], true);
  assert.ok(r.ok);
  assert.strictEqual(r.turnChanged, true, 'ink exhausted -> turn changed');
  assert.notStrictEqual(g.turnId(), turn);
  const drawn = g.strokes[0].points;
  let len = 0;
  for (let i = 1; i < drawn.length; i++) len += Math.hypot(drawn[i][0] - drawn[i - 1][0], drawn[i][1] - drawn[i - 1][1]);
  assert.ok(Math.abs(len - INK_PER_TURN) <= 2, `drawn length ${len} ≈ ink ${INK_PER_TURN}`);
  assert.strictEqual(g.inkLeft(), INK_PER_TURN, 'next drawer gets fresh ink');
});

test('ink counts across batches; pen lift (start) costs no ink', () => {
  const g = mk(4);
  const turn = g.turnId();
  g.stroke(turn, [[0, 0], [300, 0]], true);
  assert.strictEqual(Math.round(g.inkLeft()), INK_PER_TURN - 300);
  g.stroke(turn, [[300, 0], [300, 200]], false); // continuous
  assert.strictEqual(Math.round(g.inkLeft()), INK_PER_TURN - 500);
  g.stroke(turn, [[900, 700], [900, 600]], true); // pen lift + jump: only 100 ink
  assert.strictEqual(Math.round(g.inkLeft()), INK_PER_TURN - 600);
  // Out-of-canvas points are clamped, garbage is rejected.
  const r = g.stroke(turn, [[-50, 9999], [2000, -5]], true);
  assert.ok(r.ok);
  assert.deepStrictEqual(r.events[0].points[0], [0, 750]);
  assert.strictEqual(g.stroke(turn, 'nope', true).ok, false);
  assert.strictEqual(g.stroke(turn, [[NaN, 1]], true).ok, false);
});

test('two drawing cycles for everyone, then voting', () => {
  const g = mk(4);
  const seen = [];
  let guard = 0;
  while (g.phase === 'draw' && guard++ < 50) {
    seen.push(g.turnId() + ':' + g.cycle);
    g.endTurn(g.turnId());
  }
  assert.strictEqual(g.phase, 'vote');
  assert.strictEqual(seen.length, 8, '4 players × 2 cycles');
  assert.strictEqual(new Set(seen).size, 8, 'everyone draws in both cycles');
});

test('caught imposter: correct voters +50, final guess correct +100', () => {
  const g = mk(5);
  drawAll(g);
  const imp = imposter(g);
  for (const p of others(g)) assert.ok(g.vote(p.id, imp.id).ok);
  assert.strictEqual(g.vote(imp.id, imp.id).ok, false, 'no self-vote');
  assert.ok(g.vote(imp.id, others(g)[0].id).ok);
  assert.strictEqual(g.phase, 'finalGuess');
  for (const p of others(g)) assert.strictEqual(p.score, 50, 'correct voter +50');
  // Identity is public now, the word is not.
  assert.strictEqual(g.publicState().imposterId, imp.id);
  assert.strictEqual(g.publicState().word, null);
  assert.strictEqual(g.guessWord(others(g)[0].id, 'هرم').ok, false, 'only the imposter guesses');
  const word = g.entry.word;
  assert.ok(g.guessWord(imp.id, word).ok);
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(imp.score, 100, 'guessed the word +100');
  assert.strictEqual(g.publicState().word, word, 'word revealed after the guess');
});

test('caught imposter guesses wrong: no points; host can accept a near miss', () => {
  const g = mk(5);
  drawAll(g);
  const imp = imposter(g);
  for (const p of others(g)) g.vote(p.id, imp.id);
  g.vote(imp.id, others(g)[0].id);
  assert.ok(g.guessWord(imp.id, 'حاجة تانية خالص').ok);
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(imp.score, 0);
  assert.strictEqual(g.hostAcceptGuess(false).ok, false, 'host only');
  assert.ok(g.hostAcceptGuess(true).ok);
  assert.strictEqual(imp.score, 100, 'host accepted the guess +100');
  assert.strictEqual(g.hostAcceptGuess(true).ok, false, 'only once');
});

test('imposter survives a wrong top vote: +100, correct voters still +50', () => {
  const g = mk(5);
  drawAll(g);
  const imp = imposter(g);
  const [a, b, c, d] = others(g);
  g.vote(a.id, imp.id);            // one correct vote
  g.vote(b.id, a.id); g.vote(c.id, a.id); g.vote(d.id, a.id); // wrong top
  g.vote(imp.id, a.id);
  assert.strictEqual(g.phase, 'reveal', 'no final guess when not caught');
  assert.strictEqual(g.lastResult.caught, false);
  assert.strictEqual(imp.score, 100, 'survived +100');
  assert.strictEqual(a.score, 50, 'the one correct voter +50');
  assert.strictEqual(b.score, 0);
});

test('tied top vote = imposter survives', () => {
  const g = mk(4);
  drawAll(g);
  const imp = imposter(g);
  const [a, b, c] = others(g);
  g.vote(a.id, imp.id); g.vote(b.id, imp.id);
  g.vote(c.id, a.id); g.vote(imp.id, a.id); // 2 vs 2 tie
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(g.lastResult.caught, false);
  assert.strictEqual(imp.score, 100);
});

test('final-guess normalization: ال, ة/ه, ى/ي, hamza and aliases accepted', () => {
  assert.strictEqual(normalizeWord('الهرم'), normalizeWord('هرم'));
  assert.strictEqual(normalizeWord('سلحفاة'), normalizeWord('سلحفاه'));
  assert.strictEqual(normalizeWord('إعصار'), normalizeWord('اعصار'));
  const g = new ImposterGame(people(4), { words: [['سمكة قرش', 'قرش']], drawSeconds: 0, rng: () => 0 });
  drawAll(g);
  for (const p of others(g)) g.vote(p.id, g.imposterId);
  g.vote(g.imposterId, others(g)[0].id);
  assert.ok(g.guessWord(g.imposterId, 'القرش').ok);
  assert.strictEqual(imposter(g).score, 100, 'alias + ال accepted');
});

test('draw timer expiry skips the turn; vote timer resolves as cast', () => {
  let now = 1000;
  const g = mk(4, { drawSeconds: 30, voteSeconds: 10, now: () => now });
  const first = g.turnId();
  now += 31000;
  assert.ok(g.expireTimer().ok);
  assert.notStrictEqual(g.turnId(), first, 'turn skipped on timeout');
  // Host pause/resume.
  assert.ok(g.pauseTimer(true).ok);
  assert.strictEqual(g.expireTimer().ok, false, 'paused timer does not expire');
  assert.ok(g.resumeTimer(true).ok);
  drawAll(g);
  assert.strictEqual(g.phase, 'vote');
  g.vote(others(g)[0].id, g.imposterId);
  now += 11000;
  assert.ok(g.expireTimer().ok);
  assert.strictEqual(g.phase, 'finalGuess', 'single cast vote caught the imposter');
});

test('host advance: skip turn, resolve vote, end final guess, next round', () => {
  const g = mk(4, { totalRounds: 1 });
  assert.strictEqual(g.hostAdvance(false).ok, false, 'host only');
  const first = g.turnId();
  assert.ok(g.hostAdvance(true).ok);
  assert.notStrictEqual(g.turnId(), first);
  drawAll(g);
  assert.ok(g.hostAdvance(true).ok); // resolve with no votes
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(imposter(g).score, 100, 'no votes = survived');
  assert.ok(g.hostAdvance(true).ok); // reveal -> match over (1 round)
  assert.strictEqual(g.phase, 'matchOver');
});

test('rounds accumulate; imposter does not repeat back-to-back; match winner', () => {
  const g = mk(5, { totalRounds: 2 });
  const firstImposter = g.imposterId;
  drawAll(g);
  for (const p of g.players()) g.vote(p.id, p.id === firstImposter ? others(g)[0].id : firstImposter);
  g.guessWord(firstImposter, 'غلط');
  assert.ok(g.nextRound(null, true).ok);
  assert.strictEqual(g.round, 2);
  assert.notStrictEqual(g.imposterId, firstImposter, 'no repeat imposter');
  assert.strictEqual(g.strokes.length, 0, 'fresh canvas');
  drawAll(g);
  for (const p of g.players()) g.vote(p.id, p.id === g.imposterId ? others(g)[0].id : g.imposterId);
  g.guessWord(g.imposterId, 'غلط برضه');
  assert.ok(g.nextRound(null, true).ok);
  assert.strictEqual(g.phase, 'matchOver');
  // The three never-imposter players voted correctly twice (100 each) -> tie.
  assert.strictEqual(Math.max(...g.players().map(p => p.score)), 100, 'two correct votes × 50');
  assert.strictEqual(g.drawn, true, 'tie at the top = draw');
});

test('imposter leaving mid-round voids and restarts the round', () => {
  const g = mk(5);
  const imp = imposter(g);
  g.stroke(g.turnId(), [[0, 0], [100, 0]], true);
  assert.ok(g.removePlayer(imp.id).ok);
  assert.strictEqual(g.phase, 'draw');
  assert.strictEqual(g.round, 1, 'same round restarted');
  assert.notStrictEqual(g.imposterId, imp.id);
  assert.strictEqual(g.strokes.length, 0, 'canvas cleared');
});

test('drawer leaving advances the turn; dropping below 4 ends the match', () => {
  const g = mk(5);
  const turn = g.turnId();
  assert.ok(g.removePlayer(turn).ok);
  assert.strictEqual(g.phase, 'draw');
  assert.notStrictEqual(g.turnId(), turn);
  // Remove down below 4 players.
  for (const p of g.players().slice(0, 2)) g.removePlayer(p.id);
  assert.ok(g.players().length < 4);
  assert.strictEqual(g.phase, 'matchOver');
});
