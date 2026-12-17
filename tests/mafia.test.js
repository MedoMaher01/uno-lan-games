'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { MafiaGame, roleCounts } = require('../engine/mafia.js');
const { mulberry32 } = require('../engine/uno.js');

const mk = n => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'لاعب' + i }));
const byRole = (g, role) => g.players.find(p => p.role === role);
const citizens = g => g.players.filter(p => p.role === 'citizen');

test('role distribution for 5-15 players', () => {
  for (let n = 5; n <= 15; n++) {
    const c = roleCounts(n);
    assert.equal(c.mafia + c.doctor + c.detective + c.citizens, n);
    const g = new MafiaGame(mk(n), { rng: mulberry32(n) });
    assert.equal(g.aliveMafia().length, c.mafia, `n=${n} mafia (incl godfather)`);
    assert.equal(g.players.filter(p => p.role === 'doctor').length, 1);
    assert.equal(g.players.filter(p => p.role === 'detective').length, 1);
    if (n >= 6) assert.equal(g.players.filter(p => p.role === 'godfather').length, 1, 'godfather leads 2+ mafia');
  }
});

test('night flow: doctor save cancels the kill; detective reads godfather as innocent, mafia as mafia', () => {
  const g = new MafiaGame(mk(7), { rng: mulberry32(7) });
  g.begin();
  const gf = byRole(g, 'godfather'), maf = byRole(g, 'mafia'), doc = byRole(g, 'doctor'), det = byRole(g, 'detective');
  const victim = citizens(g)[0];
  assert.equal(g.phase, 'nightMafia');
  assert.ok(g.nightAction(gf.id, victim.id).ok);
  assert.ok(g.nightAction(maf.id, victim.id).ok);
  assert.equal(g.phase, 'nightDoctor');
  assert.ok(g.nightAction(doc.id, victim.id).ok); // saves the victim
  assert.equal(g.phase, 'nightDetective');
  const r = g.nightAction(det.id, gf.id);
  assert.ok(r.ok);
  assert.equal(g.dawnReport.killedId, null, 'doctor save worked');
  assert.equal(det.id && g.detectiveLog[det.id][0].result, 'innocent', 'godfather appears innocent');
  // night 2: detective checks the plain mafia
  assert.equal(g.phase, 'discussion');
  g.startVoting();
  for (const p of g.alivePlayers()) g.vote(p.id, null); // everyone abstains -> tie/no elimination
  assert.equal(g.phase, 'nightMafia');
  const victim2 = citizens(g).find(c => c.id !== victim.id) || citizens(g)[0];
  g.nightAction(gf.id, victim2.id); g.nightAction(maf.id, victim2.id);
  assert.equal(g.nightAction(doc.id, victim2.id).ok, true, 'doctor may save a different player on night 2');
  g.nightAction(det.id, maf.id);
  assert.equal(g.detectiveLog[det.id][1].result, 'mafia');
});

test('doctor cannot protect the same player two nights running', () => {
  const g = new MafiaGame(mk(6), { rng: mulberry32(3) });
  g.begin();
  const doc = byRole(g, 'doctor'), det = byRole(g, 'detective');
  const target = citizens(g)[0];
  for (const m of g.aliveMafia()) g.nightAction(m.id, citizens(g)[1].id);
  assert.ok(g.nightAction(doc.id, target.id).ok);
  g.nightAction(det.id, g.aliveMafia()[0].id);
  g.startVoting();
  for (const p of g.alivePlayers()) g.vote(p.id, null);
  // night 2 (citizens(g)[1] died on night 1 — mafia target the living 'target' instead)
  for (const m of g.aliveMafia()) g.nightAction(m.id, target.id);
  assert.equal(g.nightAction(doc.id, target.id).ok, false, 'same save twice in a row is rejected');
  assert.ok(g.nightAction(doc.id, doc.id).ok, 'doctor may save himself instead');
});

test('voting eliminates the plurality target and reveals the role; town wins when mafia are gone', () => {
  const g = new MafiaGame(mk(5), { rng: mulberry32(11) }); // 1 mafia
  g.begin();
  const maf = g.aliveMafia()[0], doc = byRole(g, 'doctor'), det = byRole(g, 'detective');
  const victim = citizens(g)[0];
  g.nightAction(maf.id, victim.id);
  g.nightAction(doc.id, doc.id);
  g.nightAction(det.id, maf.id);
  assert.equal(g.dawnReport.killedId, victim.id);
  g.startVoting();
  for (const p of g.alivePlayers()) g.vote(p.id, p.id === maf.id ? doc.id : maf.id);
  assert.equal(g.winner, 'town');
  assert.equal(g.phase, 'gameOver');
});

test('mafia wins at parity after night kills', () => {
  const g = new MafiaGame(mk(5), { rng: mulberry32(5) }); // 1 mafia, 1 doc, 1 det, 2 citizens
  g.begin();
  const maf = g.aliveMafia()[0], doc = byRole(g, 'doctor'), det = byRole(g, 'detective');
  const [c1, c2] = citizens(g);
  g.nightAction(maf.id, c1.id); g.nightAction(doc.id, c2.id); g.nightAction(det.id, maf.id);
  assert.equal(g.dawnReport.killedId, c1.id); // 4 alive: 1 mafia vs 3 town
  g.startVoting();
  for (const p of g.alivePlayers()) g.vote(p.id, p.id === det.id ? null : det.id); // town mistakenly votes out the detective
  assert.equal(det.alive, false); // 3 alive: 1 mafia vs 2 town
  // night 2: doctor is dead? no—doctor alive; mafia kills c2, doctor saves himself
  g.nightAction(maf.id, c2.id); g.nightAction(doc.id, doc.id);
  // detective dead -> dawn resolves right after doctor step
  assert.equal(g.winner, 'mafia', '1 mafia vs 1 town = mafia wins');
});

test('simulation: a random full mafia game terminates with a winner', () => {
  const rng = mulberry32(1234);
  const g = new MafiaGame(mk(8), { rng });
  g.begin();
  let steps = 0;
  while (g.phase !== 'gameOver' && steps++ < 500) {
    if (g.phase.startsWith('night')) {
      const pending = g.pendingActors();
      if (!pending.length) break;
      const actor = pending[0];
      const targets = g.alivePlayers().filter(t => t.id !== actor.id && !(actor.role === 'doctor' && g.lastDoctorSave === t.id));
      const r = g.nightAction(actor.id, targets[Math.floor(rng() * targets.length)].id);
      assert.ok(r.ok, 'night action failed: ' + r.error);
    } else if (g.phase === 'discussion' || g.phase === 'dawn') {
      g.startVoting();
    } else if (g.phase === 'voting') {
      for (const p of g.alivePlayers()) {
        if (!(p.id in g.votes)) {
          const targets = g.alivePlayers().filter(t => t.id !== p.id);
          g.vote(p.id, targets[Math.floor(rng() * targets.length)].id);
        }
      }
    } else break;
  }
  assert.equal(g.phase, 'gameOver');
  assert.ok(['mafia', 'town'].includes(g.winner));
});

test('15 players (new max): role distribution sums to 15 and the game starts', () => {
  const c = roleCounts(15);
  assert.equal(c.mafia + c.doctor + c.detective + c.citizens, 15);
  const g = new MafiaGame(mk(15), { rng: mulberry32(15) });
  assert.equal(g.players.length, 15);
  assert.equal(g.aliveMafia().length, c.mafia, 'mafia team (incl godfather) dealt');
  const r = g.begin();
  assert.ok(r.ok);
  assert.equal(g.phase, 'nightMafia');
  const pub = g.publicState();
  assert.equal(pub.players.length, 15);
  assert.ok(pub.players.every(p => p.roleAr === null), 'no roles leak in public state while everyone is alive');
  assert.equal(pub.pendingActors, undefined, 'public state never exposes who holds a night role');
});

test('16 players rejected (over the new max)', () => {
  assert.throws(() => new MafiaGame(mk(16)), /5-15/);
});

test('removePlayer: kicked player counts as dead and the night advances past them', () => {
  const { MafiaGame } = require('../engine/mafia.js');
  const players = Array.from({ length: 6 }, (_, i) => ({ id: 'm' + i, name: 'M' + i }));
  const g = new MafiaGame(players, {});
  g.begin();
  assert.equal(g.phase, 'nightMafia');
  // remove every mafia member -> town wins immediately
  const mafia = g.aliveMafia().map(p => p.id);
  let r;
  for (const id of mafia) r = g.removePlayer(id, 'kick');
  assert.ok(r.ok);
  assert.equal(g.phase, 'gameOver');
  assert.equal(g.winner, 'town');
  assert.equal(g.removePlayer(mafia[0]).ok, false, 'double removal rejected');
});

test('removePlayer: removing the doctor at night skips to the detective step', () => {
  const { MafiaGame } = require('../engine/mafia.js');
  const players = Array.from({ length: 7 }, (_, i) => ({ id: 'm' + i, name: 'M' + i }));
  const g = new MafiaGame(players, {});
  g.begin();
  // mafia vote for a townie who is not the doctor/detective
  const doc = g.players.find(p => p.role === 'doctor');
  const det = g.players.find(p => p.role === 'detective');
  const victim = g.players.find(p => p.alive && p.id !== doc.id && p.id !== det.id
    && !g.aliveMafia().some(m => m.id === p.id));
  for (const m of g.aliveMafia()) g.nightAction(m.id, victim.id);
  assert.equal(g.phase, 'nightDoctor');
  const r = g.removePlayer(doc.id, 'disconnect');
  assert.ok(r.ok);
  assert.equal(doc.alive, false);
  assert.equal(g.phase, 'nightDetective', 'night moved on without the doctor');
});
