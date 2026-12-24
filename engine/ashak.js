'use strict';
/**
 * أشك — Egyptian bluffing game (لعبة الكدب), in two modes:
 *
 *  1. أشك كروت (cards): 52 cards dealt out as evenly as possible.
 *     The pile starter throws 1-4 cards face-down and announces a RANK
 *     («سبعات!» — A,2..10,J,Q,K; suits/colors play no part, تصحيح مارو
 *     24 ديسمبر 2026). Every following player must throw 1-4 cards
 *     face-down claiming the SAME rank — truthfully or lying. Instead of
 *     throwing, the next player may shout «أشك!» and flip the last
 *     throw: if any card is not the claimed rank the liar takes the
 *     whole pile and the challenger starts a new pile; if all are
 *     honest the challenger takes the pile and the thrower starts anew.
 *  2. أشك دومينو (domino): same bluff with double-six tiles (28 dealt
 *     out), throws of 1-7 tiles. The claim is a number 0-6 («شيش!»);
 *     a tile is honest when either end shows the claimed number.
 *
 *  Passing (عدّي دوري): with a pile on the table a player may pass
 *  instead of throwing/challenging (the pile starter must throw). If
 *  EVERY active player passes in a row since the last throw, a vote
 *  opens: unanimous approval kills the pile (removed from the game for
 *  good) and the player to move starts a new pile; any rejection keeps
 *  the pile and the player to move must throw or challenge — no more
 *  passing until someone throws.
 *
 * Emptying your hand on a throw only wins once the next player lets it
 * pass (plays on or concedes) or challenges and finds you honest.
 * Round winner +100; match over a host-chosen number of rounds.
 */
const { buildDeck, shuffle, sortHand, suitOf, rankName } = require('./cards.js');

const MIN_PLAYERS = 3, MAX_PLAYERS = 8;
const DOMINO_NAMES = ['أبيض', 'يك', 'دو', 'سه', 'جهار', 'بيش', 'شيش'];
const RANK_LABELS = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };
const rankLabel = r => RANK_LABELS[r] || String(r);

function buildTiles() {
  const tiles = [];
  for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++)
    tiles.push({ id: `d${a}-${b}`, a, b });
  return tiles;
}

class AshakGame {
  constructor(players, options = {}) {
    const active = players.filter(p => p.role !== 'spectator');
    if (active.length < MIN_PLAYERS || active.length > MAX_PLAYERS)
      throw new Error('أشك محتاجة 3-8 لاعبين');
    this.rng = options.rng || Math.random;
    this.mode = options.mode === 'domino' ? 'domino' : 'cards';
    this.totalRounds = Math.max(1, Math.min(Math.floor(+options.totalRounds) || 3, 100));
    this.people = players.map(p => ({
      id: p.id, name: p.name, isBot: !!p.isBot,
      role: p.role === 'spectator' ? 'spectator' : 'player',
      hand: [], totalScore: 0, roundsWon: 0, removed: false,
    }));
    this.players = this.people.filter(p => p.role === 'player');
    this.round = 0;
    this.phase = 'playing'; // playing | roundOver | matchOver
    this.pile = [];         // face-down items, in throw order
    this.claim = null;      // rank 1-13 (cards) or number 0-6 (domino)
    this.passStreak = 0;    // consecutive passes since the last throw
    this.vote = null;       // {votes:{playerId:bool}} pile-death vote
    this.noPass = false;    // vote rejected: throw or challenge only
    this.deadCount = 0;     // items removed from the game by a pile-death vote
    this.lastThrow = null;  // {playerId, count, items:[ids]} — items stay secret until challenged
    this.turnIdx = 0;
    this.winnerId = null;
    this.lastRound = null;
    this.lastChallenge = null;
    this.matchWinnerId = null;
    this.log = [];
    this.lastEvents = [];
    this.timerEndsAt = null;
    this.startRound();
  }

  playerById(id) { return this.people.find(p => p.id === id); }
  activePlayers() { return this.players.filter(p => !p.removed); }
  currentPlayer() { return this.players[this.turnIdx]; }
  maxThrow() { return this.mode === 'domino' ? 7 : 4; }
  claimLabel(claim = this.claim) {
    if (claim == null) return null;
    return this.mode === 'domino'
      ? `${DOMINO_NAMES[claim]} (${claim})`
      : `${rankName(claim)} (${rankLabel(claim)})`;
  }
  honest(item, claim = this.claim) {
    return this.mode === 'domino'
      ? (item.a === claim || item.b === claim)
      : item.rank === claim;
  }
  itemLabel(item) {
    return this.mode === 'domino'
      ? `[${item.a}|${item.b}]`
      : `${item.rank === 1 ? 'آص' : item.rank === 11 ? 'ولد' : item.rank === 12 ? 'بنت' : item.rank === 13 ? 'شايب' : item.rank} ${suitOf(item.suit).name}`;
  }

  startRound() {
    const events = [];
    this.round++;
    this.phase = 'playing';
    this.pile = [];
    this.claim = null;
    this.lastThrow = null;
    this.lastChallenge = null;
    this.passStreak = 0;
    this.vote = null;
    this.noPass = false;
    this.deadCount = 0;
    this.winnerId = null;
    this.powerChallengeShieldIds = new Set();
    this.powerReducePenaltyIds = new Set();
    this.powerFreePassIds = new Set();
    this.powerNoChallengeIds = new Set();
    this.powerLap = 1;
    const active = this.activePlayers();
    const items = shuffle(this.mode === 'domino' ? buildTiles() : buildDeck(), this.rng);
    for (const p of this.players) p.hand = [];
    items.forEach((item, i) => active[i % active.length].hand.push(item));
    for (const p of active)
      if (this.mode === 'cards') sortHand(p.hand);
      else p.hand.sort((x, y) => (x.a + x.b) - (y.a + y.b));
    // Round starter rotates by round number among active seats.
    const starter = active[(this.round - 1) % active.length];
    this.turnIdx = this.players.indexOf(starter);
    events.push({ type: 'roundStart', round: this.round });
    this.log.push(`🤥 الراوند ${this.round} (${this.mode === 'domino' ? 'أشك دومينو' : 'أشك كروت'}): ${starter.name} يبدأ الكومة ويعلن ${this.mode === 'domino' ? 'الرقم' : 'رقم الكارت'}.`);
    this.lastEvents = events;
    return events;
  }

  advanceTurn() {
    let i = this.turnIdx;
    for (let k = 0; k < this.players.length; k++) {
      i = (i + 1) % this.players.length;
      if (!this.players[i].removed) { this.turnIdx = i; return; }
    }
  }

  /** Throw 1-4 cards / 1-7 tiles face-down. `claim` is required only
   *  when starting a new pile (rank 1-13 for cards, number 0-6 for
   *  domino); afterwards the claim is fixed for the pile. Throwing also
   *  accepts the previous throw (a pending empty-hand win is confirmed)
   *  and resets the pass streak / no-pass lock. */
  throwItems(playerId, itemIds, claim) {
    const events = [];
    if (this.phase !== 'playing') return { ok: false, error: 'الراوند خلص' };
    const player = this.playerById(playerId);
    if (!player || player.removed || player.role !== 'player') return { ok: false, error: 'مش لاعب في الجيم' };
    if (this.currentPlayer().id !== playerId) return { ok: false, error: 'مش دورك' };
    if (this.vote) return { ok: false, error: 'في تصويت على موت الكومة — صوّت الأول' };
    const ids = [...new Set(Array.isArray(itemIds) ? itemIds : [])];
    if (ids.length < 1 || ids.length > this.maxThrow())
      return { ok: false, error: `ارمي من 1 لـ${this.maxThrow()} بس` };
    const items = ids.map(id => player.hand.find(c => c.id === id));
    if (items.some(c => !c)) return { ok: false, error: 'في حاجة من دول مش في إيدك' };
    if (this.claim == null) {
      const valid = this.mode === 'domino'
        ? Number.isInteger(claim) && claim >= 0 && claim <= 6
        : Number.isInteger(claim) && claim >= 1 && claim <= 13;
      if (!valid) return { ok: false, error: this.mode === 'domino' ? 'اختار رقم الإعلان (0-6)' : 'اختار رقم الإعلان (A لحد K)' };
      this.claim = claim;
    }
    // Playing on accepts the previous throw — if that player emptied
    // their hand, they win the round right now.
    if (this.lastThrow) {
      const prev = this.playerById(this.lastThrow.playerId);
      if (prev && !prev.removed && prev.hand.length === 0) {
        this.endRound(events, prev);
        return { ok: true, events };
      }
    }
    const drop = new Set(ids);
    player.hand = player.hand.filter(c => !drop.has(c.id));
    this.pile.push(...items);
    this.lastThrow = { playerId, count: items.length, itemIds: ids };
    this.passStreak = 0;
    this.noPass = false;
    this.log.push(`🤥 ${player.name} رمى ${items.length} مقلوب وقال «${this.claimLabel()}» — الكومة بقى فيها ${this.pile.length}.`);
    events.push({ type: 'threw', playerId, count: items.length, claim: this.claim, pileCount: this.pile.length });
    this.advanceTurn();
    return { ok: true, events };
  }

  /** «أشك!» — flip the last throw. Only the player whose turn it is
   *  (the next player) may challenge, instead of throwing. */
  challenge(playerId) {
    const events = [];
    if (this.phase !== 'playing') return { ok: false, error: 'الراوند خلص' };
    const player = this.playerById(playerId);
    if (!player || player.removed || player.role !== 'player') return { ok: false, error: 'مش لاعب في الجيم' };
    if (this.currentPlayer().id !== playerId) return { ok: false, error: 'الأشك من اللي عليه الدور بس' };
    if (this.vote) return { ok: false, error: 'في تصويت على موت الكومة — صوّت الأول' };
    // Secret handicap: no challenging during the first lap.
    if (this.powerNoChallengeIds && this.powerNoChallengeIds.has(playerId)
        && (this.powerLap || 1) <= 1)
      return { ok: false, error: 'مش قادر تقول أشك دلوقتي — ارمي أو عدّي' };
    if (!this.lastThrow) return { ok: false, error: 'مفيش رمية تتشك فيها' };
    const thrower = this.playerById(this.lastThrow.playerId);
    const flipped = this.pile.slice(this.pile.length - this.lastThrow.count);
    const liar = flipped.some(c => !this.honest(c));
    const pileCount = this.pile.length;
    this.lastChallenge = {
      challengerId: playerId, throwerId: thrower.id, liar, honest: !liar,
      flipped: flipped.map(c => ({ ...c })), claim: this.claim, pileCount,
    };
    events.push({ type: 'challenge', ...this.lastChallenge });
    if (liar) {
      thrower.hand.push(...this.pile);
      this.log.push(`🚨 أشك! ${player.name} كشف ${thrower.name}: الرمية فيها ${flipped.map(c => this.itemLabel(c)).join('، ')} مش ${this.claimLabel()} — ${thrower.name} شال الكومة كلها (${pileCount}).`);
      this.pile = []; this.claim = null; this.lastThrow = null;
      this.passStreak = 0; this.noPass = false;
      this.turnIdx = this.players.indexOf(player); // challenger starts the new pile
    } else {
      // Secret passives soften a wrong challenge: the older part of the
      // pile leaves the game, the challenger takes the rest.
      let takenPile = [...this.pile];
      const consume = (setName, powerId, removeCount) => {
        const set = this[setName];
        if (!set || !set.has(playerId) || removeCount <= 0) return false;
        set.delete(playerId);
        this.deadCount += removeCount;
        takenPile = takenPile.slice(removeCount);
        events.push({ type: 'powerUsed', playerId }); // generic notice only
        if (this.onPowerConsumed) this.onPowerConsumed(playerId, powerId);
        return true;
      };
      if (!consume('powerChallengeShieldIds', 'ashChallengeShield',
          pileCount - Math.ceil(pileCount / 2)))
        consume('powerReducePenaltyIds', 'ashReducePenalty', Math.min(3, pileCount - 1));
      player.hand.push(...takenPile);
      this.log.push(`😇 أشك غلط! ${thrower.name} كان صادق (${flipped.map(c => this.itemLabel(c)).join('، ')}) — ${player.name} شال ${takenPile.length} من الكومة.`);
      this.pile = []; this.claim = null; this.lastThrow = null;
      this.passStreak = 0; this.noPass = false;
      if (thrower.hand.length === 0) { this.endRound(events, thrower); return { ok: true, events }; }
      this.turnIdx = this.players.indexOf(thrower); // honest thrower starts the new pile
    }
    for (const p of [player, thrower])
      if (this.mode === 'cards') sortHand(p.hand);
    return { ok: true, events };
  }

  /** عدّي دوري — pass instead of throwing/challenging. Only with a pile
   *  on the table (a new-pile starter must throw), never during the
   *  pile-death vote, and never after a rejected vote until someone
   *  throws. Passing a pending empty-hand win concedes it. When every
   *  active player has passed in a row since the last throw, the
   *  pile-death vote opens. */
  pass(playerId) {
    const events = [];
    if (this.phase !== 'playing') return { ok: false, error: 'الراوند خلص' };
    const player = this.playerById(playerId);
    if (!player || player.removed || player.role !== 'player') return { ok: false, error: 'مش لاعب في الجيم' };
    if (this.currentPlayer().id !== playerId) return { ok: false, error: 'مش دورك' };
    if (this.vote) return { ok: false, error: 'في تصويت على موت الكومة — صوّت الأول' };
    if (!this.pile.length || this.claim == null)
      return { ok: false, error: 'الكومة فاضية — اللي بيبدأ كومة جديدة لازم يرمي' };
    if (this.noPass && !(this.powerFreePassIds && this.powerFreePassIds.has(playerId)))
      return { ok: false, error: 'التصويت اترفض — لازم ترمي أو تقول أشك، مفيش تعدية' };
    const prev = this.lastThrow && this.playerById(this.lastThrow.playerId);
    if (prev && !prev.removed && prev.hand.length === 0) {
      // Passing on an empty hand accepts it — the thrower wins.
      this.log.push(`⏭️ ${player.name} عدّى وصدّق ${prev.name} اللي خلّص ورقه.`);
      this.endRound(events, prev);
      return { ok: true, events };
    }
    if (this.noPass && this.powerFreePassIds && this.powerFreePassIds.has(playerId)) {
      this.powerFreePassIds.delete(playerId);
      events.push({ type: 'powerUsed', playerId }); // generic notice only
      if (this.onPowerConsumed) this.onPowerConsumed(playerId, 'ashFreePass');
    }
    this.passStreak++;
    events.push({ type: 'passed', playerId, passStreak: this.passStreak });
    this.log.push(`⏭️ ${player.name} عدّى دوره (${this.passStreak}/${this.activePlayers().length} تعديات ورا بعض).`);
    this.advanceTurn();
    if (this.passStreak >= this.activePlayers().length) this.openVote(events);
    return { ok: true, events };
  }

  openVote(events) {
    this.vote = { votes: {}, pileCount: this.pile.length };
    events.push({ type: 'pileVoteStart', pileCount: this.pile.length });
    this.log.push(`🗳️ الكل عدّى! تصويت: الكومة كلها (${this.pile.length}) تموت وتتشال من اللعبة؟ لازم موافقة الكل.`);
    this.botVotes(events);
  }

  /** Bots vote immediately (mostly yes — a dead pile unsticks the game). */
  botVotes(events) {
    if (!this.vote) return;
    for (const p of this.activePlayers()) {
      if (p.isBot && !(p.id in this.vote.votes))
        this.vote.votes[p.id] = this.rng() < 0.75;
    }
    this.resolveVoteIfDone(events);
  }

  votePile(playerId, approve) {
    const events = [];
    if (this.phase !== 'playing' || !this.vote) return { ok: false, error: 'مفيش تصويت شغال' };
    const player = this.playerById(playerId);
    if (!player || player.removed || player.role !== 'player') return { ok: false, error: 'مش لاعب في الجيم' };
    if (playerId in this.vote.votes) return { ok: false, error: 'صوّتت خلاص' };
    this.vote.votes[playerId] = !!approve;
    events.push({ type: 'pileVote', playerId, approve: !!approve,
      votedCount: Object.keys(this.vote.votes).length, total: this.activePlayers().length });
    this.log.push(`🗳️ ${player.name} صوّت ${approve ? '✅ الكومة تموت' : '❌ الكومة تفضل'}.`);
    this.resolveVoteIfDone(events);
    return { ok: true, events };
  }

  resolveVoteIfDone(events) {
    if (!this.vote) return;
    const active = this.activePlayers();
    if (!active.every(p => p.id in this.vote.votes)) return;
    const unanimous = active.every(p => this.vote.votes[p.id]);
    const pileCount = this.pile.length;
    this.vote = null;
    this.passStreak = 0;
    if (unanimous) {
      // The whole pile dies: removed from the game for good. The player
      // to move starts a brand-new pile (and must throw — no passing).
      this.deadCount += pileCount;
      this.pile = []; this.claim = null; this.lastThrow = null; this.noPass = false;
      events.push({ type: 'pileDied', pileCount, starterId: this.currentPlayer().id });
      this.log.push(`💀 الكل وافق — الكومة (${pileCount}) ماتت واتشالت من اللعبة، و${this.currentPlayer().name} يبدأ كومة جديدة.`);
    } else {
      this.noPass = true;
      events.push({ type: 'pileVoteRejected', pileCount, turnId: this.currentPlayer().id });
      this.log.push(`🛡️ التصويت اترفض — الكومة فضلت، و${this.currentPlayer().name} لازم يرمي أو يقول أشك (مفيش تعدية لحد ما حد يرمي).`);
    }
  }

  /** Concede a pending empty-hand win without challenging. */
  concede(playerId) {
    const events = [];
    if (this.phase !== 'playing') return { ok: false, error: 'الراوند خلص' };
    if (this.currentPlayer().id !== playerId) return { ok: false, error: 'مش دورك' };
    const prev = this.lastThrow && this.playerById(this.lastThrow.playerId);
    if (!prev || prev.hand.length !== 0) return { ok: false, error: 'مفيش فوز مستني تأكيد' };
    this.log.push(`🏳️ ${this.currentPlayer().name} صدّق ${prev.name} من غير أشك.`);
    this.endRound(events, prev);
    return { ok: true, events };
  }

  endRound(events, winner) {
    winner.totalScore += 100;
    winner.roundsWon++;
    this.winnerId = winner.id;
    this.lastRound = { winnerId: winner.id,
      left: Object.fromEntries(this.players.map(p => [p.id, p.hand.length])) };
    this.log.push(`🏆 ${winner.name} خلّص ${this.mode === 'domino' ? 'بلاطاته' : 'كروته'} وكسب الراوند +100.`);
    events.push({ type: 'roundEnd', winnerId: winner.id });
    if (this.round >= this.totalRounds || this.activePlayers().length < MIN_PLAYERS) {
      const ranked = this.activePlayers().sort((a, b) => b.totalScore - a.totalScore || b.roundsWon - a.roundsWon);
      this.matchWinnerId = ranked[0] ? ranked[0].id : null;
      this.phase = 'matchOver';
      if (ranked[0]) {
        this.log.push(`👑 ${ranked[0].name} كسب الجيم بـ${ranked[0].totalScore} نقطة!`);
        events.push({ type: 'matchEnd', winnerId: ranked[0].id });
      }
    } else this.phase = 'roundOver';
  }

  nextRound(playerId, isHost) {
    if (!isHost) return { ok: false, error: 'فقط المضيف يبدأ الراوند اللي بعده' };
    if (this.phase !== 'roundOver') return { ok: false, error: 'الراوند لسه مخلصش' };
    return { ok: true, events: this.startRound() };
  }
  hostAdvance(isHost) { return this.nextRound(null, isHost); }

  /** Bot: challenge when the pile is big or the claim looks impossible;
   *  otherwise throw honest items when possible, lie with one otherwise. */
  botTakeTurn(playerId) {
    const player = this.playerById(playerId);
    if (player && this.vote && !(playerId in this.vote.votes))
      return this.votePile(playerId, this.rng() < 0.75);
    if (!player || this.phase !== 'playing' || this.currentPlayer().id !== playerId)
      return { ok: false, error: 'مش دور البوت' };
    if (this.lastThrow) {
      const prev = this.playerById(this.lastThrow.playerId);
      const mustChallenge = prev && prev.hand.length === 0;
      const suspicion = this.pile.length >= 8 ? 0.45 : this.lastThrow.count >= 3 ? 0.35 : 0.12;
      if (mustChallenge || this.rng() < suspicion) return this.challenge(playerId);
    }
    if (this.vote) {
      // Bots already voted when the vote opened; nothing to drive.
      return { ok: false, error: 'تصويت شغال' };
    }
    if (this.claim == null) {
      // Start a pile with the claim we hold most of (rank for cards).
      const counts = {};
      for (const c of player.hand) {
        const keys = this.mode === 'domino' ? [...new Set([c.a, c.b])] : [c.rank];
        for (const k of keys) counts[k] = (counts[k] || 0) + 1;
      }
      const claim = +Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
      const honest = player.hand.filter(c => this.honest(c, claim));
      const throwCount = Math.min(honest.length, this.maxThrow(), 1 + Math.floor(this.rng() * 3));
      return this.throwItems(playerId, honest.slice(0, throwCount).map(c => c.id), claim);
    }
    const honest = player.hand.filter(c => this.honest(c));
    if (honest.length) {
      const throwCount = Math.min(honest.length, this.maxThrow(), 1 + Math.floor(this.rng() * 2));
      return this.throwItems(playerId, honest.slice(0, throwCount).map(c => c.id));
    }
    // Nothing honest: sometimes pass (if allowed) instead of lying into
    // a big pile; a rejected vote (noPass) forces the lie/challenge.
    if (!this.noPass && this.pile.length >= 6 && this.rng() < 0.5)
      return this.pass(playerId);
    const lie = player.hand[Math.floor(this.rng() * player.hand.length)];
    return this.throwItems(playerId, [lie.id]);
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
      if (this.vote) { delete this.vote.votes[playerId]; this.resolveVoteIfDone(events); }
      if (this.activePlayers().length < 2) {
        const left = this.activePlayers()[0];
        if (left) this.endRound(events, left);
        else this.phase = 'matchOver';
      } else if (wasTurn) {
        if (this.lastThrow && this.playerById(this.lastThrow.playerId)?.hand.length === 0)
          this.endRound(events, this.playerById(this.lastThrow.playerId));
        else this.advanceTurn();
      }
    }
    return { ok: true, events };
  }

  baseState() {
    const prev = this.lastThrow && this.playerById(this.lastThrow.playerId);
    return {
      game: 'ashak', mode: this.mode, phase: this.phase,
      round: this.round, totalRounds: this.totalRounds,
      pileCount: this.pile.length, claim: this.claim, claimLabel: this.claimLabel(),
      maxThrow: this.maxThrow(), passStreak: this.passStreak, noPass: this.noPass,
      deadCount: this.deadCount,
      vote: this.vote ? {
        votes: { ...this.vote.votes }, pileCount: this.vote.pileCount,
        votedCount: Object.keys(this.vote.votes).length,
        total: this.activePlayers().length,
      } : null,
      turnId: this.phase === 'playing' ? this.currentPlayer().id : null,
      lastThrow: this.lastThrow ? { playerId: this.lastThrow.playerId, count: this.lastThrow.count } : null,
      pendingWinId: prev && prev.hand.length === 0 && this.phase === 'playing' ? prev.id : null,
      lastChallenge: this.lastChallenge, winnerId: this.winnerId,
      lastRound: this.lastRound, matchWinnerId: this.matchWinnerId,
      players: this.people.map(p => ({
        id: p.id, name: p.name, isBot: p.isBot, role: p.role, count: p.hand.length,
        totalScore: p.totalScore, roundsWon: p.roundsWon, removed: p.removed,
      })),
      log: this.log.slice(-12),
    };
  }
  stateFor(playerId) {
    const me = this.playerById(playerId);
    return {
      ...this.baseState(),
      me: me ? { id: me.id, name: me.name, role: me.role, hand: me.hand.map(c => ({ ...c })) } : null,
    };
  }
  publicState() { return this.baseState(); }
}

module.exports = { AshakGame, buildTiles, DOMINO_NAMES, rankLabel, MIN_PLAYERS, MAX_PLAYERS };
