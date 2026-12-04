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

// Deck presets per version. Counts grounded in the videos where stated
// (King Swap x1, خد بس x1, خد وهات >=3, numbers >=4 — see RULES-SPEC.md);
// the rest are documented assumptions. All counts are host-editable, and for
// 5+ players the preset is automatically DOUBLED ("كوتشينتين" — the show's
// own rule) unless the host supplied an explicit deck config.
const BASE_DECK = {
  num1: 4, num2: 4, num3: 4, num4: 4, num5: 4, num6: 4,
  cmd7: 2, cmd8: 2, cmd9: 2, cmd10: 2,
  cmdSwap: 3, cmdGive: 1, cmdPeekAll: 2, cmdBasra: 3, cmdKingSwap: 1, cmdWild: 1,
  plus20: 3, minus1: 2, screwRed: 1, screwGreen: 1,
};
const VERSIONS = {
  classic:    { ar: 'سكرو كلاسيك',        en: 'Classic',        icon: '🃏', deck: { ...BASE_DECK }, doubling: true },
  harami:     { ar: 'سكرو الحرامي',       en: 'The Thief',      icon: '🥷', deck: { ...BASE_DECK, thief: 2 }, doubling: false },
  saheb:      { ar: 'سكرو صاحب صاحبه',    en: 'Saheb Sahebo (teams)', icon: '🤝', deck: { ...BASE_DECK, ping: 2, pong: 2 }, doubling: false, teams: true },
  oscar:      { ar: 'سكرو أوسكار',        en: 'Oscar',          icon: '🦣', deck: { ...BASE_DECK, boom: 2, lifeJacket: 2, oscarScream: 1 }, doubling: true },
  mesaharaty: { ar: 'سكرو المسحراتي — نسخة رمضان', en: 'Mesaharaty (Ramadan)', icon: '🌙', deck: { ...BASE_DECK, thief: 1, mesaharaty: 1, khashaf: 2, madfaa: 2 }, doubling: true },
};

let cardSeq = 1;
function makeCard(type) {
  const t = CARD_TYPES[type];
  if (!t) throw new Error('unknown card type: ' + type);
  return { id: 's' + (cardSeq++), type, kind: t.kind, value: t.value, cmd: t.cmd || null, knownBy: new Set(), faceUp: false };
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
    this.deckConfig = { ...(options.deckConfig || vinfo.deck) };
    // The show's own scaling: one deck serves up to 4 players, more players
    // play with two decks ("كوتشينتين"). Presets only — an explicit host
    // deck config is always used exactly as given.
    if (!options.deckConfig && players.length > 4) {
      for (const k of Object.keys(this.deckConfig)) this.deckConfig[k] *= 2;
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
    for (const p of this.players) for (const c of p.hand) c.knownBy = new Set();
    if (first) for (const p of this.players) first.knownBy.add(p.id); // face-up card is public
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
    card.knownBy.add(playerId);
    const events = [{ type: 'peek', playerId, privateTo: playerId }];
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
      for (const c of rest) { c.knownBy = new Set([...c.knownBy]); c.faceUp = false; } // identities stay known to whoever saw them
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
    card.knownBy.add(playerId);
    this.drawn = { playerId, card };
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
    drawnCard.faceUp = false;
    p.hand[handIndex] = drawnCard;
    this.throwToDiscard(old, p, events, 'swap');
    events.push({ type: 'swapIn', playerId, cardType: drawnCard.type });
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
        c.knownBy.add(playerId);
        drawn4.push(c);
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
   *  kingSwap:  step1 { targetId, targetIndex } -> step2 { decision:'keep', ownIndex } | { decision:'reject', targetId, targetIndex, ownIndex }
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
      case 'peekOwn': {
        const c = ownCard(payload.ownIndex);
        if (!c) return { ok: false, error: 'كارت غير موجود' };
        c.knownBy.add(playerId);
        events.push({ type: 'peekInfo', playerId, privateTo: playerId, ownerId: playerId, cardId: c.id });
        return finish();
      }
      case 'peekOther': {
        const { t, card } = targetOf(payload.targetId, payload.targetIndex);
        if (!t || !card || t.id === playerId) return { ok: false, error: 'هدف غير صالح' };
        card.knownBy.add(playerId);
        events.push({ type: 'peekInfo', playerId, privateTo: playerId, ownerId: t.id, cardId: card.id });
        return finish();
      }
      case 'swap': { // خد وهات — blind swap, nobody looks
        const { t, card } = targetOf(payload.targetId, payload.targetIndex);
        const mine = ownCard(payload.ownIndex);
        if (!t || !card || !mine || t.id === playerId) return { ok: false, error: 'هدف غير صالح' };
        mine.faceUp = false; card.faceUp = false; // swapped-away cards are hidden again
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
        mine.faceUp = false;
        me.hand.splice(payload.ownIndex, 1);
        t.hand.push(mine);
        events.push({ type: 'give', playerId, targetId: t.id });
        this.log.push(`🎁 ${me.name} ادّى كارت لـ${t.name} من غير ما يشوفه.`);
        const r = finish();
        this.checkForcedScrew(me, events);
        return r;
      }
      case 'peekAll': { // كعب داير
        if (payload.mode === 'self') {
          const idxs = payload.ownIndices || [];
          if (idxs.length !== 2) return { ok: false, error: 'اختار كارتين من كروتك' };
          for (const i of idxs) { const c = ownCard(i); if (!c) return { ok: false, error: 'كارت غير موجود' }; c.knownBy.add(playerId); }
          events.push({ type: 'peekInfo', playerId, privateTo: playerId, ownerId: playerId, cardId: null, many: true });
        } else {
          const picks = payload.picks || {};
          for (const other of this.players) {
            if (other.id === playerId) continue;
            const idx = picks[other.id];
            const c = other.hand[idx];
            if (!c) return { ok: false, error: 'اختار كارت من كل لاعب' };
          }
          for (const other of this.players) {
            if (other.id === playerId) continue;
            other.hand[picks[other.id]].knownBy.add(playerId);
          }
          events.push({ type: 'peekInfo', playerId, privateTo: playerId, ownerId: null, cardId: null, many: true });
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
        if (aw.step === 'choose') {
          const { t, card } = targetOf(payload.targetId, payload.targetIndex);
          if (!t || !card || t.id === playerId) return { ok: false, error: 'هدف غير صالح' };
          card.knownBy.add(playerId);
          aw.step = 'decide';
          aw.data = { targetId: t.id, targetIndex: payload.targetIndex, cardId: card.id };
          events.push({ type: 'peekInfo', playerId, privateTo: playerId, ownerId: t.id, cardId: card.id });
          events.push({ type: 'commandStep', playerId, cmd: 'kingSwap', step: 'decide' });
          return { ok: true, events };
        }
        // step 'decide'
        const d = aw.data;
        const mine = ownCard(payload.ownIndex);
        if (!mine) return { ok: false, error: 'كارت غير موجود' };
        if (payload.decision === 'keep') {
          const t = this.playerById(d.targetId);
          const their = t.hand[d.targetIndex];
          mine.faceUp = false; their.faceUp = false;
          t.hand[d.targetIndex] = mine;
          me.hand[payload.ownIndex] = their;
          events.push({ type: 'kingSwap', playerId, targetId: t.id, kept: true });
        } else if (payload.decision === 'reject') {
          const { t, card } = targetOf(payload.targetId, payload.targetIndex);
          // Reject = blind swap with a DIFFERENT player. Fallback for 2-player
          // games (no third player exists): a different card of the same player.
          const samePlayerOk = this.players.length === 2 && payload.targetIndex !== d.targetIndex;
          if (!t || !card || t.id === playerId || (t.id === d.targetId && !samePlayerOk)) return { ok: false, error: 'لازم تبدّل مع لاعب تاني غير اللي شفته' };
          mine.faceUp = false; card.faceUp = false;
          t.hand[payload.targetIndex] = mine;
          me.hand[payload.ownIndex] = card;
          events.push({ type: 'kingSwap', playerId, targetId: t.id, kept: false });
        } else return { ok: false, error: 'اختار: يعجبك ولا لأ' };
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
        pick.faceUp = false;
        this.drawn = { playerId, card: pick }; // the kept card is now your drawn card — decide on it normally
        events.push({ type: 'khashafPick', playerId });
        this.log.push(`🥤 ${me.name} شرب الخشاف واختار كارت من أربعة.`);
        return { ok: true, events };
      }
      case 'madfaa': { // المدفع — the target's cards stay face-up for everyone until swapped away
        const { t } = targetOf(payload.targetId, 0);
        if (!t || t.id === playerId) return { ok: false, error: 'هدف غير صالح' };
        for (const c of t.hand) c.faceUp = true;
        events.push({ type: 'madfaa', playerId, targetId: t.id });
        this.log.push(`💥 ${me.name} ضرب المدفع على ${t.name} — كل ورقه بقى مكشوف لحد ما يبدّله!`);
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
    top.faceUp = false;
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
    this.discardPile.push(card);
    for (const pl of this.players) card.knownBy.add(pl.id);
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
    this.discardPile.push(card);
    for (const pl of this.players) card.knownBy.add(pl.id);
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
  cardView(card, viewerId, ownerHand) {
    const known = card.knownBy.has(viewerId) || card.faceUp; // faceUp = revealed by المدفع
    return known
      ? { id: card.id, type: card.type, value: effectiveValue(card, ownerHand || null) ?? card.value, known: true }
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
        hand: me.hand.map(c => reveal ? { id: c.id, type: c.type, value: effectiveValue(c, me.hand) ?? c.value, known: true } : this.cardView(c, playerId, me.hand)),
        peekedCount: this.peeks ? (this.peeks[playerId] || new Set()).size : 0,
        totalScore: me.totalScore,
      } : null,
      players: this.players.map(p => ({
        id: p.id, name: p.name, team: p.team, count: p.hand.length, totalScore: p.totalScore,
        cards: p.hand.map(c => reveal
          ? { id: c.id, type: c.type, value: effectiveValue(c, p.hand) ?? c.value, known: true }
          : (p.id === playerId ? this.cardView(c, playerId, p.hand) : ((c.knownBy.has(playerId) || c.faceUp) ? { id: c.id, type: c.type, value: effectiveValue(c, p.hand) ?? c.value, known: true } : { id: c.id, known: false }))),
      })),
      drawn: this.drawn && this.drawn.playerId === playerId
        ? { id: this.drawn.card.id, type: this.drawn.card.type, value: this.drawn.card.value, cmd: this.drawn.card.cmd, kind: this.drawn.card.kind }
        : (this.drawn ? { someone: true } : null),
      awaiting: this.awaiting ? {
        playerId: this.awaiting.playerId, cmd: this.awaiting.cmd, step: this.awaiting.step,
        options: this.awaiting.cmd === 'khashaf' && this.awaiting.playerId === playerId
          ? (this.awaiting.options || []).map(c => ({ type: c.type, value: c.value }))
          : undefined,
        seenCard: this.awaiting.data && this.awaiting.step === 'decide'
          ? (() => { const t = this.playerById(this.awaiting.data.targetId); const c = t && t.hand[this.awaiting.data.targetIndex]; return c ? { ownerId: t.id, index: this.awaiting.data.targetIndex, type: c.type, value: c.value } : null; })()
          : null,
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

module.exports = { ScrewGame, CARD_TYPES, VERSIONS, BASE_DECK, COMMANDS, buildDeck, makeCard, basraMatch, effectiveValue, handTotal, mulberry32 };
