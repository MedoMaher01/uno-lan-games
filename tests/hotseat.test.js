'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { HotSeatGame, SURVIVE_POINTS, GUESS_POINTS } = require('../engine/hotseat.js');

const ITEMS = Array.from({ length: 30 }, (_, i) => ({ name: 'كلمة' + i, img: '/x/' + i + '.jpg' }));
const people = () => [
  { id: 'p1', name: 'Maro', role: 'player' },
  { id: 'p2', name: 'Youssef', role: 'player' },
  { id: 'p3', name: 'Omar', role: 'player' },
  { id: 'p4', name: 'Karim', role: 'player' },
  { id: 'sp', name: 'Watcher', role: 'spectator' },
];
const mk = (opts = {}) => new HotSeatGame(people(), { totalRounds: 2, seatSeconds: 60, items: ITEMS, rng: () => 0.5, ...opts });

test('setup: needs 3+ players, at most one referee, referee optional', () => {
  assert.throws(() => new HotSeatGame(people().slice(0, 2), { items: ITEMS }), /3 لاعبين/);
  assert.throws(() => new HotSeatGame([...people(),
    { id: 'r1', name: 'R1', role: 'referee' }, { id: 'r2', name: 'R2', role: 'referee' }], { items: ITEMS }), /حكم واحد/);
  const g = mk(); // no referee: engine judges guesses itself
  assert.strictEqual(g.refereeId, null);
  assert.strictEqual(g.hotSeatId, 'p1');
  assert.strictEqual(g.askerId, 'p2');
});

test('visibility: hot seat + spectator see word, askers and host screen never do', () => {
  const g = mk();
  assert.strictEqual(g.stateFor('p1').word.name, g.word.name); // hot seat
  assert.strictEqual(g.stateFor('sp').word.name, g.word.name); // spectator
  for (const asker of ['p2', 'p3', 'p4']) {
    assert.strictEqual(g.stateFor(asker).word, undefined);
    assert.ok(!JSON.stringify(g.stateFor(asker)).includes(g.word.name), asker + ' leaks word');
  }
  const pub = JSON.stringify(g.publicState());
  assert.ok(!pub.includes(g.word.name), 'host screen leaks word');
  assert.ok(!pub.includes('.jpg'), 'host screen leaks picture');
  assert.strictEqual(g.publicState().revealed, null);
});

test('question flow: asker asks, hot seat answers yes/no/evade, turn rotates', () => {
  const g = mk();
  assert.strictEqual(g.askQuestion('p3', 'هل هو إنسان؟').ok, false); // not p3 turn
  assert.strictEqual(g.askQuestion('p1', 'سؤال؟').ok, false); // hot seat cannot ask
  assert.strictEqual(g.askQuestion('p2', 'هل هو إنسان؟').ok, true);
  assert.strictEqual(g.answerQuestion('p2', true).ok, false); // only hot seat answers
  assert.strictEqual(g.answerQuestion('p1', 'maybe').ok, false);
  assert.strictEqual(g.answerQuestion('p1', 'evade').ok, true); // مراوغة مسموحة
  assert.strictEqual(g.askerId, 'p3');
  assert.strictEqual(g.questionLog[0].answer, 'evade');
  g.askQuestion('p3', 'هل هو حيوان؟');
  g.answerQuestion('p1', false);
  assert.strictEqual(g.askerId, 'p4');
  // duplicate question in same seat rejected
  g.askQuestion('p4', 'هل هو نبات؟'); g.answerQuestion('p1', true);
  assert.strictEqual(g.askerId, 'p2');
  assert.strictEqual(g.askQuestion('p2', 'هل هو انسان').ok, false);
});

test('correct guess (no referee): hot seat is OUT, guesser scores, word revealed', () => {
  const g = mk();
  assert.strictEqual(g.submitGuess('p2', 'غلط').ok, true); // wrong: burns guess, turn passes
  assert.strictEqual(g.phase, 'playing');
  assert.strictEqual(g.askerId, 'p3');
  assert.strictEqual(g.submitGuess('p3', g.word.name).ok, true);
  assert.strictEqual(g.phase, 'seatOver');
  assert.strictEqual(g.person('p1').out, true);
  assert.strictEqual(g.person('p3').score, GUESS_POINTS);
  assert.strictEqual(g.publicState().revealed.name, g.word.name);
  // next seat: p2 sits (p1 out), askers are the living non-seat players
  assert.strictEqual(g.nextSeat('p4', false).ok, false); // host/referee only
  assert.strictEqual(g.nextSeat(null, true).ok, true);
  assert.strictEqual(g.hotSeatId, 'p2');
  assert.strictEqual(g.askerId, 'p3');
});

test('one guess per asker per seat', () => {
  const g = mk();
  g.submitGuess('p2', 'غلط'); // p2 burns, turn -> p3
  g.askQuestion('p3', 'س؟'); g.answerQuestion('p1', true); // -> p4
  g.askQuestion('p4', 'س2؟'); g.answerQuestion('p1', false); // -> p2
  assert.strictEqual(g.askerId, 'p2');
  assert.strictEqual(g.submitGuess('p2', g.word.name).ok, false);
  assert.strictEqual(g.askQuestion('p2', 'س3؟').ok, true); // can still ask
});

test('timer expiry: hot seat survives and scores; pause/resume preserves time', () => {
  let now = 100000;
  const g = mk({ now: () => now, seatSeconds: 60 });
  assert.strictEqual(g.expireTimer().ok, false); // not yet
  now += 30000;
  assert.strictEqual(g.pauseTimer('p2', false).ok, false); // host/referee only
  assert.strictEqual(g.pauseTimer(null, true).ok, true);
  assert.strictEqual(g.timerPausedMs, 30000);
  now += 999999; // paused: never expires
  assert.strictEqual(g.expireTimer().ok, false);
  assert.strictEqual(g.resumeTimer(null, true).ok, true);
  now += 30001;
  assert.strictEqual(g.expireTimer().ok, true);
  assert.strictEqual(g.phase, 'seatOver');
  assert.strictEqual(g.seatResult.outcome, 'survived');
  assert.strictEqual(g.person('p1').score, SURVIVE_POINTS);
  assert.strictEqual(g.person('p1').out, false);
});

test('referee judges guesses (synonyms count) and sees the word', () => {
  const g = new HotSeatGame([...people(), { id: 'ref', name: 'Judge', role: 'referee' }],
    { totalRounds: 1, seatSeconds: 60, items: ITEMS, rng: () => 0.5 });
  assert.strictEqual(g.stateFor('ref').word.name, g.word.name);
  assert.strictEqual(g.submitGuess('p2', 'مرادف مقبول').ok, true);
  assert.strictEqual(g.phase, 'playing'); // waiting for referee
  assert.strictEqual(g.refereeJudgeGuess('p3', true).ok, false);
  assert.strictEqual(g.refereeJudgeGuess('ref', true).ok, true);
  assert.strictEqual(g.person('p1').out, true);
  assert.strictEqual(g.person('p2').score, GUESS_POINTS);
});

test('last one hidden wins: elimination down to one ends the match', () => {
  const g = mk({ totalRounds: 5 });
  // p1 caught by p2, p2 caught by p3, p3 caught by p4 -> p4 last hidden
  g.submitGuess('p2', g.word.name); g.nextSeat(null, true);
  assert.strictEqual(g.hotSeatId, 'p2');
  g.submitGuess(g.askerId, g.word.name); g.nextSeat(null, true);
  assert.strictEqual(g.hotSeatId, 'p3');
  g.submitGuess(g.askerId, g.word.name);
  assert.strictEqual(g.phase, 'matchOver');
  assert.strictEqual(g.matchWinnerId, 'p4');
});

test('rounds: full rotation = one round; points decide after totalRounds', () => {
  let now = 0;
  const g = new HotSeatGame(people().slice(0, 3),
    { totalRounds: 1, seatSeconds: 30, items: ITEMS, rng: () => 0.5, now: () => now });
  // p1 survives (+100), p2 caught by p3 (+50), p3 survives (+100) -> tie p1/p3? p3=150 wins
  now += 31000; g.expireTimer(); g.nextSeat(null, true);
  assert.strictEqual(g.hotSeatId, 'p2');
  g.submitGuess('p3', g.word.name); g.nextSeat(null, true);
  assert.strictEqual(g.hotSeatId, 'p3');
  now += 31000; g.expireTimer();
  assert.strictEqual(g.phase, 'seatOver');
  g.nextSeat(null, true); // queue empty, rounds done -> match over by points
  assert.strictEqual(g.phase, 'matchOver');
  assert.strictEqual(g.matchWinnerId, 'p3');
  assert.strictEqual(g.person('p3').score, SURVIVE_POINTS + GUESS_POINTS);
});

test('player leaving: hot seat leaving reveals and moves on; asker leaving passes turn', () => {
  const g = mk();
  g.removePlayer('p2', 'leave'); // current asker leaves
  assert.strictEqual(g.askerId, 'p3');
  assert.strictEqual(g.phase, 'playing');
  const g2 = mk();
  g2.removePlayer('p1', 'leave'); // hot seat leaves
  assert.strictEqual(g2.phase, 'seatOver');
  assert.ok(g2.revealed.name);
  g2.nextSeat(null, true);
  assert.strictEqual(g2.hotSeatId, 'p2');
});
