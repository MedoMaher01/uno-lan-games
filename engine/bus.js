'use strict';
/**
 * «أتوبيس كومبليت / اسم حيوان جماد» (from Maro's TikTok, 21 Dec 2026).
 * The classic Egyptian word game, everyone on their own phone.
 *
 * A letter (random, or host-chosen for the first round) and fields to fill:
 * اسم ولد، اسم بنت، حيوان، نبات، جماد، بلد/مدينة، أكلة، مهنة — the host can
 * toggle fields on/off and add one custom field. The first player to fill
 * everything presses «أتوبيس كومبليت 🚌» and stops the round for everyone
 * (or the host timer ends it).
 *
 * Scoring per field: valid + unique = 10, valid but duplicated with
 * someone else = 5, empty / doesn't start with the letter / rejected = 0.
 * Whoever stops the round with a missing/invalid field loses 5 points per
 * such field. Validation: answer must start with the round letter (a
 * leading «ال» is ignored; إ/أ/آ count as ا). Doubtful answers can be
 * objected to by players (majority of the others objecting = rejected)
 * or judged by the host / optional referee ⚖️ (judge decision is final).
 * Rounds with different letters, cumulative points, ranking.
 */

const FIELDS = [
  { id: 'boy', label: '👦 اسم ولد' },
  { id: 'girl', label: '👧 اسم بنت' },
  { id: 'animal', label: '🦁 حيوان' },
  { id: 'plant', label: '🌿 نبات' },
  { id: 'object', label: '🪑 جماد' },
  { id: 'country', label: '🌍 بلد / مدينة' },
  { id: 'food', label: '🍔 أكلة' },
  { id: 'job', label: '💼 مهنة' },
];
const LETTERS = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي'.split('');

const normLetter = ch => ({ 'إ': 'ا', 'أ': 'ا', 'آ': 'ا', 'ة': 'ه', 'ى': 'ي' }[ch] || ch);
function normAnswer(s) {
  return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ')
    .replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
}
function startsWithLetter(answer, letter) {
  let a = normAnswer(answer);
  if (!a) return false;
  if (a.startsWith('ال') && a.length > 2) a = a.slice(2);
  return normLetter(a[0]) === normLetter(letter);
}

class BusGame {
  constructor(people, options = {}) {
    this.rng = options.rng || Math.random;
    this.now = options.now || (() => Date.now());
    this.totalRounds = Math.max(1, Math.min(Math.floor(+options.totalRounds) || 5, 100));
    this.writingSeconds = Math.max(0, Math.min(Math.floor(+options.writingSeconds) || 0, 1800));
    this.hostLetter = LETTERS.includes(options.letter) ? options.letter : null;

    const enabled = options.fields && typeof options.fields === 'object' ? options.fields : {};
    this.fields = FIELDS.filter(f => enabled[f.id] !== false);
    const custom = String(options.customField || '').trim().slice(0, 30);
    if (custom) this.fields.push({ id: 'custom', label: '⭐ ' + custom });
    if (this.fields.length < 2) this.fields = FIELDS.slice(0, 4);

    this.people = people.map(p => ({
      id: p.id, name: p.name,
      role: p.role === 'spectator' ? 'spectator' : p.role === 'referee' ? 'referee' : 'player',
      removed: false, score: 0, roundWins: 0, stops: 0,
    }));
    const n = this.players().length;
    if (n < 2 || n > 12) throw new Error('اللعبة محتاجة من 2 لـ12 لاعب');
    if (this.people.filter(p => p.role === 'referee').length > 1)
      throw new Error('حكم واحد بالكتير ⚖️');

    // Letter deck: shuffled, host letter first if chosen, no repeats until exhausted.
    this.letterDeck = LETTERS.slice();
    for (let i = this.letterDeck.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [this.letterDeck[i], this.letterDeck[j]] = [this.letterDeck[j], this.letterDeck[i]];
    }
    if (this.hostLetter) {
      this.letterDeck = [this.hostLetter, ...this.letterDeck.filter(l => l !== this.hostLetter)];
    }
    this.letterIdx = 0;

    this.round = 0;
    this.phase = 'writing'; // writing | review | reveal | matchOver
    this.matchWinnerId = null;
    this.drawn = false;
    this.log = [];
    this.history = [];
    this._startRound();
  }

  person(id) { return this.people.find(p => p.id === id) || null; }
  players() { return this.people.filter(p => p.role === 'player' && !p.removed); }
  _err(error) { return { ok: false, error }; }
  _ok(events) { this.lastEvents = events; return { ok: true, events }; }
  _armTimer(seconds) {
    this.timerPausedMs = null;
    this.timerEndsAt = seconds > 0 ? this.now() + seconds * 1000 : null;
  }
  _clearTimer() { this.timerEndsAt = null; this.timerPausedMs = null; }

  _startRound() {
    this.round++;
    if (this.letterIdx >= this.letterDeck.length) this.letterIdx = 0;
    this.letter = this.letterDeck[this.letterIdx++];
    this.answers = {};    // playerId -> {fieldId: text}
    this.submittedIds = new Set();
    this.stopperId = null;
    this.objections = {}; // targetId -> {fieldId: [objectorIds]}
    this.judged = {};     // targetId -> {fieldId: bool valid}
    this.breakdown = null;
    this.phase = 'writing';
    this._armTimer(this.writingSeconds);
    this.log.push(`🚌 جولة ${this.round} من ${this.totalRounds} — الحرف: «${this.letter}» — املوا الخانات، وأول واحد يخلص يدوس أتوبيس كومبليت!`);
    return [{ type: 'busRoundStart', round: this.round, letter: this.letter }];
  }

  _cleanAnswers(answers) {
    const out = {};
    for (const f of this.fields)
      out[f.id] = String((answers || {})[f.id] || '').trim().slice(0, 40);
    return out;
  }

  /** Save draft answers (so the timer ending doesn't lose your work). */
  submit(playerId, answers) {
    if (this.phase !== 'writing') return this._err('مش وقت الكتابة دلوقتي');
    const p = this.person(playerId);
    if (!p || p.role !== 'player' || p.removed) return this._err('اللاعبين بس بيكتبوا');
    this.answers[playerId] = this._cleanAnswers(answers);
    this.submittedIds.add(playerId);
    return this._ok([{ type: 'busSubmitted', playerId }]);
  }

  /** «أتوبيس كومبليت!» — stop the round for everyone. */
  stop(playerId, answers) {
    if (this.phase !== 'writing') return this._err('الجولة وقفت خلاص');
    const p = this.person(playerId);
    if (!p || p.role !== 'player' || p.removed) return this._err('اللاعبين بس بيوقفوا الجولة');
    if (answers) this.answers[playerId] = this._cleanAnswers(answers);
    this.submittedIds.add(playerId);
    this.stopperId = playerId;
    p.stops++;
    this.log.push(`🚌 ${p.name} داس «أتوبيس كومبليت» ووقّف الجولة على الكل!`);
    return this._ok(this._toReview([{ type: 'busStopped', playerId }]));
  }

  _toReview(events = []) {
    this._clearTimer();
    for (const p of this.players())
      if (!this.answers[p.id]) this.answers[p.id] = this._cleanAnswers({});
    this.phase = 'review';
    this.log.push('👀 الإجابات ظهرت — اعترضوا على المشكوك فيه، والهوست/الحكم يحسم');
    events.push({ type: 'busReview', round: this.round });
    return events;
  }

  /** Object to a doubtful answer (toggle). Majority of others = rejected. */
  object(playerId, targetId, field) {
    if (this.phase !== 'review') return this._err('الاعتراض في مرحلة المراجعة بس');
    const p = this.person(playerId);
    if (!p || p.role !== 'player' || p.removed) return this._err('اللاعبين بس بيعترضوا');
    const t = this.person(targetId);
    if (!t || t.role !== 'player' || t.removed) return this._err('اختار لاعب موجود');
    if (targetId === playerId) return this._err('مينفعش تعترض على إجابتك');
    if (!this.fields.some(f => f.id === field)) return this._err('خانة مش موجودة');
    this.objections[targetId] = this.objections[targetId] || {};
    const list = this.objections[targetId][field] = this.objections[targetId][field] || [];
    const i = list.indexOf(playerId);
    if (i >= 0) list.splice(i, 1); else list.push(playerId);
    return this._ok([{ type: 'busObject', playerId, targetId, field, count: list.length }]);
  }

  /** Host/referee final judgement on one answer. */
  judge(playerId, isHost, targetId, field, valid) {
    const actor = this.person(playerId);
    if (!isHost && !(actor && actor.role === 'referee' && !actor.removed))
      return this._err('الهوست أو الحكم بس يحكم على الإجابات');
    if (this.phase !== 'review') return this._err('الحكم في مرحلة المراجعة بس');
    if (!this.fields.some(f => f.id === field)) return this._err('خانة مش موجودة');
    this.judged[targetId] = this.judged[targetId] || {};
    this.judged[targetId][field] = !!valid;
    const t = this.person(targetId);
    this.log.push(`⚖️ الحكم: إجابة ${t ? t.name : ''} في «${this.fields.find(f => f.id === field).label}» ${valid ? 'صح ✅' : 'غلط ❌'}`);
    return this._ok([{ type: 'busJudged', targetId, field, valid: !!valid }]);
  }

  _isValid(playerId, fieldId) {
    const text = (this.answers[playerId] || {})[fieldId] || '';
    if (!text.trim()) return false;
    if (this.judged[playerId] && fieldId in this.judged[playerId])
      return this.judged[playerId][fieldId] && startsWithLetter(text, this.letter);
    if (!startsWithLetter(text, this.letter)) return false;
    const objectors = ((this.objections[playerId] || {})[fieldId] || []).length;
    const others = Math.max(1, this.players().length - 1);
    if (objectors * 2 > others) return false; // majority of the others objected
    return true;
  }

  _scoreRound() {
    this._clearTimer();
    const ps = this.players();
    this.breakdown = {}; // playerId -> {fieldId: points, total, penalty}
    for (const f of this.fields) {
      const validTexts = {};
      for (const p of ps) {
        if (this._isValid(p.id, f.id)) {
          const key = normAnswer(this.answers[p.id][f.id]);
          validTexts[key] = (validTexts[key] || 0) + 1;
        }
      }
      for (const p of ps) {
        this.breakdown[p.id] = this.breakdown[p.id] || { total: 0, penalty: 0 };
        let pts = 0;
        if (this._isValid(p.id, f.id))
          pts = validTexts[normAnswer(this.answers[p.id][f.id])] > 1 ? 5 : 10;
        this.breakdown[p.id][f.id] = pts;
        this.breakdown[p.id].total += pts;
      }
    }
    // Stopper penalty: -5 per missing/invalid field when they stopped it.
    if (this.stopperId && this.breakdown[this.stopperId]) {
      const bad = this.fields.filter(f => !this._isValid(this.stopperId, f.id)).length;
      if (bad > 0) {
        this.breakdown[this.stopperId].penalty = bad * 5;
        this.breakdown[this.stopperId].total -= bad * 5;
        const sp = this.person(this.stopperId);
        this.log.push(`⚠️ ${sp.name} وقّف الجولة وهو ناقص ${bad} خانة — خصم ${bad * 5} نقطة`);
      }
    }
    let best = -Infinity;
    for (const p of ps) {
      p.score += this.breakdown[p.id].total;
      if (this.breakdown[p.id].total > best) best = this.breakdown[p.id].total;
    }
    for (const p of ps) if (this.breakdown[p.id].total === best) p.roundWins++;
    this.phase = 'reveal';
    const winners = ps.filter(p => this.breakdown[p.id].total === best).map(p => p.name);
    this.log.push(`🏁 جولة حرف «${this.letter}» خلصت — أعلى نقط: ${winners.join(' و')} (${best})`);
    this.history.push({
      round: this.round, letter: this.letter, stopperId: this.stopperId,
      totals: Object.fromEntries(ps.map(p => [p.id, this.breakdown[p.id].total])),
    });
    return [{ type: 'busReveal', round: this.round }];
  }

  nextRound(playerId, isHost) {
    if (this.phase !== 'reveal') return this._err('لسه الجولة مخلصتش');
    if (!isHost) return this._err('الهوست بس يبدأ الجولة اللي بعدها');
    if (this.round >= this.totalRounds || this.players().length < 2) {
      this.phase = 'matchOver';
      const ps = this.players();
      const best = ps.length ? Math.max(...ps.map(p => p.score)) : 0;
      const top = ps.filter(p => p.score === best);
      this.matchWinnerId = top.length === 1 ? top[0].id : null;
      this.drawn = top.length !== 1;
      this.log.push(this.matchWinnerId
        ? `🏁 خلصت الجولات — 👑 ${this.person(this.matchWinnerId).name} كسب بـ${best} نقطة!`
        : `🏁 خلصت الجولات — 🤝 تعادل على القمة بـ${best} نقطة`);
      return this._ok([{ type: 'busMatchOver', winnerId: this.matchWinnerId, drawn: this.drawn }]);
    }
    return this._ok(this._startRound());
  }

  expireTimer() {
    if (!this.timerEndsAt || this.now() < this.timerEndsAt) return { ok: false, error: 'no timer' };
    if (this.phase !== 'writing') return { ok: false, error: 'no timer' };
    this.log.push('⏰ وقت الكتابة خلص — على المراجعة');
    return this._ok(this._toReview([]));
  }
  pauseTimer(isHost) {
    if (!isHost) return this._err('الهوست بس');
    if (!this.timerEndsAt || this.timerPausedMs != null) return this._err('مفيش تايمر شغال يتوقف');
    this.timerPausedMs = Math.max(0, this.timerEndsAt - this.now());
    this.timerEndsAt = null;
    this.log.push('⏸️ التايمر وقف');
    return this._ok([{ type: 'busTimerPaused', remainingMs: this.timerPausedMs }]);
  }
  resumeTimer(isHost) {
    if (!isHost) return this._err('الهوست بس');
    if (this.timerPausedMs == null) return this._err('التايمر مش واقف');
    this.timerEndsAt = this.now() + this.timerPausedMs;
    const ms = this.timerPausedMs;
    this.timerPausedMs = null;
    this.log.push('▶️ التايمر كمّل');
    return this._ok([{ type: 'busTimerResumed', endsAt: this.timerEndsAt, ms }]);
  }
  hostAdvance(isHost) {
    if (!isHost) return this._err('الهوست بس');
    if (this.phase === 'writing') {
      this.log.push('⏭️ الهوست وقّف الكتابة — على المراجعة');
      return this._ok(this._toReview([]));
    }
    if (this.phase === 'review') return this._ok(this._scoreRound());
    if (this.phase === 'reveal') return this.nextRound(null, true);
    return this._err('مفيش حاجة تتقدم دلوقتي');
  }

  removePlayer(playerId, reason = 'left') {
    const p = this.person(playerId);
    if (!p || p.removed) return this._err('not found');
    p.removed = true;
    const events = [{ type: 'busPlayerLeft', playerId, name: p.name, reason }];
    this.log.push(`🚪 ${p.name} خرج من اللعبة`);
    if (this.phase !== 'matchOver' && this.players().length < 2) {
      this.phase = 'matchOver';
      const ps = this.players();
      const best = ps.length ? Math.max(...ps.map(x => x.score)) : 0;
      const top = ps.filter(x => x.score === best);
      this.matchWinnerId = top.length === 1 ? top[0].id : null;
      this.drawn = top.length !== 1;
      if (this.matchWinnerId) this.log.push(`👑 ${this.person(this.matchWinnerId).name} كسب بالنقط (${best})`);
      events.push({ type: 'busMatchOver', winnerId: this.matchWinnerId, drawn: this.drawn });
    }
    return this._ok(events);
  }

  _report() {
    const nameOf = id => (this.person(id) || {}).name || '';
    const showAnswers = ['review', 'reveal', 'matchOver'].includes(this.phase);
    return {
      game: 'bus', phase: this.phase, round: this.round, totalRounds: this.totalRounds,
      letter: this.letter, fields: this.fields,
      players: this.players().map(p => ({
        id: p.id, name: p.name, score: p.score, roundWins: p.roundWins, stops: p.stops,
      })).sort((a, b) => b.score - a.score),
      submittedIds: [...this.submittedIds],
      stopperId: this.stopperId,
      answers: showAnswers ? this.answers : {},
      objections: showAnswers ? this.objections : {},
      judged: showAnswers ? this.judged : {},
      validity: showAnswers ? Object.fromEntries(this.players().map(p => [
        p.id, Object.fromEntries(this.fields.map(f => [f.id, this._isValid(p.id, f.id)])),
      ])) : {},
      breakdown: this.phase === 'reveal' || this.phase === 'matchOver' ? this.breakdown : null,
      history: this.history.slice(-10).map(h => ({
        round: h.round, letter: h.letter,
        stopperName: h.stopperId ? nameOf(h.stopperId) : null,
        totals: Object.entries(h.totals).map(([id, total]) => ({ name: nameOf(id), total })),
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
    st.yourAnswers = this.answers[playerId] || {};
    return st;
  }
}

module.exports = { BusGame, FIELDS, LETTERS, startsWithLetter, normAnswer };
