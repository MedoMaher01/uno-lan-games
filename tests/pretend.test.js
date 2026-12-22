'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { PretendGame, BANK, CATEGORIES, MAX_MISSIONS } = require('../engine/pretend.js');

const people = n => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'لاعب' + i, role: 'player' }));
// rng fixed at 0: deck stays in order-ish, actor = first of pool.
const mk = (n = 5, opts = {}) => new PretendGame(people(n), {
  totalRounds: 2,
  missions: ['مهمة سرية واحد', 'مهمة سرية اتنين', 'مهمة سرية تلاتة', 'مهمة سرية أربعة',
    'مهمة سرية خمسة', 'مهمة سرية ستة', 'مهمة سرية سبعة', 'مهمة سرية تمانية'],
  rng: () => 0, ...opts,
});
const readyAll = g => { for (const p of g.players()) g.ready(p.id); };
// card -> countdown -> perform -> discuss (host force-advance, no waiting)
const toDiscuss = g => { readyAll(g); g.hostAdvance(true); g.hostAdvance(true); };
const toVote = g => { toDiscuss(g); g.hostAdvance(true); };

test('bank: 5 answer types, 150 missions, unique and non-empty', () => {
  assert.deepStrictEqual(CATEGORIES.map(c => c.id), ['faces', 'fingers', 'gestures', 'numbers', 'body']);
  assert.strictEqual(CATEGORIES.reduce((s, c) => s + c.count, 0), 150);
  const all = [];
  for (const c of CATEGORIES) {
    assert.strictEqual(c.count, 30, c.id);
    for (const m of BANK[c.id].missions) {
      assert.ok(m.trim().length >= 8, c.id + ': ' + m);
      all.push(m);
    }
  }
  assert.strictEqual(new Set(all).size, 150, 'no duplicate missions');
  assert.strictEqual(MAX_MISSIONS, 4);
});

test('player count must be 4-10 (spectators extra)', () => {
  assert.throws(() => mk(3), /4 لـ10/);
  assert.throws(() => mk(11), /4 لـ10/);
  assert.ok(mk(4)); assert.ok(mk(10));
  const ps = [...people(4), { id: 's1', name: 'مشاهد', role: 'spectator' }];
  assert.ok(new PretendGame(ps, { totalRounds: 1, rng: () => 0 }));
});

test('secrecy: mission + actor hidden from public, actor and spectator until performed/revealed', () => {
  const ps = [...people(5), { id: 's1', name: 'مشاهد', role: 'spectator' }];
  const g = new PretendGame(ps, { totalRounds: 1, missions: ['مهمة سرية جداً'], rng: () => 0 });
  const actorId = g.actorId;
  const pub = JSON.stringify(g.publicState());
  assert.ok(!pub.includes('مهمة سرية جداً'), 'mission not in public state (host display)');
  assert.strictEqual(g.publicState().mission, null);
  assert.strictEqual(g.publicState().actorId, null);
  for (const p of g.players()) {
    const st = g.stateFor(p.id);
    assert.strictEqual(st.actorId, null, 'actor id secret on every phone');
    if (p.id === actorId) {
      assert.strictEqual(st.youAreActor, true, 'actor knows they are the actor');
      assert.strictEqual(st.yourMission, null, 'actor does NOT know the mission');
      assert.ok(!JSON.stringify(st).includes('مهمة سرية جداً'), 'mission nowhere in actor state');
    } else {
      assert.strictEqual(st.youAreActor, false);
      assert.strictEqual(st.yourMission, 'مهمة سرية جداً', 'everyone else sees the mission card');
    }
  }
  const spec = g.stateFor('s1');
  assert.strictEqual(spec.yourMission, null, 'spectator sees no mission');
  assert.strictEqual(spec.youAreActor, false);
  assert.ok(!JSON.stringify(spec).includes('مهمة سرية جداً'));
});

test('flow: all ready -> synced countdown -> perform -> mission revealed -> discuss -> vote', () => {
  let now = 1000000;
  const g = mk(5, { countdownSeconds: 3, performSeconds: 5, discussSeconds: 60, now: () => now });
  assert.strictEqual(g.phase, 'card');
  assert.strictEqual(g.ready(g.players()[0].id).ok, true);
  assert.strictEqual(g.ready(g.players()[0].id).ok, false, 'ready locked');
  assert.strictEqual(g.phase, 'card', 'waiting for everyone');
  for (const p of g.players().slice(1)) g.ready(p.id);
  assert.strictEqual(g.phase, 'countdown', 'all ready starts the countdown');
  assert.strictEqual(g.timerEndsAt, now + 3000, 'countdown end is one shared server timestamp');
  assert.strictEqual(g.publicState().mission, null, 'mission still secret during countdown');
  now += 3000;
  assert.ok(g.expireTimer().ok);
  assert.strictEqual(g.phase, 'perform');
  assert.strictEqual(g.timerEndsAt, now + 5000);
  assert.strictEqual(g.publicState().mission, null, 'mission still secret while performing');
  now += 5000;
  assert.ok(g.expireTimer().ok);
  assert.strictEqual(g.phase, 'discuss');
  assert.ok(g.publicState().mission, 'mission revealed to everyone after performing');
  assert.strictEqual(g.publicState().actorId, null, 'actor still secret in discussion');
  now += 60000;
  assert.ok(g.expireTimer().ok);
  assert.strictEqual(g.phase, 'vote', 'discuss timer expiry starts the vote');
});

test('caught on first mission: unique top vote on actor, correct voters +50, round over', () => {
  const g = mk(5);
  toVote(g);
  const actor = g.actorId;
  const others = g.players().filter(p => p.id !== actor);
  assert.strictEqual(g.vote(others[0].id, others[0].id).ok, false, 'no self vote');
  g.vote(others[0].id, actor);
  g.vote(others[1].id, actor);
  assert.deepStrictEqual(g.publicState().votes, {}, 'votes hidden until round ends');
  assert.strictEqual(g.publicState().lastVote, null);
  g.vote(others[2].id, others[1].id);
  g.vote(others[3].id, actor);
  assert.strictEqual(g.phase, 'vote', 'waiting for actor vote');
  g.vote(actor, others[0].id);
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(g.lastResult.caught, true);
  assert.strictEqual(g.lastResult.missionsPlayed, 1);
  assert.strictEqual(g.person(actor).caught, 1);
  assert.strictEqual(g.person(actor).score, 0, 'caught actor scores nothing');
  assert.strictEqual(g.person(others[0].id).score, 50);
  assert.strictEqual(g.person(others[1].id).score, 50);
  assert.strictEqual(g.person(others[2].id).score, 0);
  assert.strictEqual(g.publicState().actorId, actor, 'actor revealed at round end');
});

test('wrong vote -> new mission, same actor, tally public but votes + scores stay secret', () => {
  const g = mk(5);
  toVote(g);
  const actor = g.actorId;
  const others = g.players().filter(p => p.id !== actor);
  const mission1 = g.mission.text;
  g.vote(others[0].id, actor);           // correct read…
  g.vote(others[1].id, others[0].id);    // …but the group accuses others[0]
  g.vote(others[2].id, others[0].id);
  g.vote(others[3].id, others[0].id);
  g.vote(actor, others[0].id);
  assert.strictEqual(g.phase, 'missed');
  assert.strictEqual(g.lastVote.accusedId, others[0].id);
  assert.strictEqual(g.lastVote.caught, false);
  const pub = g.publicState();
  assert.strictEqual(pub.actorId, null, 'actor still secret after a wrong vote');
  assert.deepStrictEqual(pub.votes, {}, 'who voted for whom stays secret');
  assert.strictEqual(pub.lastVote.counts[others[0].id], 4, 'tally is public');
  assert.strictEqual(g.person(others[0].id).score, 0, 'correct-vote points deferred (no score leak)');
  assert.ok(g.hostAdvance(true).ok);
  assert.strictEqual(g.phase, 'card');
  assert.strictEqual(g.missionNumber, 2);
  assert.strictEqual(g.actorId, actor, 'same actor for the new mission');
  assert.notStrictEqual(g.mission.text, mission1, 'new mission card');
  assert.strictEqual(g.publicState().mission, null, 'new mission secret again');
  assert.strictEqual(g.stateFor(actor).yourMission, null);
});

test('tie at the top = nobody accused, next mission with same actor', () => {
  const g = mk(4);
  toVote(g);
  const actor = g.actorId;
  const [x, y, z] = g.players().filter(p => p.id !== actor);
  g.vote(x.id, actor); g.vote(y.id, x.id); g.vote(z.id, y.id); g.vote(actor, z.id);
  assert.strictEqual(g.phase, 'missed');
  assert.strictEqual(g.lastVote.accusedId, null);
  assert.strictEqual(g.actorId, actor);
});

test('surviving all 4 missions: actor +200, correct voters across votes +50 once', () => {
  const g = mk(5);
  const actor = g.actorId;
  const others = g.players().filter(p => p.id !== actor);
  for (let m = 1; m <= 4; m++) {
    assert.strictEqual(g.missionNumber, m);
    toVote(g);
    // others[0] reads the actor right every time; the group never follows.
    g.vote(others[0].id, actor);
    g.vote(others[1].id, others[0].id);
    g.vote(others[2].id, others[0].id);
    g.vote(others[3].id, m === 4 ? actor : others[0].id); // late correct read
    g.vote(actor, others[0].id);
    if (m < 4) {
      assert.strictEqual(g.phase, 'missed', 'mission ' + m + ' missed');
      assert.ok(g.hostAdvance(true).ok);
    }
  }
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(g.lastResult.caught, false);
  assert.strictEqual(g.lastResult.missionsPlayed, 4);
  assert.strictEqual(g.person(actor).score, 200, 'actor survived 4 missions = +200');
  assert.strictEqual(g.person(actor).survived, 1);
  assert.strictEqual(g.person(others[0].id).score, 50, 'correct in 4 votes still +50 once');
  assert.strictEqual(g.person(others[0].id).correctVotes, 1);
  assert.strictEqual(g.person(others[3].id).score, 50, 'one correct vote = +50');
  assert.strictEqual(g.person(others[1].id).score, 0);
  assert.strictEqual(g.publicState().actorId, actor);
  assert.strictEqual(g.history[0].missions.length, 4);
});

test('caught on a later mission still pays earlier correct voters', () => {
  const g = mk(5);
  const actor = g.actorId;
  const others = g.players().filter(p => p.id !== actor);
  toVote(g); // mission 1: group wrong, others[0] right
  g.vote(others[0].id, actor);
  g.vote(others[1].id, others[2].id);
  g.vote(others[2].id, others[1].id);
  g.vote(others[3].id, others[1].id);
  g.vote(actor, others[1].id);
  assert.strictEqual(g.phase, 'missed');
  g.hostAdvance(true);
  toVote(g); // mission 2: caught
  g.vote(others[0].id, others[1].id);
  g.vote(others[1].id, actor);
  g.vote(others[2].id, actor);
  g.vote(others[3].id, actor);
  g.vote(actor, others[0].id);
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(g.lastResult.caught, true);
  assert.strictEqual(g.lastResult.missionsPlayed, 2);
  assert.strictEqual(g.person(others[0].id).score, 50, 'right in mission 1, paid at round end');
  assert.strictEqual(g.person(others[1].id).score, 50);
  assert.strictEqual(g.person(actor).score, 0);
});

test('rounds rotate the actor, match over with winner', () => {
  const g = mk(5, { totalRounds: 2 });
  const actor1 = g.actorId;
  toVote(g);
  for (const p of g.players())
    g.vote(p.id, p.id === actor1 ? g.players().find(x => x.id !== p.id).id : actor1);
  assert.strictEqual(g.phase, 'reveal');
  assert.strictEqual(g.nextRound('p0', false).ok, false, 'host only');
  assert.ok(g.nextRound(null, true).ok);
  assert.strictEqual(g.round, 2);
  assert.strictEqual(g.missionNumber, 1);
  assert.notStrictEqual(g.actorId, actor1, 'new actor each round');
  const actor2 = g.actorId;
  toVote(g);
  for (const p of g.players())
    g.vote(p.id, p.id === actor2 ? g.players().find(x => x.id !== p.id).id : actor2);
  assert.ok(g.nextRound(null, true).ok);
  assert.strictEqual(g.phase, 'matchOver');
  const best = Math.max(...g.players().map(p => p.score));
  if (!g.drawn) assert.strictEqual(g.person(g.matchWinnerId).score, best);
});

test('timers: vote expiry resolves; pause only in discuss/vote, never countdown/perform', () => {
  let now = 2000000;
  const g = mk(5, { discussSeconds: 60, voteSeconds: 30, now: () => now });
  readyAll(g);
  assert.strictEqual(g.phase, 'countdown');
  assert.strictEqual(g.pauseTimer(true).ok, false, 'countdown cannot pause (synced moment)');
  now += 3000; g.expireTimer();
  assert.strictEqual(g.phase, 'perform');
  assert.strictEqual(g.pauseTimer(true).ok, false, 'perform cannot pause');
  now += 5000; g.expireTimer();
  assert.strictEqual(g.phase, 'discuss');
  assert.ok(g.pauseTimer(true).ok);
  assert.strictEqual(g.timerEndsAt, null);
  now += 10000;
  assert.ok(g.resumeTimer(true).ok);
  now += 61000; g.expireTimer();
  assert.strictEqual(g.phase, 'vote');
  const actor = g.actorId;
  const other = g.players().find(p => p.id !== actor);
  g.vote(other.id, actor);
  now += 31000;
  assert.ok(g.expireTimer().ok);
  assert.strictEqual(g.phase, 'reveal', 'vote timer resolves with votes cast');
  assert.strictEqual(g.lastResult.caught, true, 'single vote on actor = accused');
});

test('host advance walks every phase; spectator cannot ready/vote', () => {
  const ps = [...people(4), { id: 's1', name: 'مشاهد', role: 'spectator' }];
  const g = new PretendGame(ps, { totalRounds: 1, missions: ['مهمة'], rng: () => 0 });
  assert.strictEqual(g.ready('s1').ok, false);
  assert.ok(g.hostAdvance(true).ok); assert.strictEqual(g.phase, 'countdown');
  assert.ok(g.hostAdvance(true).ok); assert.strictEqual(g.phase, 'perform');
  assert.ok(g.hostAdvance(true).ok); assert.strictEqual(g.phase, 'discuss');
  assert.ok(g.hostAdvance(true).ok); assert.strictEqual(g.phase, 'vote');
  assert.strictEqual(g.vote('s1', g.players()[0].id).ok, false);
  assert.ok(g.hostAdvance(true).ok); // no votes = tie = missed
  assert.strictEqual(g.phase, 'missed');
  assert.strictEqual(g.hostAdvance(false).ok, false, 'host only');
});

test('actor leaving mid-round voids and restarts the round with a new actor', () => {
  const g = mk(6);
  const actor = g.actorId;
  g.ready(g.players()[0].id);
  const r = g.removePlayer(actor, 'leave');
  assert.ok(r.ok);
  assert.strictEqual(g.round, 1, 'same round number restarted');
  assert.strictEqual(g.missionNumber, 1);
  assert.strictEqual(g.phase, 'card');
  assert.notStrictEqual(g.actorId, actor);
  assert.deepStrictEqual(g.publicState().readyIds, [], 'ready reset');
});

test('non-actor leaving can complete ready/vote; dropping below 4 ends the match', () => {
  const g = mk(5);
  const actor = g.actorId;
  const others = g.players().filter(p => p.id !== actor);
  for (const p of g.players()) if (p.id !== others[3].id) g.ready(p.id);
  assert.strictEqual(g.phase, 'card');
  g.removePlayer(others[3].id, 'leave');
  assert.strictEqual(g.phase, 'countdown', 'remaining players were all ready');

  const g2 = mk(4);
  g2.person('p0').score = 200;
  const nonActor = g2.players().find(p => p.id !== g2.actorId && p.id !== 'p0');
  g2.removePlayer(nonActor.id, 'leave');
  assert.strictEqual(g2.phase, 'matchOver', 'below 4 players ends the match');
  assert.strictEqual(g2.matchWinnerId, 'p0');
});

test('category selection limits the deck to that answer type', () => {
  const g = new PretendGame(people(5), { totalRounds: 1, category: 'fingers', rng: () => 0.5 });
  assert.ok(BANK.fingers.missions.includes(g.mission.text));
  assert.strictEqual(g.categoryLabel, '☝️ أصابع');
  assert.strictEqual(g.deck.length, 30);
  const r = new PretendGame(people(5), { totalRounds: 1, category: 'random', rng: () => 0.5 });
  assert.strictEqual(r.deck.length, 150);
  const bad = new PretendGame(people(5), { totalRounds: 1, category: 'nope', rng: () => 0.5 });
  assert.strictEqual(bad.category, 'random');
});
