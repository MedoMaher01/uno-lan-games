'use strict';
/**
 * Guess — لعبة التخمين (Maro's spec, 21 Dec 2026).
 *
 * Two sides (A / B). Each side HOLDS a secret picture that the other side
 * must guess by asking yes/no questions:
 *   - solo mode: 1 player vs 1 player.
 *   - team mode: team A vs team B (any member may ask/answer for the side).
 * Roles: 'player' | 'referee' | 'spectator'. Exactly one referee runs the
 * match: confirms/rejects questions (a question may never be asked twice —
 * exact repeats are auto-rejected by the engine, paraphrases are the
 * referee's call), starts the 5-second pressure timer, judges guesses,
 * and can end a round manually.
 *
 * Visibility (enforced here, server-side):
 *   - A player sees ONLY the picture their own side holds (the one the
 *     opponent must guess) so they can answer. Never their own target.
 *   - Referee + spectators see both pictures and both names.
 *   - publicState() (host display screen) NEVER contains pictures or names
 *     while a round is live — only the report: scores, question log,
 *     cards, timer, whose turn. Names are revealed in the report only
 *     after the round ends.
 *
 * Cards — one of each per side for the WHOLE match:
 *   - 'hint':   force the opponent to give a written hint.
 *   - 'triple': ask 3 questions in a row (turn does not pass between them).
 * Scoring: a correct guess ends the round and scores
 *   max(10, 100 - 5 * questions the side asked this round).
 * Final guesses per side per round are host-chosen (maxGuesses, e.g. 3 or
 * 5): a wrong guess burns one attempt and costs the turn; a side with no
 * attempts left can only ask questions, and if BOTH sides run out the
 * round ends with no winner. Scores accumulate across rounds; after the
 * host-chosen number of rounds the higher total wins (tie = draw).
 * Timer: the referee starts a 5s pressure timer on the asking side; if it
 * expires before a question/guess is submitted, the turn passes. The
 * referee may PAUSE it (e.g. the player is mid-typing) and resume it —
 * the remaining time is preserved, the question is not lost.
 */

const PRESSURE_MS = 5000;
const BASE_POINTS = 100, QUESTION_COST = 5, MIN_POINTS = 10;

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
/** Normalize a question for exact-repeat detection (Arabic-friendly). */
function normalizeQuestion(q) {
  return String(q || '')
    .toLowerCase()
    .replace(/[ً-ٰٟ]/g, '')        // Arabic diacritics
    .replace(/[إأآا]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[؟?.,!،؛:؛"'«»()\-–—_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
const other = side => (side === 'A' ? 'B' : 'A');

class GuessGame {
  /**
   * @param {Array<{id,name,role:'player'|'referee'|'spectator',team?:'A'|'B'}>} people
   * @param {object} options { mode:'solo'|'team', totalRounds, category, categoryLabel,
   *                           items:[{name,img}], rng, now:()=>ms }
   */
  constructor(people, options = {}) {
    this.rng = options.rng || Math.random;
    this.now = options.now || (() => Date.now());
    this.mode = options.mode === 'team' ? 'team' : 'solo';
    this.totalRounds = Math.max(1, Math.min(Math.floor(+options.totalRounds) || 3, 100));
    this.maxGuesses = Math.max(1, Math.min(Math.floor(+options.maxGuesses) || 3, 20));
    this.category = options.category || 'memes';
    this.categoryLabel = options.categoryLabel || this.category;
    const items = (options.items || []).filter(i => i && i.name && i.img);
    if (items.length < 2) throw new Error('مش كفاية عناصر في التصنيف ده');
    this.deck = shuffle([...items], this.rng);
    this.deckIdx = 0;

    this.people = people.map(p => ({
      id: p.id, name: p.name,
      role: ['player', 'referee', 'spectator'].includes(p.role) ? p.role : 'spectator',
      team: p.team === 'B' ? 'B' : 'A',
      removed: false,
    }));
    const players = this.people.filter(p => p.role === 'player');
    const referees = this.people.filter(p => p.role === 'referee');
    if (referees.length !== 1) throw new Error('لازم حكم واحد بالظبط');
    this.refereeId = referees[0].id;
    if (this.mode === 'solo') {
      if (players.length !== 2) throw new Error('المود الفردي محتاج لاعبين اتنين بالظبط');
      players[0].team = 'A'; players[1].team = 'B';
    } else {
      if (!players.some(p => p.team === 'A') || !players.some(p => p.team === 'B'))
        throw new Error('كل فريق محتاج لاعب واحد على الأقل');
    }

    this.sides = {
      A: { score: 0, roundsWon: 0, cards: { hint: true, triple: true } },
      B: { score: 0, roundsWon: 0, cards: { hint: true, triple: true } },
    };
    this.round = 0;
    this.phase = 'playing'; // playing | roundOver | matchOver
    this.matchWinner = null; // 'A' | 'B' | 'draw'
    this.log = [];
    this.lastEvents = [];
    this.startRound();
  }

  person(id) { return this.people.find(p => p.id === id) || null; }
  sidePlayers(side) { return this.people.filter(p => p.role === 'player' && p.team === side && !p.removed); }
  sideName(side) {
    const ps = this.sidePlayers(side);
    if (this.mode === 'solo') return ps.length ? ps[0].name : (side === 'A' ? 'اللاعب الأول' : 'اللاعب الثاني');
    return side === 'A' ? 'الفريق أ' : 'الفريق ب';
  }
  drawItem() {
    if (this.deckIdx >= this.deck.length) { shuffle(this.deck, this.rng); this.deckIdx = 0; }
    return this.deck[this.deckIdx++];
  }

  startRound() {
    this.round++;
    // A holds itemA (B must guess it), B holds itemB (A must guess it).
    let a = this.drawItem(), b = this.drawItem();
    if (a.name === b.name) b = this.drawItem();
    this.holds = { A: a, B: b };
    this.asking = this.round % 2 === 1 ? 'A' : 'B'; // first asker alternates
    this.pending = null;        // {kind:'question'|'guess', side, byId, text, status:'awaitingReferee'|'awaitingAnswer'}
    this.hintDemand = null;     // side that must write a hint now
    this.tripleLeft = 0;        // extra consecutive questions remaining for asking side
    this.timerEndsAt = null;
    this.timerPausedMs = null;  // remaining ms while referee paused the timer
    this.guessesLeft = { A: this.maxGuesses, B: this.maxGuesses };
    this.questionsAsked = { A: 0, B: 0 };
    this.questionLog = [];      // {side, by, text, answer:null|true|false|'rejected'|'guess-wrong'|'guess-right', round}
    this.askedNormalized = new Set();
    this.hints = [];            // {fromSide, text}
    this.roundWinner = null;
    this.revealed = null;       // {A:name,B:name} after round ends
    this.phase = 'playing';
    const events = [{ type: 'guessRoundStart', round: this.round, asking: this.asking }];
    this.log.push(`🔁 راوند ${this.round}/${this.totalRounds} — ${this.sideName(this.asking)} يبدأ بالأسئلة`);
    this.lastEvents = events;
    return events;
  }

  _err(error) { return { ok: false, error }; }
  _ok(events) { this.lastEvents = events; return { ok: true, events }; }
  _isReferee(id) { return id === this.refereeId && !this.person(id)?.removed; }
  _playerSide(id) {
    const p = this.person(id);
    return p && p.role === 'player' && !p.removed ? p.team : null;
  }

  /** Asking side submits a yes/no question. Referee must confirm it. */
  askQuestion(playerId, text) {
    if (this.phase !== 'playing') return this._err('الراوند مش شغال');
    const side = this._playerSide(playerId);
    if (!side || side !== this.asking) return this._err('مش دورك تسأل');
    if (this.pending) return this._err('فيه سؤال لسه بيتحكم فيه');
    if (this.hintDemand) return this._err('استنى التلميح الأول');
    const q = String(text || '').trim().slice(0, 200);
    if (q.length < 2) return this._err('اكتب السؤال');
    if (this.askedNormalized.has(normalizeQuestion(q)))
      return this._err('السؤال ده اتسأل قبل كده — الأسئلة لازم تكون فريدة 🚫');
    this.pending = { kind: 'question', side, byId: playerId, text: q, status: 'awaitingReferee' };
    this.timerEndsAt = null; this.timerPausedMs = null;
    return this._ok([{ type: 'guessQuestionPending', side, text: q }]);
  }

  /** Asking side submits a guess. Referee judges it. */
  submitGuess(playerId, text) {
    if (this.phase !== 'playing') return this._err('الراوند مش شغال');
    const side = this._playerSide(playerId);
    if (!side || side !== this.asking) return this._err('مش دورك تخمن');
    if (this.pending) return this._err('فيه حاجة لسه بيتحكم فيها');
    if (this.hintDemand) return this._err('استنى التلميح الأول');
    if (this.guessesLeft[side] <= 0) return this._err('خلصت تخميناتك في الراوند ده — اسأل بس 🎯');
    const g = String(text || '').trim().slice(0, 120);
    if (g.length < 1) return this._err('اكتب التخمين');
    this.pending = { kind: 'guess', side, byId: playerId, text: g, status: 'awaitingReferee' };
    this.timerEndsAt = null; this.timerPausedMs = null;
    return this._ok([{ type: 'guessPending', side, text: g }]);
  }

  /** Referee confirms a question (unique) -> answering side must answer. */
  refereeConfirmQuestion(refId) {
    if (!this._isReferee(refId)) return this._err('الحكم بس');
    if (!this.pending || this.pending.kind !== 'question' || this.pending.status !== 'awaitingReferee')
      return this._err('مفيش سؤال مستني تأكيد');
    const p = this.pending;
    this.askedNormalized.add(normalizeQuestion(p.text));
    this.questionsAsked[p.side]++;
    p.status = 'awaitingAnswer';
    this.questionLog.push({ side: p.side, by: this.person(p.byId)?.name || '', text: p.text, answer: null });
    return this._ok([{ type: 'guessQuestionConfirmed', side: p.side, text: p.text }]);
  }

  /** Referee rejects a question (duplicate / invalid). Asker asks again. */
  refereeRejectQuestion(refId) {
    if (!this._isReferee(refId)) return this._err('الحكم بس');
    if (!this.pending || this.pending.kind !== 'question' || this.pending.status !== 'awaitingReferee')
      return this._err('مفيش سؤال مستني تأكيد');
    const p = this.pending;
    this.pending = null;
    this.questionLog.push({ side: p.side, by: this.person(p.byId)?.name || '', text: p.text, answer: 'rejected' });
    this.log.push(`🚫 الحكم رفض سؤال ${this.sideName(p.side)}: «${p.text}»`);
    return this._ok([{ type: 'guessQuestionRejected', side: p.side, text: p.text }]);
  }

  /** Answering side answers yes/no. Turn passes (unless triple card). */
  answerQuestion(playerId, yes) {
    if (this.phase !== 'playing') return this._err('الراوند مش شغال');
    if (!this.pending || this.pending.kind !== 'question' || this.pending.status !== 'awaitingAnswer')
      return this._err('مفيش سؤال مستني إجابة');
    const side = this._playerSide(playerId);
    if (!side || side === this.pending.side) return this._err('الطرف التاني هو اللي يجاوب');
    const p = this.pending;
    this.pending = null;
    const entry = this.questionLog[this.questionLog.length - 1];
    if (entry && entry.text === p.text) entry.answer = !!yes;
    const events = [{ type: 'guessAnswered', side: p.side, text: p.text, answer: !!yes }];
    this._advanceTurn(events);
    return this._ok(events);
  }

  _advanceTurn(events) {
    if (this.tripleLeft > 0) {
      this.tripleLeft--;
      events.push({ type: 'guessTripleContinue', side: this.asking, left: this.tripleLeft });
      return;
    }
    this.asking = other(this.asking);
    events.push({ type: 'guessTurn', asking: this.asking });
  }

  /** Referee judges a guess. Correct ends the round with points. */
  refereeJudgeGuess(refId, correct) {
    if (!this._isReferee(refId)) return this._err('الحكم بس');
    if (!this.pending || this.pending.kind !== 'guess') return this._err('مفيش تخمين مستني حكم');
    const p = this.pending;
    this.pending = null;
    if (!correct) {
      this.guessesLeft[p.side] = Math.max(0, this.guessesLeft[p.side] - 1);
      this.questionLog.push({ side: p.side, by: this.person(p.byId)?.name || '', text: `تخمين: ${p.text}`, answer: 'guess-wrong' });
      this.log.push(`❌ ${this.sideName(p.side)} خمّن «${p.text}» — غلط (باقي ${this.guessesLeft[p.side]} تخمين)`);
      const events = [{ type: 'guessWrong', side: p.side, text: p.text, guessesLeft: this.guessesLeft[p.side] }];
      this.tripleLeft = 0; // a wrong guess burns any triple streak
      if (this.guessesLeft.A <= 0 && this.guessesLeft.B <= 0) {
        const end = this._endRound(null, 0, '🎯 التخمينات خلصت من الطرفين — الراوند من غير فائز');
        return this._ok([...events, ...end.events]);
      }
      this.asking = other(this.asking);
      events.push({ type: 'guessTurn', asking: this.asking });
      return this._ok(events);
    }
    const pts = Math.max(MIN_POINTS, BASE_POINTS - QUESTION_COST * this.questionsAsked[p.side]);
    this.questionLog.push({ side: p.side, by: this.person(p.byId)?.name || '', text: `تخمين: ${p.text}`, answer: 'guess-right' });
    return this._endRound(p.side, pts, `🎯 ${this.sideName(p.side)} عرفها: «${p.text}» (+${pts} نقطة)`);
  }

  /** Use a once-per-match card: 'hint' | 'triple'. Only on your asking turn. */
  useCard(playerId, card) {
    if (this.phase !== 'playing') return this._err('الراوند مش شغال');
    const side = this._playerSide(playerId);
    if (!side || side !== this.asking) return this._err('الكارت يتلعب في دورك بس');
    if (!['hint', 'triple'].includes(card)) return this._err('كارت غير معروف');
    if (!this.sides[side].cards[card]) return this._err('الكارت ده اتستخدم خلاص في الماتش');
    if (this.pending) return this._err('خلّص اللي في إيدك الأول');
    this.sides[side].cards[card] = false;
    if (card === 'hint') {
      this.hintDemand = other(side);
      this.log.push(`💡 ${this.sideName(side)} لعب كارت التلميح — ${this.sideName(other(side))} مجبر يدّي تلميح`);
      return this._ok([{ type: 'guessHintCard', side }]);
    }
    this.tripleLeft = 2; // this question + 2 more in a row = 3
    this.log.push(`🔥 ${this.sideName(side)} لعب كارت الـ3 أسئلة ورا بعض`);
    return this._ok([{ type: 'guessTripleCard', side }]);
  }

  /** The side forced by the hint card writes the hint. */
  giveHint(playerId, text) {
    if (this.phase !== 'playing' || !this.hintDemand) return this._err('مفيش تلميح مطلوب');
    const side = this._playerSide(playerId);
    if (!side || side !== this.hintDemand) return this._err('الطرف التاني هو اللي يدّي التلميح');
    const h = String(text || '').trim().slice(0, 200);
    if (h.length < 1) return this._err('اكتب التلميح');
    this.hints.push({ fromSide: side, text: h });
    this.hintDemand = null;
    this.log.push(`💡 تلميح من ${this.sideName(side)}: «${h}»`);
    return this._ok([{ type: 'guessHintGiven', side, text: h }]);
  }

  /** Referee starts the 5-second pressure timer on the asking side. */
  refereeStartTimer(refId) {
    if (!this._isReferee(refId)) return this._err('الحكم بس');
    if (this.phase !== 'playing' || this.pending || this.hintDemand)
      return this._err('التايمر يشتغل وانت مستني سؤال بس');
    this.timerEndsAt = this.now() + PRESSURE_MS;
    this.timerPausedMs = null;
    return this._ok([{ type: 'guessTimerStart', side: this.asking, endsAt: this.timerEndsAt, ms: PRESSURE_MS }]);
  }
  /** Referee pauses the pressure timer (player is writing the question). */
  refereePauseTimer(refId) {
    if (!this._isReferee(refId)) return this._err('الحكم بس');
    if (!this.timerEndsAt || this.timerPausedMs != null) return this._err('مفيش تايمر شغال يتوقف');
    this.timerPausedMs = Math.max(0, this.timerEndsAt - this.now());
    this.timerEndsAt = null;
    this.log.push('⏸️ الحكم وقّف التايمر');
    return this._ok([{ type: 'guessTimerPaused', side: this.asking, remainingMs: this.timerPausedMs }]);
  }
  /** Referee resumes a paused timer with the preserved remaining time. */
  refereeResumeTimer(refId) {
    if (!this._isReferee(refId)) return this._err('الحكم بس');
    if (this.timerPausedMs == null) return this._err('التايمر مش واقف');
    this.timerEndsAt = this.now() + this.timerPausedMs;
    const ms = this.timerPausedMs;
    this.timerPausedMs = null;
    this.log.push('▶️ الحكم كمّل التايمر');
    return this._ok([{ type: 'guessTimerResumed', side: this.asking, endsAt: this.timerEndsAt, ms }]);
  }
  /** Server calls this when the deadline passes. Turn is lost. */
  expireTimer() {
    if (this.phase !== 'playing' || !this.timerEndsAt || this.now() < this.timerEndsAt)
      return { ok: false, error: 'no timer' };
    this.timerEndsAt = null; this.timerPausedMs = null;
    const lost = this.asking;
    this.tripleLeft = 0;
    this.asking = other(this.asking);
    this.log.push(`⏰ وقت ${this.sideName(lost)} خلص — السؤال راح عليه`);
    return this._ok([{ type: 'guessTimerExpired', side: lost }, { type: 'guessTurn', asking: this.asking }]);
  }

  /** Referee ends the round manually: winnerSide 'A'|'B'|null (no winner). */
  refereeEndRound(refId, winnerSide) {
    if (!this._isReferee(refId)) return this._err('الحكم بس');
    if (this.phase !== 'playing') return this._err('الراوند مش شغال');
    if (winnerSide === 'A' || winnerSide === 'B') {
      const pts = Math.max(MIN_POINTS, BASE_POINTS - QUESTION_COST * this.questionsAsked[winnerSide]);
      return this._endRound(winnerSide, pts, `🏁 الحكم أنهى الراوند لصالح ${this.sideName(winnerSide)} (+${pts})`);
    }
    return this._endRound(null, 0, '🏁 الحكم أنهى الراوند من غير فائز');
  }

  _endRound(winnerSide, pts, logLine) {
    this.pending = null; this.hintDemand = null; this.timerEndsAt = null; this.timerPausedMs = null; this.tripleLeft = 0;
    this.roundWinner = winnerSide;
    if (winnerSide) {
      this.sides[winnerSide].score += pts;
      this.sides[winnerSide].roundsWon++;
    }
    this.revealed = { A: this.holds.A.name, B: this.holds.B.name };
    this.log.push(logLine);
    const events = [{ type: 'guessRoundOver', round: this.round, winner: winnerSide, points: pts, revealed: this.revealed }];
    if (this.round >= this.totalRounds) {
      this.phase = 'matchOver';
      const { A, B } = this.sides;
      this.matchWinner = A.score === B.score ? 'draw' : (A.score > B.score ? 'A' : 'B');
      this.log.push(this.matchWinner === 'draw'
        ? `🤝 الماتش خلص تعادل ${A.score}–${B.score}`
        : `🏆 ${this.sideName(this.matchWinner)} كسب الماتش ${A.score}–${B.score}`);
      events.push({ type: 'guessMatchOver', winner: this.matchWinner });
    } else {
      this.phase = 'roundOver';
    }
    return this._ok(events);
  }

  nextRound(refIdOrHostId, isHost) {
    if (this.phase !== 'roundOver') return this._err('الراوند لسه مخلصش');
    if (!this._isReferee(refIdOrHostId) && !isHost) return this._err('الحكم أو الهوست بس');
    return this._ok(this.startRound());
  }

  removePlayer(playerId, reason = 'left') {
    const p = this.person(playerId);
    if (!p || p.removed) return this._err('not found');
    p.removed = true;
    const events = [{ type: 'guessPlayerLeft', playerId, name: p.name, reason }];
    if (this.phase === 'playing') {
      if (p.role === 'player' && this.sidePlayers(p.team).length === 0) {
        const w = other(p.team);
        const r = this._endRound(w, 0, `🚪 ${this.sideName(p.team)} خرج — ${this.sideName(w)} يكسب الراوند`);
        events.push(...r.events);
        if (this.phase === 'roundOver') { // a side is gone: match cannot continue
          this.phase = 'matchOver';
          this.matchWinner = w;
          events.push({ type: 'guessMatchOver', winner: w });
        }
      } else if (p.role === 'referee') {
        this.log.push('⚠️ الحكم خرج — الماتش واقف لحد ما الهوست يرجع للوبي');
        events.push({ type: 'guessRefereeLeft' });
      }
    }
    return this._ok(events);
  }

  _report() {
    return {
      game: 'guess', mode: this.mode, category: this.category, categoryLabel: this.categoryLabel,
      phase: this.phase, round: this.round, totalRounds: this.totalRounds,
      asking: this.asking, tripleLeft: this.tripleLeft,
      timerEndsAt: this.timerEndsAt, timerPausedMs: this.timerPausedMs, serverNow: this.now(),
      maxGuesses: this.maxGuesses,
      hintDemand: this.hintDemand,
      pending: this.pending ? { kind: this.pending.kind, side: this.pending.side, text: this.pending.text, status: this.pending.status } : null,
      sides: {
        A: { name: this.sideName('A'), score: this.sides.A.score, roundsWon: this.sides.A.roundsWon, cards: { ...this.sides.A.cards }, questions: this.questionsAsked.A, guessesLeft: this.guessesLeft.A, players: this.sidePlayers('A').map(p => p.name) },
        B: { name: this.sideName('B'), score: this.sides.B.score, roundsWon: this.sides.B.roundsWon, cards: { ...this.sides.B.cards }, questions: this.questionsAsked.B, guessesLeft: this.guessesLeft.B, players: this.sidePlayers('B').map(p => p.name) },
      },
      referee: this.person(this.refereeId)?.name || '',
      spectators: this.people.filter(p => p.role === 'spectator' && !p.removed).map(p => p.name),
      questionLog: this.questionLog, hints: this.hints,
      roundWinner: this.roundWinner, matchWinner: this.matchWinner,
      revealed: this.phase === 'playing' ? null : this.revealed,
      log: this.log.slice(-30),
    };
  }

  /** Host display screen: report ONLY — no pictures, no secret names. */
  publicState() { return this._report(); }

  stateFor(playerId) {
    const p = this.person(playerId);
    const st = this._report();
    st.you = p ? { id: p.id, name: p.name, role: p.role, team: p.team } : null;
    if (!p) return st;
    if (p.role === 'referee' || p.role === 'spectator') {
      st.secrets = { A: { ...this.holds.A }, B: { ...this.holds.B } }; // both pictures + names
    } else if (p.role === 'player') {
      // Only the picture MY side holds (opponent guesses it) — to answer.
      st.mySecret = { ...this.holds[p.team] };
    }
    return st;
  }
}

module.exports = { GuessGame, normalizeQuestion, PRESSURE_MS };
