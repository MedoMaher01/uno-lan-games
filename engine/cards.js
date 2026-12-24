'use strict';
/** Shared standard 52-card deck helpers for the Egyptian card games
 *  (بصرة / الشايب / أشك). Egyptian names: الولد J، البنت Q، الشايب K،
 *  الآص A؛ الأنواع: هارت ♥، ديناري ♦، تريفل ♣، بستوني ♠. */
const SUITS = [
  { id: 'hearts', symbol: '♥', name: 'هارت', red: true },
  { id: 'diamonds', symbol: '♦', name: 'ديناري', red: true },
  { id: 'clubs', symbol: '♣', name: 'تريفل', red: false },
  { id: 'spades', symbol: '♠', name: 'بستوني', red: false },
];
const RANK_NAMES = { 1: 'آص', 11: 'ولد', 12: 'بنت', 13: 'شايب' };
const rankName = r => RANK_NAMES[r] || String(r);
const suitOf = id => SUITS.find(s => s.id === id);
function cardName(c) { return `${rankName(c.rank)} ${suitOf(c.suit).name}`; }
function buildDeck() {
  const deck = [];
  for (const s of SUITS) for (let rank = 1; rank <= 13; rank++)
    deck.push({ id: `${s.id[0]}${rank}`, suit: s.id, rank });
  return deck;
}
function shuffle(arr, rng = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
const sortHand = hand => hand.sort((a, b) => a.rank - b.rank || a.suit.localeCompare(b.suit));
module.exports = { SUITS, RANK_NAMES, rankName, suitOf, cardName, buildDeck, shuffle, sortHand };
