'use strict';
/**
 * «غمزة» — Wink Murder (كركبة, from Maro's TikTok, 21 Dec 2026).
 * Everyone on their own phone (LAN room, site rules).
 *
 * 5–15 players (+ spectators, optional referee ⚖️). Secret roles on each
 * phone: one or more killers (القاتل الغمّاز, host-chosen count), the rest
 * innocents, optionally one detective (المحقق) who may secretly check ONE
 * player per round. The killer winks at a victim IN REAL LIFE; the victim
 * waits a few seconds, dies theatrically, and announces their own death in
 * the app from their phone (or the host/referee announces it).
 *
 * Accusations from phones, resolved immediately:
 *   - accuse a killer  -> the killer is out (exposed).
 *   - accuse an innocent -> the ACCUSER is out.
 * Killers win when alive innocents <= alive killers (or the optional round
 * timer runs out — they survived). Innocents win when every killer is out.
 *
 * Points per round: innocents win -> alive innocents/detective +100 each,
 * the accuser who caught a killer +50 extra per catch. Killers win ->
 * alive killers +100, dead killers +50. Rounds + ranking; roles reshuffle
 * every round (same killer twice in a row avoided when possible).
 *
 * Secrecy (server-enforced): roles never appear in publicState() (host
 * display shows alive/dead, accusations and timer only) nor in other
 * players' state until the round reveal. Killers know each other.
 */

class WinkGame {
  constructor(people, options = {}) {
    this.rng = options.rng || Math.random;
    this.now = options.now || (() => Date.now());
    this.totalRounds = Math.max(1, Math.min(Math.floor(+options.totalRounds) || 3, 100));
    this.killerCount = Math.max(1, Math.min(Math.floor(+options.killerCount) || 1, 5));
    this.detective = !!options.detective;
    this.roundSeconds = Math.max(0, Math.min(Math.floor(+options.roundSeconds) || 0, 1800));

    this.people = people.map(p => ({
      id: p.id, name: p.name,
      role: p.role === 'spectator' ? 'spectator' : p.role === 'referee' ? 'referee' : 'player',
      removed: false, score: 0, wins: 0, catches: 0, kills: 0,
      gameRole: null, alive: true,
    }));
    const n = this.players().length;
    if (n < 5 || n > 15) throw new Error('اللعبة محتاجة من 5 لـ15 لاعب');
    if (this.people.filter(p => p.role === 'referee').length > 1)
      throw new Error('حكم واحد بالكتير ⚖️');
    if (this.killerCount * 2 >= n) this.killerCount = Math.max(1, Math.floor((n - 1) / 2));

    this.round = 0;
    this.phase = 'playing'; // playing | reveal | matchOver
    this.matchWinnerId = null;
    this.drawn = false;
    this.log = [];
    this.history = [];
    this.lastKillers = [];
    this._startRound();
  }

  person(id) { return this.people.find(p => p.id === id) || null; }
  players() { return this.people.filter(p => p.role === 'player' && !p.removed); }
  alivePlayers() { return this.players().filter(p => p.alive); }
  killers() { return this.players().filter(p => p.gameRole === 'killer'); }
  aliveKillers() { return this.killers().filter(p => p.alive); }
  aliveInnocents() { return this.alivePlayers().filter(p => p.gameRole !== 'killer'); }
  _err(error) { return { ok: false, error }; }
  _ok(events) { this.lastEvents = events; return { ok: true, events }; }
  _armTimer(seconds) {
    this.timerPausedMs = null;
    this.timerEndsAt = seconds > 0 ? this.now() + seconds * 1000 : null;
  }
  _clearTimer() { this.timerEndsAt = null; this.timerPausedMs = null; }

  _startRound() {
    const ps = this.players();
    this.round++;
    // Assign roles: killers first (avoid last round's killers when possible).
    const shuffled = ps.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const fresh = shuffled.filter(p => !this.lastKillers.includes(p.id));
    const pool = fresh.length >= this.killerCount ? fresh : shuffled;
    const killerIds = pool.slice(0, this.killerCount).map(p => p.id);
    this.lastKillers = killerIds;
    let detectiveId = null;
    if (this.detective) {
      const cand = shuffled.find(p => !killerIds.includes(p.id));
      if (cand) detectiveId = cand.id;
    }
    for (const p of this.people) {
      p.alive = p.role === 'player' && !p.removed;
      p.gameRole = p.role !== 'player' ? null
        : killerIds.includes(p.id) ? 'killer'
        : p.id === detectiveId ? 'detective' : 'innocent';
    }
    this.accusations = []; // {accuserId, targetId, correct}
    this.deaths = [];      // {playerId, cause: 'wink'|'accuse'|'host'}
    this.checkUsed = false;
    this.checkResult = null; // {targetId, isKiller} — detective only
    this.lastResult = null;
    this.phase = 'playing';
    this._armTimer(this.roundSeconds);
    this.log.push(`😉 جولة ${this.round} من ${this.totalRounds} — ${this.killerCount === 1 ? 'في قاتل غمّاز واحد بينكم' : `في ${this.killerCount} قتلة غمّازين بينكم`}${this.detective ? ' ومحقق واحد 🕵️' : ''}… راقبوا العيون!`);
    return [{ type: 'winkRoundStart', round: this.round }];
  }

  _checkWin(events) {
    if (this.phase !== 'playing') return events;
    if (this.aliveKillers().length === 0) return this._endRound('innocents', events);
    if (this.aliveInnocents().length <= this.aliveKillers().length)
      return this._endRound('killers', events);
    return events;
  }

  _endRound(winner, events = []) {
    this._clearTimer();
    this.phase = 'reveal';
    const nameOf = id => (this.person(id) || {}).name || '';
    if (winner === 'innocents') {
      for (const p of this.aliveInnocents()) { p.score += 100; p.wins++; }
    } else {
      for (const k of this.killers()) { k.score += k.alive ? 100 : 50; if (k.alive) k.wins++; }
    }
    this.lastResult = {
      round: this.round, winner,
      killerIds: this.killers().map(p => p.id),
      detectiveId: (this.players().find(p => p.gameRole === 'detective') || {}).id || null,
    };
    this.history.push({
      ...this.lastResult,
      accusations: this.accusations.map(a => ({ ...a })),
      deaths: this.deaths.map(d => ({ ...d })),
    });
    this.log.push(winner === 'innocents'
      ? `🎉 الأبرياء كسبوا! القاتل كان ${this.killers().map(p => p.name).join(' و')} — الأحياء من الأبرياء +100`
      : `😈 القاتل كسب! كان ${this.killers().map(p => p.name).join(' و')} — غمز وخلّص عليكم`);
    events.push({ type: 'winkReveal', ...this.lastResult });
    return events;
  }

  /** Victim announces their own theatrical death. */
  die(playerId) {
    if (this.phase !== 'playing') return this._err('الجولة مش شغالة');
    const p = this.person(playerId);
    if (!p || p.role !== 'player' || p.removed || !p.alive) return this._err('إنت مش حي في الجولة دي');
    p.alive = false;
    this.deaths.push({ playerId, cause: 'wink' });
    for (const k of this.aliveKillers()) k.kills++;
    this.log.push(`💀 ${p.name} مات! الغمزة وصلته… مين كان بيبص له؟`);
    return this._ok(this._checkWin([{ type: 'winkDeath', playerId, cause: 'wink' }]));
  }

  /** Host/referee announces a death (victim forgot / الحكم يعلن). */
  hostDie(isHost, targetId, actorId) {
    const actor = actorId ? this.person(actorId) : null;
    if (!isHost && !(actor && actor.role === 'referee' && !actor.removed))
      return this._err('الهوست أو الحكم بس يعلن موت حد');
    if (this.phase !== 'playing') return this._err('الجولة مش شغالة');
    const t = this.person(targetId);
    if (!t || t.role !== 'player' || t.removed || !t.alive) return this._err('اختار لاعب حي');
    t.alive = false;
    this.deaths.push({ playerId: targetId, cause: 'host' });
    this.log.push(`💀 ${t.name} مات (إعلان الهوست/الحكم)`);
    return this._ok(this._checkWin([{ type: 'winkDeath', playerId: targetId, cause: 'host' }]));
  }

  /** Accuse someone of being the winking killer. Resolved immediately. */
  accuse(playerId, targetId) {
    if (this.phase !== 'playing') return this._err('الجولة مش شغالة');
    const p = this.person(playerId);
    if (!p || p.role !== 'player' || p.removed || !p.alive) return this._err('الأحياء بس بيتهموا');
    const t = this.person(targetId);
    if (!t || t.role !== 'player' || t.removed || !t.alive) return this._err('اتهم لاعب حي');
    if (targetId === playerId) return this._err('مينفعش تتهم نفسك');
    const correct = t.gameRole === 'killer';
    this.accusations.push({ accuserId: playerId, targetId, correct });
    const events = [{ type: 'winkAccuse', accuserId: playerId, targetId, correct }];
    if (correct) {
      t.alive = false;
      this.deaths.push({ playerId: targetId, cause: 'accuse' });
      p.catches++;
      p.score += 50;
      this.log.push(`🚨 ${p.name} اتهم ${t.name}… وطلع هو القاتل الغمّاز! برا (+50 للي كشفه)`);
    } else {
      p.alive = false;
      this.deaths.push({ playerId, cause: 'accuse' });
      this.log.push(`❌ ${p.name} اتهم ${t.name} غلط… فطلع هو برا!`);
    }
    return this._ok(this._checkWin(events));
  }

  /** Detective secretly checks one player (once per round). Via 'pick'. */
  pick(playerId, targetId) {
    if (this.phase !== 'playing') return this._err('الجولة مش شغالة');
    const p = this.person(playerId);
    if (!p || p.gameRole !== 'detective' || !p.alive) return this._err('المحقق بس يقدر يفحص');
    if (this.checkUsed) return this._err('استخدمت الفحص خلاص في الجولة دي 🔒');
    const t = this.person(targetId);
    if (!t || t.role !== 'player' || t.removed || targetId === playerId) return this._err('اختار لاعب تاني');
    this.checkUsed = true;
    this.checkResult = { targetId, isKiller: t.gameRole === 'killer' };
    return this._ok([{ type: 'winkCheck', privateTo: playerId, targetId, isKiller: this.checkResult.isKiller }]);
  }

  nextRound(playerId, isHost) {
    if (this.phase !== 'reveal') return this._err('لسه الجولة مخلصتش');
    if (!isHost) return this._err('الهوست بس يبدأ الجولة اللي بعدها');
    if (this.round >= this.totalRounds || this.players().length < 5) {
      this.phase = 'matchOver';
      const ps = this.players();
      const best = ps.length ? Math.max(...ps.map(p => p.score)) : 0;
      const top = ps.filter(p => p.score === best);
      this.matchWinnerId = top.length === 1 ? top[0].id : null;
      this.drawn = top.length !== 1;
      this.log.push(this.matchWinnerId
        ? `🏁 خلصت الجولات — 👑 ${this.person(this.matchWinnerId).name} كسب بـ${best} نقطة!`
        : `🏁 خلصت الجولات — 🤝 تعادل على القمة بـ${best} نقطة`);
      return this._ok([{ type: 'winkMatchOver', winnerId: this.matchWinnerId, drawn: this.drawn }]);
    }
    return this._ok(this._startRound());
  }

  expireTimer() {
    if (!this.timerEndsAt || this.now() < this.timerEndsAt) return { ok: false, error: 'no timer' };
    if (this.phase !== 'playing') return { ok: false, error: 'no timer' };
    this.log.push('⏰ الوقت خلص والقاتل لسه حر — القاتل نجا!');
    return this._ok(this._endRound('killers', []));
  }
  pauseTimer(isHost) {
    if (!isHost) return this._err('الهوست بس');
    if (!this.timerEndsAt || this.timerPausedMs != null) return this._err('مفيش تايمر شغال يتوقف');
    this.timerPausedMs = Math.max(0, this.timerEndsAt - this.now());
    this.timerEndsAt = null;
    this.log.push('⏸️ التايمر وقف');
    return this._ok([{ type: 'winkTimerPaused', remainingMs: this.timerPausedMs }]);
  }
  resumeTimer(isHost) {
    if (!isHost) return this._err('الهوست بس');
    if (this.timerPausedMs == null) return this._err('التايمر مش واقف');
    this.timerEndsAt = this.now() + this.timerPausedMs;
    const ms = this.timerPausedMs;
    this.timerPausedMs = null;
    this.log.push('▶️ التايمر كمّل');
    return this._ok([{ type: 'winkTimerResumed', endsAt: this.timerEndsAt, ms }]);
  }
  hostAdvance(isHost) {
    if (!isHost) return this._err('الهوست بس');
    if (this.phase === 'reveal') return this.nextRound(null, true);
    if (this.phase === 'playing') {
      this.log.push('⏭️ الهوست أنهى الجولة — القاتل نجا');
      return this._ok(this._endRound('killers', []));
    }
    return this._err('مفيش حاجة تتقدم دلوقتي');
  }

  removePlayer(playerId, reason = 'left') {
    const p = this.person(playerId);
    if (!p || p.removed) return this._err('not found');
    const wasAlivePlayer = p.role === 'player' && p.alive && this.phase === 'playing';
    p.removed = true;
    p.alive = false;
    const events = [{ type: 'winkPlayerLeft', playerId, name: p.name, reason }];
    this.log.push(`🚪 ${p.name} خرج من اللعبة`);
    if (this.phase === 'matchOver') return this._ok(events);
    if (this.players().length < 3) {
      this.phase = 'matchOver';
      const ps = this.players();
      const best = ps.length ? Math.max(...ps.map(x => x.score)) : 0;
      const top = ps.filter(x => x.score === best);
      this.matchWinnerId = top.length === 1 ? top[0].id : null;
      this.drawn = top.length !== 1;
      if (this.matchWinnerId) this.log.push(`👑 ${this.person(this.matchWinnerId).name} كسب بالنقط (${best})`);
      events.push({ type: 'winkMatchOver', winnerId: this.matchWinnerId, drawn: this.drawn });
      return this._ok(events);
    }
    if (wasAlivePlayer) return this._ok(this._checkWin(events));
    return this._ok(events);
  }

  _report() {
    const nameOf = id => (this.person(id) || {}).name || '';
    const revealed = this.phase === 'reveal' || this.phase === 'matchOver';
    return {
      game: 'wink', phase: this.phase, round: this.round, totalRounds: this.totalRounds,
      killerCount: this.killerCount, detective: this.detective,
      players: this.players().map(p => ({
        id: p.id, name: p.name, alive: p.alive, score: p.score,
        wins: p.wins, catches: p.catches,
        gameRole: revealed ? p.gameRole : null,
      })).sort((a, b) => b.score - a.score),
      aliveCount: this.alivePlayers().length,
      accusations: this.accusations.map(a => ({
        accuserId: a.accuserId, targetId: a.targetId, correct: a.correct,
        accuserName: nameOf(a.accuserId), targetName: nameOf(a.targetId),
      })),
      deaths: this.deaths.map(d => ({ playerId: d.playerId, name: nameOf(d.playerId), cause: d.cause })),
      lastResult: revealed ? this.lastResult : null,
      history: this.history.slice(-10).map(h => ({
        round: h.round, winner: h.winner,
        killerNames: h.killerIds.map(nameOf),
        detectiveName: h.detectiveId ? nameOf(h.detectiveId) : null,
      })),
      spectators: this.people.filter(p => p.role === 'spectator' && !p.removed).map(p => p.name),
      referee: (this.people.find(p => p.role === 'referee' && !p.removed) || {}).name || null,
      timerEndsAt: this.timerEndsAt, timerPausedMs: this.timerPausedMs, serverNow: this.now(),
      matchWinnerId: this.matchWinnerId, drawn: this.drawn,
      log: this.log.slice(-30),
    };
  }
  publicState() { return this._report(); }
  stateFor(playerId) {
    const p = this.person(playerId);
    const st = this._report();
    st.you = p ? { id: p.id, name: p.name, role: p.role } : null;
    st.yourRole = p && p.role === 'player' ? p.gameRole : null;
    st.youAlive = !!(p && p.alive);
    st.fellowKillers = p && p.gameRole === 'killer'
      ? this.killers().filter(k => k.id !== playerId).map(k => k.name) : [];
    st.canCheck = !!(p && p.gameRole === 'detective' && p.alive && !this.checkUsed && this.phase === 'playing');
    st.checkResult = p && p.gameRole === 'detective' ? this.checkResult : null;
    return st;
  }
}

module.exports = { WinkGame };
