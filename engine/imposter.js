'use strict';
/**
 * «الرسام الدخيل» — Fake Artist (from hazerfazer.com/party rules, 22 Dec 2026).
 *
 * 4–10 players (+ spectators), everyone on their own phone. Every round a
 * secret word reaches every player EXCEPT one imposter (الدخيل) who sees
 * «؟» instead — the category is public, the word is not. Players take turns
 * drawing on ONE shared canvas (each in their own colour) with very little
 * ink per turn (a maximum total line length, enforced by the server), two
 * drawing cycles, then everyone votes on who the imposter is.
 *
 * Scoring:
 *   - Every player who voted for the real imposter: +50.
 *   - Imposter caught (unique top vote) -> one last chance to say the word:
 *     correct guess +100 for the imposter.
 *   - Imposter not caught (wrong top vote or a tie) -> survived: +100.
 * Highest total after the host-chosen rounds wins (tie at the top = draw).
 *
 * Secrecy (server-enforced): the word and the imposter's identity never
 * appear in publicState() (host display shows category + canvas only) nor
 * in the imposter's / spectators' stateFor() until the reveal. In the
 * final-guess phase the imposter is known (they were caught) but the word
 * stays secret until they guess.
 *
 * Word bank: written for this game (the source site's words live on its
 * server behind its paid/protected data, not in public pages) — drawable
 * Arabic words grouped in categories, optional aliases for the final guess.
 */

const BANK = {
  animals: { label: '🦁 حيوانات', words: [
    'أسد', 'فيل', 'زرافة', 'بطريق', 'أخطبوط', 'سلحفاة', 'فراشة', 'نحلة',
    'عنكبوت', ['سمكة قرش', 'قرش'], 'حصان', 'جمل', 'بومة', 'كنغر',
    'دب قطبي', 'ثعلب', 'أرنب', 'قطة', 'كلب', 'بقرة', 'خروف', 'ديك',
    'حوت', 'دولفين',
  ] },
  food: { label: '🍔 أكل وشرب', words: [
    'بيتزا', 'برجر', 'كشري', 'ملوخية', 'بطيخ', 'فراولة', 'موز', 'تفاح',
    'عنب', 'آيس كريم', 'دونات', 'ساندويتش', 'بطاطس محمرة', 'بيضة مقلية',
    'جبنة', 'عيش بلدي', 'طعمية', 'شاورما', 'مكرونة', 'سمك مشوي',
    'فراخ مشوية', 'شاي', 'قهوة', 'تورتة',
  ] },
  places: { label: '🏙️ أماكن ومعالم', words: [
    'هرم', 'برج إيفل', 'منارة', 'قلعة', 'مسجد', 'كنيسة', 'مدرسة', 'مستشفى',
    'مطار', 'محطة قطر', 'شاطئ', 'جزيرة', 'جبل', 'كهف', 'خيمة', 'بيت',
    'عمارة', 'كوبري', 'حديقة', 'سوق', 'مكتبة', 'سينما', 'ملعب', 'مزرعة',
  ] },
  objects: { label: '🧰 أدوات وأشياء', words: [
    'مظلة', ['نضارة شمس', 'نظارة شمس', 'نضارة'], 'ساعة', 'مفتاح', 'مقص',
    'فرشاة أسنان', 'كرسي', 'ترابيزة', 'لمبة', 'مراية', 'شنطة', 'جزمة',
    'قبعة', 'جوانتي', 'تليفون', 'كمبيوتر', 'كاميرا', 'جيتار', 'بيانو',
    'كتاب', 'قلم', 'مسطرة', 'بالونة', 'شمعة',
  ] },
  people: { label: '🎭 مهن وشخصيات', words: [
    'دكتور', 'طباخ', ['رجل مطافي', 'مطافي', 'إطفائي'], 'ظابط', 'رائد فضاء',
    'قرصان', 'ساحر', 'مهرج', 'ملك', 'أميرة', 'فارس', 'نينجا', 'روبوت',
    'مصارع', 'حارس مرمى', 'رسام', 'مغني', 'سباك', 'نجار', 'فلاح', 'صياد',
    'ساعي بريد', 'قاضي', 'عالم',
  ] },
  nature: { label: '🌿 طبيعة وطقس', words: [
    'شمس', 'قمر', 'نجمة', 'سحابة', 'قوس قزح', 'شجرة', 'وردة', 'صبارة',
    'نخلة', 'بركان', 'شلال', 'نهر', 'بحيرة', 'رجل ثلج', 'برق', 'إعصار',
    'كوكب', 'مذنب', 'عباد الشمس', 'ورقة شجر', 'عش', 'خلية نحل',
    'جبل جليد', 'صحرا',
  ] },
  play: { label: '⚽ رياضة ولعب', words: [
    ['كرة قدم', 'كورة', 'كرة'], 'كرة سلة', 'تنس', 'ملاكمة', 'سباحة',
    'بلياردو', 'سكيت بورد', 'شطرنج', 'دومينو', 'طاولة', ['يد تحكم ألعاب', 'يد تحكم', 'دراع بلايستيشن'],
    'كأس بطولة', 'ميدالية', 'صافرة حكم', 'شبكة مرمى', 'مضرب', 'خوذة',
    'زلاجة', 'طيارة ورق', 'يويو', 'مكعبات', 'بازل', 'دمية', 'أرجوحة',
  ] },
  transport: { label: '🚗 مواصلات وتقنية', words: [
    ['عربية', 'سيارة'], 'أتوبيس', 'قطر', 'طيارة', 'مركب', 'سفينة', 'غواصة',
    'هليكوبتر', 'موتوسيكل', 'تكتوك', 'تراكتور', 'عربية إسعاف', 'عربية مطافي',
    'صاروخ', 'قمر صناعي', 'درون', 'لابتوب', 'سماعات', 'ساعة ذكية', 'ريموت',
    'تلاجة', 'غسالة', 'مروحة', 'عربية نقل',
  ] },
};

const CATEGORIES = Object.keys(BANK).map(id => ({ id, label: BANK[id].label, count: BANK[id].words.length }));

// One colour per player (seat order) — strokes are told apart by colour.
const COLORS = ['#e53935', '#1e88e5', '#43a047', '#fb8c00', '#8e24aa',
  '#00acc1', '#d81b60', '#fdd835', '#6d4c41', '#3949ab'];

// Canvas logical space + ink budget per drawing turn (max total line length
// in canvas units — «حبر قليل»: roughly one simple outline, no details).
const CANVAS_W = 1000, CANVAS_H = 750;
const INK_PER_TURN = 1100;
const MAX_POINTS_PER_STROKE = 200;
const MAX_POINTS_PER_TURN = 4000;

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Loose Arabic compare for the final guess: diacritics/tatweel stripped,
 *  إ/أ/آ→ا, ة→ه, ى→ي, leading «ال» ignored on both sides. */
function normalizeWord(s) {
  return String(s || '')
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .trim().replace(/\s+/g, ' ')
    .replace(/^ال/, '');
}

class ImposterGame {
  /**
   * @param {Array<{id,name,role:'player'|'spectator'}>} people
   * @param {object} options { totalRounds, category ('random'|catId),
   *   drawSeconds (per drawing turn, 0 = off), voteSeconds (0 = off),
   *   words (test override: array of word| [word, ...aliases]), rng, now }
   */
  constructor(people, options = {}) {
    this.rng = options.rng || Math.random;
    this.now = options.now || (() => Date.now());
    this.totalRounds = Math.max(1, Math.min(Math.floor(+options.totalRounds) || 3, 100));
    this.drawSeconds = options.drawSeconds == null ? 30
      : Math.max(0, Math.min(Math.floor(+options.drawSeconds) || 0, 1800));
    this.voteSeconds = Math.max(0, Math.min(Math.floor(+options.voteSeconds) || 0, 1800));
    this.category = (options.category && BANK[options.category]) ? options.category : 'random';
    this.categoryLabel = this.category === 'random' ? '🎲 عشوائي' : BANK[this.category].label;

    // Deck of {cat, word, aliases} — shuffled, reshuffled when exhausted.
    let deck = [];
    const norm = (cat, w) => Array.isArray(w)
      ? { cat, word: w[0], aliases: w.slice(1) }
      : { cat, word: w, aliases: [] };
    if (options.words && options.words.length) {
      deck = options.words.map(w => norm('test', w));
    } else {
      const cats = this.category === 'random' ? Object.keys(BANK) : [this.category];
      for (const cat of cats)
        for (const w of BANK[cat].words) deck.push(norm(cat, w));
    }
    this.deck = shuffle(deck, this.rng);
    this.deckIdx = 0;

    let seat = 0;
    this.people = people.map(p => ({
      id: p.id, name: p.name,
      role: p.role === 'spectator' ? 'spectator' : 'player',
      color: p.role === 'spectator' ? null : COLORS[seat++ % COLORS.length],
      removed: false, score: 0, caught: 0, survived: 0, correctVotes: 0, wordGuesses: 0,
    }));
    const n = this.players().length;
    if (n < 4 || n > 10)
      throw new Error('اللعبة محتاجة من 4 لـ10 لاعبين');

    this.round = 0;
    this.phase = 'draw'; // draw | vote | finalGuess | reveal | matchOver
    this.matchWinnerId = null;
    this.drawn = false;
    this.log = [];
    this.history = [];
    this.lastImposterId = null;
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

  _nextWord() {
    if (this.deckIdx >= this.deck.length) {
      shuffle(this.deck, this.rng);
      this.deckIdx = 0;
    }
    return this.deck[this.deckIdx++];
  }

  _startRound() {
    const ps = this.players();
    this.round++;
    this.entry = this._nextWord();
    // Pick the imposter — avoid the same person twice in a row when possible.
    let pool = ps.filter(p => p.id !== this.lastImposterId);
    if (!pool.length) pool = ps;
    this.imposterId = pool[Math.floor(this.rng() * pool.length)].id;
    this.lastImposterId = this.imposterId;
    // Drawing order: seat order rotated by a random start, two cycles.
    const start = Math.floor(this.rng() * ps.length);
    this.order = ps.map((_, i) => ps[(start + i) % ps.length].id);
    this.cycle = 1;              // 1 | 2 (جولتين رسم)
    this.turnIdx = 0;            // index into this.order
    this.strokes = [];           // {playerId, color, points:[[x,y],...]}
    this.votes = {};             // voterId -> targetId
    this.lastResult = null;
    this.finalGuess = null;      // imposter's last-chance guess text
    this._beginTurn();
    this.phase = 'draw';
    this.log.push(`🎨 جولة ${this.round} من ${this.totalRounds} — التصنيف: ${BANK[this.entry.cat] ? BANK[this.entry.cat].label : this.categoryLabel}… الكلمة وصلت للكل ما عدا رسام دخيل واحد شاف «؟»! ارسموا بالدور بحبر قليل، جولتين رسم وبعدين التصويت`);
    return [{ type: 'imposterRoundStart', round: this.round }];
  }

  _beginTurn() {
    this.inkUsed = 0;
    this.pointsThisTurn = 0;
    this.lastPoint = null; // pen position for continuous-stroke ink counting
    this._armTimer(this.drawSeconds);
  }
  turnId() {
    if (this.phase !== 'draw') return null;
    // Skip removed players in the order without mutating it mid-report.
    for (let k = 0; k < this.order.length; k++) {
      const id = this.order[(this.turnIdx + k) % this.order.length];
      const p = this.person(id);
      if (p && !p.removed) return id;
    }
    return null;
  }
  inkLeft() { return Math.max(0, INK_PER_TURN - this.inkUsed); }

  /**
   * One batched segment of the current drawer's stroke. Points are in
   * canvas units (0..1000 × 0..750). `start` = pen just touched down (no
   * ink for the jump from the previous position). Ink = total drawn line
   * length; the segment is truncated at the ink limit and the turn then
   * ends automatically. Returns events; `turnChanged` tells the server a
   * full state broadcast is needed (otherwise events-only is enough).
   */
  stroke(playerId, points, start) {
    if (this.phase !== 'draw') return this._err('مش وقت الرسم دلوقتي');
    if (playerId !== this.turnId()) return this._err('مش دورك في الرسم 🎨');
    if (!Array.isArray(points) || !points.length) return this._err('مفيش خط اترسم');
    if (points.length > MAX_POINTS_PER_STROKE) points = points.slice(0, MAX_POINTS_PER_STROKE);
    if (this.pointsThisTurn >= MAX_POINTS_PER_TURN) return this._err('الحبر خلص 🖋️');
    const clean = [];
    for (const pt of points) {
      if (!Array.isArray(pt) || pt.length < 2) continue;
      const x = +pt[0], y = +pt[1];
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      clean.push([Math.max(0, Math.min(CANVAS_W, Math.round(x))),
                  Math.max(0, Math.min(CANVAS_H, Math.round(y)))]);
    }
    if (!clean.length) return this._err('مفيش خط اترسم');

    const accepted = [];
    let prev = start ? null : this.lastPoint;
    for (const pt of clean) {
      if (prev) {
        const len = Math.hypot(pt[0] - prev[0], pt[1] - prev[1]);
        const left = this.inkLeft();
        if (len > left) {
          // Truncate the final segment exactly at the ink limit.
          if (left > 0 && len > 0) {
            const t = left / len;
            if (!accepted.length) accepted.push(prev); // keep the line connected
            accepted.push([Math.round(prev[0] + (pt[0] - prev[0]) * t),
                           Math.round(prev[1] + (pt[1] - prev[1]) * t)]);
            this.inkUsed = INK_PER_TURN;
          }
          break;
        }
        this.inkUsed += len;
      }
      accepted.push(pt);
      prev = pt;
      if (this.inkLeft() <= 0) break;
    }
    if (!accepted.length) return this._err('الحبر خلص 🖋️');
    this.pointsThisTurn += accepted.length;
    this.lastPoint = accepted[accepted.length - 1];
    const drawer = this.person(playerId);
    const seg = { playerId, color: drawer.color, points: accepted };
    this.strokes.push(seg);
    const events = [{ type: 'imposterStroke', ...seg, inkLeft: this.inkLeft(), inkTotal: INK_PER_TURN }];
    let turnChanged = false;
    if (this.inkLeft() <= 0) {
      this.log.push(`🖋️ حبر ${drawer.name} خلص — الدور اللي بعده`);
      events.push(...this._advanceTurn());
      turnChanged = true;
    }
    const r = this._ok(events);
    r.turnChanged = turnChanged;
    return r;
  }

  /** Drawer ends their turn early (ink left unused is fine — bluff!). */
  endTurn(playerId) {
    if (this.phase !== 'draw') return this._err('مش وقت الرسم دلوقتي');
    if (playerId !== this.turnId()) return this._err('مش دورك في الرسم 🎨');
    return this._ok(this._advanceTurn());
  }

  _advanceTurn() {
    // Move to the next alive player in order; after the last one, cycle 2;
    // after cycle 2, voting.
    const n = this.order.length;
    for (let step = 1; step <= n; step++) {
      const idx = this.turnIdx + step;
      if (idx >= n) break;
      const p = this.person(this.order[idx]);
      if (p && !p.removed) {
        this.turnIdx = idx;
        this._beginTurn();
        return [{ type: 'imposterTurn', turnId: this.turnId(), cycle: this.cycle }];
      }
    }
    if (this.cycle < 2) {
      this.cycle = 2;
      this.turnIdx = 0;
      // First alive player of cycle 2 (order[0] may have left).
      while (this.turnIdx < n && (!this.person(this.order[this.turnIdx]) || this.person(this.order[this.turnIdx]).removed))
        this.turnIdx++;
      if (this.turnIdx < n) {
        this._beginTurn();
        this.log.push('🎨 جولة الرسم التانية — كمّلوا اللوحة بحبر قليل برضه');
        return [{ type: 'imposterTurn', turnId: this.turnId(), cycle: this.cycle }];
      }
    }
    return this._startVote();
  }

  _startVote() {
    this.phase = 'vote';
    this.votes = {};
    this._armTimer(this.voteSeconds);
    this.log.push('🗳️ خلص الرسم — صوّتوا: مين الرسام الدخيل اللي مكنش عارف الكلمة؟');
    return [{ type: 'imposterVoteStart', round: this.round }];
  }

  /** Vote for the imposter. Locked, no self-vote, imposter votes too. */
  vote(playerId, targetId) {
    if (this.phase !== 'vote') return this._err('مش وقت التصويت');
    const p = this.person(playerId);
    if (!p || p.role !== 'player' || p.removed) return this._err('اللاعبين بس بيصوتوا');
    const t = this.person(targetId);
    if (!t || t.role !== 'player' || t.removed) return this._err('اختار لاعب موجود');
    if (targetId === playerId) return this._err('مينفعش تصوت على نفسك');
    if (playerId in this.votes) return this._err('صوّتت خلاص في الجولة دي 🔒');
    this.votes[playerId] = targetId;
    const events = [{ type: 'imposterVoted', playerId }];
    if (this.players().every(x => x.id in this.votes)) events.push(...this._resolveVote());
    return this._ok(events);
  }

  _resolveVote() {
    this._clearTimer();
    const counts = {};
    for (const target of Object.values(this.votes)) counts[target] = (counts[target] || 0) + 1;
    const max = Math.max(0, ...Object.values(counts));
    const top = Object.keys(counts).filter(id => counts[id] === max && max > 0);
    const accusedId = top.length === 1 ? top[0] : null; // tie / no votes = nobody accused
    const caught = accusedId === this.imposterId;
    const imposter = this.person(this.imposterId);
    const correctVoters = Object.keys(this.votes).filter(id => this.votes[id] === this.imposterId);
    for (const id of correctVoters) {
      const v = this.person(id);
      if (v) { v.score += 50; v.correctVotes++; }
    }
    this.lastResult = {
      round: this.round, imposterId: this.imposterId, accusedId, caught,
      word: this.entry.word, categoryLabel: BANK[this.entry.cat] ? BANK[this.entry.cat].label : this.categoryLabel,
      counts, correctVoters, finalGuess: null, guessCorrect: null, guessAccepted: false,
    };
    if (caught) {
      imposter.caught++;
      this.phase = 'finalGuess';
      this.log.push(`🚨 اتكشف! ${imposter.name} هو الرسام الدخيل — اللي صوتوا عليه صح خدوا +50. بس لسه له فرصة أخيرة: يقول الكلمة وياخد +100 🎯`);
      return [{ type: 'imposterCaught', imposterId: this.imposterId, correctVoters }];
    }
    imposter.score += 100;
    imposter.survived++;
    this.phase = 'reveal';
    this.history.push({ ...this.lastResult, votes: { ...this.votes } });
    this.log.push(`😎 ${imposter.name} نجا واندمج! كان الدخيل والكلمة «${this.entry.word}» — خد +100${correctVoters.length ? '، واللي صوتوا عليه صح خدوا +50' : ''}`);
    return [{ type: 'imposterReveal', ...this.lastResult }];
  }

  /** The caught imposter's one last guess at the secret word. */
  guessWord(playerId, text) {
    if (this.phase !== 'finalGuess') return this._err('مش وقت التخمين الأخير');
    if (playerId !== this.imposterId) return this._err('الدخيل المكشوف بس اللي يخمن الكلمة');
    const t = String(text || '').trim().slice(0, 60);
    if (!t) return this._err('اكتب الكلمة اللي بتخمنها');
    return this._ok(this._finishGuess(t));
  }

  _finishGuess(text) {
    this._clearTimer();
    const imposter = this.person(this.imposterId);
    const guess = normalizeWord(text);
    const correct = !!guess && [this.entry.word, ...this.entry.aliases]
      .some(w => normalizeWord(w) === guess);
    this.finalGuess = text || null;
    this.lastResult.finalGuess = this.finalGuess;
    this.lastResult.guessCorrect = correct;
    if (correct) { imposter.score += 100; imposter.wordGuesses++; }
    this.phase = 'reveal';
    this.history.push({ ...this.lastResult, votes: { ...this.votes } });
    this.log.push(correct
      ? `🎯 ${imposter.name} قال الكلمة صح: «${this.entry.word}» — خد +100 رغم إنه اتكشف!`
      : `❌ ${imposter.name} خمّن «${text || '—'}» وغلط — الكلمة كانت «${this.entry.word}»`);
    return [{ type: 'imposterReveal', ...this.lastResult }];
  }

  /** Host accepts a near-miss final guess (spelling / synonym) after reveal. */
  hostAcceptGuess(isHost) {
    if (!isHost) return this._err('الهوست بس');
    if (this.phase !== 'reveal' || !this.lastResult || !this.lastResult.caught
      || this.lastResult.guessCorrect || this.lastResult.guessAccepted || !this.lastResult.finalGuess)
      return this._err('مفيش تخمين أخير يتحسب صح دلوقتي');
    const imposter = this.person(this.imposterId);
    imposter.score += 100;
    imposter.wordGuesses++;
    this.lastResult.guessAccepted = true;
    const h = this.history[this.history.length - 1];
    if (h && h.round === this.round) h.guessAccepted = true;
    this.log.push(`✅ الهوست حسب تخمين ${imposter.name} «${this.lastResult.finalGuess}» صح — +100`);
    return this._ok([{ type: 'imposterGuessAccepted', imposterId: this.imposterId }]);
  }

  /** Host/display moves reveal -> next round (or match over). */
  nextRound(playerId, isHost) {
    if (this.phase !== 'reveal') return this._err('لسه الجولة مخلصتش');
    if (!isHost) return this._err('الهوست بس يبدأ الجولة اللي بعدها');
    if (this.round >= this.totalRounds || this.players().length < 4) {
      this.phase = 'matchOver';
      const ps = this.players();
      const best = ps.length ? Math.max(...ps.map(p => p.score)) : 0;
      const top = ps.filter(p => p.score === best);
      this.matchWinnerId = top.length === 1 ? top[0].id : null;
      this.drawn = top.length !== 1;
      this.log.push(this.matchWinnerId
        ? `🏁 خلصت الجولات — 👑 ${this.person(this.matchWinnerId).name} كسب بـ${best} نقطة!`
        : `🏁 خلصت الجولات — 🤝 تعادل على القمة بـ${best} نقطة`);
      return this._ok([{ type: 'imposterMatchOver', winnerId: this.matchWinnerId, drawn: this.drawn }]);
    }
    return this._ok(this._startRound());
  }

  /** Server timer expiry: drawing turn skips, vote resolves as cast. */
  expireTimer() {
    if (!this.timerEndsAt || this.now() < this.timerEndsAt)
      return { ok: false, error: 'no timer' };
    if (this.phase === 'draw') {
      const drawer = this.person(this.turnId());
      this.log.push(`⏰ وقت رسم ${drawer ? drawer.name : ''} خلص — الدور اللي بعده`);
      return this._ok(this._advanceTurn());
    }
    if (this.phase === 'vote') {
      this.log.push('⏰ وقت التصويت خلص — بنحسم بالأصوات اللي اتسجلت');
      return this._ok(this._resolveVote());
    }
    return { ok: false, error: 'no timer' };
  }

  pauseTimer(isHost) {
    if (!isHost) return this._err('الهوست بس');
    if (!this.timerEndsAt || this.timerPausedMs != null) return this._err('مفيش تايمر شغال يتوقف');
    this.timerPausedMs = Math.max(0, this.timerEndsAt - this.now());
    this.timerEndsAt = null;
    this.log.push('⏸️ التايمر وقف');
    return this._ok([{ type: 'imposterTimerPaused', remainingMs: this.timerPausedMs }]);
  }
  resumeTimer(isHost) {
    if (!isHost) return this._err('الهوست بس');
    if (this.timerPausedMs == null) return this._err('التايمر مش واقف');
    this.timerEndsAt = this.now() + this.timerPausedMs;
    const ms = this.timerPausedMs;
    this.timerPausedMs = null;
    this.log.push('▶️ التايمر كمّل');
    return this._ok([{ type: 'imposterTimerResumed', endsAt: this.timerEndsAt, ms }]);
  }

  /** Host force-advances a stuck phase. */
  hostAdvance(isHost) {
    if (!isHost) return this._err('الهوست بس');
    if (this.phase === 'draw') {
      this.log.push('⏭️ الهوست عدّى دور الرسم');
      return this._ok(this._advanceTurn());
    }
    if (this.phase === 'vote') return this._ok(this._resolveVote());
    if (this.phase === 'finalGuess') {
      this.log.push('⏭️ الهوست أنهى التخمين الأخير من غير إجابة');
      return this._ok(this._finishGuess(''));
    }
    if (this.phase === 'reveal') return this.nextRound(null, true);
    return this._err('مفيش حاجة تتقدم دلوقتي');
  }

  removePlayer(playerId, reason = 'left') {
    const p = this.person(playerId);
    if (!p || p.removed) return this._err('not found');
    const wasTurn = this.phase === 'draw' && this.turnId() === playerId;
    p.removed = true;
    const events = [{ type: 'imposterPlayerLeft', playerId, name: p.name, reason }];
    this.log.push(`🚪 ${p.name} خرج من اللعبة`);
    if (this.phase === 'matchOver') return this._ok(events);
    const ps = this.players();
    if (ps.length < 4) {
      this.phase = 'matchOver';
      const best = ps.length ? Math.max(...ps.map(x => x.score)) : 0;
      const top = ps.filter(x => x.score === best);
      this.matchWinnerId = top.length === 1 ? top[0].id : null;
      this.drawn = top.length !== 1;
      if (this.matchWinnerId) this.log.push(`👑 ${this.person(this.matchWinnerId).name} كسب بالنقط (${best}) — اللاعبين بقوا أقل من 4`);
      events.push({ type: 'imposterMatchOver', winnerId: this.matchWinnerId, drawn: this.drawn });
      return this._ok(events);
    }
    // The imposter left before being caught: the round is void — restart it.
    if (playerId === this.imposterId && (this.phase === 'draw' || this.phase === 'vote')) {
      this.log.push('🔁 الدخيل خرج في نص الجولة — الجولة اتلغت وبنبدأها من جديد بكلمة جديدة');
      this.round--;
      events.push(...this._startRound());
      return this._ok(events);
    }
    // Caught imposter left during the final guess: reveal as a failed guess.
    if (playerId === this.imposterId && this.phase === 'finalGuess') {
      events.push(...this._finishGuess(''));
      return this._ok(events);
    }
    if (wasTurn) events.push(...this._advanceTurn());
    else if (this.phase === 'vote' && ps.every(x => x.id in this.votes))
      events.push(...this._resolveVote());
    return this._ok(events);
  }

  _report() {
    const nameOf = id => (this.person(id) || {}).name || '';
    const revealed = this.phase === 'reveal' || this.phase === 'matchOver';
    const imposterKnown = revealed || this.phase === 'finalGuess';
    return {
      game: 'imposter', phase: this.phase, round: this.round, totalRounds: this.totalRounds,
      category: this.category, categoryLabel: this.categoryLabel,
      roundCategoryLabel: BANK[this.entry.cat] ? BANK[this.entry.cat].label : this.categoryLabel,
      drawSeconds: this.drawSeconds, voteSeconds: this.voteSeconds,
      cycle: this.cycle, turnId: this.turnId(),
      inkLeft: Math.round(this.inkLeft()), inkTotal: INK_PER_TURN,
      canvasW: CANVAS_W, canvasH: CANVAS_H,
      strokes: this.strokes,
      // Word + imposter are secret until the reveal (imposter identity is
      // public in finalGuess — they were caught — the word still is not).
      word: revealed && this.lastResult ? this.lastResult.word : null,
      imposterId: imposterKnown && this.lastResult ? this.lastResult.imposterId : null,
      votes: revealed ? { ...this.votes } : {},
      votedIds: Object.keys(this.votes),
      timerEndsAt: this.timerEndsAt, timerPausedMs: this.timerPausedMs, serverNow: this.now(),
      players: this.players().map(p => ({
        id: p.id, name: p.name, color: p.color, score: p.score,
        caught: p.caught, survived: p.survived,
        correctVotes: p.correctVotes, wordGuesses: p.wordGuesses,
      })),
      spectators: this.people.filter(p => p.role === 'spectator' && !p.removed).map(p => p.name),
      lastResult: revealed ? this.lastResult
        : this.phase === 'finalGuess' && this.lastResult
          ? { ...this.lastResult, word: null } : null,
      history: this.history.slice(-10).map(h => ({
        round: h.round, imposterName: nameOf(h.imposterId),
        accusedName: h.accusedId ? nameOf(h.accusedId) : null, caught: h.caught,
        word: h.word, categoryLabel: h.categoryLabel,
        finalGuess: h.finalGuess, guessCorrect: h.guessCorrect, guessAccepted: h.guessAccepted,
      })),
      matchWinnerId: this.matchWinnerId, drawn: this.drawn,
      log: this.log.slice(-30),
    };
  }
  publicState() { return this._report(); }
  stateFor(playerId) {
    const p = this.person(playerId);
    const st = this._report();
    st.you = p ? { id: p.id, name: p.name, role: p.role, color: p.color } : null;
    // Your word only: everyone sees it except the imposter («؟») and
    // spectators (nothing until the reveal).
    const isPlayer = p && p.role === 'player' && !p.removed;
    st.isImposter = !!(isPlayer && playerId === this.imposterId && this.phase !== 'matchOver');
    st.yourWord = (isPlayer && playerId !== this.imposterId && this.phase !== 'matchOver')
      ? this.entry.word : null;
    st.yourVote = this.votes[playerId] ?? null;
    return st;
  }
}

module.exports = { ImposterGame, BANK, CATEGORIES, COLORS, CANVAS_W, CANVAS_H, INK_PER_TURN, normalizeWord };
