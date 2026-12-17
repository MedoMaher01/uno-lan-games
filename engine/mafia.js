'use strict';
/**
 * Mafia — Mohamed Adnan style (Arabic YouTube Mafia sessions).
 * Classic role set used in his videos: مافيا (Mafia), زعيم المافيا (Godfather —
 * appears innocent to the Detective, the twist used in the Arabic game),
 * الدكتور (Doctor), المحقق (Detective), مواطن (Citizen).
 * The app itself is the narrator (الراوي): night actions are submitted privately
 * on each phone, dawn results are announced to everyone, then discussion + vote.
 * Citizens win when all Mafia are gone; Mafia win when they equal/outnumber the town.
 */

const ROLE_INFO = {
  mafia:    { ar: 'مافيا',        team: 'mafia',   desc: 'كل ليلة تختار مع فريقك ضحية لقتلها. بالنهار تظاهر أنك مواطن بريء!' },
  godfather:{ ar: 'زعيم المافيا', team: 'mafia',   desc: 'قائد المافيا. تقتل مع فريقك كل ليلة، وإذا حقق معك المحقق تظهر له «بريء».' },
  doctor:   { ar: 'الدكتور',      team: 'town',    desc: 'كل ليلة اختر لاعباً لحمايته من قتل المافيا (يمكنك حماية نفسك). لا يمكنك حماية نفس الشخص ليلتين متتاليتين.' },
  detective:{ ar: 'المحقق',       team: 'town',    desc: 'كل ليلة حقق مع لاعب لتعرف: مافيا أم بريء؟ لكن احذر — زعيم المافيا يظهر بريئاً!' },
  citizen:  { ar: 'مواطن',        team: 'town',    desc: 'ليس لديك قدرة ليلية. سلاحك هو النقاش والتصويت: اكتشف المافيا واطردهم قبل أن يقضوا على المدينة.' },
};

function roleCounts(n) {
  // mafia count by player count (5-15)
  const mafiaByN = { 5: 1, 6: 2, 7: 2, 8: 2, 9: 3, 10: 3, 11: 3, 12: 3, 13: 4, 14: 4, 15: 4 };
  const mafia = mafiaByN[n];
  if (!mafia) throw new Error('Mafia needs 5-15 players');
  return { mafia, doctor: 1, detective: 1, citizens: n - mafia - 2 };
}

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

class MafiaGame {
  /**
   * @param {Array<{id:string,name:string}>} players 5-15 (no bots — social game)
   * @param {object} [options] { rng, discussionSeconds }
   */
  constructor(players, options = {}) {
    if (players.length < 5 || players.length > 15) throw new Error('Mafia needs 5-15 players');
    this.rng = options.rng || Math.random;
    this.discussionSeconds = options.discussionSeconds ?? 60;
    const counts = roleCounts(players.length);
    const roles = [];
    // Godfather leads the mafia team whenever there are 2+ mafia (Arabic version twist)
    if (counts.mafia >= 2) roles.push('godfather');
    for (let i = 0; i < counts.mafia - (counts.mafia >= 2 ? 1 : 0); i++) roles.push('mafia');
    roles.push('doctor', 'detective');
    for (let i = 0; i < counts.citizens; i++) roles.push('citizen');
    shuffle(roles, this.rng);
    this.players = players.map((p, i) => ({
      id: p.id, name: p.name, role: roles[i], alive: true, isBot: false,
    }));
    this.night = 0;
    this.phase = 'roleReveal'; // roleReveal -> nightMafia -> nightDoctor -> nightDetective -> dawn -> discussion -> voting -> (next night | gameOver)
    this.nightActions = { mafiaVotes: {}, doctorSave: null, detectiveTarget: null };
    this.lastDoctorSave = null;
    this.dawnReport = null;       // { killedId|null, saved:boolean }
    this.votes = {};               // voterId -> targetId
    this.voteResult = null;        // { eliminatedId|null, tally }
    this.detectiveLog = {};        // detectiveId -> [{night, targetId, result}]
    this.winner = null;            // 'mafia' | 'town'
    this.log = [];                 // public event log (Arabic announcements)
    this.log.push('🌙 بدأت اللعبة! كل لاعب يعرف دوره سراً على هاتفه.');
  }

  playerById(id) { return this.players.find(p => p.id === id); }
  alivePlayers() { return this.players.filter(p => p.alive); }
  mafiaTeam() { return this.players.filter(p => ROLE_INFO[p.role].team === 'mafia'); }
  aliveMafia() { return this.mafiaTeam().filter(p => p.alive); }

  startNight(events) {
    this.night++;
    this.phase = 'nightMafia';
    this.nightActions = { mafiaVotes: {}, doctorSave: null, detectiveTarget: null };
    this.dawnReport = null; this.voteResult = null; this.votes = {};
    events.push({ type: 'nightStart', night: this.night });
    this.log.push(`🌙 الليلة ${this.night}: أغمضوا أعينكم... المافيا تستيقظ.`);
  }

  begin() {
    const events = [];
    this.startNight(events);
    return { ok: true, events };
  }

  /** Which players must still act in the current night sub-phase. */
  pendingActors() {
    if (this.phase === 'nightMafia') return this.aliveMafia().filter(p => !(p.id in this.nightActions.mafiaVotes));
    if (this.phase === 'nightDoctor') {
      const doc = this.players.find(p => p.role === 'doctor');
      return doc && doc.alive && this.nightActions.doctorSave === null ? [doc] : [];
    }
    if (this.phase === 'nightDetective') {
      const det = this.players.find(p => p.role === 'detective');
      return det && det.alive && this.nightActions.detectiveTarget === null ? [det] : [];
    }
    return [];
  }

  nightAction(playerId, targetId) {
    const events = [];
    const actor = this.playerById(playerId);
    const target = this.playerById(targetId);
    if (!actor || !actor.alive || !target || !target.alive) return { ok: false, error: 'هدف غير صالح' };
    if (this.phase === 'nightMafia') {
      if (ROLE_INFO[actor.role].team !== 'mafia') return { ok: false, error: 'ليس دورك الآن' };
      if (targetId === playerId) return { ok: false, error: 'لا يمكنك اختيار نفسك' };
      this.nightActions.mafiaVotes[playerId] = targetId;
      events.push({ type: 'mafiaVote', playerId });
      if (this.pendingActors().length === 0) { this.phase = 'nightDoctor'; events.push({ type: 'phase', phase: this.phase }); this.skipDeadNightSteps(events); }
      return { ok: true, events };
    }
    if (this.phase === 'nightDoctor') {
      if (actor.role !== 'doctor') return { ok: false, error: 'ليس دورك الآن' };
      if (this.lastDoctorSave === targetId) return { ok: false, error: 'لا يمكنك حماية نفس الشخص ليلتين متتاليتين' };
      this.nightActions.doctorSave = targetId;
      events.push({ type: 'doctorSave', playerId });
      this.phase = 'nightDetective'; events.push({ type: 'phase', phase: this.phase });
      this.skipDeadNightSteps(events);
      return { ok: true, events };
    }
    if (this.phase === 'nightDetective') {
      if (actor.role !== 'detective') return { ok: false, error: 'ليس دورك الآن' };
      if (targetId === playerId) return { ok: false, error: 'لا يمكنك التحقيق مع نفسك' };
      this.nightActions.detectiveTarget = targetId;
      const seen = target.role === 'mafia' ? 'mafia' : 'innocent'; // godfather reads innocent
      (this.detectiveLog[playerId] = this.detectiveLog[playerId] || []).push({ night: this.night, targetId, result: seen });
      events.push({ type: 'detectiveCheck', playerId, targetId, result: seen });
      this.resolveDawn(events);
      return { ok: true, events };
    }
    return { ok: false, error: 'لا يوجد إجراء ليلي الآن' };
  }

  /** If doctor/detective are dead, jump over their sub-phase. */
  skipDeadNightSteps(events) {
    if (this.phase === 'nightDoctor' && this.pendingActors().length === 0 && this.nightActions.doctorSave === null) {
      const doc = this.players.find(p => p.role === 'doctor');
      if (!doc || !doc.alive) { this.phase = 'nightDetective'; events.push({ type: 'phase', phase: this.phase }); }
    }
    if (this.phase === 'nightDetective' && this.pendingActors().length === 0 && this.nightActions.detectiveTarget === null) {
      const det = this.players.find(p => p.role === 'detective');
      if (!det || !det.alive) this.resolveDawn(events);
    }
  }

  mafiaKillTarget() {
    const votes = Object.values(this.nightActions.mafiaVotes);
    if (!votes.length) return null;
    const tally = {};
    for (const v of votes) tally[v] = (tally[v] || 0) + 1;
    // plurality; ties broken by the Godfather's vote, else first vote cast
    let best = null, bestCount = -1;
    for (const [t, c] of Object.entries(tally)) if (c > bestCount) { best = t; bestCount = c; }
    const tied = Object.entries(tally).filter(([, c]) => c === bestCount).map(([t]) => t);
    if (tied.length > 1) {
      const gf = this.players.find(p => p.role === 'godfather' && p.alive);
      if (gf && this.nightActions.mafiaVotes[gf.id] && tied.includes(this.nightActions.mafiaVotes[gf.id])) return this.nightActions.mafiaVotes[gf.id];
      return votes.find(v => tied.includes(v));
    }
    return best;
  }

  resolveDawn(events) {
    const killId = this.mafiaKillTarget();
    const saveId = this.nightActions.doctorSave;
    this.lastDoctorSave = saveId;
    let killed = null;
    if (killId && killId !== saveId) {
      killed = this.playerById(killId);
      killed.alive = false;
    }
    this.dawnReport = { killedId: killed ? killed.id : null, saved: !!(killId && killId === saveId), night: this.night };
    this.phase = 'dawn';
    if (killed) this.log.push(`☀️ صباح اليوم ${this.night}: وُجد ${killed.name} مقتولاً! كان دوره: ${ROLE_INFO[killed.role].ar}.`);
    else this.log.push(`☀️ صباح اليوم ${this.night}: ليلة هادئة — لم يمت أحد! الدكتور أنقذ الضحية.`);
    events.push({ type: 'dawn', report: this.dawnReport });
    if (this.checkWin(events)) return;
    this.phase = 'discussion';
    events.push({ type: 'phase', phase: 'discussion', seconds: this.discussionSeconds });
  }

  startVoting(events = []) {
    if (this.phase !== 'discussion' && this.phase !== 'dawn') return { ok: false, error: 'ليس وقت التصويت' };
    this.phase = 'voting';
    this.votes = {};
    events.push({ type: 'phase', phase: 'voting' });
    this.log.push('🗳️ بدأ التصويت! اختاروا من تظنون أنه مافيا.');
    return { ok: true, events };
  }

  vote(playerId, targetId) {
    const events = [];
    if (this.phase !== 'voting') return { ok: false, error: 'ليس وقت التصويت' };
    const voter = this.playerById(playerId);
    if (!voter || !voter.alive) return { ok: false, error: 'الموتى لا يصوّتون' };
    if (targetId !== null) {
      const target = this.playerById(targetId);
      if (!target || !target.alive || targetId === playerId) return { ok: false, error: 'هدف غير صالح' };
    }
    this.votes[playerId] = targetId; // null = abstain
    events.push({ type: 'voteCast', playerId });
    if (this.alivePlayers().every(p => p.id in this.votes)) this.resolveVote(events);
    return { ok: true, events };
  }

  resolveVote(events) {
    const tally = {};
    for (const t of Object.values(this.votes)) if (t) tally[t] = (tally[t] || 0) + 1;
    let eliminated = null, best = 0, tie = false;
    for (const [t, c] of Object.entries(tally)) {
      if (c > best) { best = c; eliminated = t; tie = false; }
      else if (c === best) tie = true;
    }
    if (tie || !eliminated) {
      this.voteResult = { eliminatedId: null, tally, tie: true };
      this.log.push('🤝 تعادل في الأصوات! لن يخرج أحد اليوم.');
    } else {
      const p = this.playerById(eliminated);
      p.alive = false;
      this.voteResult = { eliminatedId: eliminated, tally, tie: false };
      this.log.push(`⚖️ تم إقصاء ${p.name} بتصويت المدينة. كان دوره: ${ROLE_INFO[p.role].ar}.`);
    }
    events.push({ type: 'voteResult', result: this.voteResult });
    if (this.checkWin(events)) return;
    this.startNight(events);
  }

  /** Force-resolve voting with the votes cast so far (server timeout). */
  forceResolveVote() {
    const events = [];
    if (this.phase === 'voting') this.resolveVote(events);
    return events;
  }

  /** Remove a player for good (kick / leave / long disconnect). They count
   *  as dead; if the game was waiting on them, the phase advances. */
  removePlayer(playerId, reason = 'left') {
    const events = [];
    const p = this.playerById(playerId);
    if (!p || p.removed) return { ok: false, error: 'اللاعب غير موجود' };
    p.removed = true;
    const wasAlive = p.alive;
    p.alive = false;
    this.log.push(`🚪 خرج ${p.name} من اللعبة.`);
    events.push({ type: 'playerRemoved', playerId, reason });
    if (wasAlive && this.phase !== 'gameOver') {
      if (this.checkWin(events)) return { ok: true, events };
      if (this.phase === 'nightMafia' && this.pendingActors().length === 0) {
        this.phase = 'nightDoctor'; events.push({ type: 'phase', phase: this.phase }); this.skipDeadNightSteps(events);
      } else if (this.phase === 'nightDoctor' && this.pendingActors().length === 0) {
        this.phase = 'nightDetective'; events.push({ type: 'phase', phase: this.phase }); this.skipDeadNightSteps(events);
      } else if (this.phase === 'nightDetective' && this.pendingActors().length === 0) {
        this.resolveDawn(events);
      } else if (this.phase === 'voting' && this.alivePlayers().every(x => x.id in this.votes)) {
        this.resolveVote(events);
      }
    }
    return { ok: true, events };
  }

  checkWin(events) {
    const mafiaAlive = this.aliveMafia().length;
    const townAlive = this.alivePlayers().length - mafiaAlive;
    if (mafiaAlive === 0) { this.winner = 'town'; this.phase = 'gameOver'; }
    else if (mafiaAlive >= townAlive) { this.winner = 'mafia'; this.phase = 'gameOver'; }
    if (this.winner) {
      this.log.push(this.winner === 'town' ? '🎉 فاز المواطنون! تم القضاء على كل المافيا.' : '😈 فازت المافيا! سيطرت على المدينة.');
      events.push({ type: 'gameOver', winner: this.winner });
      return true;
    }
    return false;
  }

  stateFor(playerId) {
    const me = this.playerById(playerId);
    const isMafiaTeam = me && ROLE_INFO[me.role].team === 'mafia';
    return {
      game: 'mafia',
      phase: this.phase,
      night: this.night,
      discussionSeconds: this.discussionSeconds,
      me: me ? {
        id: me.id, name: me.name, alive: me.alive,
        role: me.role, roleAr: ROLE_INFO[me.role].ar, roleDesc: ROLE_INFO[me.role].desc,
        team: ROLE_INFO[me.role].team,
        teammates: isMafiaTeam ? this.mafiaTeam().map(p => ({ id: p.id, name: p.name, roleAr: ROLE_INFO[p.role].ar })) : [],
        detectiveLog: me.role === 'detective' ? (this.detectiveLog[me.id] || []) : [],
        myNightActionDone: this.pendingActors().every(p => p.id !== me.id),
        myVote: this.votes[me.id] ?? undefined,
      } : null,
      players: this.players.map(p => ({
        id: p.id, name: p.name, alive: p.alive,
        roleAr: (!p.alive || this.phase === 'gameOver') ? ROLE_INFO[p.role].ar : null,
        hasVoted: p.id in this.votes,
        mafiaVoted: p.id in this.nightActions.mafiaVotes,
      })),
      dawnReport: this.dawnReport,
      voteResult: this.voteResult,
      votesTally: this.phase === 'voting' || this.voteResult ? null : null,
      winner: this.winner,
      log: this.log.slice(-12),
      pendingActors: this.pendingActors().map(p => p.id),
    };
  }

  /**
   * PUBLIC state for the host display screen (شاشة الهوست).
   * No secret roles (roles appear only once a player is dead or the game is
   * over — exactly what the room already knows), no pendingActors (that would
   * reveal who holds a night role), no detective log, no night votes.
   */
  publicState() {
    return {
      game: 'mafia',
      phase: this.phase,
      night: this.night,
      players: this.players.map(p => ({
        id: p.id, name: p.name, alive: p.alive,
        roleAr: (!p.alive || this.phase === 'gameOver') ? ROLE_INFO[p.role].ar : null,
      })),
      dawnReport: this.dawnReport,
      voteResult: this.voteResult,
      winner: this.winner,
      log: this.log.slice(-12),
    };
  }
}

module.exports = { MafiaGame, ROLE_INFO, roleCounts };
