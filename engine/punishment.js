'use strict';
/**
 * نظام العقاب الاختياري لألعاب الطاولة (أونو/دومينو/بصرة/الشايب/أشك).
 *
 * الآلية (طلب مارو 24 ديسمبر 2026):
 *  - اختياري (toggle في اللوبي) وتوقيت: بعد كل راوند أو بعد كل الراوندات.
 *  - قبل بداية الجيم كل لاعب بشري يضيف عقاب في السر من تلفونه، وبعد كل
 *    راوند وسيط كل لاعب يضيف عقاب جديد، فالبول بيتراكم طول الماتش.
 *  - البوتات تضيف من قائمة عقابات خفيفة جاهزة، لكن العقاب لا يُنفذ
 *    عليها أبداً — البوت يضيف بس، والتنفيذ على البشر فقط.
 *  - توقيت «بعد كل راوند»: خسران الراوند الوسيط البشري ياخد عقاب
 *    عشوائي من البول (بعد إضافات الراوند ده) والعقاب المسحوب يتشال
 *    من البول.
 *  - توقيت «بعد كل الراوندات»: مفيش تنفيذ وسيط، إضافات بس.
 *  - آخر راوند أياً كان التوقيت: الخسران العام البشري بأقل مجموع نقط
 *    ياخد عقاب عشوائي من البول المتبقي (بيحل محل عقاب الراوند الأخير).
 *  - التعادل في الأقل: لو فيه بشر متعادلين فالاختيار العشوائي من
 *    البشر فقط والتعادل يتحسب عليهم بس، والبوتات المتعادلة تتعلن
 *    في botCandidateNames من غير ما يتنفذ عليها حاجة.
 *  - لو الخسران بوت وحده/كل المرشحين بوتات أو مفيش بشر مرشحين أصلاً:
 *    التنفيذ يتخطى (skipped) والعقاب ميتسحبش من البول، فيفضل زي ما
 *    هو للراوند اللي بعده.
 *  - السرية: البول نصوص بس من غير أسماء كاتبينها أصلاً؛ اللي بيظهر
 *    للكل هو مين سلّم/العدد، والعقاب المسحوب مع اسم الخسران بس.
 *  - الهوست يقدر يكمّل يدوياً لو حد اتأخر عشان اللعبة متعلقش.
 *
 * This module is pure logic; server/server.js orchestrates the phases
 * (submit -> play -> submit -> reveal -> play ... -> final reveal).
 */

const PRESET_PUNISHMENTS = [
  'يغني مقطع من أغنية قدام الكل 🎤',
  'يعمل 10 ضغط 💪',
  'يقلد صوت حيوان يختاره اللي جنبه 🐴',
  'يرقص 30 ثانية من غير مزيكا 🕺',
  'يتكلم بلهجة صعيدي لحد آخر الراوند الجاي 🗣️',
  'يجيب مية/عصير لكل اللي قاعدين 🥤',
  'يقول نكتة، ولو محدش ضحك يعمل 5 ضغط 😂',
  'يمشي زي البطريق لفة حوالين الترابيزة 🐧',
  'يغسل الكوبايات بعد القعدة 🧽',
  'يلبس شراب في إيده لحد آخر الراوند الجاي 🧦',
  'يعمل وشوش مضحكة والكل يصوره 📸',
  'يقعد على الأرض بدل الكرسي الراوند الجاي 🪑',
];

const TABLE_GAMES = ['uno', 'domino', 'basra', 'shayeb', 'ashak'];

function normalizePunishmentOptions(prev, patch) {
  const o = { ...(prev || {}), ...(patch || {}) };
  return {
    punishmentEnabled: !!o.punishmentEnabled,
    punishmentTiming: o.punishmentTiming === 'round' ? 'round' : 'end',
  };
}

class PunishmentSystem {
  /**
   * @param {object} options { punishmentEnabled, punishmentTiming:'round'|'end', rng }
   * @param {Array} players [{id,name,isBot,role}] seat list at game start
   */
  constructor(options = {}, players = []) {
    this.enabled = !!options.punishmentEnabled;
    this.timing = options.punishmentTiming === 'round' ? 'round' : 'end';
    this.rng = options.rng || Math.random;
    this.pool = [];            // punishment texts only — authors are never stored
    this.submitted = new Set(); // player ids who submitted in the current phase
    this.stage = 'playing';    // submit | playing | reveal | final
    this.context = null;       // 'pre' | 'between'
    this.reveal = null;        // last per-round reveal
    this.finalReveal = null;   // final reveal (match over)
    this.roundCandidates = null; // loser candidates captured at round end
    this.capturedRound = null;
    this.players = players;    // reference list for names / bot auto-submit
  }

  /** Active submitters: players (not spectators, not removed). */
  submitters(players = this.players) {
    return players.filter(p => p.role !== 'spectator' && !p.removed);
  }
  humans(players = this.players) {
    return this.submitters(players).filter(p => !p.isBot);
  }

  /** Open a submission phase ('pre' before the game, 'between' rounds).
   *  Bots submit a preset punishment immediately. */
  beginSubmit(context, players = this.players) {
    this.players = players;
    this.stage = 'submit';
    this.context = context;
    this.reveal = null;
    this.submitted = new Set();
    for (const p of this.submitters(players)) {
      if (p.isBot) {
        this.pool.push(PRESET_PUNISHMENTS[Math.floor(this.rng() * PRESET_PUNISHMENTS.length)]);
        this.submitted.add(p.id);
      }
    }
    return this.isComplete(players);
  }

  /** A seat converted to a bot mid-submission submits a preset. */
  autoSubmitBot(playerId) {
    if (this.stage !== 'submit' || this.submitted.has(playerId)) return false;
    this.pool.push(PRESET_PUNISHMENTS[Math.floor(this.rng() * PRESET_PUNISHMENTS.length)]);
    this.submitted.add(playerId);
    return true;
  }

  submit(playerId, text, players = this.players) {
    if (this.stage !== 'submit') return { ok: false, error: 'مش وقت تسليم عقاب دلوقتي' };
    const p = this.submitters(players).find(x => x.id === playerId);
    if (!p) return { ok: false, error: 'اللاعبين بس اللي يضيفوا عقاب' };
    if (this.submitted.has(playerId)) return { ok: false, error: 'سلّمت عقابك خلاص في المرحلة دي' };
    const clean = String(text || '').trim().slice(0, 120);
    if (!clean) return { ok: false, error: 'اكتب العقاب الأول' };
    this.pool.push(clean); // text only — who wrote it is never recorded
    this.submitted.add(playerId);
    return { ok: true, complete: this.isComplete(players) };
  }

  /** Complete when every human player still in the room has submitted
   *  (bots auto-submit). The host can force-complete at any time. */
  isComplete(players = this.players) {
    return this.humans(players).every(p => this.submitted.has(p.id));
  }

  /** Draw a random punishment for one of the loser candidates.
   *  Bots add punishments but are never executed on: when human
   *  candidates exist the pick (and the tie) is among humans only,
   *  with tied bots reported in botCandidateNames. When every
   *  candidate is a bot — or there is no human candidate at all —
   *  execution is skipped and nothing leaves the pool. Empty /
   *  invalid candidates fall back to the human players only.
   *  The drawn punishment leaves the pool. Empty pool (with a human
   *  loser) -> empty reveal. Stage always advances to reveal/final
   *  so the UI can show the outcome and move on. */
  drawFor(candidates, scope, players = this.players) {
    const byId = new Map(this.submitters(players).map(p => [p.id, p]));
    const seen = new Set();
    let list = (Array.isArray(candidates) ? candidates : []).filter(id => {
      if (!byId.has(id) || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    if (!list.length) list = this.humans(players).map(p => p.id);
    const humanCandidates = list.filter(id => !byId.get(id).isBot);
    const botCandidates = list.filter(id => byId.get(id).isBot);
    const nameOf = id => (players.find(p => p.id === id) || {}).name || 'لاعب';
    let reveal;
    if (!humanCandidates.length) {
      // No human to execute on: skip without touching the pool.
      // A named bot loser -> 'bot-loser'; no candidate at all
      // (fallback found no humans) -> 'no-human'.
      reveal = {
        scope, // 'round' | 'final'
        loserId: null,
        loserName: botCandidates.length ? botCandidates.map(nameOf).join('، ') : null,
        text: null, empty: false,
        skipped: true,
        reason: botCandidates.length ? 'bot-loser' : 'no-human',
        tie: false,
        candidateNames: [],
        botCandidateNames: botCandidates.map(nameOf),
        poolLeft: this.pool.length,
      };
    } else {
      const loserId = humanCandidates[Math.floor(this.rng() * humanCandidates.length)];
      let text = null;
      if (this.pool.length) {
        const idx = Math.floor(this.rng() * this.pool.length);
        text = this.pool.splice(idx, 1)[0];
      }
      reveal = {
        scope, // 'round' | 'final'
        loserId, loserName: nameOf(loserId),
        text, empty: !text,
        skipped: false,
        reason: null,
        tie: humanCandidates.length > 1,
        candidateNames: humanCandidates.map(nameOf),
        botCandidateNames: botCandidates.map(nameOf),
        poolLeft: this.pool.length,
      };
    }
    if (scope === 'final') { this.finalReveal = reveal; this.stage = 'final'; }
    else { this.reveal = reveal; this.stage = 'reveal'; }
    return reveal;
  }

  /** Public view — counts and who submitted, NEVER pool contents/authors. */
  publicState(players = this.players) {
    if (!this.enabled) return null;
    const subs = this.submitters(players);
    return {
      enabled: true,
      timing: this.timing,
      stage: this.stage,
      context: this.context,
      poolCount: this.pool.length,
      submittedIds: [...this.submitted].filter(id => subs.some(p => p.id === id)),
      submittedCount: subs.filter(p => this.submitted.has(p.id)).length,
      totalSubmitters: subs.length,
      awaiting: this.stage === 'submit',
      awaitingIds: this.stage === 'submit' ? subs.filter(p => !this.submitted.has(p.id)).map(p => p.id) : [],
      reveal: this.reveal,
      finalReveal: this.finalReveal,
    };
  }
}

// ---------- who lost? (per game, from engine internals) ----------
function peopleOf(engine) { return engine.people || engine.players || []; }
function activeIds(engine) {
  return peopleOf(engine).filter(p => p.role !== 'spectator' && !p.removed).map(p => p.id);
}
/** Candidates tied for the extreme value of scoreFn (max or min). */
function extremeCandidates(ids, scoreFn, mode) {
  if (!ids.length) return ids;
  const vals = ids.map(id => scoreFn(id));
  const target = mode === 'max' ? Math.max(...vals) : Math.min(...vals);
  return ids.filter((id, i) => vals[i] === target);
}

/** Round loser candidates: the game's own loser where it has one,
 *  otherwise the worst round result (most points left / lowest round
 *  score). Ties return every tied candidate. */
function roundLoserCandidates(game, engine) {
  const ids = activeIds(engine);
  const byId = id => peopleOf(engine).find(p => p.id === id);
  switch (game) {
    case 'shayeb':
      return engine.loserId && ids.includes(engine.loserId) ? [engine.loserId] : ids;
    case 'uno': {
      // Most points left in hand (breakdown), winner excluded.
      const bd = (engine.lastRoundScores && engine.lastRoundScores.breakdown) || {};
      const pool = ids.filter(id => id !== engine.winnerId);
      return extremeCandidates(pool.length ? pool : ids, id => bd[id] ?? 0, 'max');
    }
    case 'domino': {
      // Most pips left in hand.
      const bd = (engine.lastRound && engine.lastRound.breakdown) || {};
      const pool = ids.filter(id => id !== engine.winnerId);
      return extremeCandidates(pool.length ? pool : ids, id => bd[id] ?? 0, 'max');
    }
    case 'ashak': {
      // Most items left in hand, round winner excluded.
      const left = (engine.lastRound && engine.lastRound.left) || {};
      const pool = ids.filter(id => id !== engine.winnerId);
      return extremeCandidates(pool.length ? pool : ids,
        id => left[id] ?? (byId(id) ? byId(id).hand.length : 0), 'max');
    }
    case 'basra': {
      // Lowest round total by team; every member of a tied-lowest team
      // is a candidate (one is picked at random, tie announced).
      const bd = (engine.lastRound && engine.lastRound.breakdown) || {};
      const teamOf = id => byId(id) ? byId(id).team : id;
      const teams = [...new Set(ids.map(teamOf))];
      const lowTeams = extremeCandidates(teams, t => (bd[t] ? bd[t].total : 0), 'min');
      return ids.filter(id => lowTeams.includes(teamOf(id)));
    }
    default:
      return ids;
  }
}

/** Final loser candidates: lowest total score in the match (team score
 *  for Basra, where partners share a total). Ties return all tied. */
function finalLoserCandidates(game, engine) {
  const ids = activeIds(engine);
  const byId = id => peopleOf(engine).find(p => p.id === id);
  if (game === 'basra') {
    return extremeCandidates(ids, id => engine.teamScore(byId(id).team), 'min');
  }
  return extremeCandidates(ids, id => byId(id).totalScore || 0, 'min');
}

module.exports = {
  PunishmentSystem, PRESET_PUNISHMENTS, TABLE_GAMES,
  normalizePunishmentOptions, roundLoserCandidates, finalLoserCandidates,
};
