'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { PunishmentSystem, PRESET_PUNISHMENTS, TABLE_GAMES,
  normalizePunishmentOptions, roundLoserCandidates, finalLoserCandidates } = require('../engine/punishment.js');

const rng = seed => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const players = [
  { id: 'a', name: 'أحمد', role: 'player' },
  { id: 'b', name: 'بيبو', role: 'player' },
  { id: 'bot', name: '🤖 Bot 1', role: 'player', isBot: true },
  { id: 'spec', name: 'مشاهد', role: 'spectator' },
];
const mk = (timing = 'end') => new PunishmentSystem(
  { punishmentEnabled: true, punishmentTiming: timing, rng: rng(7) }, players);

test('options normalize: toggle + timing, defaults safe', () => {
  assert.deepEqual(normalizePunishmentOptions({}, {}), { punishmentEnabled: false, punishmentTiming: 'end' });
  assert.deepEqual(normalizePunishmentOptions({ punishmentEnabled: true, punishmentTiming: 'round' }, {}),
    { punishmentEnabled: true, punishmentTiming: 'round' });
  assert.equal(normalizePunishmentOptions({}, { punishmentTiming: 'bogus' }).punishmentTiming, 'end');
  assert.deepEqual(TABLE_GAMES, ['uno', 'domino', 'basra', 'shayeb', 'ashak']);
});

test('pre-game submission: bots auto-submit presets, humans secret, spectator cannot', () => {
  const ps = mk();
  assert.equal(ps.beginSubmit('pre', players), false, 'humans still owe a punishment');
  assert.equal(ps.pool.length, 1, 'bot preset added');
  assert.ok(PRESET_PUNISHMENTS.includes(ps.pool[0]));
  assert.equal(ps.submit('spec', 'عقاب').ok, false, 'spectator cannot submit');
  assert.equal(ps.submit('a', '   ').ok, false, 'empty rejected');
  assert.ok(ps.submit('a', 'عقاب سري من أحمد').ok);
  assert.equal(ps.submit('a', 'تاني').ok, false, 'one per phase');
  assert.equal(ps.isComplete(players), false);
  const r = ps.submit('b', 'عقاب سري من بيبو', players);
  assert.ok(r.ok && r.complete);
  assert.equal(ps.pool.length, 3);
});

test('secrecy: public state shows who submitted + count, never contents or authors', () => {
  const ps = mk('round');
  ps.beginSubmit('pre', players);
  ps.submit('a', 'نص سري جداً لا يظهر', players);
  const pub = ps.publicState(players);
  assert.equal(pub.submittedCount, 2, 'bot + أحمد');
  assert.equal(pub.totalSubmitters, 3, 'spectator excluded');
  assert.deepEqual(pub.awaitingIds, ['b']);
  assert.equal(pub.poolCount, 2);
  const json = JSON.stringify(pub);
  assert.ok(!json.includes('نص سري'), 'pool contents never leak');
  assert.ok(!json.includes('author'), 'no author field anywhere');
  // the pool itself stores texts only
  assert.ok(ps.pool.every(t => typeof t === 'string'));
});

test('pool accumulates between rounds; drawn punishment leaves the pool', () => {
  const ps = mk('round');
  ps.beginSubmit('pre', players);
  ps.submit('a', 'عقاب 1', players); ps.submit('b', 'عقاب 2', players);
  ps.stage = 'playing';
  ps.beginSubmit('between', players); // bot adds another preset
  ps.submit('a', 'عقاب 3', players); ps.submit('b', 'عقاب 4', players);
  assert.equal(ps.pool.length, 6, '3 pre + 3 between, accumulated');
  const reveal = ps.drawFor(['b'], 'round', players);
  assert.equal(reveal.loserId, 'b');
  assert.equal(reveal.loserName, 'بيبو');
  assert.ok(reveal.text);
  assert.equal(reveal.poolLeft, 5);
  assert.equal(ps.pool.length, 5, 'drawn punishment removed from pool');
  assert.equal(ps.stage, 'reveal');
});

test('tie for lowest: one picked at random and the tie is announced', () => {
  const ps = mk();
  ps.beginSubmit('pre', players);
  ps.submit('a', 'عقاب', players); ps.submit('b', 'عقاب تاني', players);
  const reveal = ps.drawFor(['a', 'b'], 'final', players);
  assert.equal(reveal.tie, true);
  assert.ok(['a', 'b'].includes(reveal.loserId));
  assert.deepEqual(reveal.candidateNames.sort(), ['أحمد', 'بيبو'].sort());
  assert.equal(ps.stage, 'final');
  assert.equal(ps.finalReveal, reveal);
});

test('empty pool: execution skipped with a clear empty reveal', () => {
  const humansOnly = players.filter(p => !p.isBot && p.role === 'player');
  const ps = new PunishmentSystem({ punishmentEnabled: true, rng: rng(3) }, humansOnly);
  ps.beginSubmit('pre', humansOnly); // nobody submits; host forces
  assert.equal(ps.pool.length, 0);
  const reveal = ps.drawFor(['a'], 'round', humansOnly);
  assert.equal(reveal.empty, true);
  assert.equal(reveal.text, null);
  assert.equal(reveal.loserName, 'أحمد');
});

test('round loser candidates per game', () => {
  const people = [
    { id: 'a', name: 'A', role: 'player', totalScore: 10, team: 0, hand: [1, 2] },
    { id: 'b', name: 'B', role: 'player', totalScore: 30, team: 1, hand: [1] },
    { id: 'c', name: 'C', role: 'player', totalScore: 10, team: 0, hand: [1, 2, 3] },
  ];
  // shayeb: explicit loser
  assert.deepEqual(roundLoserCandidates('shayeb', { people, loserId: 'b' }), ['b']);
  // uno: most points left, winner excluded
  assert.deepEqual(roundLoserCandidates('uno', {
    people, winnerId: 'b', lastRoundScores: { breakdown: { a: 40, b: 0, c: 40 } } }).sort(), ['a', 'c']);
  // domino: most pips left
  assert.deepEqual(roundLoserCandidates('domino', {
    people, winnerId: 'a', lastRound: { breakdown: { a: 0, b: 12, c: 5 } } }), ['b']);
  // ashak: most items left
  assert.deepEqual(roundLoserCandidates('ashak', {
    people, winnerId: 'b', lastRound: { left: { a: 2, b: 0, c: 7 } } }), ['c']);
  // basra: lowest team round total, all members candidates
  assert.deepEqual(roundLoserCandidates('basra', {
    people, lastRound: { breakdown: { 0: { total: 5 }, 1: { total: 40 } } } }).sort(), ['a', 'c']);
});

test('final loser candidates: lowest total, ties all returned (basra by team)', () => {
  const people = [
    { id: 'a', name: 'A', role: 'player', totalScore: 10, team: 0 },
    { id: 'b', name: 'B', role: 'player', totalScore: 30, team: 1 },
    { id: 'c', name: 'C', role: 'player', totalScore: 10, team: 0 },
  ];
  assert.deepEqual(finalLoserCandidates('uno', { people }).sort(), ['a', 'c']);
  assert.deepEqual(finalLoserCandidates('shayeb', { people }).sort(), ['a', 'c']);
  const basra = { people, teamScore: t => (t === 0 ? 50 : 90) };
  assert.deepEqual(finalLoserCandidates('basra', basra).sort(), ['a', 'c']);
});

test('both timings share the same pool mechanics; timing only gates intermediate draws', () => {
  for (const timing of ['round', 'end']) {
    const ps = mk(timing);
    assert.equal(ps.timing, timing);
    ps.beginSubmit('pre', players);
    ps.submit('a', 'x', players); ps.submit('b', 'y', players);
    assert.equal(ps.publicState(players).timing, timing);
    // final draw works under either timing and replaces last-round draw
    const fin = ps.drawFor(['a'], 'final', players);
    assert.equal(fin.scope, 'final');
    assert.equal(ps.reveal, null, 'no separate last-round reveal');
  }
});

// ---- bots add punishments but are never executed on ----

test('bot tied with humans: pick and tie are humans-only, bot announced (round + final)', () => {
  for (const scope of ['round', 'final']) {
    const ps = mk(scope === 'round' ? 'round' : 'end');
    ps.pool.push('عقاب 1', 'عقاب 2', 'عقاب 3');
    const reveal = ps.drawFor(['bot', 'a', 'b'], scope, players);
    assert.ok(['a', 'b'].includes(reveal.loserId), 'loser is a human, never the bot');
    assert.equal(reveal.skipped, false);
    assert.equal(reveal.reason, null);
    assert.equal(reveal.tie, true, 'two humans tied');
    assert.deepEqual(reveal.candidateNames, ['أحمد', 'بيبو'], 'human candidates only');
    assert.deepEqual(reveal.botCandidateNames, ['🤖 Bot 1'], 'tied bot announced');
    assert.ok(reveal.text && reveal.empty === false);
    assert.equal(reveal.poolLeft, 2, 'drawn punishment left the pool');
    assert.equal(ps.stage, scope === 'final' ? 'final' : 'reveal');
    assert.equal(scope === 'final' ? ps.finalReveal : ps.reveal, reveal);
  }
  // one human + one bot tied: no tie (tie counts humans only)
  const ps = mk('round');
  ps.pool.push('عقاب');
  const reveal = ps.drawFor(['bot', 'a'], 'round', players);
  assert.equal(reveal.loserId, 'a');
  assert.equal(reveal.tie, false);
  assert.deepEqual(reveal.candidateNames, ['أحمد']);
  assert.deepEqual(reveal.botCandidateNames, ['🤖 Bot 1']);
});

test('bot sole loser: execution skipped, pool untouched (round + final)', () => {
  for (const scope of ['round', 'final']) {
    const ps = mk(scope === 'round' ? 'round' : 'end');
    ps.pool.push('عقاب 1', 'عقاب 2');
    const before = [...ps.pool];
    const reveal = ps.drawFor(['bot'], scope, players);
    assert.equal(reveal.skipped, true);
    assert.equal(reveal.reason, 'bot-loser');
    assert.equal(reveal.loserId, null);
    assert.equal(reveal.loserName, '🤖 Bot 1');
    assert.equal(reveal.text, null);
    assert.equal(reveal.empty, false, 'skipped is not an empty pool');
    assert.equal(reveal.tie, false);
    assert.deepEqual(reveal.candidateNames, []);
    assert.deepEqual(reveal.botCandidateNames, ['🤖 Bot 1']);
    assert.equal(reveal.poolLeft, 2);
    assert.deepEqual(ps.pool, before, 'nothing drawn from the pool');
    assert.equal(ps.stage, scope === 'final' ? 'final' : 'reveal',
      'stage still advances so the UI shows the skip and continues');
    assert.equal(scope === 'final' ? ps.finalReveal : ps.reveal, reveal);
  }
});

test('all candidates are bots: skipped as bot-loser even with humans in the game', () => {
  const twoBots = [...players,
    { id: 'bot2', name: '🤖 Bot 2', role: 'player', isBot: true }];
  const ps = new PunishmentSystem(
    { punishmentEnabled: true, punishmentTiming: 'end', rng: rng(7) }, twoBots);
  ps.pool.push('عقاب 1', 'عقاب 2', 'عقاب 3');
  const before = [...ps.pool];
  const reveal = ps.drawFor(['bot', 'bot2'], 'final', twoBots);
  assert.equal(reveal.skipped, true);
  assert.equal(reveal.reason, 'bot-loser');
  assert.equal(reveal.loserId, null);
  assert.equal(reveal.loserName, '🤖 Bot 1، 🤖 Bot 2');
  assert.equal(reveal.text, null);
  assert.equal(reveal.empty, false);
  assert.deepEqual(reveal.candidateNames, []);
  assert.deepEqual(reveal.botCandidateNames, ['🤖 Bot 1', '🤖 Bot 2']);
  assert.equal(reveal.poolLeft, 3);
  assert.deepEqual(ps.pool, before, 'pool unchanged');
  assert.equal(ps.stage, 'final');
});

test('no humans at all: skipped as no-human, loserName null, pool untouched (round + final)', () => {
  const botsOnly = [
    { id: 'bot', name: '🤖 Bot 1', role: 'player', isBot: true },
    { id: 'bot2', name: '🤖 Bot 2', role: 'player', isBot: true },
  ];
  for (const scope of ['round', 'final']) {
    const ps = new PunishmentSystem(
      { punishmentEnabled: true, rng: rng(5) }, botsOnly);
    ps.beginSubmit('pre', botsOnly); // bots still add their presets
    assert.equal(ps.pool.length, 2);
    const before = [...ps.pool];
    const reveal = ps.drawFor([], scope, botsOnly);
    assert.equal(reveal.skipped, true);
    assert.equal(reveal.reason, 'no-human');
    assert.equal(reveal.loserId, null);
    assert.equal(reveal.loserName, null);
    assert.equal(reveal.text, null);
    assert.equal(reveal.empty, false);
    assert.deepEqual(reveal.candidateNames, []);
    assert.deepEqual(reveal.botCandidateNames, [], 'no bot was a named candidate');
    assert.equal(reveal.poolLeft, 2);
    assert.deepEqual(ps.pool, before, 'pool unchanged');
    assert.equal(ps.stage, scope === 'final' ? 'final' : 'reveal');
  }
});

test('empty/invalid candidates fall back to humans only, never bots', () => {
  for (const candidates of [[], ['spec'], null]) {
    const ps = mk('round');
    ps.pool.push('عقاب 1', 'عقاب 2');
    const reveal = ps.drawFor(candidates, 'round', players);
    assert.ok(['a', 'b'].includes(reveal.loserId), 'fallback pick is human');
    assert.equal(reveal.skipped, false);
    assert.equal(reveal.tie, true, 'both humans are fallback candidates');
    assert.deepEqual(reveal.candidateNames, ['أحمد', 'بيبو']);
    assert.deepEqual(reveal.botCandidateNames, [], 'bots are not fallback candidates');
    assert.equal(reveal.poolLeft, 1);
  }
});

test('humans only: behaviour unchanged, botCandidateNames empty', () => {
  const ps = mk('round');
  ps.pool.push('عقاب 1', 'عقاب 2');
  const reveal = ps.drawFor(['b'], 'round', players);
  assert.equal(reveal.loserId, 'b');
  assert.equal(reveal.loserName, 'بيبو');
  assert.ok(reveal.text);
  assert.equal(reveal.empty, false);
  assert.equal(reveal.skipped, false);
  assert.equal(reveal.reason, null);
  assert.equal(reveal.tie, false);
  assert.deepEqual(reveal.candidateNames, ['بيبو']);
  assert.deepEqual(reveal.botCandidateNames, []);
  assert.equal(reveal.poolLeft, 1);
  assert.equal(ps.pool.length, 1, 'drawn punishment removed');
  // empty pool with a human loser stays an empty reveal, not a skip
  const dry = mk('round');
  const emptyReveal = dry.drawFor(['a'], 'round', players);
  assert.equal(emptyReveal.loserId, 'a');
  assert.equal(emptyReveal.text, null);
  assert.equal(emptyReveal.empty, true);
  assert.equal(emptyReveal.skipped, false);
  assert.equal(emptyReveal.reason, null);
  assert.equal(emptyReveal.poolLeft, 0);
});

test('Basra punishment candidates: FFA individual, teams by lowest team, bot never executed', () => {
  const { BasraGame } = require('../engine/basra.js');

  // FFA: group id is the player id, so round/final lowest is individual.
  const ffaPlayers = [
    { id: 'a', name: 'أحمد', role: 'player' },
    { id: 'b', name: 'بيبو', role: 'player' },
    { id: 'bot', name: '🤖 Bot 1', role: 'player', isBot: true },
  ];
  const ffa = new BasraGame(ffaPlayers, { mode: 'ffa', rng: rng(11) });
  ffa.lastRound = { breakdown: { a: { total: 10 }, b: { total: 5 }, bot: { total: 0 } } };
  assert.deepEqual(roundLoserCandidates('basra', ffa), ['bot'], 'FFA round: bot sole lowest');
  ffa.scores = { a: 20, b: 10, bot: 0 };
  assert.deepEqual(finalLoserCandidates('basra', ffa), ['bot'], 'FFA final: bot sole lowest');
  const ffaPs = new PunishmentSystem({ punishmentEnabled: true, rng: rng(3) }, ffaPlayers);
  ffaPs.pool.push('عقاب 1', 'عقاب 2');
  const skipped = ffaPs.drawFor(roundLoserCandidates('basra', ffa), 'round', ffaPlayers);
  assert.equal(skipped.skipped, true);
  assert.equal(skipped.reason, 'bot-loser');
  assert.equal(skipped.poolLeft, 2, 'pool untouched when bot is sole Basra loser');
  assert.equal(ffaPs.pool.length, 2);

  // FFA tie between a human and the bot: pick is the human only.
  ffa.lastRound = { breakdown: { a: { total: 10 }, b: { total: 0 }, bot: { total: 0 } } };
  assert.deepEqual(roundLoserCandidates('basra', ffa).sort(), ['b', 'bot']);
  const tieReveal = ffaPs.drawFor(roundLoserCandidates('basra', ffa), 'round', ffaPlayers);
  assert.equal(tieReveal.loserId, 'b');
  assert.deepEqual(tieReveal.candidateNames, ['بيبو']);
  assert.deepEqual(tieReveal.botCandidateNames, ['🤖 Bot 1']);
  assert.equal(tieReveal.poolLeft, 1, 'human execution draws from pool');

  // Teams: every member of the lowest team is a candidate; bot teammate excluded.
  const teamPlayers = [
    { id: 'a', name: 'أحمد', role: 'player', team: 'A' },
    { id: 'bot', name: '🤖 Bot 1', role: 'player', isBot: true, team: 'A' },
    { id: 'b', name: 'بيبو', role: 'player', team: 'B' },
    { id: 'c', name: 'كريم', role: 'player', team: 'B' },
  ];
  const teams = new BasraGame(teamPlayers, { mode: 'teams', rng: rng(13) });
  teams.lastRound = { breakdown: { 0: { total: 0 }, 1: { total: 20 } } };
  assert.deepEqual(roundLoserCandidates('basra', teams).sort(), ['a', 'bot'],
    'teams round: lowest team members are candidates');
  teams.scores = { 0: 0, 1: 50 };
  assert.deepEqual(finalLoserCandidates('basra', teams).sort(), ['a', 'bot'],
    'teams final: lowest team members are candidates');
  const teamPs = new PunishmentSystem({ punishmentEnabled: true, rng: rng(5) }, teamPlayers);
  teamPs.pool.push('عقاب 1');
  const teamReveal = teamPs.drawFor(finalLoserCandidates('basra', teams), 'final', teamPlayers);
  assert.equal(teamReveal.loserId, 'a', 'human teammate executed, bot teammate never');
  assert.deepEqual(teamReveal.botCandidateNames, ['🤖 Bot 1']);
});
