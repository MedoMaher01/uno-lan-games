'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { DropCardGame, PROMPTS } = require('../engine/dropcard.js');

const people = () => [
  { id: 'p1', name: 'Maro', role: 'player' },
  { id: 'p2', name: 'Youssef', role: 'player' },
  { id: 'p3', name: 'Omar', role: 'player' },
  { id: 'p4', name: 'Karim', role: 'player' },
  { id: 'sp', name: 'Watcher', role: 'spectator' },
];
const mk = (opts = {}) => new DropCardGame(people(), { rng: () => 0.5, ...opts });

test('setup: 3+ players, default 5 cards, prompt bank is big Egyptian Arabic', () => {
  assert.throws(() => new DropCardGame(people().slice(0, 2)), /3 لاعبين/);
  const g = mk();
  assert.strictEqual(g.startCards, 5);
  assert.ok(g.players().every(p => p.cards === 5));
  assert.strictEqual(g.phase, 'prompt');
  assert.strictEqual(g.turnId, 'p1');
  assert.strictEqual(g.suggestions.length, 3);
  assert.ok(PROMPTS.length >= 200, 'bank size ' + PROMPTS.length);
  assert.ok(PROMPTS.some(p => p.includes('اتخانقت مع دكتور')));
  const g2 = mk({ startCards: 3 });
  assert.ok(g2.players().every(p => p.cards === 3));
});

test('prompt: only turn player, bank pick or custom text', () => {
  const g = mk();
  assert.strictEqual(g.setPrompt('p2', 'حاجة').ok, false);
  assert.strictEqual(g.setPrompt('p1', '  ').ok, false);
  assert.strictEqual(g.setPrompt('p1', g.suggestions[0]).ok, true);
  assert.strictEqual(g.phase, 'claim');
  assert.strictEqual(g.setPrompt('p1', 'تاني').ok, false);
});

test('declare: أنا drops a card, مش عليّا locked, turn player cannot declare', () => {
  const g = mk();
  g.setPrompt('p1', 'اتخانقت مع دكتور في الكلية قبل كده');
  assert.strictEqual(g.declare('p1', true).ok, false); // prompt setter excluded
  assert.strictEqual(g.declare('sp', true).ok, false); // spectator
  assert.strictEqual(g.declare('p2', false).ok, true);
  assert.strictEqual(g.declare('p2', true).ok, false); // locked, cannot change
  assert.strictEqual(g.person('p2').cards, 5);
  assert.strictEqual(g.declare('p3', true).ok, true);
  assert.strictEqual(g.person('p3').cards, 4); // dropped
  assert.strictEqual(g.phase, 'claim'); // p4 still to decide
  assert.strictEqual(g.declare('p4', false).ok, true);
  assert.strictEqual(g.phase, 'story');
  assert.strictEqual(g.storytellerId, 'p3');
});

test('nobody claims: round passes, turn rotates, no cards lost', () => {
  const g = mk();
  g.setPrompt('p1', 'موقف');
  g.declare('p2', false); g.declare('p3', false); g.declare('p4', false);
  assert.strictEqual(g.phase, 'prompt');
  assert.strictEqual(g.round, 2);
  assert.strictEqual(g.turnId, 'p2');
  assert.ok(g.players().every(p => p.cards === 5));
  assert.strictEqual(g.history.length, 1);
});

test('convincing story: majority yes returns the card', () => {
  const g = mk();
  g.setPrompt('p1', 'موقف');
  g.declare('p2', true); g.declare('p3', false); g.declare('p4', false);
  assert.strictEqual(g.person('p2').cards, 4);
  assert.strictEqual(g.finishStory('p3', '').ok, false); // storyteller only
  assert.strictEqual(g.finishStory('p2', 'حصل كذا وكذا').ok, true);
  assert.strictEqual(g.phase, 'vote');
  assert.strictEqual(g.vote('p2', true).ok, false); // no self-vote
  assert.strictEqual(g.vote('sp', true).ok, false); // spectators do not vote
  g.vote('p1', true); g.vote('p3', true);
  assert.strictEqual(g.phase, 'vote'); // p4 still to vote
  g.vote('p4', false);
  assert.strictEqual(g.person('p2').cards, 5); // card back
  assert.strictEqual(g.person('p2').convincing, 1);
  assert.strictEqual(g.phase, 'prompt');
  assert.strictEqual(g.turnId, 'p2');
  assert.strictEqual(g.history[0].results[0].convincing, true);
});

test('not convincing / tie: card stays dropped', () => {
  const g = mk();
  g.setPrompt('p1', 'موقف');
  g.declare('p2', true); g.declare('p3', false); g.declare('p4', false);
  g.finishStory('p2', '');
  g.vote('p1', true); g.vote('p3', false); g.vote('p4', false); // 1-2
  assert.strictEqual(g.person('p2').cards, 4);
  // tie with 4 players: storyteller p3, voters p1/p2/p4 -> 1 yes 1 no + host force
  g.setPrompt('p2', 'موقف تاني');
  g.declare('p1', false); g.declare('p3', true); g.declare('p4', false);
  g.finishStory('p3', '');
  g.vote('p1', true); g.vote('p2', false);
  assert.strictEqual(g.hostAdvance(false).ok, false); // host only
  assert.strictEqual(g.hostAdvance(true).ok, true); // resolve 1-1 tie
  assert.strictEqual(g.person('p3').cards, 4); // tie = not convincing
});

test('multiple claimants tell stories in order, each voted separately', () => {
  const g = mk();
  g.setPrompt('p1', 'موقف');
  g.declare('p2', true); g.declare('p3', true); g.declare('p4', false);
  assert.strictEqual(g.storytellerId, 'p2');
  g.finishStory('p2', 'قصتي');
  g.vote('p1', true); g.vote('p3', true); g.vote('p4', true);
  assert.strictEqual(g.phase, 'story');
  assert.strictEqual(g.storytellerId, 'p3');
  assert.strictEqual(g.person('p2').cards, 5);
  g.finishStory('p3', '');
  g.vote('p1', false); g.vote('p2', false); g.vote('p4', true);
  assert.strictEqual(g.person('p3').cards, 4);
  assert.strictEqual(g.phase, 'prompt');
  assert.strictEqual(g.history[0].results.length, 2);
});

test('game ends when a player runs out; most cards wins', () => {
  const g = mk({ startCards: 1 });
  g.setPrompt('p1', 'موقف');
  g.declare('p2', true); g.declare('p3', false); g.declare('p4', false);
  g.finishStory('p2', '');
  g.vote('p1', false); g.vote('p3', false); g.vote('p4', false);
  assert.strictEqual(g.phase, 'matchOver');
  assert.strictEqual(g.person('p2').cards, 0);
  // p1/p3/p4 tied at 1 card -> draw at the top
  assert.strictEqual(g.matchWinnerId, null);
  assert.strictEqual(g.drawn, true);
});

test('refund can save a player on their last card', () => {
  const g = mk({ startCards: 1 });
  g.setPrompt('p1', 'موقف');
  g.declare('p2', true); g.declare('p3', false); g.declare('p4', false);
  assert.strictEqual(g.person('p2').cards, 0);
  g.finishStory('p2', 'قصة مقنعة');
  g.vote('p1', true); g.vote('p3', true); g.vote('p4', false);
  assert.strictEqual(g.person('p2').cards, 1);
  assert.strictEqual(g.phase, 'prompt'); // game continues
});

test('clear winner: last with most cards', () => {
  const g = new DropCardGame(people().slice(0, 3), { startCards: 2, rng: () => 0.5 });
  // p1 prompts, p2 drops+loses vote (1), p3 not me
  g.setPrompt('p1', 'موقف');
  g.declare('p2', true); g.declare('p3', false);
  g.finishStory('p2', ''); g.vote('p1', false); g.vote('p3', false);
  assert.strictEqual(g.person('p2').cards, 1);
  // p2 prompts, p1 drops+loses (1), p3 not me
  g.setPrompt('p2', 'موقف');
  g.declare('p1', true); g.declare('p3', false);
  g.finishStory('p1', ''); g.vote('p2', false); g.vote('p3', false);
  assert.strictEqual(g.person('p1').cards, 1);
  // p3 prompts, p2 drops+loses -> 0, game over, p3 has most (2)
  g.setPrompt('p3', 'موقف');
  g.declare('p1', false); g.declare('p2', true);
  g.finishStory('p2', ''); g.vote('p1', false); g.vote('p3', false);
  assert.strictEqual(g.phase, 'matchOver');
  assert.strictEqual(g.matchWinnerId, 'p3');
});

test('optional story/vote timers expire and advance; host pause/resume', () => {
  let now = 1000000;
  const g = mk({ storySeconds: 30, voteSeconds: 20, now: () => now });
  g.setPrompt('p1', 'موقف');
  g.declare('p2', true); g.declare('p3', false); g.declare('p4', false);
  assert.strictEqual(g.phase, 'story');
  assert.ok(g.timerEndsAt);
  assert.strictEqual(g.expireTimer().ok, false); // not yet
  assert.strictEqual(g.pauseTimer(false).ok, false);
  assert.strictEqual(g.pauseTimer(true).ok, true);
  now += 60000;
  assert.strictEqual(g.expireTimer().ok, false); // paused
  assert.strictEqual(g.resumeTimer(true).ok, true);
  now += 31000;
  assert.strictEqual(g.expireTimer().ok, true); // story time out -> vote
  assert.strictEqual(g.phase, 'vote');
  g.vote('p1', true);
  now += 21000;
  assert.strictEqual(g.expireTimer().ok, true); // vote resolves with cast votes 1-0
  assert.strictEqual(g.person('p2').cards, 5); // convincing by cast majority
  assert.strictEqual(g.phase, 'prompt');
});

test('host advance: undeclared count as مش عليّا', () => {
  const g = mk();
  g.setPrompt('p1', 'موقف');
  g.declare('p2', true);
  assert.strictEqual(g.hostAdvance(true).ok, true);
  assert.strictEqual(g.declarations.p3, 'notMe');
  assert.strictEqual(g.phase, 'story');
  assert.strictEqual(g.storytellerId, 'p2');
});

test('player leaving mid-round does not stall the game', () => {
  const g = mk();
  g.setPrompt('p1', 'موقف');
  g.declare('p2', true);
  g.removePlayer('p3'); // was still to declare
  assert.strictEqual(g.phase, 'claim'); // p4 remains
  g.declare('p4', false);
  assert.strictEqual(g.phase, 'story');
  g.removePlayer('p2'); // storyteller leaves
  assert.strictEqual(g.phase, 'prompt');
  assert.strictEqual(g.turnId, 'p4'); // rotation skips removed
  // prompt player leaves
  g.removePlayer('p4');
  assert.strictEqual(g.phase, 'matchOver'); // only p1 left
  assert.strictEqual(g.matchWinnerId, 'p1');
});

test('publicState == report for host screen (no secrets), stateFor adds you', () => {
  const g = mk();
  g.setPrompt('p1', 'موقف سري؟ لا، ده علني');
  const pub = g.publicState();
  assert.strictEqual(pub.game, 'dropcard');
  assert.strictEqual(pub.prompt, 'موقف سري؟ لا، ده علني');
  assert.strictEqual(pub.players.length, 4);
  assert.strictEqual(g.stateFor('p2').you.name, 'Youssef');
  assert.strictEqual(g.stateFor('sp').you.role, 'spectator');
});
