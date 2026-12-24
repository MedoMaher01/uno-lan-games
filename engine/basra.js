'use strict';
/**
 * بصرة (كوتشينة) — Egyptian Basra, the game Egyptians simply call
 * «الكوتشينة» (also الكومي / قش الولد). 2-12 players.
 *
 * Modes (options.mode):
 *  - 'teams' (default unless 'ffa' is passed): two teams. A player's
 *    team may arrive as 0/1 or 'A'/'B' and is normalised to 0/1 here;
 *    players without a team are dealt to the smaller team (so no team
 *    input at all = alternating seats, the classic 1+3 vs 2+4). If an
 *    explicit assignment leaves one team empty it is rebalanced by
 *    seat. Play order alternates between the teams as far as possible
 *    while preserving seat order inside each team, even when the teams
 *    are uneven (with an odd split one same-team adjacency at the wrap
 *    is unavoidable). Partners share one captured pile + score.
 *  - 'ffa': every player is their own group (group id = player id),
 *    individual scores, seat order. In both modes a "group" is what
 *    teamScores / lastRound.breakdown are keyed by, and
 *    matchWinnerTeam holds the winning group (0/1, or the player id
 *    in ffa). baseState also exposes mode + turnOrder + dealerId.
 *
 * Decks (الكومات): autoDecks = ceil(players/4) — 1-4 players 1 deck,
 * 5-8 → 2, 9-12 → 3. options.extraDecks (integer ≥ 0) adds whole
 * decks on top: deckCopies = autoDecks + extraDecks, never below
 * autoDecks (a negative/invalid extraDecks counts as 0; a deckCopies
 * option is ignored, it is always derived). Fixed at construction
 * from the starting player count. Card ids are unique per copy
 * ("h7#0", "h7#1", …; a single deck keeps the plain "h7" ids) and
 * each card carries its `copy` index. baseState exposes deckCopies,
 * autoDecks, extraDecks and totalCards (= deckCopies × 52).
 *
 * Rules implemented (Egyptian café rules):
 *  - Each player 4 cards, 4 face-up on the الأرض (table). A ولد (J)
 *    or a 7 ديناري (الكومي) may not sit on the opening table — they
 *    are buried back into the shoe and replaced.
 *  - On your turn play one card:
 *      · a number card captures every table card of the same rank AND
 *        every disjoint group of number cards summing to its rank
 *        (الآص = 1). البنت/الشايب capture only their own rank and never
 *        enter sums.
 *      · الولد يقش: captures the whole table — never a بصرة.
 *      · 7 الديناري (الكومي) captures the whole table; it is a بصرة
 *        (+10) only when the table is all number cards summing to ≤ 10.
 *      · capturing nothing leaves your card on the table.
 *  - بصرة: emptying the table with one non-ولد card = +10.
 *  - When every hand is empty, deal 4 more each (table is not
 *    refilled) while the shoe can cover a full deal. The last deal
 *    may be PARTIAL: if fewer than 4×players cards remain, they are
 *    dealt one by one in play order starting after the dealer until
 *    the shoe is empty, so some players get one card more than
 *    others — or none. A player whose hand is empty is skipped
 *    automatically; the round ends when every hand is empty and the
 *    shoe is gone. Leftover table cards go to the last capturer.
 *  - Round scoring per group: majority of the round's cards
 *    (> totalCards/2) = 30, each آص 1, each ولد 1, each 2 تريفل 2,
 *    each 10 ديناري 3 (specials count per copy), each بصرة 10.
 *  - A player who leaves is skipped; what they already captured (and
 *    their بصرات) still counts for their group/team.
 *  - Match: first to the host-chosen target (default 101) at round
 *    end; if several pass it, the higher score wins, a tie plays
 *    another round. The host may also cap the match by rounds
 *    (totalRounds, 0 = no cap): target or cap, whichever comes
 *    first; a tied score at the cap is a shared win
 *    (matchWinnerTeam null + lastRound.matchTie).
 */
const { buildDeck, shuffle, sortHand, cardName } = require('./cards.js');

const MIN_PLAYERS = 2, MAX_PLAYERS = 12;
const MAX_EXTRA_DECKS = 20;
const isKoomi = c => c.rank === 7 && c.suit === 'diamonds';
const cardPoints = c =>
  (c.rank === 10 && c.suit === 'diamonds') ? 3 :
  (c.rank === 2 && c.suit === 'clubs') ? 2 :
  (c.rank === 1 || c.rank === 11) ? 1 : 0;
const autoDecksFor = players => Math.max(1, Math.ceil(players / 4));
const normalizeTeam = v =>
  (v === 0 || v === '0' || v === 'A' || v === 'a') ? 0 :
  (v === 1 || v === '1' || v === 'B' || v === 'b') ? 1 : null;

/** Best capture for a number card: all same-rank cards plus a maximal
 *  set of disjoint number-card groups each summing to the rank.
 *  Maximises captured count, then captured points.
 *
 *  With several decks the table can hold dozens of cards, so this
 *  never enumerates 2^n subsets of the table: only cards that can
 *  enter a sum (rank < the played rank) are pooled, identical
 *  (rank, points) cards collapse into one category, and the search
 *  branches on group TYPES (multisets of categories summing to the
 *  rank — at most a few dozen) with branch-and-bound, state
 *  dominance and a node budget. Greedy seeds (complement pairs first,
 *  largest groups, big-card first, plus seeded random restarts on
 *  big tables) usually hit the upper bound immediately; if the
 *  budget ever runs out on a contrived table the best packing found
 *  so far is returned instead of hanging bot turns / UI previews. */
function bestCapture(card, table) {
  const same = table.filter(c => c.rank === card.rank);
  if (card.rank >= 12) return same; // بنت/شايب: own rank only
  const R = card.rank;
  const pool = table.filter(c => c.rank < R && c.rank <= 10);
  if (!pool.length) return same;

  // Categories: cards interchangeable for summing/scoring share one.
  const catMap = new Map();
  for (const c of pool) {
    const pts = cardPoints(c), key = c.rank + ':' + pts;
    if (!catMap.has(key)) catMap.set(key, { rank: c.rank, pts, cards: [] });
    catMap.get(key).cards.push(c);
  }
  const cats = [...catMap.values()].sort((a, b) => a.rank - b.rank || a.pts - b.pts);
  const K = cats.length;
  const counts0 = cats.map(c => c.cards.length);

  // Every group type: non-decreasing category sequence summing to R.
  const types = [], typesByFirst = cats.map(() => []);
  (function gen(rem, minIdx, cur) {
    if (rem === 0) {
      if (cur.length >= 2) {
        const needMap = new Map();
        for (const i of cur) needMap.set(i, (needMap.get(i) || 0) + 1);
        const t = {
          cats: [...cur], size: cur.length,
          pts: cur.reduce((s, i) => s + cats[i].pts, 0),
          maxRank: Math.max(...cur.map(i => cats[i].rank)),
          need: [...needMap.entries()],
        };
        types.push(t);
        typesByFirst[cur[0]].push(t);
      }
      return;
    }
    for (let i = minIdx; i < K && cats[i].rank <= rem; i++) {
      cur.push(i); gen(rem - cats[i].rank, i, cur); cur.pop();
    }
  })(R, 0, []);
  if (!types.length) return same;
  for (const arr of typesByFirst)
    arr.sort((a, b) => b.size - a.size || b.pts - a.pts);

  const totalPts = pool.reduce((s, c) => s + cardPoints(c), 0);
  const BIG = totalPts + 1; // score = count*BIG + points (count first)
  const greedy = priority => {
    const counts = counts0.slice(), chosen = [];
    let cnt = 0, pts = 0;
    for (;;) {
      const t = priority.find(t => t.need.every(([i, n]) => counts[i] >= n));
      if (!t) break;
      for (const [i, n] of t.need) counts[i] -= n;
      chosen.push(t); cnt += t.size; pts += t.pts;
    }
    return { chosen, cnt, pts, score: cnt * BIG + pts };
  };
  const by = cmp => [...types].sort(cmp);
  let best = { chosen: [], cnt: 0, pts: 0, score: 0 };
  const consider = r => { if (r.score > best.score) best = r; };
  consider(greedy(by((a, b) => a.size - b.size || b.maxRank - a.maxRank || b.pts - a.pts))); // pairs first
  consider(greedy(by((a, b) => b.size - a.size || b.maxRank - a.maxRank || b.pts - a.pts))); // biggest groups
  consider(greedy(by((a, b) => b.maxRank - a.maxRank || a.size - b.size || b.pts - a.pts))); // big cards first
  consider(greedy(by((a, b) => b.pts - a.pts || b.size - a.size))); // points first
  if (pool.length > 24) { // seeded random restarts, deterministic
    let seed = (0x9e3779b9 ^ (pool.length * 131 + R)) >>> 0;
    const rand = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296;
    for (let restart = 0; restart < 60; restart++) {
      const priority = [...types];
      for (let i = priority.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [priority[i], priority[j]] = [priority[j], priority[i]];
      }
      consider(greedy(priority));
    }
  }

  // Root upper bound: leftover cards must cover the big-card excess
  // (each rank > R/2 needs a distinct small partner) and a subset
  // summing to remSum (mod R). If a seed already reaches it, done.
  const remSum0 = pool.reduce((s, c) => s + c.rank, 0);
  const big0 = pool.filter(c => 2 * c.rank > R).length;
  let leftoverMin = Math.max(0, big0 - (pool.length - big0));
  if (remSum0 % R) {
    const dp = new Array(R).fill(Infinity); dp[0] = 0;
    for (const c of pool) {
      const prev = dp.slice();
      for (let r = 0; r < R; r++)
        if (prev[r] + 1 < dp[(r + c.rank) % R]) dp[(r + c.rank) % R] = prev[r] + 1;
    }
    leftoverMin = Math.max(leftoverMin, dp[remSum0 % R]);
  }
  const rootUB = (pool.length - leftoverMin) * BIG + totalPts;
  if (best.score < rootUB) {
    const counts = counts0.slice();
    let remCards = pool.length, remSum = remSum0, remPts = totalPts, big = big0;
    let nodes = 0, aborted = false;
    const BUDGET = 20000;
    const seen = new Map(); // remaining counts -> best score reaching them
    const chosen = [];
    const apply = (t, dir) => { // dir -1 take group, +1 undo
      for (const [i, n] of t.need) {
        counts[i] += dir * n;
        if (2 * cats[i].rank > R) big += dir * n;
      }
      remCards += dir * t.size; remSum += dir * R; remPts += dir * t.pts;
    };
    const solve = (cnt, pts) => {
      if (aborted) return;
      if (++nodes > BUDGET) { aborted = true; return; }
      const score = cnt * BIG + pts;
      if (score > best.score) best = { chosen: [...chosen], cnt, pts, score };
      const left = Math.max(0, big - (remCards - big), remSum % R ? 1 : 0);
      if ((cnt + remCards - left) * BIG + pts + remPts <= best.score) return;
      let f = 0;
      while (f < K && !counts[f]) f++;
      if (f >= K) return;
      const key = counts.join(',');
      if ((seen.get(key) ?? -1) >= score) return;
      seen.set(key, score);
      // Groups whose smallest category is f (any feasible group using
      // an f-card looks like this: smaller categories are exhausted),
      // then the branch that leaves one f-card on the table.
      for (const t of typesByFirst[f]) {
        if (!t.need.every(([i, n]) => counts[i] >= n)) continue;
        apply(t, -1); chosen.push(t);
        solve(cnt + t.size, pts + t.pts);
        chosen.pop(); apply(t, 1);
        if (aborted) return;
      }
      counts[f]--; remCards--; remSum -= cats[f].rank; remPts -= cats[f].pts;
      if (2 * cats[f].rank > R) big--;
      solve(cnt, pts);
      counts[f]++; remCards++; remSum += cats[f].rank; remPts += cats[f].pts;
      if (2 * cats[f].rank > R) big++;
    };
    solve(0, 0);
  }

  const queues = cats.map(c => [...c.cards]);
  const taken = [];
  for (const t of best.chosen) for (const i of t.cats) taken.push(queues[i].pop());
  return [...same, ...taken];
}

class BasraGame {
  constructor(players, options = {}) {
    const active = players.filter(p => p.role !== 'spectator');
    if (active.length < MIN_PLAYERS || active.length > MAX_PLAYERS)
      throw new Error(`البصرة محتاجة ${MIN_PLAYERS}-${MAX_PLAYERS} لاعبين`);
    this.rng = options.rng || Math.random;
    this.targetPoints = Math.max(21, Math.min(Math.floor(+options.targetPoints) || 101, 1000));
    this.totalRounds = Math.max(0, Math.min(Math.floor(+options.totalRounds) || 0, 100)); // 0 = no round cap
    this.mode = options.mode === 'ffa' ? 'ffa' : 'teams';
    this.teams = this.mode === 'teams';
    this.autoDecks = autoDecksFor(active.length);
    const extra = Math.floor(+options.extraDecks);
    this.extraDecks = Number.isFinite(extra) ? Math.max(0, Math.min(extra, MAX_EXTRA_DECKS)) : 0;
    this.deckCopies = this.autoDecks + this.extraDecks; // never below autoDecks
    this.totalCards = this.deckCopies * 52;
    this.people = players.map(p => ({
      id: p.id, name: p.name, isBot: !!p.isBot,
      role: p.role === 'spectator' ? 'spectator' : 'player',
      team: null, hand: [], captured: [], basras: 0, totalScore: 0, roundsWon: 0, removed: false,
    }));
    this.players = this.people.filter(p => p.role === 'player');
    if (this.teams) {
      const counts = [0, 0], pending = [];
      this.people.forEach((p, i) => {
        if (p.role !== 'player') return;
        const t = normalizeTeam(players[i].team);
        if (t == null) pending.push(p);
        else { p.team = t; counts[t]++; }
      });
      for (const p of pending) { // no team given -> smaller team (alternating seats)
        const t = counts[0] <= counts[1] ? 0 : 1;
        p.team = t; counts[t]++;
      }
      if (!counts[0] || !counts[1]) // one-sided explicit assignment: rebalance by seat
        this.players.forEach((p, i) => { p.team = i % 2; });
    } else {
      for (const p of this.players) p.team = p.id; // ffa: group id = player id
    }
    this.order = this.buildOrder(); // play order (turnIdx/dealerIdx index into this)
    this.round = 0;
    this.phase = 'playing'; // playing | roundOver | matchOver
    this.table = [];
    this.deck = [];
    this.turnIdx = 0;
    this.dealerIdx = -1;
    this.lastCapturerId = null;
    this.lastPlay = null;
    this.lastRound = null;
    this.matchWinnerTeam = null;
    this.scores = {}; // group -> match score (survives a member leaving)
    this.log = [];
    this.lastEvents = [];
    this.timerEndsAt = null;
    this.startRound();
  }

  /** Teams: alternate between the two teams as far as possible,
   *  preserving seat order inside each team (larger team leads).
   *  FFA: plain seat order. */
  buildOrder() {
    if (!this.teams) return [...this.players];
    const a = this.players.filter(p => p.team === 0);
    const b = this.players.filter(p => p.team === 1);
    const [first, second] = b.length > a.length ? [b, a] : [a, b];
    const order = [];
    for (let i = 0; i < Math.max(first.length, second.length); i++) {
      if (first[i]) order.push(first[i]);
      if (second[i]) order.push(second[i]);
    }
    return order;
  }

  playerById(id) { return this.people.find(p => p.id === id); }
  activePlayers() { return this.players.filter(p => !p.removed); }
  currentPlayer() { return this.order[this.turnIdx]; }
  dealer() { return this.order[this.dealerIdx] || null; }
  groupIds() {
    return this.teams
      ? [0, 1].filter(t => this.players.some(p => p.team === t))
      : [...new Set(this.players.map(p => p.team))];
  }
  teamIds() { return this.groupIds(); }
  /** All members of a group, including players who left — what they
   *  captured still counts for the group. */
  teamMembers(team) { return this.players.filter(p => p.team === team); }
  teamCaptured(team) { return this.teamMembers(team).reduce((s, p) => s + p.captured.length, 0); }
  teamScore(team) { return this.scores[team] || 0; }
  teamBasras(team) { return this.teamMembers(team).reduce((s, p) => s + p.basras, 0); }

  buildShoe() {
    const shoe = [];
    for (let copy = 0; copy < this.deckCopies; copy++)
      for (const c of buildDeck())
        shoe.push({ ...c, id: this.deckCopies > 1 ? `${c.id}#${copy}` : c.id, copy });
    return shoe;
  }

  startRound() {
    const events = [];
    this.round++;
    this.phase = 'playing';
    this.lastPlay = null;
    this.lastCapturerId = null;
    this.deck = shuffle(this.buildShoe(), this.rng);
    for (const p of this.players) { p.hand = []; p.captured = []; p.basras = 0; p.powerBonusPoints = 0; }
    this.powerCaptureBonusIds = new Set();
    this.powerBigCaptureBonusIds = new Set();
    this.powerBasraShieldIds = new Set();
    this.powerLap = 1;
    // Dealer rotates in play order; the player after the dealer starts.
    do { this.dealerIdx = (this.dealerIdx + 1) % this.order.length; }
    while (this.order[this.dealerIdx].removed);
    this.dealHands();
    this._powerShortDealPending = false; // handicap hits the first deal only
    this.powerShortDealIds = new Set();
    // Opening table: 4 cards, never a ولد or the كومي (any copy).
    this.table = [];
    while (this.table.length < 4) {
      const c = this.deck.pop();
      if (c.rank === 11 || isKoomi(c)) { this.deck.unshift(c); continue; }
      this.table.push(c);
    }
    this.turnIdx = this.dealerIdx;
    this.advanceTurn();
    events.push({ type: 'roundStart', round: this.round });
    this.log.push(`🃏 الراوند ${this.round}: ${this.currentPlayer().name} يبدأ — الأرض: ${this.table.map(cardName).join('، ')}.`);
    this.lastEvents = events;
    return events;
  }

  dealHands() {
    for (const p of this.activePlayers()) {
      // Secret handicap: 3 cards instead of 4 on the first deal.
      const count = this._powerShortDealPending && this.powerShortDealIds
        && this.powerShortDealIds.has(p.id) ? 3 : 4;
      p.hand = sortHand(this.deck.splice(Math.max(0, this.deck.length - count), count));
    }
  }

  /** Last deal when the shoe cannot cover 4 each: remaining cards go
   *  one by one in play order starting after the dealer. */
  partialDeal() {
    const dealt = {};
    if (!this.activePlayers().length) return dealt;
    let idx = this.dealerIdx;
    while (this.deck.length) {
      idx = (idx + 1) % this.order.length;
      const p = this.order[idx];
      if (p.removed) continue;
      p.hand.push(this.deck.pop());
      dealt[p.id] = (dealt[p.id] || 0) + 1;
    }
    for (const p of this.activePlayers()) sortHand(p.hand);
    return dealt;
  }

  /** Next player in play order who is still in and holds a card —
   *  removed players and empty hands (partial last deal) are skipped. */
  advanceTurn() {
    for (let step = 1; step <= this.order.length; step++) {
      const i = (this.turnIdx + step) % this.order.length;
      const p = this.order[i];
      if (!p.removed && p.hand.length) { this.turnIdx = i; return true; }
    }
    return false;
  }

  /** After a play/removal: if every active hand is empty, redeal 4
   *  each, or deal the partial remainder, or end the round.
   *  Returns 'redealt' | 'ended' | null (hands not all empty). */
  checkHandsEmpty(events) {
    const active = this.activePlayers();
    if (!active.length || active.some(p => p.hand.length)) return null;
    if (this.deck.length >= active.length * 4) {
      this.dealHands();
      events.push({ type: 'redeal', deckCount: this.deck.length });
      this.log.push('🂠 اتوزع 4 كروت جداد لكل لاعب.');
      return 'redealt';
    }
    if (this.deck.length) {
      const dealt = this.partialDeal();
      events.push({ type: 'redeal', partial: true, dealt, deckCount: 0 });
      this.log.push('🂠 آخر توزيع جزئي: اللي فضل في الكومة اتوزع واحد واحد بالدور.');
      return 'redealt';
    }
    this.endRound(events);
    return 'ended';
  }

  /** What playing `card` would capture from the current table. */
  captureFor(card) {
    if (!this.table.length) return { taken: [], basra: false };
    if (card.rank === 11) return { taken: [...this.table], basra: false };
    if (isKoomi(card)) {
      const numeric = this.table.every(c => c.rank <= 10);
      const sum = this.table.reduce((s, c) => s + (c.rank <= 10 ? c.rank : 0), 0);
      return { taken: [...this.table], basra: numeric && sum <= 10 };
    }
    const taken = bestCapture(card, this.table);
    return { taken, basra: taken.length === this.table.length && taken.length > 0 };
  }

  playCard(playerId, cardId) {
    const events = [];
    if (this.phase !== 'playing') return { ok: false, error: 'الراوند خلص' };
    const player = this.playerById(playerId);
    if (!player || player.removed || player.role !== 'player') return { ok: false, error: 'مش لاعب في الجيم' };
    if (this.currentPlayer().id !== playerId) return { ok: false, error: 'مش دورك' };
    const ci = player.hand.findIndex(c => c.id === cardId);
    if (ci < 0) return { ok: false, error: 'الكارت ده مش في إيدك' };
    const [card] = player.hand.splice(ci, 1);
    const { taken, basra } = this.captureFor(card);
    if (taken.length) {
      const takenIds = new Set(taken.map(c => c.id));
      this.table = this.table.filter(c => !takenIds.has(c.id));
      player.captured.push(card, ...taken);
      this.lastCapturerId = playerId;
      // Secret passive bonuses (generic notice only, points land in the
      // round breakdown as a plain bonus figure).
      if (this.powerCaptureBonusIds && this.powerCaptureBonusIds.has(playerId)) {
        this.powerCaptureBonusIds.delete(playerId);
        player.powerBonusPoints = (player.powerBonusPoints || 0) + 5;
        events.push({ type: 'powerUsed', playerId });
        if (this.onPowerConsumed) this.onPowerConsumed(playerId, 'basCaptureBonus');
      }
      if (taken.length >= 3 && this.powerBigCaptureBonusIds && this.powerBigCaptureBonusIds.has(playerId)) {
        this.powerBigCaptureBonusIds.delete(playerId);
        player.powerBonusPoints = (player.powerBonusPoints || 0) + 3;
        events.push({ type: 'powerUsed', playerId });
        if (this.onPowerConsumed) this.onPowerConsumed(playerId, 'basBigCaptureBonus');
      }
      let basraShielded = false;
      if (basra) {
        const shieldOwner = this.players.find(p => p.id !== playerId && !p.removed
          && p.team !== player.team
          && this.powerBasraShieldIds && this.powerBasraShieldIds.has(p.id));
        if (shieldOwner) {
          basraShielded = true;
          this.powerBasraShieldIds.delete(shieldOwner.id);
          events.push({ type: 'powerUsed', playerId: shieldOwner.id });
          if (this.onPowerConsumed) this.onPowerConsumed(shieldOwner.id, 'basBasraShield');
        } else player.basras++;
      }
      this.log.push(basra
        ? `🔥 بصرة! ${player.name} لعب ${cardName(card)} وشال الأرض كلها${basraShielded ? '' : ' (+10)'}.`
        : `🃏 ${player.name} لعب ${cardName(card)} وخد ${taken.map(cardName).join('، ')}.`);
      events.push({ type: basra ? 'basra' : 'capture', playerId, card, taken, basraShielded });
    } else {
      this.table.push(card);
      this.log.push(`🃏 ${player.name} رمى ${cardName(card)} على الأرض.`);
      events.push({ type: 'threw', playerId, card });
    }
    this.lastPlay = { playerId, card, takenCount: taken.length, basra };
    if (this.checkHandsEmpty(events) === 'ended') return { ok: true, events };
    this.advanceTurn();
    return { ok: true, events };
  }

  endRound(events) {
    // Leftover table cards go to the last capturer (never a بصرة),
    // even if they have since left — it still counts for their group.
    if (this.table.length && this.lastCapturerId) {
      const p = this.playerById(this.lastCapturerId);
      if (p) {
        p.captured.push(...this.table);
        this.log.push(`🧹 اللي فضل على الأرض (${this.table.length}) راح لـ${p.name} آخر واحد أكل.`);
      }
    }
    this.table = [];
    const breakdown = {};
    for (const group of this.groupIds()) {
      const members = this.teamMembers(group); // includes players who left
      const cards = members.flatMap(p => p.captured);
      const majority = cards.length > this.totalCards / 2 ? 30 : 0;
      const specials = cards.reduce((s, c) => s + cardPoints(c), 0);
      const basraPts = members.reduce((s, p) => s + p.basras, 0) * 10;
      const bonus = members.reduce((s, p) => s + (p.powerBonusPoints || 0), 0);
      breakdown[group] = {
        cards: cards.length, majority, specials, basraPts, bonus,
        total: majority + specials + basraPts + bonus,
        members: members.map(p => p.id),
      };
      this.scores[group] = (this.scores[group] || 0) + breakdown[group].total;
    }
    const ranked = this.groupIds().map(t => ({ team: t, ...breakdown[t], score: this.teamScore(t) }))
      .sort((a, b) => b.total - a.total);
    const roundWinnerTeam = ranked.length > 1 && ranked[0].total === ranked[1].total ? null : ranked[0].team;
    if (roundWinnerTeam != null)
      for (const p of this.teamMembers(roundWinnerTeam)) p.roundsWon++;
    this.lastRound = { breakdown, winnerTeam: roundWinnerTeam };
    this.log.push('🏁 خلص الراوند: ' + ranked.map(r =>
      `${this.teamLabel(r.team)} ${r.total} نقطة (${r.cards} كارت${r.majority ? ' +30 أغلبية' : ''}${r.basraPts ? ` +${r.basraPts} بصرات` : ''})`).join(' · '));
    events.push({ type: 'roundEnd', winnerTeam: roundWinnerTeam });
    const reached = this.groupIds().filter(t => this.teamScore(t) >= this.targetPoints);
    if (reached.length) {
      const best = Math.max(...reached.map(t => this.teamScore(t)));
      const winners = reached.filter(t => this.teamScore(t) === best);
      if (winners.length === 1) {
        this.matchWinnerTeam = winners[0];
        this.phase = 'matchOver';
        this.log.push(`👑 ${this.teamLabel(winners[0])} كسب الجيم بـ${best} نقطة!`);
        events.push({ type: 'matchEnd', winnerTeam: winners[0] });
        return;
      }
    }
    if (this.totalRounds && this.round >= this.totalRounds) {
      // Round cap reached before the target: highest score wins; an exact
      // tie at the cap is a shared win.
      const best = Math.max(...this.groupIds().map(t => this.teamScore(t)));
      const winners = this.groupIds().filter(t => this.teamScore(t) === best);
      this.phase = 'matchOver';
      if (winners.length === 1) {
        this.matchWinnerTeam = winners[0];
        this.log.push(`👑 خلصت الراوندات (${this.totalRounds}) و${this.teamLabel(winners[0])} كسب الجيم بـ${best} نقطة!`);
        events.push({ type: 'matchEnd', winnerTeam: winners[0] });
      } else {
        this.matchWinnerTeam = null;
        this.lastRound.matchTie = true;
        this.log.push(`🤝 خلصت الراوندات (${this.totalRounds}) بتعادل ${best} نقطة — فوز مشترك!`);
        events.push({ type: 'matchEnd', winnerTeam: null, tie: true });
      }
      return;
    }
    this.phase = 'roundOver';
  }

  teamLabel(team) {
    const names = this.teamMembers(team).map(p => p.name);
    return this.teams ? names.join(' و') : (names[0] || 'لاعب');
  }

  nextRound(playerId, isHost) {
    if (!isHost) return { ok: false, error: 'فقط المضيف يبدأ الراوند اللي بعده' };
    if (this.phase !== 'roundOver') return { ok: false, error: 'الراوند لسه مخلصش' };
    if (this.activePlayers().length < MIN_PLAYERS) return { ok: false, error: 'مش باقي لاعبين كفاية' };
    return { ok: true, events: this.startRound() };
  }
  hostAdvance(isHost) { return this.nextRound(null, isHost); }

  /** Bot: take the capture worth the most (بصرة first); otherwise throw
   *  the least valuable card that gives away the least. */
  botTakeTurn(playerId) {
    const player = this.playerById(playerId);
    if (!player || this.phase !== 'playing' || this.currentPlayer().id !== playerId || !player.hand.length)
      return { ok: false, error: 'مش دور البوت' };
    let bestCard = null, bestScore = -Infinity;
    for (const card of player.hand) {
      const { taken, basra } = this.captureFor(card);
      let score = taken.length * 2 + taken.reduce((s, c) => s + cardPoints(c), 0) * 3
        + (basra ? 25 : 0) - cardPoints(card);
      if (card.rank === 11 && taken.length < 3) score -= 6; // save the ولد for a full table
      if (isKoomi(card) && !basra && taken.length < 4) score -= 4;
      if (!taken.length) score -= card.rank; // throw low cards away
      if (score > bestScore) { bestScore = score; bestCard = card; }
    }
    return this.playCard(playerId, bestCard.id);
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
      if (this.activePlayers().length < 2) {
        this.phase = 'matchOver';
        const left = this.activePlayers()[0];
        this.matchWinnerTeam = left ? left.team : null;
        if (left) events.push({ type: 'matchEnd', winnerTeam: left.team });
      } else if (this.checkHandsEmpty(events) !== 'ended'
        && (wasTurn || this.currentPlayer().removed || !this.currentPlayer().hand.length)) {
        this.advanceTurn();
      }
    }
    return { ok: true, events };
  }

  baseState() {
    return {
      game: 'basra', phase: this.phase, round: this.round, totalRounds: this.totalRounds,
      targetPoints: this.targetPoints, mode: this.mode, teams: this.teams,
      deckCopies: this.deckCopies, autoDecks: this.autoDecks,
      extraDecks: this.extraDecks, totalCards: this.totalCards,
      table: this.table.map(c => ({ ...c })), deckCount: this.deck.length,
      turnId: this.phase === 'playing' ? this.currentPlayer().id : null,
      dealerId: this.dealer() ? this.dealer().id : null,
      turnOrder: this.order.map(p => p.id),
      lastPlay: this.lastPlay, lastRound: this.lastRound,
      matchWinnerTeam: this.matchWinnerTeam,
      teamScores: Object.fromEntries(this.groupIds().map(t => [t, this.teamScore(t)])),
      players: this.people.map(p => ({
        id: p.id, name: p.name, isBot: p.isBot, role: p.role,
        team: p.team ?? null, group: p.team ?? null,
        count: p.hand.length, captured: p.captured.length, basras: p.basras,
        totalScore: p.team == null ? 0 : this.teamScore(p.team),
        roundsWon: p.roundsWon, removed: p.removed,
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
        id: me.id, name: me.name, role: me.role,
        team: me.team ?? null, group: me.team ?? null,
        hand: me.hand.map(c => ({ ...c })),
      } : null,
      // Preview of what each of my cards would capture (for UI highlighting)
      captures: myTurn ? Object.fromEntries(me.hand.map(c => {
        const { taken, basra } = this.captureFor(c);
        return [c.id, { takenIds: taken.map(t => t.id), basra }];
      })) : {},
    };
  }
  publicState() { return this.baseState(); }
}

module.exports = {
  BasraGame, bestCapture, isKoomi, cardPoints,
  MIN_PLAYERS, MAX_PLAYERS, autoDecksFor, normalizeTeam,
};
