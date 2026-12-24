'use strict';
/**
 * UNO Show 'Em No Mercy — authoritative rules engine (pure logic, no I/O).
 * Exact 168-card deck, Mercy Rule (25+ cards = knockout), mandatory escalating
 * stacking, draw-until-you-can-play, 7/0 hand swaps, Skip Everyone, Discard All,
 * Wild Reverse Draw 4 (incl. 2-player self-rebound), Wild Color Roulette,
 * UNO call + Catch penalty, scoring (+250 per Mercy elimination),
 * Single Round, 1000-point Match, and fixed-Rounds modes. A Mercy
 * knockout eliminates a player from the ROUND only — they are dealt
 * back in next round; only removed players (leave/disconnect) stay out.
 * Optional Double Deck mode: two full decks (336 cards), Mercy limit 35.
 * Optional Custom mode: any number of deck copies + any Mercy limit.
 * Players can be removed mid-round (kick / leave / disconnect): their hand
 * is set aside, the turn passes on, and they never come back next round.
 */

const COLORS = ['red', 'yellow', 'green', 'blue'];
const DRAW_VALUES = { draw2: 2, draw4c: 4, wildRev4: 4, wild6: 6, wild10: 10 };
const WILD_KINDS = ['wildRev4', 'roulette', 'wild6', 'wild10'];
// Only WILD cards let the player choose the color play continues with.
// The colored +4 (draw4c) keeps its own color — no color choice
// (تصحيح مارو 24 ديسمبر 2026: اختيار اللون من الوايلد بس).
const COLOR_CHOICE_KINDS = [...WILD_KINDS];

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let cardSeq = 1;
function makeCard(color, kind, value) {
  return { id: 'c' + (cardSeq++), color, kind, value: value ?? null };
}

/** Build the exact official 168-card No Mercy deck.
 *  buildDeck(true) = two full decks (336). buildDeck(n) = n full decks
 *  (custom mode; n is clamped by the server, hard cap here as a backstop). */
const MAX_DECK_COPIES = 1000; // 168,000 cards — technical ceiling, not a game limit
function buildDeck(copies = false) {
  if (copies === true) copies = 2;
  if (typeof copies === 'number' && copies > 1) {
    const n = Math.min(Math.floor(copies), MAX_DECK_COPIES);
    const deck = [];
    for (let i = 0; i < n; i++) deck.push(...buildDeck(false));
    return deck;
  }
  const deck = [];
  for (const color of COLORS) {
    for (let v = 0; v <= 9; v++) { deck.push(makeCard(color, 'num', v)); deck.push(makeCard(color, 'num', v)); } // two of each 0-9
    for (let i = 0; i < 3; i++) deck.push(makeCard(color, 'skip'));
    for (let i = 0; i < 3; i++) deck.push(makeCard(color, 'reverse'));
    for (let i = 0; i < 3; i++) deck.push(makeCard(color, 'draw2'));
    for (let i = 0; i < 2; i++) deck.push(makeCard(color, 'draw4c'));
    for (let i = 0; i < 2; i++) deck.push(makeCard(color, 'skipAll'));
    for (let i = 0; i < 3; i++) deck.push(makeCard(color, 'discardAll'));
  }
  for (let i = 0; i < 8; i++) deck.push(makeCard(null, 'wildRev4'));
  for (let i = 0; i < 8; i++) deck.push(makeCard(null, 'roulette'));
  for (let i = 0; i < 4; i++) deck.push(makeCard(null, 'wild6'));
  for (let i = 0; i < 4; i++) deck.push(makeCard(null, 'wild10'));
  return deck; // 144 colored + 24 wilds = 168
}

function cardPoints(card) {
  if (card.kind === 'num') return card.value;
  if (card.kind === 'skip' || card.kind === 'reverse' || card.kind === 'draw2') return 20;
  if (card.kind === 'draw4c' || card.kind === 'skipAll' || card.kind === 'discardAll') return 30;
  return 50; // all wilds
}

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

class UnoGame {
  /**
   * @param {Array<{id:string,name:string,isBot?:boolean}>} players 2-15
   * @param {object} [options] { mode:'single'|'match'|'rounds',
   *   totalRounds?:number, doubleDeck?:boolean,
   *   deckCopies?:number, mercyLimit?:number, rng, deck (test override) }
   */
  constructor(players, options = {}) {
    if (players.length < 2 || players.length > 15) throw new Error('UNO needs 2-15 players');
    this.rng = options.rng || Math.random;
    this.mode = options.mode || 'single';
    // Rounds mode (نظام الراوندات): host-chosen number of rounds; scores
    // accumulate across rounds and the highest total wins at the end.
    this.totalRounds = this.mode === 'rounds'
      ? Math.max(1, Math.min(Math.floor(options.totalRounds) || 1, 100))
      : null;
    this.doubleDeck = !!options.doubleDeck;
    // Custom mode: host-chosen deck copies + knockout limit. Legacy
    // doubleDeck still means exactly 2 copies / limit 35.
    this.deckCopies = options.deckCopies
      ? Math.max(1, Math.min(Math.floor(options.deckCopies), MAX_DECK_COPIES))
      : (this.doubleDeck ? 2 : 1);
    this.mercyLimit = options.mercyLimit
      ? Math.max(2, Math.floor(options.mercyLimit))
      : (this.doubleDeck ? 35 : 25);
    this.players = players.map(p => ({
      id: p.id, name: p.name, isBot: !!p.isBot,
      hand: [], setAside: [], eliminated: false, removed: false, totalScore: 0,
    }));
    this.round = 0;
    this.phase = 'lobby'; // 'playing' | 'roundOver' | 'matchOver'
    this.winnerId = null;
    this.matchWinnerId = null;
    this.lastRoundScores = null;
    this._deckOverride = options.deck || null;
    this.startRound();
  }

  // ---------- helpers ----------
  playerById(id) { return this.players.find(p => p.id === id); }
  activePlayers() { return this.players.filter(p => !p.eliminated); }
  topCard() { return this.discardPile[this.discardPile.length - 1]; }
  idxOf(player) { return this.players.indexOf(player); }

  nextActiveIdx(fromIdx, steps = 1) {
    const n = this.players.length;
    let idx = fromIdx;
    for (let s = 0; s < steps; s++) {
      do { idx = (idx + this.direction + n) % n; } while (this.players[idx].eliminated);
    }
    return idx;
  }
  currentPlayer() { return this.players[this.turnIdx]; }

  isDrawCard(card) { return DRAW_VALUES[card.kind] !== undefined; }

  isPlayable(card, player) {
    if (this.phase !== 'playing' || this.awaiting) return false;
    if (this.pendingStack) {
      return this.isDrawCard(card) && DRAW_VALUES[card.kind] >= this.pendingStack.minValue;
    }
    if (WILD_KINDS.includes(card.kind)) return true;
    const top = this.topCard();
    if (card.color && card.color === this.currentColor) return true;
    if (top) {
      if (card.kind === 'num' && top.kind === 'num' && card.value === top.value) return true;
      if (card.kind !== 'num' && card.kind === top.kind) return true; // symbol match
    }
    return false;
  }

  legalPlays(player) {
    return player.hand.filter(c => this.isPlayable(c, player));
  }

  // ---------- round setup ----------
  startRound() {
    this.round++;
    const deck = this._deckOverride ? [...this._deckOverride] : shuffle(buildDeck(this.deckCopies), this.rng);
    this._deckOverride = null;
    // Removed players (kicked / left / disconnected) stay out for good:
    // no hand, still eliminated, never dealt back in.
    for (const p of this.players) { p.hand = []; p.setAside = []; p.eliminated = !!p.removed; }
    const seated = this.players.filter(p => !p.removed);
    for (let i = 0; i < 7; i++) for (const p of seated) p.hand.push(deck.pop());
    // Flip the starting card; wild draw/roulette cards go back and we flip again.
    let first = deck.pop();
    let guard = 0;
    while (first && WILD_KINDS.includes(first.kind) && guard++ < 500) {
      deck.push(first); shuffle(deck, this.rng); first = deck.pop();
    }
    this.drawPile = deck;
    this.discardPile = [first];
    this.currentColor = first.color;
    this.direction = 1;
    this.pendingStack = null;
    this.awaiting = null;
    // Secret-powers passives are re-armed by the server after each deal.
    this.powerStackShieldIds = new Set();
    this.powerCatchShieldIds = new Set();
    this.powerRouletteShieldIds = new Set();
    this.powerLap = 1;
    this.unoVulnerableId = null;
    this.eliminatedThisRound = 0;
    this.phase = 'playing';
    this.winnerId = null;
    this.lastEvents = [{ type: 'roundStart', round: this.round }];
    // Apply a flipped colored action card's effect to the first player.
    this.turnIdx = this.players.findIndex(p => !p.removed);
    if (first.kind === 'skip') {
      this.turnIdx = this.nextActiveIdx(this.turnIdx, 1);
      this.lastEvents.push({ type: 'initialFlip', card: first, note: 'skip-first' });
    } else if (first.kind === 'reverse') {
      this.direction = -1;
      this.lastEvents.push({ type: 'initialFlip', card: first, note: 'reverse-first' });
    } else if (first.kind === 'draw2' || first.kind === 'draw4c') {
      this.pendingStack = { total: DRAW_VALUES[first.kind], minValue: DRAW_VALUES[first.kind], fromId: null };
      this.lastEvents.push({ type: 'initialFlip', card: first, note: 'draw-first' });
    } else {
      this.lastEvents.push({ type: 'initialFlip', card: first });
    }
    return this.lastEvents;
  }

  // ---------- deck management ----------
  drawCards(player, count, events) {
    // Draw the FULL count first, then check Mercy: a player on 24 forced
    // to draw +10 dies holding 34 (24+10) — the report shows the total
    // (طلب مارو 24 ديسمبر 2026), not a mid-draw stop at the limit.
    const beforeCount = player.hand.length;
    const drawn = [];
    for (let i = 0; i < count; i++) {
      if (this.drawPile.length === 0) this.reshuffle(events);
      if (this.drawPile.length === 0) break;
      const c = this.drawPile.pop();
      player.hand.push(c); drawn.push(c);
    }
    if (drawn.length) this.checkMercy(player, events, { beforeCount, drawnCount: drawn.length });
    return drawn;
  }

  reshuffle(events) {
    if (this.discardPile.length <= 1 && this.players.every(p => p.setAside.length === 0)) return;
    const top = this.discardPile.pop();
    const pool = [...this.discardPile];
    for (const p of this.players) { pool.push(...p.setAside); p.setAside = []; }
    this.discardPile = [top];
    this.drawPile = shuffle(pool, this.rng);
    if (events) events.push({ type: 'reshuffle' });
  }

  // ---------- Mercy Rule ----------
  checkMercy(player, events, details = {}) {
    if (!player.eliminated && player.hand.length >= this.mercyLimit) {
      const handCount = player.hand.length;
      player.eliminated = true;
      player.setAside = player.hand;
      player.hand = [];
      this.eliminatedThisRound++;
      // Report detail: died with handCount cards (beforeCount + drawnCount).
      events.push({ type: 'knockout', playerId: player.id, reason: 'mercy',
        handCount,
        beforeCount: details.beforeCount ?? handCount,
        drawnCount: details.drawnCount ?? 0 });
      if (this.unoVulnerableId === player.id) this.unoVulnerableId = null;
      return true;
    }
    return false;
  }

  checkRoundEnd(events) {
    if (this.phase !== 'playing') return true;
    const active = this.activePlayers();
    if (active.length === 1) { this.endRound(active[0], events); return true; }
    return false;
  }

  /**
   * Remove a player from the game for good (host kick, voluntary leave, or
   * a disconnect that outlived its grace period). Their hand is set aside
   * (it returns to the draw pile on the next reshuffle), the turn passes to
   * the next active player, and a pending stack aimed at them passes on to
   * whoever is next. They are NOT dealt into later rounds. No Mercy bonus
   * is paid for a removal — that is only for knockouts.
   */
  removePlayer(playerId, reason = 'left') {
    const events = [];
    const player = this.playerById(playerId);
    if (!player || player.removed) return { ok: false, error: 'Player not in game' };
    const wasCurrent = this.phase === 'playing' && this.currentPlayer() && this.currentPlayer().id === playerId;
    player.removed = true;
    if (this.awaiting && this.awaiting.playerId === playerId) {
      player.setAside.push(this.awaiting.card); // the drawn must-play card leaves with them
      this.awaiting = null;
    }
    if (!player.eliminated) {
      player.eliminated = true;
      player.setAside = [...player.setAside, ...player.hand];
      player.hand = [];
    }
    if (this.unoVulnerableId === playerId) this.unoVulnerableId = null;
    events.push({ type: 'playerRemoved', playerId, reason });
    if (this.phase === 'playing') {
      if (!this.checkRoundEnd(events) && wasCurrent) {
        this.turnIdx = this.nextActiveIdx(this.idxOf(player), 1);
      }
    }
    return { ok: true, events };
  }

  /** A disconnected player's seat is taken over by a bot so the round is
   *  never held hostage. The seat keeps its hand and score. */
  convertToBot(playerId) {
    const player = this.playerById(playerId);
    if (!player || player.removed || player.isBot) return { ok: false, error: 'Cannot convert' };
    player.isBot = true;
    if (!player.name.includes('🤖')) player.name = '🤖 ' + player.name;
    return { ok: true, events: [{ type: 'playerBecameBot', playerId }] };
  }

  endRound(winner, events) {
    this.phase = this.mode === 'match' ? 'roundOver' : 'roundOver';
    this.winnerId = winner.id;
    let gained = 250 * this.eliminatedThisRound;
    const breakdown = {};
    for (const p of this.players) {
      if (p.id === winner.id) continue;
      const pts = [...p.hand, ...p.setAside].reduce((s, c) => s + cardPoints(c), 0);
      breakdown[p.id] = pts;
      gained += pts;
    }
    winner.totalScore += gained;
    this.lastRoundScores = { winnerId: winner.id, gained, breakdown, mercyBonus: 250 * this.eliminatedThisRound };
    events.push({ type: 'roundEnd', winnerId: winner.id, gained, breakdown, mercyBonus: this.lastRoundScores.mercyBonus });
    if (this.mode === 'match') {
      const champ = this.players.find(p => p.totalScore >= 1000);
      if (champ) {
        this.phase = 'matchOver';
        this.matchWinnerId = champ.id;
        events.push({ type: 'matchEnd', winnerId: champ.id });
      }
    } else if (this.mode === 'rounds' && this.round >= this.totalRounds) {
      // Final round done: highest accumulated score wins the whole game
      // (ties go to the final round's winner when they are among the top).
      const top = Math.max(...this.players.map(p => p.totalScore));
      const champ = winner.totalScore === top ? winner : this.players.find(p => p.totalScore === top);
      this.phase = 'matchOver';
      this.matchWinnerId = champ.id;
      events.push({ type: 'matchEnd', winnerId: champ.id, rounds: this.totalRounds });
    } else {
      // single-round mode: matchWinnerId marks the (only) round's winner,
      // phase stays 'roundOver' so the host can start another round.
      this.matchWinnerId = winner.id;
    }
  }

  // ---------- UNO call / catch ----------
  callUno(playerId) {
    if (this.unoVulnerableId === playerId) { this.unoVulnerableId = null; return { ok: true, events: [{ type: 'unoCalled', playerId }] }; }
    return { ok: false, error: 'Nothing to call' };
  }

  consumePower(playerId, powerId, setName, events) {
    const set = this[setName];
    if (!set || !set.has(playerId)) return false;
    set.delete(playerId);
    if (events) events.push({ type: 'powerUsed', playerId }); // generic notice only
    if (this.onPowerConsumed) this.onPowerConsumed(playerId, powerId);
    return true;
  }
  applyStackShield(victim, total, events) {
    if (total > 1 && this.consumePower(victim.id, 'unoStackShield', 'powerStackShieldIds', events))
      return Math.ceil(total / 2);
    return total;
  }

  catchUno(catcherId) {
    const events = [];
    if (!this.unoVulnerableId) return { ok: false, error: 'No one to catch' };
    const target = this.playerById(this.unoVulnerableId);
    if (!target || catcherId === target.id || this.playerById(catcherId).eliminated) return { ok: false, error: 'Invalid catch' };
    this.unoVulnerableId = null;
    events.push({ type: 'unoCatch', catcherId, targetId: target.id });
    if (this.consumePower(target.id, 'unoCatchShield', 'powerCatchShieldIds', events)) {
      this.checkRoundEnd(events);
      return { ok: true, events };
    }
    this.drawCards(target, 2, events);
    this.checkRoundEnd(events);
    return { ok: true, events };
  }

  // ---------- core play ----------
  /**
   * Play a card from the current player's hand.
   * opts: { chosenColor, targetId, calledUno }
   */
  playCard(playerId, cardId, opts = {}) {
    const events = [];
    if (this.phase !== 'playing') return { ok: false, error: 'Game not in play' };
    if (this.awaiting) return { ok: false, error: 'Waiting for a choice' };
    const player = this.currentPlayer();
    if (!player || player.id !== playerId) return { ok: false, error: 'Not your turn' };
    const cardIdx = player.hand.findIndex(c => c.id === cardId);
    if (cardIdx < 0) return { ok: false, error: 'Card not in hand' };
    const card = player.hand[cardIdx];
    if (!this.isPlayable(card, player)) return { ok: false, error: 'Card is not playable now' };
    if (COLOR_CHOICE_KINDS.includes(card.kind) && !COLORS.includes(opts.chosenColor)) {
      return { ok: false, error: 'Choose a color' };
    }
    if (card.kind === 'num' && card.value === 7 && !opts.targetId) return { ok: false, error: 'Choose a swap target' };
    player.hand.splice(cardIdx, 1);
    this.resolvePlayedCard(player, card, opts, events);
    return { ok: true, events };
  }

  /** Card has left the hand; put it on the pile and apply all effects + turn flow. */
  resolvePlayedCard(player, card, opts, events) {
    const wasStackResponse = !!this.pendingStack;
    if (wasStackResponse) {
      this.pendingStack.total += DRAW_VALUES[card.kind];
      this.pendingStack.minValue = DRAW_VALUES[card.kind];
      this.pendingStack.fromId = player.id;
    } else if (this.isDrawCard(card) && card.kind !== 'wildRev4') {
      this.pendingStack = { total: DRAW_VALUES[card.kind], minValue: DRAW_VALUES[card.kind], fromId: player.id };
    }
    this.discardPile.push(card);
    // Color choice comes from wilds only; a colored card (incl. +4)
    // always continues in its own color, whatever the client sent.
    this.currentColor = (WILD_KINDS.includes(card.kind) && opts.chosenColor)
      ? opts.chosenColor : (card.color || this.currentColor);
    events.push({ type: 'play', playerId: player.id, card, stackTotal: this.pendingStack ? this.pendingStack.total : 0 });
    // A new action by the next player closes the UNO-catch window of the previous one;
    // vulnerability is (re)computed at the end of this resolution.

    // --- special effects ---
    let skipAdvance = false; // handled below via advance computation
    if (card.kind === 'discardAll') {
      const swept = [];
      player.hand = player.hand.filter(c => {
        if (c.color === card.color) { swept.push(c); return false; }
        return true;
      });
      // swept cards go UNDER the Discard All card on the pile
      this.discardPile.pop();
      this.discardPile.push(...swept, card);
      events.push({ type: 'discardAll', playerId: player.id, count: swept.length, color: card.color });
    }

    if (card.kind === 'num' && card.value === 0) {
      this.rotateHands(events);
    }
    if (card.kind === 'num' && card.value === 7 && opts.targetId) {
      const target = this.playerById(opts.targetId);
      if (target && !target.eliminated && target.id !== player.id) {
        const playerBefore = player.hand.length, targetBefore = target.hand.length;
        [player.hand, target.hand] = [target.hand, player.hand];
        events.push({ type: 'swap7', playerId: player.id, targetId: target.id });
        this.checkMercy(player, events, { beforeCount: playerBefore, drawnCount: 0 });
        this.checkMercy(target, events, { beforeCount: targetBefore, drawnCount: 0 });
      }
    }

    // UNO vulnerability: player went down to exactly 1 card
    this.unoVulnerableId = null;
    if (!player.eliminated && player.hand.length === 1 && !opts.calledUno) {
      this.unoVulnerableId = player.id;
      events.push({ type: 'unoVulnerable', playerId: player.id });
    } else if (!player.eliminated && player.hand.length === 1 && opts.calledUno) {
      events.push({ type: 'unoCalled', playerId: player.id });
    }

    // --- win check before turn passes (resolve pending draws for scoring if the
    //     winning card was a draw/roulette card) ---
    if (!player.eliminated && player.hand.length === 0) {
      if (card.kind === 'roulette') {
        const victim = this.players[this.nextActiveIdx(this.idxOf(player), 1)];
        this.resolveRoulette(victim, opts.chosenColor, events);
      } else if (this.pendingStack) {
        const victim = this.pendingStackTarget(player, card);
        const total = this.applyStackShield(victim, this.pendingStack.total, events);
        this.pendingStack = null;
        this.drawCards(victim, total, events);
      }
      this.endRound(player, events);
      return;
    }
    if (this.checkRoundEnd(events)) return;

    // --- turn advancement ---
    if (card.kind === 'roulette') {
      const victim = this.players[this.nextActiveIdx(this.idxOf(player), 1)];
      this.resolveRoulette(victim, opts.chosenColor, events);
      if (this.checkRoundEnd(events)) return;
      this.turnIdx = this.nextActiveIdx(this.idxOf(victim), 1);
      return;
    }
    if (card.kind === 'wildRev4') {
      this.direction *= -1;
      events.push({ type: 'reverse', direction: this.direction });
      this.pendingStack = { total: (wasStackResponse ? this.pendingStack.total : 4), minValue: 4, fromId: player.id };
      if (this.activePlayers().length === 2) {
        // 2-player edge case: the +4 rebounds onto the player who played it.
        this.turnIdx = this.idxOf(player);
        events.push({ type: 'rebound', playerId: player.id });
      } else {
        this.turnIdx = this.nextActiveIdx(this.idxOf(player), 1);
      }
      return;
    }
    if (this.pendingStack) { // draw2 / draw4c / wild6 / wild10 (or stacked cards)
      this.turnIdx = this.nextActiveIdx(this.idxOf(player), 1);
      return;
    }
    switch (card.kind) {
      case 'skip':
        this.turnIdx = this.nextActiveIdx(this.idxOf(player), 2);
        break;
      case 'reverse': {
        this.direction *= -1;
        events.push({ type: 'reverse', direction: this.direction });
        if (this.activePlayers().length === 2) this.turnIdx = this.idxOf(player); // acts as skip
        else this.turnIdx = this.nextActiveIdx(this.idxOf(player), 1);
        break;
      }
      case 'skipAll':
        this.turnIdx = this.idxOf(player); // play again
        events.push({ type: 'skipEveryone', playerId: player.id });
        break;
      default:
        this.turnIdx = this.nextActiveIdx(this.idxOf(player), 1);
    }
    skipAdvance = false;
    void skipAdvance;
  }

  pendingStackTarget(player, card) {
    if (card.kind === 'wildRev4') {
      if (this.activePlayers().length === 2) return player;
      return this.players[this.nextActiveIdx(this.idxOf(player), 1)];
    }
    return this.players[this.nextActiveIdx(this.idxOf(player), 1)];
  }

  rotateHands(events) {
    const active = this.activePlayers();
    if (active.length < 2) return;
    const hands = active.map(p => p.hand);
    // each player's hand passes to the NEXT player in the current direction
    const ordered = [...active].sort((a, b) => 0); // activePlayers is in seat order
    void ordered;
    for (let i = 0; i < active.length; i++) {
      const receiver = this.players[this.nextActiveIdx(this.idxOf(active[i]), 1)];
      receiver._incoming = hands[i];
    }
    for (const p of active) { p.hand = p._incoming; delete p._incoming; }
    events.push({ type: 'rotate0', direction: this.direction });
  }

  resolveRoulette(victim, color, events) {
    const beforeCount = victim.hand.length;
    const revealed = [];
    const shieldArmed = this.powerRouletteShieldIds && this.powerRouletteShieldIds.has(victim.id);
    let guard = 0;
    while (guard++ < 500) {
      if (this.drawPile.length === 0) this.reshuffle(events);
      if (this.drawPile.length === 0) break;
      const c = this.drawPile.pop();
      victim.hand.push(c); revealed.push(c);
      if (victim.hand.length >= this.mercyLimit) { this.checkMercy(victim, events, { beforeCount, drawnCount: revealed.length }); break; }
      if (c.color === color) break; // wilds have color null -> never match
      if (shieldArmed && revealed.length >= 3) {
        this.consumePower(victim.id, 'unoRouletteShield', 'powerRouletteShieldIds', events);
        break;
      }
    }
    events.push({ type: 'roulette', targetId: victim.id, color, revealed });
    return revealed;
  }

  /** Current player gives up stacking and draws the whole accumulated stack. */
  drawStack(playerId) {
    const events = [];
    if (this.phase !== 'playing' || this.awaiting) return { ok: false, error: 'Cannot draw now' };
    const player = this.currentPlayer();
    if (!player || player.id !== playerId) return { ok: false, error: 'Not your turn' };
    if (!this.pendingStack) return { ok: false, error: 'No stack to draw' };
    const total = this.applyStackShield(player, this.pendingStack.total, events);
    this.pendingStack = null;
    this.unoVulnerableId = null;
    events.push({ type: 'drawStack', playerId, count: total });
    this.drawCards(player, total, events);
    if (!this.checkRoundEnd(events)) {
      if (!player.eliminated) this.turnIdx = this.nextActiveIdx(this.idxOf(player), 1);
      else this.turnIdx = this.nextActiveIdx(this.idxOf(player), 1);
    }
    return { ok: true, events };
  }

  /**
   * Draw-until-you-can-play: the current player keeps drawing one by one until a
   * playable card appears; that card is played immediately (or awaits a choice).
   * opts: { calledUno } used if the auto-played card leaves the player at 1 card.
   */
  drawForTurn(playerId, opts = {}) {
    const events = [];
    if (this.phase !== 'playing' || this.awaiting) return { ok: false, error: 'Cannot draw now' };
    const player = this.currentPlayer();
    if (!player || player.id !== playerId) return { ok: false, error: 'Not your turn' };
    if (this.pendingStack) return { ok: false, error: 'Stack is active — stack or draw the stack' };
    this.unoVulnerableId = null;
    const beforeCount = player.hand.length;
    let drawnCount = 0;
    let guard = 0;
    while (guard++ < 200) {
      if (this.drawPile.length === 0) this.reshuffle(events);
      if (this.drawPile.length === 0) { // nothing left anywhere: turn passes
        this.turnIdx = this.nextActiveIdx(this.idxOf(player), 1);
        events.push({ type: 'drawPass', playerId });
        return { ok: true, events };
      }
      const c = this.drawPile.pop();
      player.hand.push(c);
      drawnCount++;
      events.push({ type: 'drawOne', playerId, count: player.hand.length });
      if (this.checkMercy(player, events, { beforeCount, drawnCount })) { // knocked out mid-draw
        events.push({ type: 'drewTurn', playerId, count: drawnCount });
        if (!this.checkRoundEnd(events)) this.turnIdx = this.nextActiveIdx(this.idxOf(player), 1);
        return { ok: true, events };
      }
      if (this.isPlayableIgnoringTurn(c)) {
        events.push({ type: 'drewTurn', playerId, count: drawnCount });
        // must be played immediately
        player.hand.splice(player.hand.indexOf(c), 1);
        const needsColor = COLOR_CHOICE_KINDS.includes(c.kind);
        const needsTarget = c.kind === 'num' && c.value === 7;
        if (needsColor || needsTarget) {
          this.awaiting = { playerId, card: c, needsColor, needsTarget, calledUno: !!opts.calledUno };
          events.push({ type: 'awaitingChoice', playerId, needsColor, needsTarget, card: c });
          return { ok: true, events };
        }
        this.resolvePlayedCard(player, c, { calledUno: !!opts.calledUno }, events);
        return { ok: true, events };
      }
    }
    return { ok: true, events };
  }

  isPlayableIgnoringTurn(card) {
    if (WILD_KINDS.includes(card.kind)) return true;
    const top = this.topCard();
    if (card.color && card.color === this.currentColor) return true;
    if (top) {
      if (card.kind === 'num' && top.kind === 'num' && card.value === top.value) return true;
      if (card.kind !== 'num' && card.kind === top.kind) return true;
    }
    return false;
  }

  /** Submit the pending choice for an auto-drawn card (color and/or 7-swap target). */
  chooseOption(playerId, opts = {}) {
    const events = [];
    if (!this.awaiting || this.awaiting.playerId !== playerId) return { ok: false, error: 'No pending choice for you' };
    const { card, needsColor, needsTarget, calledUno } = this.awaiting;
    if (needsColor && !COLORS.includes(opts.chosenColor)) return { ok: false, error: 'Choose a color' };
    if (needsTarget && !opts.targetId) return { ok: false, error: 'Choose a swap target' };
    const player = this.playerById(playerId);
    this.awaiting = null;
    this.resolvePlayedCard(player, card, { chosenColor: opts.chosenColor, targetId: opts.targetId, calledUno }, events);
    return { ok: true, events };
  }

  // ---------- bot brain (used by the server) ----------
  botTakeTurn(playerId) {
    const player = this.playerById(playerId);
    if (!player || this.phase !== 'playing') return { ok: false, error: 'not playing' };
    if (this.awaiting && this.awaiting.playerId === playerId) {
      return this.chooseOption(playerId, {
        chosenColor: this.botBestColor(player),
        targetId: this.botSwapTarget(player),
      });
    }
    if (this.pendingStack) {
      const stackable = this.legalPlays(player).sort((a, b) => DRAW_VALUES[a.kind] - DRAW_VALUES[b.kind]);
      if (stackable.length) {
        const card = stackable[0];
        return this.playCard(playerId, card.id, {
          chosenColor: this.botBestColor(player), targetId: this.botSwapTarget(player), calledUno: true,
        });
      }
      return this.drawStack(playerId);
    }
    const legal = this.legalPlays(player);
    if (!legal.length) return this.drawForTurn(playerId, { calledUno: true });
    const score = c => {
      if (this.isDrawCard(c)) return 100 + DRAW_VALUES[c.kind];
      if (c.kind === 'roulette') return 90;
      if (c.kind === 'skipAll') return 80;
      if (c.kind === 'skip' || c.kind === 'reverse') return 70;
      if (c.kind === 'discardAll') return 60 + player.hand.filter(x => x.color === c.color).length;
      if (c.kind === 'num' && (c.value === 0 || c.value === 7)) return 50;
      if (c.kind === 'num') return c.value;
      return 40;
    };
    legal.sort((a, b) => score(b) - score(a));
    const card = legal[0];
    return this.playCard(playerId, card.id, {
      chosenColor: this.botBestColor(player), targetId: this.botSwapTarget(player), calledUno: true,
    });
  }

  botBestColor(player) {
    const counts = { red: 0, yellow: 0, green: 0, blue: 0 };
    for (const c of player.hand) if (c.color) counts[c.color]++;
    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
  }

  botSwapTarget(player) {
    const others = this.activePlayers().filter(p => p.id !== player.id);
    if (!others.length) return null;
    const smallest = others.reduce((a, b) => (a.hand.length <= b.hand.length ? a : b));
    if (smallest.hand.length < player.hand.length) return smallest.id;
    return others.reduce((a, b) => (a.hand.length >= b.hand.length ? a : b)).id;
  }

  // ---------- sanitized state ----------
  stateFor(playerId) {
    const me = this.playerById(playerId);
    return {
      game: 'uno',
      phase: this.phase,
      mode: this.mode,
      totalRounds: this.totalRounds,
      doubleDeck: this.doubleDeck,
      deckCopies: this.deckCopies,
      mercyLimit: this.mercyLimit,
      round: this.round,
      me: me ? { id: me.id, name: me.name, hand: me.eliminated ? [] : me.hand, eliminated: me.eliminated, totalScore: me.totalScore } : null,
      players: this.players.map(p => ({
        id: p.id, name: p.name, isBot: p.isBot,
        count: p.eliminated ? p.setAside.length : p.hand.length,
        eliminated: p.eliminated, removed: !!p.removed, totalScore: p.totalScore,
      })),
      topCard: this.topCard() || null,
      currentColor: this.currentColor,
      direction: this.direction,
      turnId: this.phase === 'playing' ? this.currentPlayer().id : null,
      pendingStack: this.pendingStack ? { total: this.pendingStack.total, minValue: this.pendingStack.minValue } : null,
      drawPileCount: this.drawPile.length,
      discardPileCount: this.discardPile.length,
      unoVulnerableId: this.unoVulnerableId,
      awaiting: this.awaiting ? {
        playerId: this.awaiting.playerId, needsColor: this.awaiting.needsColor,
        needsTarget: this.awaiting.needsTarget, card: this.awaiting.card,
      } : null,
      legalCardIds: me && this.phase === 'playing' && this.currentPlayer() && this.currentPlayer().id === playerId && !this.awaiting
        ? this.legalPlays(me).map(c => c.id) : [],
      winnerId: this.winnerId,
      matchWinnerId: this.matchWinnerId,
      lastRoundScores: this.lastRoundScores,
    };
  }

  /**
   * PUBLIC state for the host display screen (شاشة الهوست).
   * Contains ONLY what is visible on the table: no hands, no private data.
   */
  publicState() {
    return {
      game: 'uno',
      phase: this.phase,
      mode: this.mode,
      totalRounds: this.totalRounds,
      doubleDeck: this.doubleDeck,
      deckCopies: this.deckCopies,
      mercyLimit: this.mercyLimit,
      round: this.round,
      players: this.players.map(p => ({
        id: p.id, name: p.name, isBot: p.isBot,
        count: p.eliminated ? p.setAside.length : p.hand.length,
        eliminated: p.eliminated, removed: !!p.removed, totalScore: p.totalScore,
      })),
      topCard: this.topCard() || null,
      recentCards: this.discardPile.slice(-6), // most recently played cards (bottom..top)
      currentColor: this.currentColor,
      direction: this.direction,
      turnId: this.phase === 'playing' ? this.currentPlayer().id : null,
      pendingStack: this.pendingStack ? { total: this.pendingStack.total, minValue: this.pendingStack.minValue } : null,
      drawPileCount: this.drawPile.length,
      unoVulnerableId: this.unoVulnerableId,
      winnerId: this.winnerId,
      matchWinnerId: this.matchWinnerId,
      lastRoundScores: this.lastRoundScores,
    };
  }
}

module.exports = { UnoGame, buildDeck, cardPoints, COLORS, DRAW_VALUES, WILD_KINDS, COLOR_CHOICE_KINDS, mulberry32, MAX_DECK_COPIES };
