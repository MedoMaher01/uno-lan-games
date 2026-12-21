'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { GuessGame, normalizeQuestion } = require('../engine/guess.js');

const ITEMS = Array.from({ length: 30 }, (_, i) => ({ name: 'Item' + i, img: '/x/' + i + '.jpg' }));
const soloPeople = () => [
  { id: 'p1', name: 'Maro', role: 'player', team: 'A' },
  { id: 'p2', name: 'Youssef', role: 'player', team: 'B' },
  { id: 'ref', name: 'Judge', role: 'referee' },
  { id: 'sp', name: 'Watcher', role: 'spectator' },
];
const mk = (opts = {}) => new GuessGame(soloPeople(), { mode: 'solo', totalRounds: 2, items: ITEMS, rng: () => 0.5, ...opts });

test('roles enforced: exactly one referee, solo needs 2 players', () => {
  assert.throws(() => new GuessGame(soloPeople().filter(p => p.role !== 'referee'), { items: ITEMS }), /حكم/);
  assert.throws(() => new GuessGame([...soloPeople(), { id: 'p3', name: 'X', role: 'player', team: 'A' }], { items: ITEMS }), /لاعبين/);
  assert.throws(() => new GuessGame([
    { id: 'a', name: 'A', role: 'player', team: 'A' },
    { id: 'r', name: 'R', role: 'referee' },
  ], { mode: 'team', items: ITEMS }), /فريق/);
});

test('visibility: player sees only held picture, referee/spectator both, public none', () => {
  const g = mk();
  const a = g.stateFor('p1'), b = g.stateFor('p2'), ref = g.stateFor('ref'), sp = g.stateFor('sp');
  assert.ok(a.mySecret && a.mySecret.name === g.holds.A.name);
  assert.ok(!JSON.stringify(a).includes(g.holds.B.name), 'A must not see own target name');
  assert.ok(!JSON.stringify(b).includes(g.holds.A.name), 'B must not see own target name');
  assert.strictEqual(ref.secrets.A.name, g.holds.A.name);
  assert.strictEqual(sp.secrets.B.name, g.holds.B.name);
  const pub = JSON.stringify(g.publicState());
  assert.ok(!pub.includes(g.holds.A.name) && !pub.includes(g.holds.B.name), 'host screen leaks names');
  assert.ok(!pub.includes('.jpg'), 'host screen leaks pictures');
});

test('question flow: ask -> referee confirm -> answer -> turn passes', () => {
  const g = mk();
  assert.strictEqual(g.asking, 'A');
  assert.strictEqual(g.askQuestion('p2', 'هل هو إنسان؟').ok, false); // not B turn
  assert.strictEqual(g.askQuestion('p1', 'هل هو إنسان؟').ok, true);
  assert.strictEqual(g.answerQuestion('p2', true).ok, false); // referee first
  assert.strictEqual(g.refereeConfirmQuestion('p1').ok, false); // referee only
  assert.strictEqual(g.refereeConfirmQuestion('ref').ok, true);
  assert.strictEqual(g.answerQuestion('p1', true).ok, false); // asker cannot answer
  assert.strictEqual(g.answerQuestion('p2', true).ok, true);
  assert.strictEqual(g.asking, 'B');
  assert.strictEqual(g.questionsAsked.A, 1);
  assert.strictEqual(g.questionLog[0].answer, true);
});

test('duplicate questions auto-rejected, referee can reject paraphrase', () => {
  const g = mk();
  g.askQuestion('p1', 'هل هو إنسان؟'); g.refereeConfirmQuestion('ref'); g.answerQuestion('p2', false);
  g.askQuestion('p2', 'هل هو حيوان؟'); g.refereeConfirmQuestion('ref'); g.answerQuestion('p1', true);
  const dup = g.askQuestion('p1', 'هل هو انسان'); // same after normalization
  assert.strictEqual(dup.ok, false);
  assert.match(dup.error, /اتسأل قبل كده/);
  g.askQuestion('p1', 'هل هو بشر؟');
  assert.strictEqual(g.refereeRejectQuestion('ref').ok, true);
  assert.strictEqual(g.asking, 'A'); // rejected: ask again, turn kept
  assert.strictEqual(g.questionsAsked.A, 1); // rejected does not count
});

test('normalizeQuestion folds Arabic variants', () => {
  assert.strictEqual(normalizeQuestion('هل هو إنسان؟'), normalizeQuestion('هل هو انسان'));
});

test('cards: hint forces opponent hint, once per match', () => {
  const g = mk();
  assert.strictEqual(g.useCard('p2', 'hint').ok, false); // not B turn
  assert.strictEqual(g.useCard('p1', 'hint').ok, true);
  assert.strictEqual(g.hintDemand, 'B');
  assert.strictEqual(g.askQuestion('p1', 'سؤال؟').ok, false); // wait for hint
  assert.strictEqual(g.giveHint('p1', 'تلميح').ok, false);
  assert.strictEqual(g.giveHint('p2', 'بيتلعب بالرجل').ok, true);
  assert.strictEqual(g.hints.length, 1);
  // finish round, next round: hint card still spent
  g.submitGuess('p1', g.holds.B.name); g.refereeJudgeGuess('ref', true);
  g.nextRound('ref', false);
  // round 2 asking = B; play B question cycle to get back to A
  g.askQuestion('p2', 'س؟'); g.refereeConfirmQuestion('ref'); g.answerQuestion('p1', true);
  assert.strictEqual(g.useCard('p1', 'hint').ok, false); // once per match
});

test('triple card: 3 questions in a row, then turn passes; once per match', () => {
  const g = mk();
  assert.strictEqual(g.useCard('p1', 'triple').ok, true);
  for (let i = 0; i < 3; i++) {
    assert.strictEqual(g.asking, 'A');
    g.askQuestion('p1', 'سؤال رقم ' + i + '؟');
    g.refereeConfirmQuestion('ref');
    g.answerQuestion('p2', i % 2 === 0);
  }
  assert.strictEqual(g.asking, 'B');
  assert.strictEqual(g.questionsAsked.A, 3);
  g.askQuestion('p2', 'دوري؟'); g.refereeConfirmQuestion('ref'); g.answerQuestion('p1', true);
  assert.strictEqual(g.useCard('p1', 'triple').ok, false);
});

test('pressure timer: referee starts, expiry loses the turn', () => {
  let now = 100000;
  const g = mk({ now: () => now });
  assert.strictEqual(g.refereeStartTimer('p1').ok, false);
  assert.strictEqual(g.refereeStartTimer('ref').ok, true);
  assert.strictEqual(g.expireTimer().ok, false); // not yet
  now += 5001;
  assert.strictEqual(g.expireTimer().ok, true);
  assert.strictEqual(g.asking, 'B');
  // asking in time cancels the timer
  g.refereeStartTimer('ref');
  g.askQuestion('p2', 'لحقت؟');
  assert.strictEqual(g.timerEndsAt, null);
});

test('scoring: correct guess points shrink with questions; wrong guess loses turn', () => {
  const g = mk();
  g.askQuestion('p1', 'س1؟'); g.refereeConfirmQuestion('ref'); g.answerQuestion('p2', true);
  g.submitGuess('p2', 'غلط'); // B guesses wrong
  assert.strictEqual(g.refereeJudgeGuess('ref', false).ok, true);
  assert.strictEqual(g.asking, 'A');
  g.askQuestion('p1', 'س2؟'); g.refereeConfirmQuestion('ref'); g.answerQuestion('p2', false);
  g.askQuestion('p2', 'س3؟'); g.refereeConfirmQuestion('ref'); g.answerQuestion('p1', true);
  g.submitGuess('p1', g.holds.B.name);
  g.refereeJudgeGuess('ref', true);
  assert.strictEqual(g.phase, 'roundOver');
  assert.strictEqual(g.sides.A.score, 100 - 5 * 2); // A asked 2 questions
  assert.strictEqual(g.revealed.B, g.holds.B.name);
});

test('rounds accumulate, match winner after totalRounds, first asker alternates', () => {
  const g = mk({ totalRounds: 2 });
  g.submitGuess('p1', 'x'); g.refereeJudgeGuess('ref', true); // A +100
  assert.strictEqual(g.nextRound('p2', false).ok, false); // referee/host only
  assert.strictEqual(g.nextRound('ref', false).ok, true);
  assert.strictEqual(g.asking, 'B'); // alternated
  assert.strictEqual(g.sides.A.score, 100);
  g.submitGuess('p2', 'y'); g.refereeJudgeGuess('ref', true); // B +100
  assert.strictEqual(g.phase, 'matchOver');
  assert.strictEqual(g.matchWinner, 'draw');
});

test('team mode: any teammate asks/answers for the side', () => {
  const g = new GuessGame([
    { id: 'a1', name: 'A1', role: 'player', team: 'A' },
    { id: 'a2', name: 'A2', role: 'player', team: 'A' },
    { id: 'b1', name: 'B1', role: 'player', team: 'B' },
    { id: 'b2', name: 'B2', role: 'player', team: 'B' },
    { id: 'r', name: 'R', role: 'referee' },
  ], { mode: 'team', totalRounds: 1, items: ITEMS });
  assert.strictEqual(g.askQuestion('a2', 'سؤال من الفريق؟').ok, true);
  g.refereeConfirmQuestion('r');
  assert.strictEqual(g.answerQuestion('b2', true).ok, true);
  assert.strictEqual(g.asking, 'B');
  assert.strictEqual(g.stateFor('a1').mySecret.name, g.holds.A.name);
});

test('referee ends round manually; player leaving empties side -> match over', () => {
  const g = mk();
  assert.strictEqual(g.refereeEndRound('ref', null).ok, true);
  assert.strictEqual(g.phase, 'roundOver');
  assert.strictEqual(g.sides.A.score + g.sides.B.score, 0);
  const g2 = mk();
  g2.removePlayer('p2', 'leave');
  assert.strictEqual(g2.phase, 'matchOver');
  assert.strictEqual(g2.matchWinner, 'A');
});

test('maxGuesses: host-chosen attempts per side per round, both out = no winner', () => {
  const g = mk({ totalRounds: 1, maxGuesses: 2 });
  assert.strictEqual(g.publicState().maxGuesses, 2);
  assert.strictEqual(g.guessesLeft.A, 2);
  // A wrong (1 left), B wrong (1), A wrong (0), B wrong (0) -> round over, no winner
  for (const [pid] of [['p1'], ['p2'], ['p1'], ['p2']]) {
    assert.strictEqual(g.submitGuess(pid, 'غلط').ok, true);
    assert.strictEqual(g.refereeJudgeGuess('ref', false).ok, true);
  }
  assert.strictEqual(g.phase, 'matchOver');
  assert.strictEqual(g.roundWinner, null);
  assert.strictEqual(g.sides.A.score + g.sides.B.score, 0);
  // exhausted side cannot guess but can still ask
  const g2 = mk({ totalRounds: 1, maxGuesses: 1 });
  g2.submitGuess('p1', 'غلط'); g2.refereeJudgeGuess('ref', false); // A out, turn B
  g2.askQuestion('p2', 'سؤال؟'); g2.refereeConfirmQuestion('ref'); g2.answerQuestion('p1', true); // back to A
  assert.strictEqual(g2.submitGuess('p1', 'تاني').ok, false);
  assert.strictEqual(g2.askQuestion('p1', 'سؤال تاني؟').ok, true);
  // clamp
  assert.strictEqual(mk({ maxGuesses: 99 }).maxGuesses, 20);
  assert.strictEqual(mk({}).maxGuesses, 3);
});

test('referee pauses and resumes pressure timer, remaining time preserved', () => {
  let t = 100000;
  const g = mk({ now: () => t });
  assert.strictEqual(g.refereePauseTimer('ref').ok, false); // nothing running
  g.refereeStartTimer('ref');
  t += 2000; // 3s left
  assert.strictEqual(g.refereePauseTimer('p1').ok, false); // referee only
  assert.strictEqual(g.refereePauseTimer('ref').ok, true);
  assert.strictEqual(g.timerPausedMs, 3000);
  assert.strictEqual(g.timerEndsAt, null);
  t += 60000; // paused: time does not run out
  assert.strictEqual(g.expireTimer().ok, false);
  assert.strictEqual(g.asking, 'A');
  assert.strictEqual(g.refereeResumeTimer('ref').ok, true);
  assert.strictEqual(g.timerEndsAt, t + 3000);
  assert.strictEqual(g.timerPausedMs, null);
  t += 3001;
  assert.strictEqual(g.expireTimer().ok, true);
  assert.strictEqual(g.asking, 'B');
  // submitting while paused clears the paused timer
  const g2 = mk({ now: () => t });
  g2.refereeStartTimer('ref'); // B asking? round1 asking A in fresh game
  g2.refereePauseTimer('ref');
  assert.strictEqual(g2.askQuestion('p1', 'سؤال؟').ok, true);
  assert.strictEqual(g2.timerPausedMs, null);
});
