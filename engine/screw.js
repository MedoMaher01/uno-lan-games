'use strict';
/**
 * سكرو — Screw (Yahya Azzam's Egyptian card game).
 * Pure authoritative engine, no I/O. Driven by a deck config
 * ({ cardType: count }) so the host can customise every card's copies.
 *
 * Core (all versions): each player holds 4 face-down cards and may peek 2 at
 * the start. On your turn pick ONE of three options:
 *   1) draw from the deck (you see it): swap it into your hand (the swapped-out
 *      card goes face-up to the discard pile), throw it away, or — if it is a
 *      command card — ACTIVATE its power (commands only work from a deck draw).
 *   2) take the face-up top discard and swap it into your hand.
 *   3) بصرة (basra): throw one of your cards whose value equals the top
 *      discard's value (red Screw ↔ green Screw also match each other).
 * Or call سكرو (Screw) instead of playing: you sit out, everyone else gets one
 * last turn, then all hands are revealed. Lowest total scores 0 for the round;
 * everyone else scores their total. CLASSIC-family only: if the Screw caller
 * is not among the lowest, the caller's round score is DOUBLED.
 * A hand emptied by basra/give/boom = forced Screw (that player is the caller).
 *
 * Versions: classic | harami (الحرامي — Thief card) | saheb (صاحب صاحبه —
 * Ping/Pong team skips) | oscar (أوسكار — Boom / Life Jacket / Oscar's Scream)
 * | mesaharaty (المسحراتي — Ramadan version: Mesaharaty/Khashaf/Madfaa cards,
 *   and the Thief card is present but chained up — completely inert).
 */

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ---------------------------------------------------------------------------
// Card catalogue. `value` = points when held at round end. `command` = power
// that can be activated ONLY when the card is drawn from the deck.
// ---------------------------------------------------------------------------
const CARD_TYPES = {
  num1:        { kind: 'num', value: 1,  ar: 'واحد',        en: 'One' },
  num2:        { kind: 'num', value: 2,  ar: 'اتنين',        en: 'Two' },
  num3:        { kind: 'num', value: 3,  ar: 'تلاتة',        en: 'Three' },
  num4:        { kind: 'num', value: 4,  ar: 'أربعة',        en: 'Four' },
  num5:        { kind: 'num', value: 5,  ar: 'خمسة',         en: 'Five' },
  num6:        { kind: 'num', value: 6,  ar: 'ستة',          en: 'Six' },
  cmd7:        { kind: 'cmd', value: 10, cmd: 'peekOwn',   ar: '٧ — شوف كارت من كروتك',   en: '7 · Peek your own card' },
  cmd8:        { kind: 'cmd', value: 10, cmd: 'peekOwn',   ar: '٨ — شوف كارت من كروتك',   en: '8 · Peek your own card' },
  cmd9:        { kind: 'cmd', value: 10, cmd: 'peekOther', ar: '٩ — شوف كارت عند لاعب تاني', en: '9 · Peek another player\'s card' },
  cmd10:       { kind: 'cmd', value: 10, cmd: 'peekOther', ar: '١٠ — شوف كارت عند لاعب تاني', en: '10 · Peek another player\'s card' },
  cmdSwap:     { kind: 'cmd', value: 10, cmd: 'swap',      ar: 'خد وهات — بدّل عمياني',   en: 'Take & Give · blind swap' },
  cmdGive:     { kind: 'cmd', value: 10, cmd: 'give',      ar: 'خد بس — ادّي كارت لحد',   en: 'Just Take · give a card away' },
  cmdPeekAll:  { kind: 'cmd', value: 10, cmd: 'peekAll',   ar: 'كعب داير — شوف كارت عند الكل', en: 'Round Heel · peek one card of everyone' },
  cmdBasra:    { kind: 'cmd', value: 10, cmd: 'basra',     ar: 'بصرة — ارمي أي كارت',     en: 'Basra · discard any card' },
  cmdKingSwap: { kind: 'cmd', value: 10, cmd: 'kingSwap',  ar: 'كين سواب — شوف وبدّل',    en: 'King Swap · look, then swap' },
  cmdWild:     { kind: 'cmd', value: 10, cmd: 'wild',      ar: 'على كيفك — أي أمر يعجبك',  en: 'As You Like · any command' },
  plus20:      { kind: 'special', value: 20,  ar: 'زائد عشرين',   en: 'Plus Twenty' },
  minus1:      { kind: 'special', value: -1,  ar: 'سالب واحد',    en: 'Minus One' },
  screwRed:    { kind: 'special', value: 25,  ar: 'سكرو أحمر',   en: 'Red Screw' },
  screwGreen:  { kind: 'special', value: 0,   ar: 'سكرو أخضر',   en: 'Green Screw' },
  thief:       { kind: 'special', value: 10,  ar: 'الحرامي',      en: 'The Thief' },
  ping:        { kind: 'cmd', value: 10, cmd: 'ping', ar: 'بينج — فوّت دور خصم',   en: 'Ping · skip an opponent' },
  pong:        { kind: 'cmd', value: 10, cmd: 'pong', ar: 'بونج — فوّت دور خصمين', en: 'Pong · skip two opponents' },
  boom:        { kind: 'special', value: 10,  ar: 'البوم — لغم',  en: 'Boom · the mine' },
  lifeJacket:  { kind: 'special', value: 0,   ar: 'اللايف جاكت',  en: 'Life Jacket' }, // value is dynamic, see handTotal()
  oscarScream: { kind: 'special', value: 10,  ar: 'صرخة أوسكار',  en: 'Oscar\'s Scream' },
  mesaharaty:  { kind: 'cmd', value: 10, cmd: 'mesaharaty', ar: 'المسحراتي — سكرو إجباري', en: 'Mesaharaty · instant forced Screw' },
  khashaf:     { kind: 'cmd', value: 10, cmd: 'khashaf', ar: 'الخشاف — اسحب ٤ واختار ١', en: 'Khashaf · draw 4, keep 1' },
  madfaa:      { kind: 'cmd', value: 10, cmd: 'madfaa', ar: 'المدفع — اكشف ورق لاعب', en: 'The Cannon · reveal a player\'s cards' },
};

const COMMANDS = ['peekOwn', 'peekOther', 'swap', 'give', 'peekAll', 'basra', 'kingSwap', 'ping', 'pong'];

// Deck presets per version. All counts are host-editable, and for 5+ players
// the preset is automatically DOUBLED ("كوتشينتين" — the show's own rule)
// unless the host supplied an explicit deck config.
//
// CLASSIC_DECK is the EXACT deck shown in the official rules video
// (frames-sheet: «أربعة كروت من كل رقم» for 1-6 and 7-10, خد وهات x4,
// كعب داير x2, البصرة x2, +20 x4, -1 x1, سكرو أحمر x2, سكرو أخضر x2 — 57
// cards, and NO خد بس / كين سواب / على كيفك in the classic deck).
const CLASSIC_DECK = {
  num1: 4, num2: 4, num3: 4, num4: 4, num5: 4, num6: 4,
  cmd7: 4, cmd8: 4, cmd9: 4, cmd10: 4,
  cmdSwap: 4, cmdPeekAll: 2, cmdBasra: 2,
  plus20: 4, minus1: 1, screwRed: 2, screwGreen: 2,
};
// Base deck for the season-2 family (Harami / Saheb / Oscar / Mesaharaty).
// Counts grounded in the videos where stated (King Swap x1, خد بس x1,
// خد وهات >=3, numbers >=4 — see RULES-SPEC.md); the rest are documented
// assumptions.
const BASE_DECK = {
  num1: 4, num2: 4, num3: 4, num4: 4, num5: 4, num6: 4,
  cmd7: 2, cmd8: 2, cmd9: 2, cmd10: 2,
  cmdSwap: 3, cmdGive: 1, cmdPeekAll: 2, cmdBasra: 3, cmdKingSwap: 1, cmdWild: 1,
  plus20: 3, minus1: 2, screwRed: 1, screwGreen: 1,
};
const VERSIONS = {
  classic:    { ar: 'سكرو كلاسيك',        en: 'Classic',        icon: '🃏', deck: { ...CLASSIC_DECK }, doubling: true },
  harami:     { ar: 'سكرو الحرامي',       en: 'The Thief',      icon: '🥷', deck: { ...BASE_DECK, thief: 2 }, doubling: false },
  saheb:      { ar: 'سكرو صاحب صاحبه',    en: 'Saheb Sahebo (teams)', icon: '🤝', deck: { ...BASE_DECK, ping: 2, pong: 2 }, doubling: false, teams: true },
  oscar:      { ar: 'سكرو أوسكار',        en: 'Oscar',          icon: '🦣', deck: { ...BASE_DECK, boom: 2, lifeJacket: 2, oscarScream: 1 }, doubling: true },
  mesaharaty: { ar: 'سكرو المسحراتي — نسخة رمضان', en: 'Mesaharaty (Ramadan)', icon: '🌙', deck: { ...BASE_DECK, thief: 1, mesaharaty: 1, khashaf: 2, madfaa: 2 }, doubling: true },
  // التخصيص: a mode of its own — the host builds the deck from the FULL card
  // pool with completely free counts. No preset: a deck config is required
  // (see the constructor validation). Doubling follows the classic family.
  custom:     { ar: 'التخصيص',            en: 'Custom',         icon: '🎛️', deck: {}, doubling: true },
};

let cardSeq = 1;
function makeCard(type) {
  const t = CARD_TYPES[type];
  if (!t) throw new Error('unknown card type: ' + type);
  // `faceUp` is the مدفع PUBLIC flag only: set by المدفع, carried across
  // swaps, cleared when the card enters the discard pile. There is NO
  // persistent "who saw this card" memory in the engine — every look
  // (peek / 7-10 / كعب داير / King Swap) is a one-time private event and
  // the card flips face-down again immediately (memory is the game).
  return { id: 's' + (cardSeq++), type, kind: t.kind, value: t.value, cmd: t.cmd || null, faceUp: false };
}
function buildDeck(config) {
  const deck = [];
  for (const [type, count] of Object.entries(config || {})) {
    const n = Math.max(0, Math.floor(count) || 0);
    for (let i = 0; i < n; i++) deck.push(makeCard(type));
  }
  return deck;
}
/**
 * Basra match: the thrown card must be the SAME card type as the top discard
 * (the show explicitly ruled that خد بس does NOT basra on خد وهات even though
 * both are worth 10), plus the announced red↔green Screw cross-match.
 */
function basraMatch(a, b) {
  if (!a || !b) return false;
  if ((a.type === 'screwRed' && b.type === 'screwGreen') || (a.type === 'screwGreen' && b.type === 'screwRed')) return true;
  return a.type === b.type;
}
/** A Life Jacket counts as your lowest other card; alone it counts 0. */
function effectiveValue(card, hand) {
  if (card.type !== 'lifeJacket') return card.value;
  if (!hand) return null; // a Life Jacket lying on the pile can't be matched/taken
  const others = hand.filter(c => c.id !== card.id && c.type !== 'lifeJacket');
  if (!others.length) return 0;
  return Math.min(...others.map(c => c.value));
}
function handTotal(hand) {
  return hand.reduce((s, c) => s + (effectiveValue(c, hand) ?? c.value), 0);
}

class ScrewGame {
  /**
   * @param {Array<{id:string,name:string}>} players 2-10
   * @param {object} [options] { version, deckConfig (overrides preset),
   *   rng, deck (rigged type list for tests — first element = top of deck) }
   */
  constructor(players, options = {}) {
    if (!Array.isArray(players) || players.length < 2 || players.length > 10) throw new Error('Screw needs 2-10 players');
    this.version = VERSIONS[options.version] ? options.version : 'classic';
    const vinfo = VERSIONS[this.version];
    if (vinfo.teams && players.length < 4) throw new Error('Saheb Sahebo needs at least 4 players');
    this.rng = options.rng || Math.random;
    if (this.version === 'custom') {
      // التخصيص: the deck is EXACTLY the host's chosen map from the full card
      // pool (free counts per type) — used as given, never auto-doubled. A
      // config is required and must be able to deal a round: at least
      // 4 cards per player + 1 card for the ground. Anything else BLOCKS the
      // start with a clear message (the chosen validation for custom mode).
      if (!options.deckConfig) throw new Error('نسخة التخصيص لازم تظبيط الكروت الأول: اختار أنواع الكروت وعدد كل نوع من لوحة التخصيص في اللوبي');
      const total = Object.values(options.deckConfig).reduce((s, n) => s + (Math.max(0, Math.floor(n) || 0)), 0);
      const min = players.length * 4 + 1;
      if (total < min) throw new Error(`الكوتشينة صغيرة قوي: عندك ${total} كارت ومحتاج على الأقل ${min} كارت عشان ${players.length} لاعبين (٤ كروت لكل لاعب + كارت للأرض) — زوّد كروت من لوحة التخصيص`);
      this.deckConfig = { ...options.deckConfig };
    } else {
      this.deckConfig = { ...(options.deckConfig || vinfo.deck) };
      // The show's own scaling: one deck serves up to 4 players, more players
      // play with two decks ("كوتشينتين"). Presets only — an explicit host
      // deck config is always used exactly as given.
      if (!options.deckConfig && players.length > 4) {
        for (const k of Object.keys(this.deckConfig)) this.deckConfig[k] *= 2;
      }
    }
    this.riggedDeck = options.deck || null;
    this.players = players.map((p, i) => ({
      id: p.id, name: p.name, hand: [], totalScore: 0, team: vinfo.teams ? (i % 2) : null,
    }));
    this.round = 0;
    this.phase = 'peek'; // peek -> playing -> roundOver (-> matchOver never auto; host-driven)
    this.turnIdx = 0;
    this.startIdx = 0;
    this.drawPile = [];
    this.discardPile = [];
    this.drawn = null;          // card currently drawn from the deck, awaiting the player's decision
    this.awaiting = null;        // { playerId, cmd, step, data } pending command resolution
    this.screwCallerId = null;
    this.screwForced = false;
    this.thiefGuessId = null;   // harami: caller's guess of the thief holder
    this.turnsLeftAfterScrew = null; // players still owed a turn in the final lap
    this.pendingSkips = 0;       // ping/pong
    this.lastRound = null;       // scoring breakdown of the finished round
    // Match scoring: rounds accumulate until a total reaches the target
    // ("الفورة من خمسين أو مية") — then the HIGHEST total loses ("سكرود").
    // 0/null = endless match, host ends it whenever.
    this.matchTarget = options.matchTarget === undefined ? 100 : options.matchTarget;
    this.matchOver = null;       // { winnerIds, loserIds, target } once decided
    this.playedCommands = new Set(); // commands activated this round (for على كيفك)
    this.log = [];
    this.lastEvents = [];
    this.startRound();
  }

  // ------------------------------------------------------------- helpers
  playerById(id) { return this.players.find(p => p.id === id); }
  idxOf(id) { return this.players.findIndex(p => p.id === id); }
  currentPlayer() { return this.players[this.turnIdx]; }
  topDiscard() { return this.discardPile[this.discardPile.length - 1] || null; }
  teamOf(p) { return p.team; }
  isTeammate(a, b) { return this.version === 'saheb' && a.team !== null && a.team === b.team && a.id !== b.id; }

  startRound() {
    const events = [];
    this.round++;
    let deck;
    if (this.riggedDeck) {
      deck = this.riggedDeck.map(t => makeCard(t));
    } else {
      deck = shuffle(buildDeck(this.deckConfig), this.rng);
    }
    // deal 4 each, round-robin
    for (const p of this.players) p.hand = [];
    for (let k = 0; k < 4; k++) for (const p of this.players) { const c = deck.pop(); if (c) p.hand.push(c); }
    this.drawPile = deck;
    this.discardPile = [];
    const first = this.drawPile.pop();
    if (first) this.discardPile.push(first);
    for (const p of this.players) for (const c of p.hand) c.faceUp = false;
    this.phase = 'peek';
    this.peeks = {}; for (const p of this.players) this.peeks[p.id] = new Set();
    this.drawn = null; this.awaiting = null;
    this.screwCallerId = null; this.screwForced = false; this.thiefGuessId = null;
    this.turnsLeftAfterScrew = null; this.pendingSkips = 0;
    this.playedCommands = new Set();
    this.lapMembers = null; this.awaitingBoom = false; this.boomQueue = null; this.boomResumeEndTurn = false;
    this.turnIdx = this.startIdx % this.players.length;
    events.push({ type: 'roundStart', round: this.round, version: this.version });
    this.log.push(`🃏 بدأت الجولة ${this.round} — كل لاعب يبص في كارتين من كروته.`);
    this.lastEvents = events;
    return events;
  }

  /** Peek phase: each player privately looks at exactly 2 of their 4 cards. */
  peek(playerId, cardIndex) {
    if (this.phase !== 'peek') return { ok: false, error: 'انتهت مرحلة البص' };
    const p = this.playerById(playerId);
    if (!p) return { ok: false, error: 'لاعب غير موجود' };
    const card = p.hand[cardIndex];
    if (!card) return { ok: false, error: 'كارت غير موجود' };
    const seen = this.peeks[playerId];
    if (!seen.has(cardIndex) && seen.size >= 2) return { ok: false, error: 'مسموح تبص في كارتين بس!' };
    seen.add(cardIndex);
    // One-time private reveal: the identity travels ONLY in this event, to
    // the peeker only. Nothing is recorded on the card — it flips back.
    // (Re-tapping an already-peeked index simply re-emits the reveal.)
    const events = [{ type: 'peekReveal', playerId, privateTo: playerId, cardIndex, cardId: card.id, cardType: card.type, value: card.value }];
    if (this.players.every(pl => this.peeks[pl.id].size >= 2)) {
      this.phase = 'playing';
      events.push({ type: 'peekDone' });
      this.log.push('👀 الكل بص في كروته — بدأ اللعب!');
    }
    return { ok: true, events };
  }

  /**
   * Move play to the next player. Final-lap accounting: the player whose turn
   * just ENDED (the current player on entry) consumes one of the remaining
   * final-lap turns — unless they are the Screw caller. Ping/Pong skips and
   * empty hands consume a final-lap turn the same way (they were counted in
   * turnsLeftAfterScrew when the lap began).
   */
  advanceTurn(events) {
    if (this.screwCallerId && this.turnsLeftAfterScrew !== null) {
      const leaving = this.currentPlayer();
      if (leaving.id !== this.screwCallerId && this.countedInLap(leaving)) {
        this.lapMembers.delete(leaving.id);
        this.turnsLeftAfterScrew--;
        if (this.turnsLeftAfterScrew <= 0) { this.endRound(events); return; }
      }
    }
    let guard = 0;
    while (guard++ <= this.players.length * 2 + 4) {
      this.turnIdx = (this.turnIdx + 1) % this.players.length;
      const landed = this.currentPlayer();
      if (this.pendingSkips > 0 && landed.id !== this.screwCallerId) {
        this.pendingSkips--;
        events.push({ type: 'skip', playerId: landed.id });
        if (this.screwCallerId && this.turnsLeftAfterScrew !== null && this.countedInLap(landed)) {
          this.lapMembers.delete(landed.id);
          this.turnsLeftAfterScrew--;
          if (this.turnsLeftAfterScrew <= 0) { this.endRound(events); return; }
        }
        continue;
      }
      if (landed.hand.length === 0) continue; // empty hands never take a turn
      break;
    }
  }

  /** Was this player counted when the final lap began (not caller, had cards)? */
  countedInLap(p) {
    return this.lapMembers ? this.lapMembers.has(p.id) : (p.id !== this.screwCallerId);
  }

  endTurn(events) {
    this.drawn = null;
    this.awaiting = null;
    if (this.phase !== 'playing') return;
    if (this.awaitingBoom) { this.boomResumeEndTurn = true; return; } // Boom blast first
    this.advanceTurn(events);
  }

  drawFromPile(events) {
    if (!this.drawPile.length) {
      // recycle the discard pile (keep the top card)
      const top = this.discardPile.pop();
      const rest = shuffle(this.discardPile, this.rng);
      for (const c of rest) c.faceUp = false; // recycled cards are nobody's public card anymore
      this.drawPile = rest;
      this.discardPile = top ? [top] : [];
      events.push({ type: 'reshuffle' });
    }
    return this.drawPile.pop() || null;
  }

  // ------------------------------------------------------------- turn options
  guardTurn(playerId) {
    if (this.phase !== 'playing') return 'اللعبة ليست في مرحلة اللعب';
    if (this.awaitingBoom) return 'البوم بتفرقع — الكل لازم يرمي كارت الأول';
    if (this.awaiting) return 'فيه أمر مستني يتنفذ';
    if (this.drawn) return 'انت سحبت كارت فعلاً — قرر هتعمل بيه ايه';
    if (this.currentPlayer().id !== playerId) return 'مش دورك';
    if (this.screwCallerId === playerId) return 'انت قلت سكرو — قاعد بره اللفة دي';
    return null;
  }

  /** Option 1: draw from the deck (only you see it). */
  drawDeck(playerId) {
    const err = this.guardTurn(playerId);
    if (err) return { ok: false, error: err };
    const events = [];
    const card = this.drawFromPile(events);
    if (!card) { this.endRound(events); return { ok: true, events }; }
    this.drawn = { playerId, card }; // only the drawer sees it — via state.drawn
    events.push({ type: 'draw', playerId });
    return { ok: true, events };
  }

  /** Keep the drawn card: swap it with one of your hand cards (which is discarded face-up). */
  swapDrawn(playerId, handIndex) {
    if (this.awaiting) return { ok: false, error: 'فيه أمر مستني يتنفذ' };
    if (!this.drawn || this.drawn.playerId !== playerId) return { ok: false, error: 'مفيش كارت مسحوب' };
    const p = this.playerById(playerId);
    const old = p.hand[handIndex];
    if (!old) return { ok: false, error: 'كارت غير موجود' };
    const events = [];
    const drawnCard = this.drawn.card;
    this.drawn = null; // clear first: a Boom blast may defer the end of turn
    p.hand[handIndex] = drawnCard;
    this.throwToDiscard(old, p, events, 'swap');
    // NOTE: no cardType here — the swapped-in card's identity is private to
    // the player who drew it; broadcasts must never carry it.
    events.push({ type: 'swapIn', playerId });
    this.endTurn(events);
    return { ok: true, events };
  }

  /** Throw the drawn card away — turn over. */
  discardDrawn(playerId) {
    if (this.awaiting) return { ok: false, error: 'فيه أمر مستني يتنفذ' };
    if (!this.drawn || this.drawn.playerId !== playerId) return { ok: false, error: 'مفيش كارت مسحوب' };
    const events = [];
    const p = this.playerById(playerId);
    const card = this.drawn.card;
    this.drawn = null;
    this.throwToDiscard(card, p, events, 'drawn');
    this.endTurn(events);
    return { ok: true, events };
  }

  /** Activate the drawn card's command (only possible for command cards drawn from the deck). */
  activateDrawn(playerId) {
    if (!this.drawn || this.drawn.playerId !== playerId) return { ok: false, error: 'مفيش كارت مسحوب' };
    const card = this.drawn.card;
    const events = [];
    if (card.type === 'oscarScream') { this.oscarReset(playerId, events); return { ok: true, events }; }
    if (card.kind !== 'cmd' || !card.cmd) return { ok: false, error: 'الكارت ده ملوش أمر يتفعّل' };
    if (card.cmd === 'mesaharaty') {
      // المسحراتي: the moment it is drawn from the deck and played, Screw is
      // called automatically — a forced Screw by the player who drew it.
      const p = this.playerById(playerId);
      this.drawn = null;
      this.playedCommands.add('mesaharaty');
      this.throwToDiscard(card, p, events, 'command');
      events.push({ type: 'command', playerId, cmd: 'mesaharaty' });
      this.log.push(`🌙 ${p.name} سحب المسحراتي — سكرو إجباري في لحظتها!`);
      this.beginFinalLap(p, true, events);
      if (this.phase === 'playing') this.endTurn(events);
      return { ok: true, events };
    }
    if (card.cmd === 'wild' && this.playedCommands.size === 0) {
      return { ok: false, error: 'على كيفك محتاج أمر يكون اتلعب قبل كده في الجولة دي' };
    }
    if (card.cmd !== 'wild') this.playedCommands.add(card.cmd);
    if (card.cmd === 'khashaf') {
      // الخشاف: draw 4, look at them, keep 1 (resolved in command()).
      const drawn4 = [];
      for (let i = 0; i < 4; i++) {
        const c = this.drawFromPile(events);
        if (!c) break;
        drawn4.push(c); // shown to the player via awaiting.options in state
      }
      if (!drawn4.length) return { ok: false, error: 'مفيش كروت في الكومة' };
      this.awaiting = { playerId, cmd: 'khashaf', card, step: 'choose', options: drawn4 };
      events.push({ type: 'commandStart', playerId, cmd: 'khashaf' });
      return { ok: true, events };
    }
    if (card.cmd === 'ping' || card.cmd === 'pong') {
      const skips = card.cmd === 'ping' ? 1 : 2;
      this.pendingSkips += skips;
      events.push({ type: 'command', playerId, cmd: card.cmd, skips });
      const p = this.playerById(playerId);
      this.throwToDiscard(card, p, events, 'command');
      this.log.push(`🏓 ${p.name} لعب ${CARD_TYPES[card.type].ar} — الخصوم هيفوّتوا ${skips} دور!`);
      this.endTurn(events);
      return { ok: true, events };
    }
    this.awaiting = { playerId, cmd: card.cmd, card, step: 'choose' };
    events.push({ type: 'commandStart', playerId, cmd: card.cmd });
    return { ok: true, events };
  }

  /**
   * Resolve the pending command. payload fields by cmd:
   *  peekOwn:   { ownIndex }
   *  peekOther: { targetId, targetIndex }
   *  swap:      { targetId, targetIndex, ownIndex }
   *  give:      { targetId, ownIndex }
   *  peekAll:   { mode:'others', picks:{targetId:index} } | { mode:'self', ownIndices:[i,j] }
   *  basra:     { ownIndex }
   *  kingSwap:  step1 { targetId, targetIndex } (look once) -> step2 mandatory swap:
   *             { decision:'keep', ownIndex } (seen card <-> your own blind card) |
   *             { decision:'reject', targetId, targetIndex } (seen card <-> a THIRD player's blind card;
   *             2-player fallback: { decision:'reject', ownIndex })
   *  wild:      { cmd:'peekOwn'|..., ...thatCmdPayload } (cmd chosen first via `as` field)
   */
  command(playerId, payload = {}) {
    if (!this.awaiting || this.awaiting.playerId !== playerId) return { ok: false, error: 'مفيش أمر مستني' };
    const aw = this.awaiting;
    const me = this.playerById(playerId);
    const events = [];
    let cmd = aw.cmd;
    if (cmd === 'wild') {
      const as = payload.as;
      // على كيفك may only copy a command that has ALREADY been played this round.
      if (!as || !COMMANDS.includes(as) || as === 'ping' || as === 'pong' || !this.playedCommands.has(as)) return { ok: false, error: 'على كيفك يقدر يقلّد أمر اتلعب في الجولة دي بس' };
      aw.cmd = as; cmd = as;
      events.push({ type: 'command', playerId, cmd: 'wild', as });
    }
    const finish = () => {
      this.throwToDiscard(aw.card, me, events, 'command');
      this.endTurn(events);
      return { ok: true, events };
    };
    const ownCard = i => me.hand[i];
    const targetOf = (pid, idx) => { const t = this.playerById(pid); return t ? { t, card: t.hand[idx] } : {}; };

    switch (cmd) {
      case 'peekOwn': { // 7/8 — look at ONE of your own cards, once, then it flips back
        const c = ownCard(payload.ownIndex);
        if (!c) return { ok: false, error: 'كارت غير موجود' };
        events.push({ type: 'peekInfo', playerId, privateTo: playerId, looks: [{ ownerId: playerId, cardIndex: payload.ownIndex, cardId: c.id, cardType: c.type, value: c.value }] });
        return finish();
      }
      case 'peekOther': { // 9/10 — look at ONE opponent card, once, private to you only
        const { t, card } = targetOf(payload.targetId, payload.targetIndex);
        if (!t || !card || t.id === playerId) return { ok: false, error: 'هدف غير صالح' };
        events.push({ type: 'peekInfo', playerId, privateTo: playerId, looks: [{ ownerId: t.id, cardIndex: payload.targetIndex, cardId: card.id, cardType: card.type, value: card.value }] });
        return finish();
      }
      case 'swap': { // خد وهات — blind swap, nobody looks
        const { t, card } = targetOf(payload.targetId, payload.targetIndex);
        const mine = ownCard(payload.ownIndex);
        if (!t || !card || !mine || t.id === playerId) return { ok: false, error: 'هدف غير صالح' };
        // A مدفع-public card (faceUp) STAYS public in its new hand — the flag
        // is only cleared when the card enters the discard pile.
        t.hand[payload.targetIndex] = mine;
        me.hand[payload.ownIndex] = card;
        events.push({ type: 'blindSwap', playerId, targetId: t.id });
        this.log.push(`🔀 ${me.name} بدّل عمياني مع ${t.name}.`);
        return finish();
      }
      case 'give': { // خد بس — give one of your cards away, unseen by the receiver
        const { t } = targetOf(payload.targetId, 0);
        const mine = ownCard(payload.ownIndex);
        if (!t || !mine || t.id === playerId) return { ok: false, error: 'هدف غير صالح' };
        me.hand.splice(payload.ownIndex, 1);
        t.hand.push(mine);
        events.push({ type: 'give', playerId, targetId: t.id });
        this.log.push(`🎁 ${me.name} ادّى كارت لـ${t.name} من غير ما يشوفه.`);
        const r = finish();
        this.checkForcedScrew(me, events);
        return r;
      }
      case 'peekAll': { // كعب داير — every looked-at card is revealed ONCE, then all flip back
        if (payload.mode === 'self') {
          const idxs = payload.ownIndices || [];
          if (idxs.length !== 2) return { ok: false, error: 'اختار كارتين من كروتك' };
          const looks = [];
          for (const i of idxs) { const c = ownCard(i); if (!c) return { ok: false, error: 'كارت غير موجود' }; looks.push({ ownerId: playerId, cardIndex: i, cardId: c.id, cardType: c.type, value: c.value }); }
          events.push({ type: 'peekInfo', playerId, privateTo: playerId, looks });
        } else {
          const picks = payload.picks || {};
          const looks = [];
          for (const other of this.players) {
            if (other.id === playerId) continue;
            const idx = picks[other.id];
            const c = other.hand[idx];
            if (!c) return { ok: false, error: 'اختار كارت من كل لاعب' };
            looks.push({ ownerId: other.id, cardIndex: idx, cardId: c.id, cardType: c.type, value: c.value });
          }
          events.push({ type: 'peekInfo', playerId, privateTo: playerId, looks });
        }
        return finish();
      }
      case 'basra': { // بصرة command — throw any of your cards
        const c = ownCard(payload.ownIndex);
        if (!c) return { ok: false, error: 'كارت غير موجود' };
        me.hand.splice(payload.ownIndex, 1);
        this.throwToDiscard(c, me, events, 'commandBasra');
        events.push({ type: 'basraCmd', playerId });
        const r = finish();
        this.checkForcedScrew(me, events);
        return r;
      }
      case 'kingSwap': {
        // شوف وبدل — Ahmed's exact flow:
        //  step 1 (choose): look at ONE card of any OTHER player, once
        //    (one-time private reveal in the peekInfo event; nothing is
        //    recorded, the card flips back).
        //  step 2 (decide): the swap is MANDATORY, exactly two branches —
        //    (a) keep   «عجبك»: the looked-at card swaps with one of YOUR OWN
        //        cards, which you pick WITHOUT looking at it.
        //    (b) reject «معجبكش»: the looked-at card swaps with a card of a
        //        THIRD player (not you, not the card's owner), chosen blind.
        //        YOUR hand is not involved at all.
        //  2-player fallback for (b): no third player exists, so the looked-at
        //  card swaps with one of your own cards, chosen blind ({ownIndex}).
        if (aw.step === 'choose') {
          const { t, card } = targetOf(payload.targetId, payload.targetIndex);
          if (!t || !card || t.id === playerId) return { ok: false, error: 'هدف غير صالح' };
          aw.step = 'decide';
          aw.data = { targetId: t.id, targetIndex: payload.targetIndex, cardId: card.id };
          events.push({ type: 'peekInfo', playerId, privateTo: playerId, looks: [{ ownerId: t.id, cardIndex: payload.targetIndex, cardId: card.id, cardType: card.type, value: card.value }] });
          events.push({ type: 'commandStep', playerId, cmd: 'kingSwap', step: 'decide' });
          return { ok: true, events };
        }
        // step 'decide' — a swap MUST happen; there is no cancel path.
        const d = aw.data;
        const owner = this.playerById(d.targetId);
        const seen = owner && owner.hand[d.targetIndex];
        if (!seen || seen.id !== d.cardId) return { ok: false, error: 'الكارت اللي شفته اتحرك — الأمر اتلغى' };
        if (payload.decision === 'keep') {
          const mine = ownCard(payload.ownIndex);
          if (!mine) return { ok: false, error: 'كارت غير موجود' };
          owner.hand[d.targetIndex] = mine;
          me.hand[payload.ownIndex] = seen;
          events.push({ type: 'kingSwap', playerId, targetId: owner.id, kept: true });
        } else if (payload.decision === 'reject') {
          if (this.players.length === 2) {
            // fallback: no third player — the seen card swaps with one of
            // YOUR OWN cards, chosen blind.
            const mine = ownCard(payload.ownIndex);
            if (!mine) return { ok: false, error: 'كارت غير موجود' };
            owner.hand[d.targetIndex] = mine;
            me.hand[payload.ownIndex] = seen;
            events.push({ type: 'kingSwap', playerId, targetId: owner.id, kept: false });
          } else {
            const { t, card } = targetOf(payload.targetId, payload.targetIndex);
            if (!t || !card || t.id === playerId || t.id === d.targetId) return { ok: false, error: 'لازم تبدّل الكارت اللي شفته مع كارت عند لاعب تالت — مش انت ومش صاحبه' };
            owner.hand[d.targetIndex] = card;
            t.hand[payload.targetIndex] = seen;
            events.push({ type: 'kingSwap', playerId, targetId: t.id, kept: false });
          }
        } else return { ok: false, error: 'اختار: عجبك ولا معجبكش — التبديل إجباري' };
        return finish();
      }
      case 'khashaf': { // الخشاف — keep 1 of the 4 drawn; the other 3 go back into the deck
        const opts = aw.options || [];
        const pick = opts[payload.pickIndex];
        if (!pick) return { ok: false, error: 'اختار كارت من الأربعة' };
        const rest = opts.filter(c => c !== pick);
        this.drawPile = shuffle(this.drawPile.concat(rest), this.rng);
        this.throwToDiscard(aw.card, me, events, 'command');
        this.awaiting = null;
        this.drawn = { playerId, card: pick }; // the kept card is now your drawn card — decide on it normally
        events.push({ type: 'khashafPick', playerId });
        this.log.push(`🥤 ${me.name} شرب الخشاف واختار كارت من أربعة.`);
        return { ok: true, events };
      }
      case 'madfaa': { // المدفع — the target's card instances become PUBLICLY known:
        // they stay face-up to EVERYONE (all clients + host screen) until the
        // card is discarded. Swaps do NOT hide them — whoever receives one
        // takes it face-up (see the `faceUp` flag: set here, carried across
        // swaps, cleared only in throwToDiscard).
        const { t } = targetOf(payload.targetId, 0);
        if (!t || t.id === playerId) return { ok: false, error: 'هدف غير صالح' };
        for (const c of t.hand) c.faceUp = true;
        events.push({ type: 'madfaa', playerId, targetId: t.id });
        this.log.push(`💥 ${me.name} ضرب المدفع على ${t.name} — ورقه بقى مكشوف للكل، وبيفضل مكشوف حتى لو اتبدّل لحد تاني، لحد ما يترمي على الأرض!`);
        return finish();
      }
      default:
        return { ok: false, error: 'أمر غير معروف' };
    }
  }

  /** Option 2: take the face-up discard and swap it into your hand. */
  takeDiscard(playerId, handIndex) {
    const err = this.guardTurn(playerId);
    if (err) return { ok: false, error: err };
    const top = this.topDiscard();
    if (!top) return { ok: false, error: 'مفيش كارت مكشوف' };
    if (top.type === 'lifeJacket') return { ok: false, error: 'اللايف جاكت ما ينفعش يتاخد من الأرض!' };
    const p = this.playerById(playerId);
    const old = p.hand[handIndex];
    if (!old) return { ok: false, error: 'كارت غير موجود' };
    const events = [];
    this.discardPile.pop();
    p.hand[handIndex] = top;
    this.throwToDiscard(old, p, events, 'swap');
    events.push({ type: 'takeDiscard', playerId, cardType: top.type });
    this.endTurn(events);
    return { ok: true, events };
  }

  /** Option 3: بصرة — throw a hand card whose value matches the top discard. */
  basra(playerId, handIndex) {
    const err = this.guardTurn(playerId);
    if (err) return { ok: false, error: err };
    const top = this.topDiscard();
    if (!top) return { ok: false, error: 'مفيش كارت مكشوف' };
    const p = this.playerById(playerId);
    const card = p.hand[handIndex];
    if (!card) return { ok: false, error: 'كارت غير موجود' };
    if (!basraMatch(card, top, p.hand)) return { ok: false, error: 'الكارت ده مش نفس قيمة اللي على الأرض' };
    const events = [];
    p.hand.splice(handIndex, 1);
    this.throwToDiscard(card, p, events, 'basra');
    events.push({ type: 'basra', playerId, cardType: card.type });
    this.log.push(`✨ ${p.name} بصّر! رمى ${CARD_TYPES[card.type].ar}.`);
    this.endTurn(events);
    this.checkForcedScrew(p, events);
    return { ok: true, events };
  }

  /** Call سكرو instead of playing (Harami: optionally guess who holds the Thief). */
  callScrew(playerId, guessId = null) {
    const err = this.guardTurn(playerId);
    if (err) return { ok: false, error: err };
    if (this.screwCallerId) return { ok: false, error: 'فيه لاعب قال سكرو خلاص' };
    const p = this.playerById(playerId);
    const events = [];
    if (this.version === 'harami') {
      // the show is explicit: the caller MUST name a guessed thief
      if (!guessId) return { ok: false, error: 'لازم تخمّن مين الحرامي' };
      this.thiefGuessId = guessId;
    }
    this.beginFinalLap(p, false, events);
    this.log.push(`📢 ${p.name} قال: سكـــرووو!`);
    if (this.phase === 'playing') this.endTurn(events);
    return { ok: true, events };
  }

  beginFinalLap(caller, forced, events) {
    this.screwCallerId = caller.id;
    this.screwForced = forced;
    // everyone else (with cards) gets exactly one more turn
    this.lapMembers = new Set(this.players.filter(pl => pl.id !== caller.id && pl.hand.length > 0).map(pl => pl.id));
    this.turnsLeftAfterScrew = this.lapMembers.size;
    events.push({ type: 'screwCall', playerId: caller.id, forced });
    if (this.turnsLeftAfterScrew <= 0) this.endRound(events);
  }

  /**
   * Called whenever a player's hand may have shrunk to 0:
   * - no caller yet -> that player becomes the forced-Screw caller;
   * - final lap running -> if they were still owed a lap turn, account it now
   *   (their hand is gone, so the lap must not wait for them).
   */
  checkForcedScrew(p, events) {
    if (this.phase !== 'playing' || p.hand.length !== 0) return;
    if (!this.screwCallerId) {
      this.log.push(`📢 ${p.name} فاضي — سكرو إجباري!`);
      this.beginFinalLap(p, true, events);
    } else if (this.lapMembers && this.lapMembers.has(p.id)) {
      this.lapMembers.delete(p.id);
      this.turnsLeftAfterScrew--;
      if (this.turnsLeftAfterScrew <= 0) this.endRound(events);
    }
  }

  /** Play Oscar's Scream from the hand (Oscar version): annul + re-deal the round. */
  playOscar(playerId) {
    if (this.version !== 'oscar') return { ok: false, error: 'الكارت ده مش في النسخة دي' };
    const err = this.guardTurn(playerId);
    if (err) return { ok: false, error: err };
    const p = this.playerById(playerId);
    const idx = p.hand.findIndex(c => c.type === 'oscarScream');
    if (idx < 0) return { ok: false, error: 'معكش صرخة أوسكار' };
    const events = [];
    this.oscarReset(playerId, events);
    return { ok: true, events };
  }

  oscarReset(playerId, events) {
    const p = this.playerById(playerId);
    events.push({ type: 'oscarScream', playerId });
    this.log.push(`🦣 ${p.name} صرخ صرخة أوسكار! الجولة اتلغت وهنوزّع من الأول.`);
    const nextIdx = (this.idxOf(playerId) + 1) % this.players.length;
    this.round--; // annulled round keeps its number (startRound increments it back)
    const roundEvents = this.startRound();
    this.startIdx = nextIdx;
    this.turnIdx = nextIdx;
    this.lastEvents = events.concat(roundEvents);
  }

  /** Put a card on the discard pile (making it public); Oscar Boom may detonate. */
  throwToDiscard(card, byPlayer, events, how) {
    card.faceUp = false; // the مدفع public flag dies here: a discarded card's
    // identity is public only while it sits on the pile (via topDiscard /
    // the pile itself), not as a "public hand card" anymore.
    this.discardPile.push(card);
    if (card.type === 'boom' && how !== 'boomForced') this.detonateBoom(card, byPlayer, events);
  }

  detonateBoom(boomCard, byPlayer, events) {
    events.push({ type: 'boom', playerId: byPlayer.id });
    this.log.push(`💣 البوم فرقعت! الكل هيبصّر كارت (إلا ${byPlayer.name}).`);
    // every other player (except the Screw caller, who is out of the lap)
    // must throw one card of their choice -> resolved via awaitingBoom queue
    this.boomQueue = this.players
      .filter(pl => pl.id !== byPlayer.id && pl.hand.length > 0 && pl.id !== this.screwCallerId)
      .map(pl => pl.id);
    if (this.boomQueue.length) {
      this.boomFrom = byPlayer.id;
      // boom resolution interrupts the current flow; the engine stores the
      // pending continuation in this.boomResume (set by callers via endTurn
      // ordering) — we simply set awaitingBoom and let endTurn wait.
      this.awaitingBoom = true;
    }
  }

  /** A player caught in a Boom blast throws one card (their choice). */
  boomDiscard(playerId, handIndex) {
    if (!this.awaitingBoom || !this.boomQueue || this.boomQueue[0] !== playerId) return { ok: false, error: 'مش عليك الدور في البوم' };
    const p = this.playerById(playerId);
    const card = p.hand[handIndex];
    if (!card) return { ok: false, error: 'كارت غير موجود' };
    const events = [];
    p.hand.splice(handIndex, 1);
    // forced discards do NOT re-trigger Boom (no chain explosions)
    card.faceUp = false;
    this.discardPile.push(card);
    events.push({ type: 'boomDiscard', playerId, cardType: card.type });
    this.boomQueue.shift();
    if (!this.boomQueue.length) {
      this.awaitingBoom = false;
      if (this.boomResumeEndTurn) {
        this.boomResumeEndTurn = false;
        if (this.phase === 'playing') this.endTurn(events);
      }
      for (const pl of this.players) this.checkForcedScrew(pl, events);
    }
    return { ok: true, events };
  }

  // ------------------------------------------------------------- round end
  endRound(events) {
    if (this.phase !== 'playing') return;
    this.phase = 'roundOver';
    this.drawn = null; this.awaiting = null;
    const totals = {};
    for (const p of this.players) totals[p.id] = handTotal(p.hand);
    const min = Math.min(...Object.values(totals));
    const winners = this.players.filter(p => totals[p.id] === min).map(p => p.id);
    const roundScores = {};
    for (const p of this.players) roundScores[p.id] = winners.includes(p.id) ? 0 : totals[p.id];
    const vinfo = VERSIONS[this.version];
    let doubled = false;
    if (vinfo.doubling && this.screwCallerId && !winners.includes(this.screwCallerId) && !this.screwForced) {
      roundScores[this.screwCallerId] = totals[this.screwCallerId] * 2;
      doubled = true;
    }
    // Harami: the Thief steals (swaps) the Screw caller's round score
    let thief = null;
    if (this.version === 'harami' && this.screwCallerId && !this.screwForced) {
      const holders = this.players.filter(p => p.id !== this.screwCallerId && p.hand.some(c => c.type === 'thief'));
      const guessedRight = this.thiefGuessId && holders.some(h => h.id === this.thiefGuessId);
      if (holders.length && !guessedRight) {
        for (const h of holders) {
          const tmp = roundScores[this.screwCallerId];
          roundScores[this.screwCallerId] = roundScores[h.id];
          roundScores[h.id] = tmp;
        }
        thief = { holders: holders.map(h => h.id), callerId: this.screwCallerId, stolen: true };
      } else if (holders.length && guessedRight) {
        thief = { holders: holders.map(h => h.id), callerId: this.screwCallerId, stolen: false, guessedRight: true };
      }
    }
    for (const p of this.players) p.totalScore += roundScores[p.id];
    if (this.matchTarget && this.players.some(p => p.totalScore >= this.matchTarget)) {
      const hi = Math.max(...this.players.map(p => p.totalScore));
      const lo = Math.min(...this.players.map(p => p.totalScore));
      this.matchOver = {
        winnerIds: this.players.filter(p => p.totalScore === lo).map(p => p.id),
        loserIds: this.players.filter(p => p.totalScore === hi).map(p => p.id),
        target: this.matchTarget,
      };
    }
    this.lastRound = {
      round: this.round, totals, roundScores, winners,
      callerId: this.screwCallerId, doubled, thief,
      hands: this.players.map(p => ({ playerId: p.id, cards: p.hand.map(c => c.type) })),
    };
    this.startIdx = (this.startIdx + 1) % this.players.length;
    events.push({ type: 'roundEnd', round: this.round, winners, doubled, thief });
    if (this.matchOver) {
      events.push({ type: 'matchEnd', ...this.matchOver });
      this.log.push(`💀 الماتش خلص (الفورة ${this.matchTarget})! المسكرود: ${this.matchOver.loserIds.map(id => this.playerById(id).name).join(' و')}`);
    }
    const wnames = winners.map(id => this.playerById(id).name).join(' و');
    this.log.push(`🏆 كسب الجولة ${wnames} — السكور صفر!`);
    if (doubled) this.log.push(`✖️ سكور اللي قال سكرو اتضرب في اتنين (قاعدة الكلاسيك)!`);
    if (thief && thief.stolen) this.log.push(`🥷 الحرامي سرق سكور اللي قال سكرو!`);
    if (thief && thief.guessedRight) this.log.push(`🎯 اللي قال سكرو خمّن الحرامي صح — السرقة اتلغت!`);
  }

  nextRound() {
    if (this.phase !== 'roundOver') return { ok: false, error: 'الجولة لسه شغالة' };
    if (this.matchOver) return { ok: false, error: 'الماتش خلص — اللي جمع أكتر نقط هو المسكرود' };
    const events = this.startRound();
    return { ok: true, events };
  }

  // ------------------------------------------------------------- state views
  /**
   * A hand card is visible in state ONLY when it is publicly known: the
   * مدفع flag (faceUp). Peeked cards are NEVER in state — their identity
   * was delivered once, privately, in an event, and the card flipped back.
   */
  cardView(card, ownerHand) {
    return card.faceUp
      ? { id: card.id, type: card.type, value: effectiveValue(card, ownerHand || null) ?? card.value, known: true, public: true }
      : { id: card.id, known: false };
  }

  stateFor(playerId) {
    const me = this.playerById(playerId);
    const reveal = this.phase === 'roundOver';
    return {
      game: 'screw',
      version: this.version,
      phase: this.phase,
      round: this.round,
      turnId: this.phase === 'playing' ? this.currentPlayer().id : null,
      screwCallerId: this.screwCallerId,
      drawPileCount: this.drawPile.length,
      topDiscard: this.topDiscard() ? { id: this.topDiscard().id, type: this.topDiscard().type, value: this.topDiscard().value } : null,
      me: me ? {
        id: me.id, name: me.name, team: me.team,
        hand: me.hand.map(c => reveal ? { id: c.id, type: c.type, value: effectiveValue(c, me.hand) ?? c.value, known: true } : this.cardView(c, me.hand)),
        peekedCount: this.peeks ? (this.peeks[playerId] || new Set()).size : 0,
        totalScore: me.totalScore,
      } : null,
      players: this.players.map(p => ({
        id: p.id, name: p.name, team: p.team, count: p.hand.length, totalScore: p.totalScore,
        cards: p.hand.map(c => reveal
          ? { id: c.id, type: c.type, value: effectiveValue(c, p.hand) ?? c.value, known: true }
          : this.cardView(c, p.hand)),
      })),
      drawn: this.drawn && this.drawn.playerId === playerId
        ? { id: this.drawn.card.id, type: this.drawn.card.type, value: this.drawn.card.value, cmd: this.drawn.card.cmd, kind: this.drawn.card.kind }
        : (this.drawn ? { someone: true } : null),
      awaiting: this.awaiting ? {
        playerId: this.awaiting.playerId, cmd: this.awaiting.cmd, step: this.awaiting.step,
        options: this.awaiting.cmd === 'khashaf' && this.awaiting.playerId === playerId
          ? (this.awaiting.options || []).map(c => ({ type: c.type, value: c.value }))
          : undefined,
        // NOTE: no seenCard here on purpose — the King Swap look is a
        // one-time private event (peekInfo); state must never carry it.
      } : null,
      awaitingBoom: !!this.awaitingBoom,
      boomTurnId: this.awaitingBoom && this.boomQueue ? this.boomQueue[0] : null,
      playedCommands: [...this.playedCommands],
      matchTarget: this.matchTarget,
      matchOver: this.matchOver,
      lastRound: this.lastRound,
      log: this.log.slice(-10),
    };
  }

  /** PUBLIC state for the host screen: counts, turn, top discard, scores only. */
  publicState() {
    const reveal = this.phase === 'roundOver';
    return {
      game: 'screw',
      version: this.version,
      phase: this.phase,
      round: this.round,
      turnId: this.phase === 'playing' ? this.currentPlayer().id : null,
      screwCallerId: this.screwCallerId,
      drawPileCount: this.drawPile.length,
      topDiscard: this.topDiscard() ? { type: this.topDiscard().type, value: this.topDiscard().value } : null,
      players: this.players.map(p => ({
        id: p.id, name: p.name, team: p.team, count: p.hand.length, totalScore: p.totalScore,
        // مدفع-public cards are face-up on the host screen too (until discarded)
        cards: p.hand.map(c => c.faceUp
          ? { public: true, type: c.type, value: effectiveValue(c, p.hand) ?? c.value }
          : { public: false }),
        hand: reveal ? p.hand.map(c => ({ type: c.type, value: effectiveValue(c, p.hand) ?? c.value })) : undefined,
        roundTotal: reveal && this.lastRound ? this.lastRound.totals[p.id] : undefined,
      })),
      lastRound: this.lastRound ? {
        round: this.lastRound.round, winners: this.lastRound.winners, doubled: this.lastRound.doubled,
        roundScores: this.lastRound.roundScores, callerId: this.lastRound.callerId,
        thief: this.lastRound.thief ? { stolen: this.lastRound.thief.stolen, guessedRight: !!this.lastRound.thief.guessedRight } : null,
      } : null,
      matchTarget: this.matchTarget,
      matchOver: this.matchOver,
      log: this.log.slice(-10),
    };
  }
}

module.exports = { ScrewGame, CARD_TYPES, VERSIONS, BASE_DECK, CLASSIC_DECK, COMMANDS, buildDeck, makeCard, basraMatch, effectiveValue, handTotal, mulberry32 };
