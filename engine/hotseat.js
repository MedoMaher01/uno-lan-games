'use strict';
/**
 * Hot Seat — «مين قالها؟ / You're Out» (from Maro's Instagram reel, 21 Dec 2026).
 *
 * Every player holds a secret word (drawn from the guessing-game bank).
 * One player sits in the 🔥 hot seat while the timer runs; the others take
 * turns interrogating them with yes/no questions to deduce the word.
 * Lying is forbidden, evasion is allowed: the hot seat answers
 * yes / no / evade (مراوغة) — never a false yes/no (honour system, the
 * referee/spectators see the word and can call it).
 *
 * Elimination: if an asker guesses the word before time runs out, the hot
 * seat is OUT (You're Out!) and the guesser scores. If the timer expires
 * with the word still hidden, the hot seat survives and scores. The seat
 * rotates through the living players; a full rotation = one round.
 * Last player still hidden wins the match; if the host-chosen number of
 * rounds finishes first, the highest score wins (tie = draw).
 *
 * Roles: 'player' | 'spectator' | 'referee' (referee OPTIONAL, max one —
 * judges guesses so synonyms count; without a referee the engine checks
 * the guess against the word name automatically).
 *
 * Visibility (enforced here, server-side):
 *   - The hot seat sees their own word (+ picture) so they can answer.
 *   - Referee + spectators see the word. Askers NEVER see it.
 *   - publicState() (host display screen) NEVER contains the word or its
 *     picture while the seat is live — only the report: who is in the seat,
 *     timer, scores, alive/out, question log. The word is revealed in the
 *     report only after that seat ends.
 *
 * Scoring: survive a seat = +100. Guess someone's word = +50.
 * Wrong guess burns that asker's one guess for this seat and costs the
 * turn. Questions must be unique within a seat (exact repeats rejected).
 */

const SURVIVE_POINTS = 100, GUESS_POINTS = 50;

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
/** Normalize for duplicate-question / guess matching (Arabic-friendly). */
function normalizeText(q) {
  return String(q || '')
    .toLowerCase()
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/[إأآا]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[؟?.,!،؛:؛"'«»()\-–—_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

class HotSeatGame {
  /**
   * @param {Array<{id,name,role:'player'|'referee'|'spectator'}>} people
   * @param {object} options { totalRounds, seatSeconds, category,
   *   categoryLabel, items:[{name,img}], rng, now:()=>ms }
   */
  constructor(people, options = {}) {
    this.rng = options.rng || Math.random;
    this.now = options.now || (() => Date.now());
    this.totalRounds = Math.max(1, Math.min(Math.floor(+options.totalRounds) || 2, 100));
    this.seatSeconds = Math.max(15, Math.min(Math.floor(+options.seatSeconds) || 90, 1800));
    this.category = options.category || 'memes';
    this.categoryLabel = options.categoryLabel || this.category;
    const items = (options.items || []).filter(i => i && i.name);
    if (items.length < 2) throw new Error('مش كفاية كلمات في التصنيف ده');
    this.deck = shuffle([...items], this.rng);
    this.deckIdx = 0;

    this.people = people.map(p => ({
      id: p.id, name: p.name,
      role: ['player', 'referee', 'spectator'].includes(p.role) ? p.role : 'player',
      removed: false, out: false, score: 0, survived: 0, guessedRight: 0,
    }));
    const players = this.players();
    const referees = this.people.filter(p => p.role === 'referee');
    if (referees.length > 1) throw new Error('حكم واحد بالكتير');
    this.refereeId = referees.length ? referees[0].id : null;
    if (players.length < 3) throw new Error('اللعبة محتاجة 3 لاعبين على الأقل (واحد في الكرسي والباقيين يسألوا)');

    this.round = 1;
    this.phase = 'playing'; // playing | seatOver | matchOver
    this.matchWinnerId = null;
    this.log = [];
    this.lastEvents = [];
    this.seatQueue = players.map(p => p.id); // who still has to sit this round
    this._startSeat();
  }

  person(id) { return this.people.find(p => p.id === id) || null; }
  players() { return this.people.filter(p => p.role === 'player' && !p.removed); }
  alive() { return this.players().filter(p => !p.out); }
  drawItem() {
    if (this.deckIdx >= this.deck.length) { shuffle(this.deck, this.rng); this.deckIdx = 0; }
    return this.deck[this.deckIdx++];
  }

  _startSeat() {
    // Next living player in the queue sits; queue empty = round finished.
    while (this.seatQueue.length && !this.alive().some(p => p.id === this.seatQueue[0])) this.seatQueue.shift();
    if (!this.seatQueue.length) return this._endRoundOrMatch();
    this.hotSeatId = this.seatQueue.shift();
    this.word = this.drawItem();
    this.pending = null; // {kind:'question'|'guess', byId, text, status:'awaitingAnswer'|'awaitingReferee'}
    this.questionLog = []; // {by, byName, text, answer:true|false|'evade'|'guess-wrong'|'guess-right'|null}
    this.askedNormalized = new Set();
    this.guessedBy = new Set(); // askers who burned their one guess this seat
    this.revealed = null;
    this.seatResult = null; // {outcome:'survived'|'caught', byId?}
    this.timerEndsAt = this.now() + this.seatSeconds * 1000;
    this.timerPausedMs = null;
    // First asker: next living player after the hot seat in seat order.
    const order = this.players().map(p => p.id);
    const start = order.indexOf(this.hotSeatId);
    this.askerId = null;
    for (let i = 1; i <= order.length; i++) {
      const cand = this.person(order[(start + i) % order.length]);
      if (cand && !cand.out && cand.id !== this.hotSeatId) { this.askerId = cand.id; break; }
    }
    this.phase = 'playing';
    const hot = this.person(this.hotSeatId);
    this.log.push(`🔥 ${hot.name} في الكرسي السخن — راوند ${this.round}/${this.totalRounds}، التايمر ${this.seatSeconds} ثانية. الكذب ممنوع، المراوغة مسموحة!`);
    this.lastEvents = [{ type: 'hotSeatStart', hotSeatId: this.hotSeatId, round: this.round }];
    return this.lastEvents;
  }

  _err(error) { return { ok: false, error }; }
  _ok(events) { this.lastEvents = events; return { ok: true, events }; }
  _isReferee(id) { return !!this.refereeId && id === this.refereeId && !this.person(id)?.removed; }
  _isAsker(id) {
    const p = this.person(id);
    return !!p && p.role === 'player' && !p.removed && !p.out && id !== this.hotSeatId;
  }

  _advanceAsker() {
    const order = this.players().map(p => p.id);
    const start = order.indexOf(this.askerId);
    for (let i = 1; i <= order.length; i++) {
      const cand = this.person(order[(start + i) % order.length]);
      if (cand && !cand.out && cand.id !== this.hotSeatId) { this.askerId = cand.id; return; }
    }
  }

  /** Current asker submits a yes/no question. Hot seat answers. */
  askQuestion(playerId, text) {
    if (this.phase !== 'playing') return this._err('الكرسي مش شغال');
    if (!this._isAsker(playerId) || playerId !== this.askerId) return this._err('مش دورك تسأل');
    if (this.pending) return this._err('استنى الرد على اللي قبله');
    const q = String(text || '').trim().slice(0, 200);
    if (q.length < 2) return this._err('اكتب السؤال');
    if (this.askedNormalized.has(normalizeText(q)))
      return this._err('السؤال ده اتسأل قبل كده في الكرسي ده 🚫');
    this.askedNormalized.add(normalizeText(q));
    this.pending = { kind: 'question', byId: playerId, text: q, status: 'awaitingAnswer' };
    this.questionLog.push({ by: playerId, byName: this.person(playerId).name, text: q, answer: null });
    return this._ok([{ type: 'hotQuestion', byId: playerId, text: q }]);
  }

  /** Hot seat answers: true (أيوه) | false (لأ) | 'evade' (مراوغة). No lying. */
  answerQuestion(playerId, answer) {
    if (this.phase !== 'playing') return this._err('الكرسي مش شغال');
    if (playerId !== this.hotSeatId) return this._err('اللي في الكرسي بس هو اللي يجاوب');
    if (!this.pending || this.pending.kind !== 'question') return this._err('مفيش سؤال مستني رد');
    if (![true, false, 'evade'].includes(answer)) return this._err('الرد أيوه أو لأ أو مراوغة');
    const p = this.pending;
    this.pending = null;
    const entry = this.questionLog[this.questionLog.length - 1];
    if (entry && entry.text === p.text) entry.answer = answer;
    const events = [{ type: 'hotAnswered', byId: p.byId, text: p.text, answer }];
    this._advanceAsker();
    events.push({ type: 'hotAskerTurn', askerId: this.askerId });
    return this._ok(events);
  }

  /** Current asker guesses the word. One guess per asker per seat. */
  submitGuess(playerId, text) {
    if (this.phase !== 'playing') return this._err('الكرسي مش شغال');
    if (!this._isAsker(playerId) || playerId !== this.askerId) return this._err('مش دورك تخمن');
    if (this.pending) return this._err('استنى الرد على اللي قبله');
    if (this.guessedBy.has(playerId)) return this._err('خمّنت خلاص في الكرسي ده — اسأل بس 🎯');
    const g = String(text || '').trim().slice(0, 120);
    if (!g) return this._err('اكتب التخمين');
    this.guessedBy.add(playerId);
    if (this.refereeId && !this.person(this.refereeId).removed) {
      this.pending = { kind: 'guess', byId: playerId, text: g, status: 'awaitingReferee' };
      return this._ok([{ type: 'hotGuessPending', byId: playerId, text: g }]);
    }
    // No referee: the engine judges by normalized name match.
    return this._judgeGuess(playerId, g, normalizeText(g) === normalizeText(this.word.name));
  }

  /** Referee judges a pending guess (synonyms count). */
  refereeJudgeGuess(refId, correct) {
    if (!this._isReferee(refId)) return this._err('الحكم بس');
    if (!this.pending || this.pending.kind !== 'guess') return this._err('مفيش تخمين مستني حكم');
    const p = this.pending;
    this.pending = null;
    return this._judgeGuess(p.byId, p.text, !!correct);
  }

  _judgeGuess(byId, text, correct) {
    const guesser = this.person(byId);
    if (!correct) {
      this.questionLog.push({ by: byId, byName: guesser.name, text: `تخمين: ${text}`, answer: 'guess-wrong' });
      this.log.push(`❌ ${guesser.name} خمّن «${text}» — غلط!`);
      const events = [{ type: 'hotGuessWrong', byId, text }];
      this._advanceAsker();
      events.push({ type: 'hotAskerTurn', askerId: this.askerId });
      return this._ok(events);
    }
    guesser.score += GUESS_POINTS;
    guesser.guessedRight++;
    this.questionLog.push({ by: byId, byName: guesser.name, text: `تخمين: ${text}`, answer: 'guess-right' });
    return this._endSeat('caught', byId,
      `🎯 ${guesser.name} عرف الكلمة «${this.word.name}» — ${this.person(this.hotSeatId).name} بره! You're Out! (+${GUESS_POINTS})`);
  }

  /** Server calls when the seat timer expires: word stayed hidden. */
  expireTimer() {
    if (this.phase !== 'playing' || !this.timerEndsAt || this.now() < this.timerEndsAt)
      return { ok: false, error: 'no timer' };
    const hot = this.person(this.hotSeatId);
    hot.score += SURVIVE_POINTS;
    hot.survived++;
    return this._endSeat('survived', null,
      `⏰ الوقت خلص والكلمة فضلت مخفية «${this.word.name}» — ${hot.name} نجا (+${SURVIVE_POINTS})`);
  }

  /** Referee (or host display) pauses/resumes the seat timer. */
  pauseTimer(byId, isHost) {
    if (!this._isReferee(byId) && !isHost) return this._err('الحكم أو الهوست بس');
    if (this.phase !== 'playing' || !this.timerEndsAt || this.timerPausedMs != null)
      return this._err('مفيش تايمر شغال يتوقف');
    this.timerPausedMs = Math.max(0, this.timerEndsAt - this.now());
    this.timerEndsAt = null;
    this.log.push('⏸️ التايمر وقف');
    return this._ok([{ type: 'hotTimerPaused', remainingMs: this.timerPausedMs }]);
  }
  resumeTimer(byId, isHost) {
    if (!this._isReferee(byId) && !isHost) return this._err('الحكم أو الهوست بس');
    if (this.timerPausedMs == null) return this._err('التايمر مش واقف');
    this.timerEndsAt = this.now() + this.timerPausedMs;
    const ms = this.timerPausedMs;
    this.timerPausedMs = null;
    this.log.push('▶️ التايمر كمّل');
    return this._ok([{ type: 'hotTimerResumed', endsAt: this.timerEndsAt, ms }]);
  }

  /** Referee/host ends the seat manually: outcome 'caught'|'survived'. */
  endSeatManually(byId, isHost, outcome) {
    if (!this._isReferee(byId) && !isHost) return this._err('الحكم أو الهوست بس');
    if (this.phase !== 'playing') return this._err('الكرسي مش شغال');
    const hot = this.person(this.hotSeatId);
    if (outcome === 'survived') {
      hot.score += SURVIVE_POINTS; hot.survived++;
      return this._endSeat('survived', null, `🏁 الكرسي خلص — ${hot.name} نجا والكلمة كانت «${this.word.name}» (+${SURVIVE_POINTS})`);
    }
    return this._endSeat('caught', null, `🏁 الكرسي خلص — ${hot.name} اتكشف، الكلمة كانت «${this.word.name}». You're Out!`);
  }

  _endSeat(outcome, byId, logLine) {
    this.pending = null;
    this.timerEndsAt = null; this.timerPausedMs = null;
    this.revealed = { name: this.word.name, img: this.word.img || null };
    this.seatResult = { outcome, byId: byId || null, hotSeatId: this.hotSeatId };
    if (outcome === 'caught') this.person(this.hotSeatId).out = true;
    this.log.push(logLine);
    const events = [{ type: 'hotSeatOver', outcome, byId: byId || null, hotSeatId: this.hotSeatId, revealed: this.revealed }];
    const alive = this.alive();
    if (alive.length <= 1) {
      this.phase = 'matchOver';
      this.matchWinnerId = alive.length ? alive[0].id : null;
      if (this.matchWinnerId) this.log.push(`👑 ${this.person(this.matchWinnerId).name} آخر واحد فضل مخفي — كسب الماتش!`);
      events.push({ type: 'hotMatchOver', winnerId: this.matchWinnerId });
    } else {
      this.phase = 'seatOver';
    }
    return this._ok(events);
  }

  _endRoundOrMatch() {
    if (this.round >= this.totalRounds || this.alive().length <= 1) {
      this.phase = 'matchOver';
      const alive = this.alive();
      if (alive.length === 1) this.matchWinnerId = alive[0].id;
      else {
        const best = Math.max(...alive.map(p => p.score));
        const top = alive.filter(p => p.score === best);
        this.matchWinnerId = top.length === 1 ? top[0].id : null; // tie = draw
      }
      this.log.push(this.matchWinnerId
        ? `👑 ${this.person(this.matchWinnerId).name} كسب الماتش بـ${this.person(this.matchWinnerId).score} نقطة!`
        : '🤝 الماتش خلص تعادل في النقط');
      return [{ type: 'hotMatchOver', winnerId: this.matchWinnerId }];
    }
    this.round++;
    this.seatQueue = this.alive().map(p => p.id);
    this.log.push(`🔁 راوند ${this.round}/${this.totalRounds} — اللي لسه مخفيين يكملوا`);
    return this._startSeat();
  }

  /** Host/referee advances to the next seat (or next round / match end). */
  nextSeat(byId, isHost) {
    if (this.phase !== 'seatOver') return this._err('الكرسي لسه مخلصش');
    if (!this._isReferee(byId) && !isHost) return this._err('الحكم أو الهوست بس');
    return this._ok(this._startSeat());
  }

  removePlayer(playerId, reason = 'left') {
    const p = this.person(playerId);
    if (!p || p.removed) return this._err('not found');
    p.removed = true;
    const events = [{ type: 'hotPlayerLeft', playerId, name: p.name, reason }];
    this.log.push(`🚪 ${p.name} خرج من اللعبة`);
    if (this.phase === 'playing') {
      if (playerId === this.hotSeatId) {
        // Seat is empty: reveal and move on, nobody scores.
        const r = this._endSeat('caught', null, `🚪 ${p.name} خرج من الكرسي — الكلمة كانت «${this.word.name}»`);
        events.push(...r.events);
      } else if (playerId === this.askerId && !this.pending) {
        this._advanceAsker();
        events.push({ type: 'hotAskerTurn', askerId: this.askerId });
      }
      if (this.phase === 'playing' && this.alive().length <= 1) {
        this.phase = 'matchOver';
        this.matchWinnerId = this.alive().length ? this.alive()[0].id : null;
        events.push({ type: 'hotMatchOver', winnerId: this.matchWinnerId });
      }
    }
    return this._ok(events);
  }

  _report() {
    return {
      game: 'hotseat', category: this.category, categoryLabel: this.categoryLabel,
      phase: this.phase, round: this.round, totalRounds: this.totalRounds,
      seatSeconds: this.seatSeconds,
      hotSeatId: this.hotSeatId, askerId: this.askerId,
      timerEndsAt: this.timerEndsAt, timerPausedMs: this.timerPausedMs, serverNow: this.now(),
      pending: this.pending ? { kind: this.pending.kind, byId: this.pending.byId, text: this.pending.text, status: this.pending.status } : null,
      players: this.players().map(p => ({
        id: p.id, name: p.name, score: p.score, out: p.out,
        survived: p.survived, guessedRight: p.guessedRight,
        guessesLeft: this.guessedBy.has(p.id) ? 0 : 1,
      })),
      referee: this.refereeId ? (this.person(this.refereeId)?.name || '') : null,
      spectators: this.people.filter(p => p.role === 'spectator' && !p.removed).map(p => p.name),
      questionLog: this.questionLog,
      seatResult: this.seatResult, matchWinnerId: this.matchWinnerId,
      revealed: this.phase === 'playing' ? null : this.revealed,
      log: this.log.slice(-30),
    };
  }

  /** Host display screen: report ONLY — never the word or its picture. */
  publicState() { return this._report(); }

  stateFor(playerId) {
    const p = this.person(playerId);
    const st = this._report();
    st.you = p ? { id: p.id, name: p.name, role: p.role } : null;
    if (!p) return st;
    // Word visible to: the hot seat (to answer), referee, spectators.
    // Askers never see it while the seat is live.
    if (p.role === 'referee' || p.role === 'spectator' || playerId === this.hotSeatId) {
      st.word = { name: this.word.name, img: this.word.img || null };
    }
    return st;
  }
}

module.exports = { HotSeatGame, normalizeText, SURVIVE_POINTS, GUESS_POINTS };
