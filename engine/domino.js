'use strict';
/**
 * Domino — Egyptian style (دومينو مصري), double-six set, 2-4 players.
 *
 * Maro's rules (voice note, 18 Dec 2026):
 *  - Deal: 2 players = 7 tiles each, the rest is the boneyard to draw from.
 *          3 players = 9 tiles each and the blank [0|0] is removed from the
 *          set (27 tiles, no boneyard).
 *          4 players = 7 tiles each (28 tiles, no boneyard).
 *  - The first player lays a tile (e.g. [6|6]); after that play continues
 *    from the RIGHT end and the LEFT end only — one single chain with two
 *    open ends, NO side branches / spinners, ever. Each end is one line.
 *  - A tile must match the number on the end it is played on.
 *  - No matching tile? Draw from the boneyard while it has tiles; if there
 *    is nothing to draw (or still nothing to play) the turn passes.
 *  - Turn order is one fixed direction (clockwise = seat order).
 *  - The round winner starts the next round.
 *  - Modes: 'rounds' (host picks how many rounds) or 'points' (first to a
 *    host-picked points target, optionally capped by a max number of
 *    rounds — whichever comes first). Either way the round winner
 *    collects the pips left in the losers' hands as points.
 *  - Bots play legal moves (heaviest playable tile first), draw from the
 *    boneyard when stuck, and pass when there is nothing to draw.
 *  - A round ends when a player empties their hand, or when the game is
 *    blocked (nobody can play on either end) — then the lowest pip total
 *    left in hand wins the round. An exact tie for lowest = drawn round,
 *    no points, and the start rotates to the next player.
 */

const MIN_PLAYERS = 2, MAX_PLAYERS = 4;

function buildSet() {
  const tiles = [];
  for (let a = 0; a <= 6; a++)
    for (let b = a; b <= 6; b++)
      tiles.push({ id: `d${a}-${b}`, a, b });
  return tiles; // 28 tiles, double-six
}
const pips = t => t.a + t.b;
const handPips = hand => hand.reduce((s, t) => s + pips(t), 0);

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Tiles each player gets + whether the blank is removed, by player count. */
function dealSpec(n) {
  if (n === 2) return { each: 7, removeBlank: false };
  if (n === 3) return { each: 9, removeBlank: true };
  if (n === 4) return { each: 7, removeBlank: false };
  throw new Error('Domino needs 2-4 players');
}

class DominoGame {
  /**
   * @param {Array<{id:string,name:string}>} players 2-4 (seat order = turn order)
   * @param {object} [options] { mode:'rounds'|'points', totalRounds, targetPoints, maxRounds (points-mode cap, 0=none), rng }
   */
  constructor(players, options = {}) {
    if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS)
      throw new Error('Domino needs 2-4 players');
    this.rng = options.rng || Math.random;
    this.mode = options.mode === 'points' ? 'points' : 'rounds';
    this.totalRounds = Math.max(1, Math.min(Math.floor(+options.totalRounds) || 3, 100));
    this.targetPoints = Math.max(10, Math.min(Math.floor(+options.targetPoints) || 100, 10000));
    // Points mode may also be capped by rounds: target OR cap, first wins.
    this.maxRounds = Math.max(0, Math.min(Math.floor(+options.maxRounds) || 0, 100));
    this.players = players.map(p => ({
      id: p.id, name: p.name, isBot: !!p.isBot, role: 'player',
      hand: [], totalScore: 0, removed: false, roundsWon: 0,
    }));
    this.round = 0;
    this.phase = 'playing'; // playing | roundOver | matchOver
    this.chain = [];        // oriented tiles left->right: {id,a,b} (a = left face)
    this.boneyard = [];
    this.turnIdx = 0;
    this.starterId = null;  // who starts the current round
    this.consecutivePasses = 0;
    this.winnerId = null;       // round winner (null on a drawn round)
    this.matchWinnerId = null;
    this.lastRound = null;      // {winnerId, blocked, drawn, gained, breakdown:{id:pipsLeft}}
    this.log = [];
    this.lastEvents = [];
    this.startRound();
  }

  playerById(id) { return this.players.find(p => p.id === id); }
  activePlayers() { return this.players.filter(p => !p.removed); }
  currentPlayer() { return this.players[this.turnIdx]; }
  leftEnd() { return this.chain.length ? this.chain[0].a : null; }
  rightEnd() { return this.chain.length ? this.chain[this.chain.length - 1].b : null; }

  /** Which ends a tile can legally go on right now: subset of ['left','right'].
   *  Empty chain (round opener) can play anything, reported as ['left']. */
  playableEnds(tile, player = null) {
    if (!this.chain.length) return ['left'];
    const ends = [];
    if (tile.a === this.leftEnd() || tile.b === this.leftEnd()) ends.push('left');
    if (tile.a === this.rightEnd() || tile.b === this.rightEnd()) ends.push('right');
    // Secret power: one end is closed to everyone except its owner
    // until the current lap ends.
    const closed = this.powerClosedEnd;
    if (closed && player && player.id !== closed.ownerId
        && (this.powerLap || 1) <= closed.untilLap)
      return ends.filter(e => e !== closed.end);
    return ends;
  }
  legalPlays(player) {
    const noDoubles = this.powerNoDoublesIds && this.powerNoDoublesIds.has(player.id)
      && (this.powerLap || 1) <= 1; // secret handicap: first lap only
    return player.hand
      .filter(tile => !(noDoubles && tile.a === tile.b))
      .map(tile => ({ tileId: tile.id, ends: this.playableEnds(tile, player) }))
      .filter(x => x.ends.length);
  }
  canDraw(player) {
    return this.phase === 'playing' && this.boneyard.length > 0 && this.legalPlays(player).length === 0;
  }
  canPass(player) {
    if (this.phase !== 'playing' || this.legalPlays(player).length) return false;
    if (!this.boneyard.length) return true;
    // Secret passive: pass once per lap even while the boneyard has tiles.
    return !!(this.powerPassShieldIds && this.powerPassShieldIds.has(player.id));
  }

  /** First-round starter: holder of the highest double (e.g. [6|6]); if no
   *  double was dealt (2-player boneyard), the heaviest tile starts. */
  pickFirstStarter() {
    let best = null; // {idx, key}
    this.players.forEach((p, idx) => {
      for (const t of p.hand) {
        const key = t.a === t.b ? 1000 + t.a : pips(t) * 10 + Math.max(t.a, t.b);
        if (!best || key > best.key) best = { idx, key };
      }
    });
    return best.idx;
  }

  startRound() {
    const events = [];
    this.round++;
    this.phase = 'playing';
    this.chain = [];
    this.consecutivePasses = 0;
    this.winnerId = null;
    this.powerClosedEnd = null;
    this.powerPassShieldIds = new Set();
    this.powerNoDoublesIds = new Set();
    this.powerLap = 1;
    const active = this.activePlayers();
    const spec = dealSpec(active.length);
    let set = buildSet();
    if (spec.removeBlank) set = set.filter(t => !(t.a === 0 && t.b === 0));
    shuffle(set, this.rng);
    for (const p of this.players) p.hand = [];
    active.forEach((p, i) => { p.hand = set.slice(i * spec.each, (i + 1) * spec.each); });
    this.boneyard = set.slice(active.length * spec.each);
    // Round 1: highest double starts. Later rounds: previous winner starts
    // (or the player after the previous starter after a drawn round — that
    // rotation is set in endRound via this.nextStarterId).
    let starterIdx;
    if (this.round === 1) starterIdx = this.pickFirstStarter();
    else {
      const id = this.nextStarterId || this.starterId;
      starterIdx = this.players.findIndex(p => p.id === id && !p.removed);
      if (starterIdx < 0) starterIdx = this.players.findIndex(p => !p.removed);
    }
    this.turnIdx = starterIdx;
    this.starterId = this.players[starterIdx].id;
    this.nextStarterId = null;
    events.push({ type: 'roundStart', round: this.round, starterId: this.starterId });
    this.log.push(`🁢 الراوند ${this.round}: ${this.players[starterIdx].name} يبدأ.`);
    this.lastEvents = events;
    return events;
  }

  advanceTurn() {
    // One fixed direction (clockwise = seat order), skipping removed seats.
    let i = this.turnIdx;
    do { i = (i + 1) % this.players.length; } while (this.players[i].removed);
    this.turnIdx = i;
  }

  playTile(playerId, tileId, end) {
    const events = [];
    if (this.phase !== 'playing') return { ok: false, error: 'الراوند خلص' };
    const player = this.playerById(playerId);
    if (!player || player.removed) return { ok: false, error: 'اللاعب غير موجود' };
    if (this.currentPlayer().id !== playerId) return { ok: false, error: 'مش دورك' };
    const ti = player.hand.findIndex(t => t.id === tileId);
    if (ti < 0) return { ok: false, error: 'الورقة دي مش في إيدك' };
    const tile = player.hand[ti];
    const ends = this.playableEnds(tile, player);
    if (!ends.length) return { ok: false, error: 'الورقة دي ما تنفعش على أي طرف' };
    const side = ends.includes(end) ? end : ends[0];
    if (end && !ends.includes(end)) return { ok: false, error: 'الورقة ما تطابقش الطرف ده' };
    player.hand.splice(ti, 1);
    let placed;
    if (!this.chain.length) {
      placed = { id: tile.id, a: tile.a, b: tile.b };
      this.chain.push(placed);
    } else if (side === 'left') {
      const open = this.leftEnd();
      placed = tile.b === open ? { id: tile.id, a: tile.a, b: tile.b } : { id: tile.id, a: tile.b, b: tile.a };
      this.chain.unshift(placed);
    } else {
      const open = this.rightEnd();
      placed = tile.a === open ? { id: tile.id, a: tile.a, b: tile.b } : { id: tile.id, a: tile.b, b: tile.a };
      this.chain.push(placed);
    }
    this.consecutivePasses = 0;
    events.push({ type: 'tilePlayed', playerId, tile: placed, end: this.chain.length === 1 ? 'start' : side });
    this.log.push(`🁢 ${player.name} لعب [${placed.a}|${placed.b}]${this.chain.length > 1 ? (side === 'left' ? ' على الشمال' : ' على اليمين') : ''}.`);
    if (player.hand.length === 0) { this.endRound(events, player, false); return { ok: true, events }; }
    this.advanceTurn();
    return { ok: true, events };
  }

  drawTile(playerId) {
    const events = [];
    if (this.phase !== 'playing') return { ok: false, error: 'الراوند خلص' };
    const player = this.playerById(playerId);
    if (!player || player.removed) return { ok: false, error: 'اللاعب غير موجود' };
    if (this.currentPlayer().id !== playerId) return { ok: false, error: 'مش دورك' };
    if (this.legalPlays(player).length) return { ok: false, error: 'عندك ورقة تنفع — العبها الأول' };
    if (!this.boneyard.length) return { ok: false, error: 'مفيش ورق على جنب تسحب منه' };
    const tile = this.boneyard.pop();
    player.hand.push(tile);
    events.push({ type: 'drew', playerId, boneyardCount: this.boneyard.length });
    events.push({ type: 'drewTile', playerId, tile, privateTo: playerId });
    this.log.push(`🂠 ${player.name} سحب ورقة من اللي على جنب (باقي ${this.boneyard.length}).`);
    return { ok: true, events };
  }

  pass(playerId) {
    const events = [];
    if (this.phase !== 'playing') return { ok: false, error: 'الراوند خلص' };
    const player = this.playerById(playerId);
    if (!player || player.removed) return { ok: false, error: 'اللاعب غير موجود' };
    if (this.currentPlayer().id !== playerId) return { ok: false, error: 'مش دورك' };
    if (this.legalPlays(player).length) return { ok: false, error: 'عندك ورقة تنفع — العبها' };
    if (this.boneyard.length) {
      if (this.powerPassShieldIds && this.powerPassShieldIds.has(playerId)) {
        this.powerPassShieldIds.delete(playerId);
        events.push({ type: 'powerUsed', playerId }); // generic notice only
        if (this.onPowerConsumed) this.onPowerConsumed(playerId, 'domPassShield');
      } else return { ok: false, error: 'اسحب من اللي على جنب الأول' };
    }
    this.consecutivePasses++;
    events.push({ type: 'passed', playerId });
    this.log.push(`⏭️ ${player.name} عدّى — مفيش ورقة تنفع.`);
    if (this.consecutivePasses >= this.activePlayers().length) {
      // Blocked: nobody can play on either end. Lowest pips in hand wins.
      const active = this.activePlayers();
      const lowest = Math.min(...active.map(p => handPips(p.hand)));
      const tied = active.filter(p => handPips(p.hand) === lowest);
      if (tied.length === 1) this.endRound(events, tied[0], true);
      else this.endRoundDrawn(events, tied);
      return { ok: true, events };
    }
    this.advanceTurn();
    return { ok: true, events };
  }

  /** Round winner collects the pips left in every loser's hand. */
  scoreRound(winner) {
    const breakdown = {};
    let gained = 0;
    for (const p of this.players) {
      breakdown[p.id] = p.removed ? 0 : handPips(p.hand);
      if (winner && p.id !== winner.id && !p.removed) gained += breakdown[p.id];
    }
    return { breakdown, gained };
  }

  endRound(events, winner, blocked) {
    const { breakdown, gained } = this.scoreRound(winner);
    winner.totalScore += gained;
    winner.roundsWon++;
    this.winnerId = winner.id;
    this.lastRound = { winnerId: winner.id, blocked, drawn: false, gained, breakdown };
    this.nextStarterId = winner.id; // round winner starts the next round
    this.log.push(blocked
      ? `🔒 اللعبة قفلت! ${winner.name} أقل نقط في إيده (${breakdown[winner.id]}) وكسب الراوند +${gained} نقطة.`
      : `🏆 ${winner.name} خلّص ورقه وكسب الراوند +${gained} نقطة.`);
    events.push({ type: 'roundEnd', winnerId: winner.id, blocked, gained });
    this.finishRound(events);
  }

  endRoundDrawn(events, tied) {
    const { breakdown } = this.scoreRound(null);
    this.winnerId = null;
    this.lastRound = { winnerId: null, blocked: true, drawn: true, gained: 0, breakdown };
    // No winner to start next round: rotate the start to the next seat.
    const starterIdx = this.players.findIndex(p => p.id === this.starterId);
    let i = starterIdx;
    do { i = (i + 1) % this.players.length; } while (this.players[i].removed);
    this.nextStarterId = this.players[i].id;
    this.log.push(`🤝 اللعبة قفلت وتعادل في أقل نقط (${tied.map(p => p.name).join(' و')}) — الراوند من غير فائز ومفيش نقط.`);
    events.push({ type: 'roundEnd', winnerId: null, blocked: true, drawn: true, gained: 0 });
    this.finishRound(events);
  }

  finishRound(events) {
    const active = this.activePlayers();
    let matchWinner = null;
    if (active.length < 2) matchWinner = active[0] || null;
    else if (this.mode === 'rounds' && this.round >= this.totalRounds)
      matchWinner = [...active].sort((x, y) => y.totalScore - x.totalScore || y.roundsWon - x.roundsWon)[0];
    else if (this.mode === 'points') {
      const reached = active.filter(p => p.totalScore >= this.targetPoints);
      if (reached.length) matchWinner = reached.sort((x, y) => y.totalScore - x.totalScore || y.roundsWon - x.roundsWon)[0];
      else if (this.maxRounds && this.round >= this.maxRounds)
        matchWinner = [...active].sort((x, y) => y.totalScore - x.totalScore || y.roundsWon - x.roundsWon)[0];
    }
    if (matchWinner) {
      this.matchWinnerId = matchWinner.id;
      this.phase = 'matchOver';
      this.log.push(`👑 ${matchWinner.name} كسب الجيم كله بـ ${matchWinner.totalScore} نقطة!`);
      events.push({ type: 'matchEnd', winnerId: matchWinner.id });
    } else {
      this.phase = 'roundOver';
    }
  }

  /** Bot: play the heaviest legal tile (doubles first — they are the
   *  hardest to shed); draw while the boneyard has tiles; else pass.
   *  Always a legal move, so a bot match runs to completion. */
  botTakeTurn(playerId) {
    const player = this.playerById(playerId);
    if (!player || this.phase !== 'playing' || this.currentPlayer().id !== playerId)
      return { ok: false, error: 'مش دور البوت' };
    const legal = this.legalPlays(player);
    if (legal.length) {
      const scored = legal.map(x => {
        const tile = player.hand.find(t => t.id === x.tileId);
        return { ...x, score: pips(tile) + (tile.a === tile.b ? 20 : 0) };
      }).sort((a, b) => b.score - a.score);
      const pick = scored[0];
      return this.playTile(playerId, pick.tileId, pick.ends[0]);
    }
    if (this.boneyard.length) return this.drawTile(playerId);
    return this.pass(playerId);
  }

  /** Remove a player for good (leave / long disconnect). Their tiles leave
   *  the game with them; if it was their turn the turn moves on. With fewer
   *  than 2 players left the match ends. */
  removePlayer(playerId, reason = 'left') {
    const events = [];
    const p = this.playerById(playerId);
    if (!p || p.removed) return { ok: false, error: 'اللاعب غير موجود' };
    const wasTurn = this.phase === 'playing' && this.currentPlayer().id === playerId;
    p.removed = true;
    p.hand = [];
    this.log.push(`🚪 خرج ${p.name} من اللعبة.`);
    events.push({ type: 'playerRemoved', playerId, reason });
    const active = this.activePlayers();
    if (this.phase === 'playing') {
      if (active.length < 2) {
        // Last player standing takes the round (no losers' pips to collect)
        // and the match.
        if (active.length === 1) this.endRound(events, active[0], false);
        else { this.phase = 'matchOver'; }
      } else if (wasTurn) {
        this.consecutivePasses = 0;
        this.advanceTurn();
      }
    } else if (this.phase === 'roundOver' && active.length < 2) {
      this.matchWinnerId = active[0] ? active[0].id : null;
      this.phase = 'matchOver';
      if (active[0]) events.push({ type: 'matchEnd', winnerId: active[0].id });
    }
    return { ok: true, events };
  }

  baseState() {
    return {
      game: 'domino',
      phase: this.phase,
      mode: this.mode,
      round: this.round,
      totalRounds: this.mode === 'rounds' ? this.totalRounds : null,
      targetPoints: this.mode === 'points' ? this.targetPoints : null,
      maxRounds: this.mode === 'points' ? this.maxRounds : null,
      chain: this.chain.map(t => ({ ...t })),
      leftEnd: this.leftEnd(),
      rightEnd: this.rightEnd(),
      boneyardCount: this.boneyard.length,
      turnId: this.phase === 'playing' ? this.currentPlayer().id : null,
      starterId: this.starterId,
      winnerId: this.winnerId,
      matchWinnerId: this.matchWinnerId,
      lastRound: this.lastRound,
      players: this.players.map(p => ({
        id: p.id, name: p.name, isBot: p.isBot, count: p.hand.length,
        totalScore: p.totalScore, roundsWon: p.roundsWon, removed: p.removed,
      })),
      log: this.log.slice(-12),
    };
  }

  stateFor(playerId) {
    const me = this.playerById(playerId);
    const myTurn = this.phase === 'playing' && me && this.currentPlayer().id === playerId;
    return {
      ...this.baseState(),
      me: me ? {
        id: me.id, name: me.name,
        hand: me.hand.map(t => ({ ...t })),
        handPips: handPips(me.hand),
        totalScore: me.totalScore,
      } : null,
      legalPlays: myTurn ? this.legalPlays(me) : [],
      canDraw: myTurn ? this.canDraw(me) : false,
      canPass: myTurn ? this.canPass(me) : false,
    };
  }

  /** PUBLIC state for the host display screen: chain + counts + scores,
   *  never anyone's hand. */
  publicState() {
    return this.baseState();
  }
}

module.exports = { DominoGame, buildSet, dealSpec, handPips, MIN_PLAYERS, MAX_PLAYERS };
