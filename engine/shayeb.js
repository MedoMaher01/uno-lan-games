'use strict';
/**
 * الشايب — Egyptian Old Maid. The Egyptian/Arab way (جواكر): remove three
 * kings and keep only شايب الكبة (K♥) — the one card with no pair.
 * 49 cards dealt out to everyone (3-8 players; 4 is the classic table).
 *
 * Rules:
 *  - Pairs (two cards of the same rank, suit doesn't matter) are thrown
 *    face-up automatically after the deal and after every draw.
 *  - On your turn you draw one face-down card from the player before you
 *    (اللي قبلك) — you pick a position from their fanned hand; their hand
 *    is shuffled first so positions can't be tracked.
 *  - Empty hand = safe, you leave the round in finishing order.
 *  - The last player left holding one card holds الشايب and loses.
 *  - Points per round by finishing order (جواكر scale for 4 players:
 *    300/150/75, loser 25; generalised for other counts), match over a
 *    host-chosen number of rounds (default 5), highest total wins.
 */
const { buildDeck, shuffle, sortHand, cardName, rankName } = require('./cards.js');

const MIN_PLAYERS = 3, MAX_PLAYERS = 8;
const SHAYEB = { suit: 'hearts', rank: 13 };
const placePoints = (place, n) => place >= n ? 25 : Math.max(50, Math.round(300 / (2 ** (place - 1))));

class ShayebGame {
  constructor(players, options = {}) {
    const active = players.filter(p => p.role !== 'spectator');
    if (active.length < MIN_PLAYERS || active.length > MAX_PLAYERS)
      throw new Error('الشايب محتاج 3-8 لاعبين');
    this.rng = options.rng || Math.random;
    this.totalRounds = Math.max(1, Math.min(Math.floor(+options.totalRounds) || 5, 100));
    this.people = players.map(p => ({
      id: p.id, name: p.name, isBot: !!p.isBot,
      role: p.role === 'spectator' ? 'spectator' : 'player',
      hand: [], pairs: 0, totalScore: 0, roundsWon: 0, removed: false, finishedPlace: null,
    }));
    this.players = this.people.filter(p => p.role === 'player');
    this.round = 0;
    this.phase = 'playing'; // playing | roundOver | matchOver
    this.turnIdx = 0;
    this.finished = [];     // player ids in finishing order
    this.loserId = null;
    this.lastRound = null;
    this.matchWinnerId = null;
    this.lastDraw = null;
    this.log = [];
    this.lastEvents = [];
    this.timerEndsAt = null;
    this.startRound();
  }

  playerById(id) { return this.people.find(p => p.id === id); }
  activePlayers() { return this.players.filter(p => !p.removed && p.finishedPlace == null); }
  currentPlayer() { return this.players[this.turnIdx]; }
  /** The player you draw from: the nearest still-playing seat before you. */
  drawFrom(player) {
    // Secret power: draw from a chosen player instead of the previous one.
    const overrideId = this.powerDrawFromOverride && this.powerDrawFromOverride.get(player.id);
    if (overrideId) {
      const p = this.playerById(overrideId);
      if (p && p !== player && !p.removed && p.finishedPlace == null && p.hand.length) return p;
    }
    const idx = this.players.indexOf(player);
    for (let k = 1; k <= this.players.length; k++) {
      const p = this.players[(idx - k + this.players.length * k) % this.players.length];
      if (p !== player && !p.removed && p.finishedPlace == null && p.hand.length) return p;
    }
    return null;
  }

  throwPairs(player, events) {
    let thrown = 0;
    const heldIds = this.powerHeldPair && this.powerHeldPair.get(player.id);
    for (let rank = 1; rank <= 13; rank++) {
      // Secret handicap: the held first pair stays in hand until after
      // the owner's first turn.
      const mine = player.hand.filter(c => c.rank === rank && !(heldIds && heldIds.has(c.id)));
      const pairs = Math.floor(mine.length / 2);
      if (!pairs) continue;
      const drop = new Set(mine.slice(0, pairs * 2).map(c => c.id));
      player.hand = player.hand.filter(c => !drop.has(c.id));
      player.pairs += pairs;
      thrown += pairs;
      if (events) events.push({ type: 'pairThrown', playerId: player.id, rank, pairs });
    }
    sortHand(player.hand);
    if (thrown > 0 && this.powerPairBonusIds && this.powerPairBonusIds.has(player.id)) {
      this.powerPairBonusIds.delete(player.id);
      player.powerBonusPoints = (player.powerBonusPoints || 0) + 10;
      if (events) events.push({ type: 'powerUsed', playerId: player.id });
      if (this.onPowerConsumed) this.onPowerConsumed(player.id, 'shyPairBonus');
    }
    return thrown;
  }

  startRound() {
    const events = [];
    this.round++;
    this.phase = 'playing';
    this.finished = [];
    this.loserId = null;
    this.lastDraw = null;
    for (const p of this.players) { p.hand = []; p.pairs = 0; p.finishedPlace = null; p.powerBonusPoints = 0; }
    this.powerFanLocks = new Map();
    this.powerExtraDrawIds = new Set();
    this.powerDrawFromOverride = new Map();
    this.powerSafeDrawIds = new Set();
    this.powerPairBonusIds = new Set();
    this.powerLap = 1;
    // 49 cards: every king except شايب الكبة leaves the deck.
    const deck = shuffle(buildDeck().filter(c => !(c.rank === 13 && c.suit !== SHAYEB.suit)), this.rng);
    const active = this.players.filter(p => !p.removed);
    deck.forEach((card, i) => active[i % active.length].hand.push(card));
    // Secret handicap: mark one dealt pair as held before pairs throw.
    this.powerHeldPair = new Map();
    if (this.powerHoldPairIds) {
      for (const p of active) {
        if (!this.powerHoldPairIds.has(p.id)) continue;
        for (let rank = 1; rank <= 13; rank++) {
          const mine = p.hand.filter(c => c.rank === rank);
          if (mine.length >= 2) {
            this.powerHeldPair.set(p.id, new Set([mine[0].id, mine[1].id]));
            break;
          }
        }
      }
      this.powerHoldPairIds = new Set();
    }
    for (const p of active) this.throwPairs(p, null);
    // First drawer: whoever holds the most cards after pairs (ties -> seat
    // order); with 4 players that is the 13-card seat, as in جواكر.
    let starter = active[0];
    for (const p of active) if (p.hand.length > starter.hand.length) starter = p;
    this.turnIdx = this.players.indexOf(starter);
    // Anyone already empty after the deal is safe immediately.
    for (const p of active) if (!p.hand.length) this.finishPlayer(p, events);
    if (this.phase === 'playing' && (!this.currentPlayer().hand.length || this.currentPlayer().finishedPlace != null))
      this.advanceTurn();
    events.push({ type: 'roundStart', round: this.round });
    this.log.push(`👴 الراوند ${this.round}: الأزواج اترمت، و${this.currentPlayer().name} يبدأ السحب من اللي قبله.`);
    this.checkRoundEnd(events);
    this.lastEvents = events;
    return events;
  }

  finishPlayer(player, events) {
    if (player.finishedPlace != null) return;
    player.finishedPlace = this.finished.length + 1;
    this.finished.push(player.id);
    this.log.push(`✅ ${player.name} خلّص ورقه وخرج في المركز ${player.finishedPlace}.`);
    events.push({ type: 'finished', playerId: player.id, place: player.finishedPlace });
  }

  advanceTurn() {
    let i = this.turnIdx;
    for (let k = 0; k < this.players.length; k++) {
      i = (i + 1) % this.players.length;
      const p = this.players[i];
      if (!p.removed && p.finishedPlace == null && p.hand.length) { this.turnIdx = i; return; }
    }
  }

  checkRoundEnd(events) {
    if (this.phase !== 'playing') return false;
    const still = this.activePlayers();
    if (still.length > 1) return false;
    const loser = still[0] || null;
    this.loserId = loser ? loser.id : null;
    const n = this.players.filter(p => !p.removed).length;
    const points = {};
    this.finished.forEach((id, i) => { points[id] = placePoints(i + 1, n); });
    if (loser) points[loser.id] = 25;
    for (const p of this.players)
      if (p.powerBonusPoints) points[p.id] = (points[p.id] || 0) + p.powerBonusPoints;
    for (const [id, pts] of Object.entries(points)) {
      const p = this.playerById(id);
      if (p) p.totalScore += pts;
    }
    if (this.finished[0]) this.playerById(this.finished[0]).roundsWon++;
    this.lastRound = { loserId: this.loserId, finished: [...this.finished], points };
    if (loser) this.log.push(`👴 ${loser.name} فضل معاه الشايب وخسر الراوند!`);
    events.push({ type: 'roundEnd', loserId: this.loserId });
    if (this.round >= this.totalRounds || this.players.filter(p => !p.removed).length < MIN_PLAYERS) {
      const ranked = this.players.filter(p => !p.removed)
        .sort((a, b) => b.totalScore - a.totalScore || b.roundsWon - a.roundsWon);
      this.matchWinnerId = ranked[0] ? ranked[0].id : null;
      this.phase = 'matchOver';
      if (ranked[0]) {
        this.log.push(`👑 ${ranked[0].name} كسب الجيم بـ${ranked[0].totalScore} نقطة!`);
        events.push({ type: 'matchEnd', winnerId: ranked[0].id });
      }
    } else this.phase = 'roundOver';
    return true;
  }

  /** Draw the face-down card at `index` from the player before you. */
  drawCard(playerId, index) {
    const events = [];
    if (this.phase !== 'playing') return { ok: false, error: 'الراوند خلص' };
    const player = this.playerById(playerId);
    if (!player || player.removed || player.role !== 'player') return { ok: false, error: 'مش لاعب في الجيم' };
    if (this.currentPlayer().id !== playerId) return { ok: false, error: 'مش دورك' };
    const from = this.drawFrom(player);
    if (!from) return { ok: false, error: 'مفيش حد تسحب منه' };
    if (this.powerDrawFromOverride) this.powerDrawFromOverride.delete(playerId);
    // Secret power: a peeked fan stays exactly as seen for this draw.
    const lock = this.powerFanLocks && this.powerFanLocks.get(playerId);
    const fanLocked = !!(lock && lock.fromId === from.id);
    if (this.powerFanLocks) this.powerFanLocks.delete(playerId);
    if (!fanLocked) shuffle(from.hand, this.rng); // positions can't be tracked
    const idx = Math.max(0, Math.min(Math.floor(+index) || 0, from.hand.length - 1));
    let [card] = from.hand.splice(idx, 1);
    // Secret passive: drawing الشايب itself sends it back for another card.
    if (card.rank === 13 && card.suit === 'hearts' && from.hand.length
        && this.powerSafeDrawIds && this.powerSafeDrawIds.has(playerId)) {
      this.powerSafeDrawIds.delete(playerId);
      events.push({ type: 'powerUsed', playerId }); // generic notice only
      if (this.onPowerConsumed) this.onPowerConsumed(playerId, 'shySafeDrawShield');
      from.hand.push(card);
      const safeIdx = from.hand.findIndex(c => !(c.rank === 13 && c.suit === 'hearts'));
      [card] = from.hand.splice(safeIdx, 1);
      sortHand(from.hand);
    }
    player.hand.push(card);
    if (this.powerHeldPair) this.powerHeldPair.delete(playerId); // handicap served
    const pairs = this.throwPairs(player, events);
    this.lastDraw = { playerId, fromId: from.id, pairs };
    this.log.push(`🂠 ${player.name} سحب كارت من ${from.name}${pairs ? ` ورمى زوج ${rankName(card.rank)}` : ''}.`);
    events.push({ type: 'drew', playerId, fromId: from.id, pairs });
    events.push({ type: 'drewCard', playerId, card, privateTo: playerId });
    if (!from.hand.length) this.finishPlayer(from, events);
    if (!player.hand.length) this.finishPlayer(player, events);
    if (!this.checkRoundEnd(events)) {
      // Secret power: a second draw this turn.
      if (this.powerExtraDrawIds && this.powerExtraDrawIds.has(playerId)) {
        this.powerExtraDrawIds.delete(playerId);
        if (player.finishedPlace == null && player.hand.length && this.drawFrom(player)) {
          const src = this.drawFrom(player);
          const second = this.drawCard(playerId, Math.floor(this.rng() * src.hand.length));
          if (second.ok) return { ok: true, events: [...events, ...second.events] };
        }
      }
      this.advanceTurn();
    }
    return { ok: true, events };
  }

  nextRound(playerId, isHost) {
    if (!isHost) return { ok: false, error: 'فقط المضيف يبدأ الراوند اللي بعده' };
    if (this.phase !== 'roundOver') return { ok: false, error: 'الراوند لسه مخلصش' };
    return { ok: true, events: this.startRound() };
  }
  hostAdvance(isHost) { return this.nextRound(null, isHost); }

  botTakeTurn(playerId) {
    const player = this.playerById(playerId);
    if (!player || this.phase !== 'playing' || this.currentPlayer().id !== playerId)
      return { ok: false, error: 'مش دور البوت' };
    const from = this.drawFrom(player);
    let idx = from ? Math.floor(this.rng() * from.hand.length) : 0;
    const lock = this.powerFanLocks && this.powerFanLocks.get(playerId);
    if (from && lock && lock.fromId === from.id && from.hand[lock.index]) {
      const peeked = from.hand[lock.index];
      const isShayeb = peeked.rank === 13 && peeked.suit === 'hearts';
      idx = isShayeb && from.hand.length > 1
        ? (lock.index + 1) % from.hand.length
        : lock.index;
    }
    return this.drawCard(playerId, idx);
  }

  removePlayer(playerId, reason = 'left') {
    const events = [];
    const p = this.playerById(playerId);
    if (!p || p.removed) return { ok: false, error: 'اللاعب غير موجود' };
    const wasTurn = this.phase === 'playing' && p.role === 'player' && this.currentPlayer().id === playerId;
    p.removed = true;
    p.hand = [];
    this.log.push(`🚪 خرج ${p.name} من اللعبة.`);
    events.push({ type: 'playerRemoved', playerId, reason });
    if (p.role === 'player' && this.phase === 'playing') {
      if (!this.checkRoundEnd(events) && wasTurn) this.advanceTurn();
    }
    return { ok: true, events };
  }

  baseState() {
    const cur = this.phase === 'playing' ? this.currentPlayer() : null;
    const from = cur ? this.drawFrom(cur) : null;
    return {
      game: 'shayeb', phase: this.phase, round: this.round, totalRounds: this.totalRounds,
      turnId: cur ? cur.id : null, drawFromId: from ? from.id : null,
      finished: [...this.finished], loserId: this.loserId,
      lastRound: this.lastRound, matchWinnerId: this.matchWinnerId, lastDraw: this.lastDraw,
      players: this.people.map(p => ({
        id: p.id, name: p.name, isBot: p.isBot, role: p.role, count: p.hand.length,
        pairs: p.pairs, totalScore: p.totalScore, roundsWon: p.roundsWon,
        finishedPlace: p.finishedPlace, removed: p.removed,
      })),
      log: this.log.slice(-12),
    };
  }
  stateFor(playerId) {
    const me = this.playerById(playerId);
    return {
      ...this.baseState(),
      me: me ? { id: me.id, name: me.name, role: me.role, hand: me.hand.map(c => ({ ...c })),
        hasShayeb: me.hand.some(c => c.rank === 13 && c.suit === SHAYEB.suit) } : null,
    };
  }
  publicState() { return this.baseState(); }
}

module.exports = { ShayebGame, SHAYEB, placePoints, MIN_PLAYERS, MAX_PLAYERS };
