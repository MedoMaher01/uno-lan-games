'use strict';
/**
 * LAN Games Server — UNO Show 'Em No Mercy + Mafia + Domino (دومينو مصري).
 * One Node process serves the static frontend AND the authoritative
 * WebSocket game server on a single port. 100% offline: every asset is local.
 */
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const { WebSocketServer } = require('./ws-mini.js');
const { UnoGame } = require('../engine/uno.js');
const { MafiaGame } = require('../engine/mafia.js');
const { DominoGame } = require('../engine/domino.js');
const { GuessGame } = require('../engine/guess.js');
const { HotSeatGame } = require('../engine/hotseat.js');
const { DropCardGame } = require('../engine/dropcard.js');
const { HiddenGame, CATEGORIES: HIDDEN_CATEGORIES } = require('../engine/hidden.js');
const { BusGame, LETTERS: BUS_LETTERS } = require('../engine/bus.js');
const { WinkGame } = require('../engine/wink.js');
const { InsightGame, CATEGORIES: INSIGHT_CATEGORIES } = require('../engine/insight.js');
const { ImposterGame, CATEGORIES: IMPOSTER_CATEGORIES } = require('../engine/imposter.js');
const { ArenaGame, CATEGORIES: ARENA_CATEGORIES } = require('../engine/arena.js');
const { ForbiddenGame, CHALLENGES: FORBIDDEN_CHALLENGES } = require('../engine/forbidden.js');
const { PretendGame, CATEGORIES: PRETEND_CATEGORIES } = require('../engine/pretend.js');

const PORT = process.env.PORT || 3000;
const UNO_MIN = 2, UNO_MAX = 15;
const MAFIA_MIN = 5, MAFIA_MAX = 15;
const DOMINO_MIN = 2, DOMINO_MAX = 4;
const GUESS_MAX = 20; // players + referee + spectators
const HOTSEAT_MIN = 3, HOTSEAT_MAX = 20; // players + optional referee + spectators
const DROPCARD_MIN = 3, DROPCARD_MAX = 20; // players + spectators
const HIDDEN_MIN = 3, HIDDEN_MAX_PLAYERS = 10, HIDDEN_MAX = 20; // 3-10 players + spectators
const BUS_MIN = 2, BUS_MAX_PLAYERS = 12, BUS_MAX = 25; // 2-12 players + referee/spectators
const WINK_MIN = 5, WINK_MAX_PLAYERS = 15, WINK_MAX = 25; // 5-15 players + referee/spectators
const INSIGHT_MIN = 3, INSIGHT_MAX_PLAYERS = 10, INSIGHT_MAX = 20; // 3-10 players + spectators
const IMPOSTER_MIN = 4, IMPOSTER_MAX_PLAYERS = 10, IMPOSTER_MAX = 20; // 4-10 players + spectators
const ARENA_MIN = 2, ARENA_MAX_PLAYERS = 16, ARENA_MAX = 25; // 2-16 players + spectators
const FORBIDDEN_MIN = 2, FORBIDDEN_MAX_PLAYERS = 16, FORBIDDEN_MAX = 25; // 2-16 players + spectators
const PRETEND_MIN = 4, PRETEND_MAX_PLAYERS = 10, PRETEND_MAX = 20; // 4-10 players + spectators
// Disconnect grace: a phone that locks its screen or drops Wi-Fi for a few
// seconds can rejoin with its token. After the grace expires the seat is
// gone: in the lobby the player is removed (and never starts the game);
// mid-UNO-game the seat becomes a bot so the round never stalls; mid-Mafia
// the player is removed as dead. Env overrides exist for tests.
const GRACE_LOBBY_MS = +(process.env.GRACE_LOBBY_MS || 15000);
const GRACE_GAME_MS = +(process.env.GRACE_GAME_MS || 30000);
// Custom deck mode ceilings (technical protection only, not game limits):
const MAX_DECK_COPIES = 1000;   // 168,000 cards
const MAX_MERCY_LIMIT = 100000; // knockout threshold

// ---------- LAN / hotspot IP detection ----------
function lanCandidates() {
  const out = [];
  const ifaces = os.networkInterfaces();
  for (const [name, addrs] of Object.entries(ifaces)) {
    for (const a of addrs || []) {
      if (a.family === 'IPv4' && !a.internal) out.push({ name, ip: a.address });
    }
  }
  const score = ip =>
    ip.startsWith('192.168.43.') ? 0 :   // Android hotspot
    ip.startsWith('172.20.10.') ? 1 :    // iPhone hotspot
    ip.startsWith('192.168.') ? 2 :
    ip.startsWith('10.') ? 3 : 4;
  return out.sort((x, y) => score(x.ip) - score(y.ip));
}
function lanIp() {
  const c = lanCandidates();
  return c.length ? c[0].ip : '127.0.0.1';
}

// ---------- HTTP (built-in http module only — zero npm dependencies) ----------
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

// ---------- Guessing-game catalog (local pictures, fetched at build time) ----------
const GUESS_LABELS = {
  football: '⚽ كرة قدم', games: '🎮 ألعاب إلكترونية', movies: '🎬 أفلام',
  series: '📺 مسلسلات', anime: '🌸 أنمي', manhwa: '📖 مانهوا', songs: '🎵 أغاني ومغنيين',
  politics: '🏛️ سياسة', history: '🏺 تاريخ', tech: '💻 تكنولوجيا',
  figures: '⭐ شخصيات عامة', food: '🍔 أكل', tools: '🔧 أدوات', cars: '🚗 عربيات',
  trends: '🔥 تريندات', memes: '😂 ميمز', chess: '♟️ شطرنج',
  flags: '🚩 أعلام دول', historical: '👑 شخصيات تاريخية', random: '🎲 عشوائي',
};
const guessCatalog = {}; // catId -> [{name, img}]
for (const cat of Object.keys(GUESS_LABELS)) {
  try {
    const items = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'guess-data', cat, 'items.json'), 'utf8'));
    if (Array.isArray(items) && items.length >= 2) guessCatalog[cat] = items;
  } catch { /* one missing category must not kill the whole catalog */ }
}
function guessCategories() {
  return Object.keys(GUESS_LABELS).filter(c => guessCatalog[c])
    .map(c => ({ id: c, label: GUESS_LABELS[c], count: guessCatalog[c].length }));
}
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
};

function sendFile(req, res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Content-Length': data.length,
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
}

function handleHttp(req, res) {
  let pathname;
  try {
    pathname = new URL(req.url, 'http://localhost').pathname;
  } catch {
    res.writeHead(400); res.end(); return;
  }
  if (pathname === '/api/network-info') {
    const ip = lanIp();
    const body = JSON.stringify({ ip, port: PORT, url: `http://${ip}:${PORT}`, candidates: lanCandidates() });
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) });
    res.end(body);
    return;
  }
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { res.writeHead(400); res.end(); return; }
  if (rel === '/host') { sendFile(req, res, path.join(PUBLIC_DIR, 'host.html')); return; }
  if (rel === '/') rel = '/index.html';
  // Path-traversal safety: the resolved file must stay inside public/.
  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    sendFile(req, res, filePath);
  });
}

// ---------- Rooms ----------
const rooms = new Map();
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function newCode() {
  let code;
  do { code = Array.from({ length: 4 }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join(''); }
  while (rooms.has(code));
  return code;
}
const newId = () => crypto.randomBytes(8).toString('hex');
const newToken = () => crypto.randomBytes(16).toString('hex');

function defaultUnoOptions() {
  return { mode: 'single', totalRounds: 3, deckMode: 'single', deckCopies: 1, mercyLimit: 25, doubleDeck: false };
}
/** Validate/clamp host-chosen UNO options. deckMode: single (168/25),
 *  double (336/35), custom (host-chosen copies + knockout limit). */
function normalizeUnoOptions(prev, patch) {
  const o = { ...prev, ...(patch || {}) };
  if (!['single', 'match', 'rounds'].includes(o.mode)) o.mode = 'single';
  o.totalRounds = Math.max(1, Math.min(Math.floor(+o.totalRounds) || 3, 100));
  if (!['single', 'double', 'custom'].includes(o.deckMode)) {
    o.deckMode = o.doubleDeck ? 'double' : 'single'; // legacy clients
  }
  if (o.deckMode === 'single') { o.deckCopies = 1; o.mercyLimit = 25; }
  else if (o.deckMode === 'double') { o.deckCopies = 2; o.mercyLimit = 35; }
  else {
    o.deckCopies = Math.max(1, Math.min(Math.floor(+o.deckCopies) || 1, MAX_DECK_COPIES));
    o.mercyLimit = Math.max(8, Math.min(Math.floor(+o.mercyLimit) || 25, MAX_MERCY_LIMIT));
  }
  o.doubleDeck = o.deckMode === 'double';
  return { mode: o.mode, totalRounds: o.totalRounds, deckMode: o.deckMode, deckCopies: o.deckCopies, mercyLimit: o.mercyLimit, doubleDeck: o.doubleDeck };
}

function defaultDominoOptions() {
  return { mode: 'rounds', totalRounds: 3, targetPoints: 100 };
}
/** Validate/clamp host-chosen Domino options: rounds mode (host picks how
 *  many rounds) or points mode (first to the points target). */
function normalizeDominoOptions(prev, patch) {
  const o = { ...prev, ...(patch || {}) };
  if (!['rounds', 'points'].includes(o.mode)) o.mode = 'rounds';
  o.totalRounds = Math.max(1, Math.min(Math.floor(+o.totalRounds) || 3, 100));
  o.targetPoints = Math.max(10, Math.min(Math.floor(+o.targetPoints) || 100, 10000));
  return { mode: o.mode, totalRounds: o.totalRounds, targetPoints: o.targetPoints };
}

function defaultGuessOptions() {
  return { mode: 'solo', totalRounds: 3, maxGuesses: 3, category: guessCatalog.memes ? 'memes' : (Object.keys(guessCatalog)[0] || 'memes') };
}
function normalizeGuessOptions(prev, patch) {
  const o = { ...prev, ...(patch || {}) };
  if (!['solo', 'team'].includes(o.mode)) o.mode = 'solo';
  o.totalRounds = Math.max(1, Math.min(Math.floor(+o.totalRounds) || 3, 100));
  o.maxGuesses = Math.max(1, Math.min(Math.floor(+o.maxGuesses) || 3, 20));
  if (!guessCatalog[o.category]) o.category = defaultGuessOptions().category;
  return { mode: o.mode, totalRounds: o.totalRounds, maxGuesses: o.maxGuesses, category: o.category };
}

function defaultHotseatOptions() {
  return { totalRounds: 2, seatSeconds: 90, category: guessCatalog.memes ? 'memes' : (Object.keys(guessCatalog)[0] || 'memes') };
}
function normalizeHotseatOptions(prev, patch) {
  const o = { ...prev, ...(patch || {}) };
  o.totalRounds = Math.max(1, Math.min(Math.floor(+o.totalRounds) || 2, 100));
  o.seatSeconds = Math.max(15, Math.min(Math.floor(+o.seatSeconds) || 90, 1800));
  if (!guessCatalog[o.category]) o.category = defaultHotseatOptions().category;
  return { totalRounds: o.totalRounds, seatSeconds: o.seatSeconds, category: o.category };
}

function defaultDropcardOptions() {
  return { startCards: 5, storySeconds: 0, voteSeconds: 0 };
}
function defaultHiddenOptions() {
  return { totalRounds: 5, category: 'random', discussSeconds: 60, voteSeconds: 0 };
}
function normalizeHiddenOptions(prev, patch) {
  const o = { ...prev, ...(patch || {}) };
  o.totalRounds = Math.max(1, Math.min(Math.floor(+o.totalRounds) || 5, 100));
  if (o.category !== 'random' && !HIDDEN_CATEGORIES.some(c => c.id === o.category)) o.category = 'random';
  o.discussSeconds = Math.max(0, Math.min(Math.floor(+o.discussSeconds) || 0, 1800));
  o.voteSeconds = Math.max(0, Math.min(Math.floor(+o.voteSeconds) || 0, 1800));
  return { totalRounds: o.totalRounds, category: o.category, discussSeconds: o.discussSeconds, voteSeconds: o.voteSeconds };
}
function hiddenCategories() {
  return [{ id: 'random', label: '🎲 عشوائي (كل التصنيفات)', count: HIDDEN_CATEGORIES.reduce((s, c) => s + c.count, 0) },
    ...HIDDEN_CATEGORIES];
}

function normalizeDropcardOptions(prev, patch) {
  const o = { ...prev, ...(patch || {}) };
  o.startCards = Math.max(1, Math.min(Math.floor(+o.startCards) || 5, 50));
  o.storySeconds = Math.max(0, Math.min(Math.floor(+o.storySeconds) || 0, 1800));
  o.voteSeconds = Math.max(0, Math.min(Math.floor(+o.voteSeconds) || 0, 1800));
  return { startCards: o.startCards, storySeconds: o.storySeconds, voteSeconds: o.voteSeconds };
}

function defaultInsightOptions() {
  return { flow: 'classic', category: 'normal', totalRounds: 5, answerSeconds: 0, pickSeconds: 0 };
}
function normalizeInsightOptions(prev, patch) {
  const o = { ...prev, ...(patch || {}) };
  if (!['classic', 'blackout', 'battle'].includes(o.flow)) o.flow = 'classic';
  if (!INSIGHT_CATEGORIES.some(c => c.id === o.category)) o.category = 'normal';
  o.totalRounds = Math.max(1, Math.min(Math.floor(+o.totalRounds) || 5, 100));
  o.answerSeconds = Math.max(0, Math.min(Math.floor(+o.answerSeconds) || 0, 1800));
  o.pickSeconds = Math.max(0, Math.min(Math.floor(+o.pickSeconds) || 0, 1800));
  return { flow: o.flow, category: o.category, totalRounds: o.totalRounds, answerSeconds: o.answerSeconds, pickSeconds: o.pickSeconds };
}
function defaultWinkOptions() {
  return { totalRounds: 3, killerCount: 1, detective: false, roundSeconds: 0 };
}
function normalizeWinkOptions(prev, patch) {
  const o = { ...prev, ...(patch || {}) };
  o.totalRounds = Math.max(1, Math.min(Math.floor(+o.totalRounds) || 3, 100));
  o.killerCount = Math.max(1, Math.min(Math.floor(+o.killerCount) || 1, 5));
  o.detective = !!o.detective;
  o.roundSeconds = Math.max(0, Math.min(Math.floor(+o.roundSeconds) || 0, 1800));
  return { totalRounds: o.totalRounds, killerCount: o.killerCount, detective: o.detective, roundSeconds: o.roundSeconds };
}
function defaultImposterOptions() {
  return { totalRounds: 3, category: 'random', drawSeconds: 30, voteSeconds: 0 };
}
function normalizeImposterOptions(prev, patch) {
  const o = { ...prev, ...(patch || {}) };
  o.totalRounds = Math.max(1, Math.min(Math.floor(+o.totalRounds) || 3, 100));
  if (o.category !== 'random' && !IMPOSTER_CATEGORIES.some(c => c.id === o.category)) o.category = 'random';
  o.drawSeconds = o.drawSeconds == null ? 30 : Math.max(0, Math.min(Math.floor(+o.drawSeconds) || 0, 1800));
  o.voteSeconds = Math.max(0, Math.min(Math.floor(+o.voteSeconds) || 0, 1800));
  return { totalRounds: o.totalRounds, category: o.category, drawSeconds: o.drawSeconds, voteSeconds: o.voteSeconds };
}
function imposterCategories() {
  return [{ id: 'random', label: '🎲 عشوائي (كل التصنيفات)', count: IMPOSTER_CATEGORIES.reduce((s, c) => s + c.count, 0) },
    ...IMPOSTER_CATEGORIES];
}
function defaultArenaOptions() {
  return { categories: [], totalRounds: 10, answerSeconds: 20 };
}
/** Host picks categories (multi-select; empty = all), how many questions
 *  (the UI offers 10/20/30) and the per-question timer. */
function normalizeArenaOptions(prev, patch) {
  const o = { ...prev, ...(patch || {}) };
  o.categories = Array.isArray(o.categories)
    ? [...new Set(o.categories.filter(c => ARENA_CATEGORIES.some(x => x.id === c)))] : [];
  o.totalRounds = Math.max(1, Math.min(Math.floor(+o.totalRounds) || 10, 100));
  o.answerSeconds = o.answerSeconds == null ? 20
    : Math.max(0, Math.min(Math.floor(+o.answerSeconds) || 0, 1800));
  return { categories: o.categories, totalRounds: o.totalRounds, answerSeconds: o.answerSeconds };
}
function arenaCategories() { return ARENA_CATEGORIES; }
function defaultForbiddenOptions() {
  return { totalRounds: 10, answerSeconds: 15 };
}
/** Host picks how many challenges and the fast per-challenge timer. */
function normalizeForbiddenOptions(prev, patch) {
  const o = { ...prev, ...(patch || {}) };
  o.totalRounds = Math.max(1, Math.min(Math.floor(+o.totalRounds) || 10, 100));
  o.answerSeconds = o.answerSeconds == null ? 15
    : Math.max(0, Math.min(Math.floor(+o.answerSeconds) || 0, 1800));
  return { totalRounds: o.totalRounds, answerSeconds: o.answerSeconds };
}
function defaultPretendOptions() {
  return { totalRounds: 5, category: 'random', countdownSeconds: 3, performSeconds: 5, discussSeconds: 60, voteSeconds: 0 };
}
/** Host picks the answer type (faces/fingers/gestures/numbers/body or
 *  random), rounds, the synced countdown + perform hold, discuss/vote timers. */
function normalizePretendOptions(prev, patch) {
  const o = { ...prev, ...(patch || {}) };
  o.totalRounds = Math.max(1, Math.min(Math.floor(+o.totalRounds) || 5, 100));
  if (o.category !== 'random' && !PRETEND_CATEGORIES.some(c => c.id === o.category)) o.category = 'random';
  o.countdownSeconds = o.countdownSeconds == null ? 3
    : Math.max(1, Math.min(Math.floor(+o.countdownSeconds) || 3, 30));
  o.performSeconds = o.performSeconds == null ? 5
    : Math.max(1, Math.min(Math.floor(+o.performSeconds) || 5, 60));
  o.discussSeconds = Math.max(0, Math.min(Math.floor(+o.discussSeconds) || 0, 1800));
  o.voteSeconds = Math.max(0, Math.min(Math.floor(+o.voteSeconds) || 0, 1800));
  return { totalRounds: o.totalRounds, category: o.category, countdownSeconds: o.countdownSeconds,
    performSeconds: o.performSeconds, discussSeconds: o.discussSeconds, voteSeconds: o.voteSeconds };
}
function pretendCategories() {
  return [{ id: 'random', label: '🎲 عشوائي (كل الأنواع)', count: PRETEND_CATEGORIES.reduce((s, c) => s + c.count, 0) },
    ...PRETEND_CATEGORIES];
}
function defaultBusOptions() {
  return { totalRounds: 5, writingSeconds: 120, letter: 'random', fields: {}, customField: '' };
}
function normalizeBusOptions(prev, patch) {
  const o = { ...prev, ...(patch || {}) };
  o.totalRounds = Math.max(1, Math.min(Math.floor(+o.totalRounds) || 5, 100));
  o.writingSeconds = Math.max(0, Math.min(Math.floor(+o.writingSeconds) || 0, 1800));
  if (o.letter !== 'random' && !BUS_LETTERS.includes(o.letter)) o.letter = 'random';
  const fields = {};
  if (o.fields && typeof o.fields === 'object')
    for (const k of ['boy','girl','animal','plant','object','country','food','job'])
      if (k in o.fields) fields[k] = !!o.fields[k];
  o.fields = fields;
  o.customField = String(o.customField || '').trim().slice(0, 30);
  return { totalRounds: o.totalRounds, writingSeconds: o.writingSeconds, letter: o.letter, fields: o.fields, customField: o.customField };
}
function makeRoom(game, hostName, hostRole, hostTeam) {
  const room = {
    code: newCode(), game, hostId: null,
    players: new Map(), // id -> {id,name,token,isBot,ws,disconnectTimer} — Map order = seat order
    bannedTokens: new Set(), // kicked players can never rejoin with the same token
    watchers: new Set(), // host display screens (شاشة الهوست) — never players, public state only
    engine: null, options: game === 'uno' ? defaultUnoOptions() : game === 'domino' ? defaultDominoOptions() : game === 'guess' ? defaultGuessOptions() : game === 'hotseat' ? defaultHotseatOptions() : game === 'dropcard' ? defaultDropcardOptions() : game === 'hidden' ? defaultHiddenOptions() : game === 'insight' ? defaultInsightOptions() : game === 'wink' ? defaultWinkOptions() : game === 'imposter' ? defaultImposterOptions() : game === 'arena' ? defaultArenaOptions() : game === 'forbidden' ? defaultForbiddenOptions() : game === 'pretend' ? defaultPretendOptions() : game === 'bus' ? defaultBusOptions() : { discussionSeconds: 60 },
    timer: null, botTimer: null,
  };
  const host = addPlayer(room, hostName, false, hostRole, hostTeam);
  room.hostId = host.id;
  rooms.set(room.code, room);
  return { room, host };
}
/** Room created FROM the big display screen itself (شاشة العرض الرئيسية):
 *  the screen is display + controller only, never a player. Players join
 *  from their phones by QR/code as usual; the display can set options,
 *  kick in the lobby, start the game and go back to the lobby. Rooms
 *  created from a phone work exactly as before (host player controls). */
function makeDisplayRoom(game) {
  const room = {
    code: newCode(), game, hostId: null, displayCreated: true, displayWs: null,
    players: new Map(),
    bannedTokens: new Set(),
    watchers: new Set(),
    engine: null, options: game === 'uno' ? defaultUnoOptions() : game === 'domino' ? defaultDominoOptions() : game === 'guess' ? defaultGuessOptions() : game === 'hotseat' ? defaultHotseatOptions() : game === 'dropcard' ? defaultDropcardOptions() : game === 'hidden' ? defaultHiddenOptions() : game === 'insight' ? defaultInsightOptions() : game === 'wink' ? defaultWinkOptions() : game === 'imposter' ? defaultImposterOptions() : game === 'arena' ? defaultArenaOptions() : game === 'forbidden' ? defaultForbiddenOptions() : game === 'pretend' ? defaultPretendOptions() : game === 'bus' ? defaultBusOptions() : { discussionSeconds: 60 },
    timer: null, botTimer: null,
  };
  rooms.set(room.code, room);
  return room;
}
function addPlayer(room, name, isBot, role, team) {
  const p = { id: newId(), name: String(name || 'Player').slice(0, 20), token: newToken(), isBot: !!isBot, ws: null, disconnectTimer: null, detached: false,
    role: ['player', 'referee', 'spectator'].includes(role) ? role : 'player', team: team === 'B' ? 'B' : 'A' };
  room.players.set(p.id, p);
  return p;
}

function send(ws, obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); }
function lobbyState(room) {
  const ip = lanIp();
  return {
    type: 'lobby', code: room.code, game: room.game, hostId: room.hostId,
    joinUrl: `http://${ip}:${PORT}/?room=${room.code}`,
    options: room.options,
    players: [...room.players.values()].map(p => ({ id: p.id, name: p.name, isBot: p.isBot, connected: !!p.ws, role: p.role, team: p.team })),
    guessCategories: (room.game === 'guess' || room.game === 'hotseat') ? guessCategories() : undefined,
    hiddenCategories: room.game === 'hidden' ? hiddenCategories() : undefined,
    imposterCategories: room.game === 'imposter' ? imposterCategories() : undefined,
    arenaCategories: room.game === 'arena' ? arenaCategories() : undefined,
    forbiddenCount: room.game === 'forbidden' ? FORBIDDEN_CHALLENGES.length : undefined,
    pretendCategories: room.game === 'pretend' ? pretendCategories() : undefined,
    displayCreated: !!room.displayCreated,
    inGame: !!room.engine,
  };
}
function broadcastLobby(room) {
  const st = lobbyState(room);
  for (const p of room.players.values()) send(p.ws, st);
  for (const ws of room.watchers) send(ws, st);
}

// Events a host display screen must NEVER see: they would leak secret roles
// (who is mafia / who the doctor is / what the detective learned).
const HOST_PRIVATE_EVENTS = new Set(['detectiveCheck', 'mafiaVote', 'doctorSave']);
function hostSafeEvents(events) {
  return events
    .filter(e => !HOST_PRIVATE_EVENTS.has(e.type))
    .filter(e => !e.privateTo) // per-player secret events never reach the host screen
    .map(e => (e.type === 'awaitingChoice' ? { ...e, card: undefined } : e)); // drawn card stays private until played
}

function broadcastState(room, events = []) {
  if (!room.engine) return;
  for (const p of room.players.values()) {
    if (!p.ws) continue;
    // detective investigation results are private — filter those events per player;
    // events carrying `privateTo` go only to that player
    const safeEvents = events.filter(e => (e.type !== 'detectiveCheck' || e.playerId === p.id) && (!e.privateTo || e.privateTo === p.id));
    send(p.ws, { type: 'events', events: safeEvents });
    send(p.ws, { type: 'state', state: room.engine.stateFor(p.id) });
  }
  // host display screens: PUBLIC state + public events only
  if (room.watchers.size) {
    const safe = hostSafeEvents(events);
    const pub = room.engine.publicState();
    for (const ws of room.watchers) {
      send(ws, { type: 'events', events: safe });
      send(ws, { type: 'state', state: pub });
    }
  }
  armTimers(room);
  armGuessTimer(room);
  armHotseatTimer(room);
  armDropcardTimer(room);
  armHiddenTimer(room);
  armPartyTimer(room);
  driveBots(room);
}

/** Events without a full state resend — drawing segments stream live this
 *  way (full state, with every stroke, still goes out on turn changes,
 *  joins and reconnects). Host screens get the same public segments. */
function broadcastEventsOnly(room, events = []) {
  for (const p of room.players.values()) {
    if (!p.ws) continue;
    const safeEvents = events.filter(e => !e.privateTo || e.privateTo === p.id);
    send(p.ws, { type: 'events', events: safeEvents });
  }
  if (room.watchers.size) {
    const safe = hostSafeEvents(events);
    for (const ws of room.watchers) send(ws, { type: 'events', events: safe });
  }
}

// ---------- leaving / kicking / disconnects ----------
function transferHost(room) {
  const humans = [...room.players.values()].filter(p => !p.isBot);
  const next = humans.find(p => p.ws) || humans[0] || null;
  room.hostId = next ? next.id : null;
  return next;
}
function cleanupRoom(room) {
  const humans = [...room.players.values()].filter(p => !p.isBot);
  if (humans.length) return false;
  if (room.displayCreated && room.displayWs) return false; // screen still open, waiting for players
  clearTimeout(room.timer); clearTimeout(room.botTimer); clearTimeout(room.guessTimer); clearTimeout(room.hotseatTimer); clearTimeout(room.dropcardTimer); clearTimeout(room.hiddenTimer); clearTimeout(room.partyTimer);
  for (const p of room.players.values()) clearTimeout(p.disconnectTimer);
  for (const ws of room.watchers) send(ws, { type: 'roomClosed', code: room.code });
  rooms.delete(room.code);
  return true;
}
/**
 * Remove a player from the room for good. reason: 'kick' | 'leave' | 'disconnect'.
 * Kicked tokens are banned from rejoining. Mid-game the engine eliminates
 * the seat and the turn/phase advances; host duty passes to the next human.
 */
function detachPlayer(room, player, reason) {
  if (!room.players.has(player.id)) return;
  clearTimeout(player.disconnectTimer);
  player.detached = true;
  room.players.delete(player.id);
  if (reason === 'kick') room.bannedTokens.add(player.token);
  let events = [];
  if (room.engine) {
    const r = room.engine.removePlayer(player.id, reason);
    if (r.ok) events = r.events;
  }
  if (player.ws && reason !== 'disconnect') {
    send(player.ws, { type: reason === 'kick' ? 'kicked' : 'left', code: room.code });
    try { player.ws.close(); } catch {}
  }
  player.ws = null;
  if (room.hostId === player.id) transferHost(room);
  if (cleanupRoom(room)) return;
  broadcastLobby(room);
  if (room.engine) broadcastState(room, events);
}
/** Grace expired after a disconnect: the seat does not come back. */
function onGraceExpired(room, player) {
  if (player.ws || player.detached || !room.players.has(player.id)) return;
  if (!room.engine || room.game !== 'uno') {
    // Lobby (any game) or Mafia mid-game: removed outright.
    detachPlayer(room, player, 'disconnect');
    return;
  }
  // UNO mid-game: a bot takes over the seat (hand + score kept), the old
  // token dies so the disconnected phone cannot reclaim the seat, and host
  // duty passes on if needed. The round never waits on a dead phone.
  player.isBot = true;
  player.token = newToken();
  const r = room.engine.convertToBot(player.id);
  const ep = room.engine.playerById(player.id);
  if (ep) player.name = ep.name;
  if (room.hostId === player.id) transferHost(room);
  if (cleanupRoom(room)) return;
  broadcastLobby(room);
  broadcastState(room, r.ok ? r.events : []);
}
/** Disconnected humans never start a game: prune them before dealing. */
function pruneDisconnected(room) {
  const gone = [...room.players.values()].filter(p => !p.isBot && !p.ws);
  for (const p of gone) detachPlayer(room, p, 'disconnect');
  return gone.length;
}

// ---------- bots (UNO) ----------
function driveBots(room) {
  if (room.game !== 'uno' || !room.engine || room.engine.phase !== 'playing') return;
  clearTimeout(room.botTimer);
  room.botTimer = setTimeout(() => {
    const g = room.engine;
    if (!g || g.phase !== 'playing') return;
    const actorId = g.awaiting ? g.awaiting.playerId : g.currentPlayer().id;
    const actor = room.players.get(actorId);
    if (actor && actor.isBot) {
      const r = g.botTakeTurn(actorId);
      if (r.ok) { broadcastState(room, r.events); return; }
    }
    // a bot may also be the one who must respond to a pending stack — that is
    // already covered because the stack target IS the current player.
  }, 750);
}

// ---------- Mafia phase timers (the app is the narrator; keep the game moving) ----------
function armTimers(room) {
  clearTimeout(room.timer);
  if (room.game !== 'mafia' || !room.engine) return;
  const g = room.engine;
  if (g.phase === 'discussion') {
    room.timer = setTimeout(() => { const r = g.startVoting(); if (r.ok) broadcastState(room, r.events); }, g.discussionSeconds * 1000);
  } else if (g.phase === 'voting') {
    room.timer = setTimeout(() => { broadcastState(room, g.forceResolveVote()); }, 75000);
  } else if (g.phase.startsWith('night')) {
    room.timer = setTimeout(() => {
      // auto-act for anyone who has not moved (random legal target) so the night never stalls
      let guard = 0;
      while (guard++ < 10) {
        const pending = g.pendingActors();
        if (!pending.length) break;
        const actor = pending[0];
        const targets = g.alivePlayers().filter(t => t.id !== actor.id &&
          !(actor.role === 'doctor' && g.lastDoctorSave === t.id));
        if (!targets.length) break;
        const t = targets[Math.floor(Math.random() * targets.length)];
        const r = g.nightAction(actor.id, t.id);
        if (!r.ok) break;
        broadcastState(room, r.events);
      }
    }, 90000);
  }
}

// ---------- guessing-game pressure timer (referee-started, 5s) ----------
function armGuessTimer(room) {
  clearTimeout(room.guessTimer);
  if (room.game !== 'guess' || !room.engine || !room.engine.timerEndsAt) return;
  const wait = Math.max(0, room.engine.timerEndsAt - Date.now());
  room.guessTimer = setTimeout(() => {
    const g = room.engine;
    if (!g || !g.timerEndsAt) return;
    const r = g.expireTimer();
    if (r.ok) broadcastState(room, r.events);
  }, wait + 30);
}

// ---------- hot-seat timer (host-chosen seconds; expiry = survived) ----------
function armHotseatTimer(room) {
  clearTimeout(room.hotseatTimer);
  if (room.game !== 'hotseat' || !room.engine || !room.engine.timerEndsAt) return;
  const wait = Math.max(0, room.engine.timerEndsAt - Date.now());
  room.hotseatTimer = setTimeout(() => {
    const g = room.engine;
    if (!g || !g.timerEndsAt) return;
    const r = g.expireTimer();
    if (r.ok) broadcastState(room, r.events);
  }, wait + 30);
}

// ---------- drop-a-card timers (optional story/vote; expiry advances) ----------
function armDropcardTimer(room) {
  clearTimeout(room.dropcardTimer);
  if (room.game !== 'dropcard' || !room.engine || !room.engine.timerEndsAt) return;
  const wait = Math.max(0, room.engine.timerEndsAt - Date.now());
  room.dropcardTimer = setTimeout(() => {
    const g = room.engine;
    if (!g || !g.timerEndsAt) return;
    const r = g.expireTimer();
    if (r.ok) broadcastState(room, r.events);
  }, wait + 30);
}

// ---------- «لا تنكشف» timers (optional discuss/vote; expiry advances) ----------
function armHiddenTimer(room) {
  clearTimeout(room.hiddenTimer);
  if (room.game !== 'hidden' || !room.engine || !room.engine.timerEndsAt) return;
  const wait = Math.max(0, room.engine.timerEndsAt - Date.now());
  room.hiddenTimer = setTimeout(() => {
    const g = room.engine;
    if (!g || !g.timerEndsAt) return;
    const r = g.expireTimer();
    if (r.ok) broadcastState(room, r.events);
  }, wait + 30);
}

// ---------- party games timers (insight/wink/bus/imposter; expiry advances) ----------
function armPartyTimer(room) {
  clearTimeout(room.partyTimer);
  if (!['insight', 'wink', 'bus', 'imposter', 'arena', 'forbidden', 'pretend'].includes(room.game) || !room.engine || !room.engine.timerEndsAt) return;
  const wait = Math.max(0, room.engine.timerEndsAt - Date.now());
  room.partyTimer = setTimeout(() => {
    const g = room.engine;
    if (!g || !g.timerEndsAt) return;
    const r = g.expireTimer();
    if (r.ok) broadcastState(room, r.events);
  }, wait + 30);
}

// ---------- game lifecycle ----------
function startGame(room) {
  pruneDisconnected(room); // whoever is disconnected does not start the game
  const humansAndBots = [...room.players.values()];
  if (room.game === 'uno') {
    const o = normalizeUnoOptions(defaultUnoOptions(), room.options);
    room.options = o;
    room.engine = new UnoGame(
      humansAndBots.map(p => ({ id: p.id, name: p.name, isBot: p.isBot })),
      { mode: o.mode, totalRounds: o.totalRounds, doubleDeck: o.doubleDeck, deckCopies: o.deckCopies, mercyLimit: o.mercyLimit });
  } else if (room.game === 'domino') {
    const o = normalizeDominoOptions(defaultDominoOptions(), room.options);
    room.options = o;
    room.engine = new DominoGame(
      humansAndBots.map(p => ({ id: p.id, name: p.name })),
      { mode: o.mode, totalRounds: o.totalRounds, targetPoints: o.targetPoints });
  } else if (room.game === 'guess') {
    const o = normalizeGuessOptions(defaultGuessOptions(), room.options);
    room.options = o;
    room.engine = new GuessGame(
      humansAndBots.map(p => ({ id: p.id, name: p.name, role: p.role, team: p.team })),
      { mode: o.mode, totalRounds: o.totalRounds, maxGuesses: o.maxGuesses, category: o.category,
        categoryLabel: GUESS_LABELS[o.category], items: guessCatalog[o.category] });
  } else if (room.game === 'hotseat') {
    const o = normalizeHotseatOptions(defaultHotseatOptions(), room.options);
    room.options = o;
    room.engine = new HotSeatGame(
      humansAndBots.map(p => ({ id: p.id, name: p.name, role: p.role })),
      { totalRounds: o.totalRounds, seatSeconds: o.seatSeconds, category: o.category,
        categoryLabel: GUESS_LABELS[o.category], items: guessCatalog[o.category] });
  } else if (room.game === 'dropcard') {
    const o = normalizeDropcardOptions(defaultDropcardOptions(), room.options);
    room.options = o;
    room.engine = new DropCardGame(
      humansAndBots.map(p => ({ id: p.id, name: p.name, role: p.role })),
      { startCards: o.startCards, storySeconds: o.storySeconds, voteSeconds: o.voteSeconds });
  } else if (room.game === 'hidden') {
    const o = normalizeHiddenOptions(defaultHiddenOptions(), room.options);
    room.options = o;
    room.engine = new HiddenGame(
      humansAndBots.map(p => ({ id: p.id, name: p.name, role: p.role })),
      { totalRounds: o.totalRounds, category: o.category, discussSeconds: o.discussSeconds, voteSeconds: o.voteSeconds });
  } else if (room.game === 'insight') {
    const o = normalizeInsightOptions(defaultInsightOptions(), room.options);
    room.options = o;
    room.engine = new InsightGame(
      humansAndBots.map(p => ({ id: p.id, name: p.name, role: p.role })),
      { flow: o.flow, category: o.category, totalRounds: o.totalRounds, answerSeconds: o.answerSeconds, pickSeconds: o.pickSeconds });
  } else if (room.game === 'wink') {
    const o = normalizeWinkOptions(defaultWinkOptions(), room.options);
    room.options = o;
    room.engine = new WinkGame(
      humansAndBots.map(p => ({ id: p.id, name: p.name, role: p.role })),
      { totalRounds: o.totalRounds, killerCount: o.killerCount, detective: o.detective, roundSeconds: o.roundSeconds });
  } else if (room.game === 'imposter') {
    const o = normalizeImposterOptions(defaultImposterOptions(), room.options);
    room.options = o;
    room.engine = new ImposterGame(
      humansAndBots.map(p => ({ id: p.id, name: p.name, role: p.role })),
      { totalRounds: o.totalRounds, category: o.category, drawSeconds: o.drawSeconds, voteSeconds: o.voteSeconds });
  } else if (room.game === 'arena') {
    const o = normalizeArenaOptions(defaultArenaOptions(), room.options);
    room.options = o;
    room.engine = new ArenaGame(
      humansAndBots.map(p => ({ id: p.id, name: p.name, role: p.role })),
      { categories: o.categories, totalRounds: o.totalRounds, answerSeconds: o.answerSeconds });
  } else if (room.game === 'forbidden') {
    const o = normalizeForbiddenOptions(defaultForbiddenOptions(), room.options);
    room.options = o;
    room.engine = new ForbiddenGame(
      humansAndBots.map(p => ({ id: p.id, name: p.name, role: p.role })),
      { totalRounds: o.totalRounds, answerSeconds: o.answerSeconds });
  } else if (room.game === 'pretend') {
    const o = normalizePretendOptions(defaultPretendOptions(), room.options);
    room.options = o;
    room.engine = new PretendGame(
      humansAndBots.map(p => ({ id: p.id, name: p.name, role: p.role })),
      { totalRounds: o.totalRounds, category: o.category, countdownSeconds: o.countdownSeconds,
        performSeconds: o.performSeconds, discussSeconds: o.discussSeconds, voteSeconds: o.voteSeconds });
  } else if (room.game === 'bus') {
    const o = normalizeBusOptions(defaultBusOptions(), room.options);
    room.options = o;
    room.engine = new BusGame(
      humansAndBots.map(p => ({ id: p.id, name: p.name, role: p.role })),
      { totalRounds: o.totalRounds, writingSeconds: o.writingSeconds, letter: o.letter === 'random' ? null : o.letter, fields: o.fields, customField: o.customField });
  } else {
    room.engine = new MafiaGame(humansAndBots.map(p => ({ id: p.id, name: p.name })), { discussionSeconds: room.options.discussionSeconds });
  }
  broadcastLobby(room);
  broadcastState(room, [{ type: 'gameStart', game: room.game }]);
}

function backToLobby(room) {
  // Players removed mid-game (kicked / left / disconnected) do not return
  // to the lobby list either.
  if (room.engine && (room.game === 'uno' || room.game === 'domino' || room.game === 'guess' || room.game === 'hotseat' || room.game === 'dropcard' || room.game === 'hidden' || room.game === 'insight' || room.game === 'wink' || room.game === 'imposter' || room.game === 'arena' || room.game === 'forbidden' || room.game === 'pretend' || room.game === 'bus')) {
    const list = (room.game === 'guess' || room.game === 'hotseat' || room.game === 'dropcard' || room.game === 'hidden' || room.game === 'insight' || room.game === 'wink' || room.game === 'imposter' || room.game === 'arena' || room.game === 'forbidden' || room.game === 'pretend' || room.game === 'bus') ? room.engine.people : room.engine.players;
    for (const ep of list) if (ep.removed) room.players.delete(ep.id);
  }
  room.engine = null;
  clearTimeout(room.timer); clearTimeout(room.botTimer); clearTimeout(room.guessTimer); clearTimeout(room.hotseatTimer); clearTimeout(room.dropcardTimer); clearTimeout(room.hiddenTimer); clearTimeout(room.partyTimer);
  if (!room.players.has(room.hostId)) transferHost(room);
  if (cleanupRoom(room)) return;
  broadcastLobby(room);
}

function applyOptions(room, options) {
  if (room.game === 'uno') room.options = normalizeUnoOptions(room.options, options || {});
  else if (room.game === 'domino') room.options = normalizeDominoOptions(room.options, options || {});
  else if (room.game === 'guess') room.options = normalizeGuessOptions(room.options, options || {});
  else if (room.game === 'hotseat') room.options = normalizeHotseatOptions(room.options, options || {});
  else if (room.game === 'dropcard') room.options = normalizeDropcardOptions(room.options, options || {});
  else if (room.game === 'hidden') room.options = normalizeHiddenOptions(room.options, options || {});
  else if (room.game === 'bus') room.options = normalizeBusOptions(room.options, options || {});
  else if (room.game === 'wink') room.options = normalizeWinkOptions(room.options, options || {});
  else if (room.game === 'imposter') room.options = normalizeImposterOptions(room.options, options || {});
  else if (room.game === 'arena') room.options = normalizeArenaOptions(room.options, options || {});
  else if (room.game === 'forbidden') room.options = normalizeForbiddenOptions(room.options, options || {});
  else if (room.game === 'pretend') room.options = normalizePretendOptions(room.options, options || {});
  else if (room.game === 'insight') room.options = normalizeInsightOptions(room.options, options || {});
  else if (options && options.discussionSeconds) {
    room.options.discussionSeconds = Math.max(15, Math.min(600, Math.floor(+options.discussionSeconds) || 60));
  }
  broadcastLobby(room);
}
/** Validate + start; used by the host player AND by a display-created room. */
function tryStart(room, ws) {
  pruneDisconnected(room);
  if (!rooms.has(room.code)) return;
  const n = room.players.size;
  if (room.game === 'uno' && (n < UNO_MIN || n > UNO_MAX)) return send(ws, { type: 'error', message: `UNO needs ${UNO_MIN}-${UNO_MAX} players` });
  if (room.game === 'mafia' && (n < MAFIA_MIN || n > MAFIA_MAX)) return send(ws, { type: 'error', message: `المافيا تحتاج ${MAFIA_MIN}-${MAFIA_MAX} لاعباً` });
  if (room.game === 'domino' && (n < DOMINO_MIN || n > DOMINO_MAX)) return send(ws, { type: 'error', message: `الدومينو يحتاج ${DOMINO_MIN}-${DOMINO_MAX} لاعبين` });
  if (room.game === 'guess') {
    const o = normalizeGuessOptions(defaultGuessOptions(), room.options);
    if (!guessCatalog[o.category]) return send(ws, { type: 'error', message: 'تصنيف التخمين مش متاح' });
    const ps = [...room.players.values()];
    const refs = ps.filter(p => p.role === 'referee').length;
    const pls = ps.filter(p => p.role === 'player');
    if (refs !== 1) return send(ws, { type: 'error', message: 'لازم حكم واحد بالظبط ⚖️' });
    if (o.mode === 'solo' && pls.length !== 2) return send(ws, { type: 'error', message: 'المود الفردي محتاج لاعبين اتنين بالظبط' });
    if (o.mode === 'team' && (!pls.some(p => p.team === 'A') || !pls.some(p => p.team === 'B')))
      return send(ws, { type: 'error', message: 'كل فريق محتاج لاعب واحد على الأقل' });
  }
  if (room.game === 'hotseat') {
    const o = normalizeHotseatOptions(defaultHotseatOptions(), room.options);
    if (!guessCatalog[o.category]) return send(ws, { type: 'error', message: 'تصنيف الكلمات مش متاح' });
    const ps = [...room.players.values()];
    if (ps.filter(p => p.role === 'referee').length > 1) return send(ws, { type: 'error', message: 'حكم واحد بالكتير ⚖️' });
    if (ps.filter(p => p.role === 'player').length < HOTSEAT_MIN)
      return send(ws, { type: 'error', message: `اللعبة محتاجة ${HOTSEAT_MIN} لاعبين على الأقل (واحد في الكرسي والباقيين يسألوا)` });
  }
  if (room.game === 'dropcard') {
    const ps = [...room.players.values()];
    if (ps.filter(p => p.role === 'player').length < DROPCARD_MIN)
      return send(ws, { type: 'error', message: `اللعبة محتاجة ${DROPCARD_MIN} لاعبين على الأقل` });
  }
  if (room.game === 'hidden') {
    const pls = [...room.players.values()].filter(p => p.role === 'player').length;
    if (pls < HIDDEN_MIN || pls > HIDDEN_MAX_PLAYERS)
      return send(ws, { type: 'error', message: `اللعبة محتاجة من ${HIDDEN_MIN} لـ${HIDDEN_MAX_PLAYERS} لاعبين (المشاهدين زيادة عادي)` });
  }
  if (room.game === 'insight') {
    const pls = [...room.players.values()].filter(p => p.role === 'player').length;
    if (pls < INSIGHT_MIN || pls > INSIGHT_MAX_PLAYERS)
      return send(ws, { type: 'error', message: `اللعبة محتاجة من ${INSIGHT_MIN} لـ${INSIGHT_MAX_PLAYERS} لاعبين (المشاهدين زيادة عادي)` });
  }
  if (room.game === 'wink') {
    const ps = [...room.players.values()];
    const pls = ps.filter(p => p.role === 'player').length;
    if (ps.filter(p => p.role === 'referee').length > 1) return send(ws, { type: 'error', message: 'حكم واحد بالكتير ⚖️' });
    if (pls < WINK_MIN || pls > WINK_MAX_PLAYERS)
      return send(ws, { type: 'error', message: `اللعبة محتاجة من ${WINK_MIN} لـ${WINK_MAX_PLAYERS} لاعبين (الحكم والمشاهدين زيادة عادي)` });
  }
  if (room.game === 'imposter') {
    const pls = [...room.players.values()].filter(p => p.role === 'player').length;
    if (pls < IMPOSTER_MIN || pls > IMPOSTER_MAX_PLAYERS)
      return send(ws, { type: 'error', message: `اللعبة محتاجة من ${IMPOSTER_MIN} لـ${IMPOSTER_MAX_PLAYERS} لاعبين (المشاهدين زيادة عادي)` });
  }
  if (room.game === 'arena') {
    const pls = [...room.players.values()].filter(p => p.role === 'player').length;
    if (pls < ARENA_MIN || pls > ARENA_MAX_PLAYERS)
      return send(ws, { type: 'error', message: `اللعبة محتاجة من ${ARENA_MIN} لـ${ARENA_MAX_PLAYERS} لاعبين (المشاهدين زيادة عادي)` });
  }
  if (room.game === 'forbidden') {
    const pls = [...room.players.values()].filter(p => p.role === 'player').length;
    if (pls < FORBIDDEN_MIN || pls > FORBIDDEN_MAX_PLAYERS)
      return send(ws, { type: 'error', message: `اللعبة محتاجة من ${FORBIDDEN_MIN} لـ${FORBIDDEN_MAX_PLAYERS} لاعبين (المشاهدين زيادة عادي)` });
  }
  if (room.game === 'pretend') {
    const pls = [...room.players.values()].filter(p => p.role === 'player').length;
    if (pls < PRETEND_MIN || pls > PRETEND_MAX_PLAYERS)
      return send(ws, { type: 'error', message: `اللعبة محتاجة من ${PRETEND_MIN} لـ${PRETEND_MAX_PLAYERS} لاعبين (المشاهدين زيادة عادي)` });
  }
  if (room.game === 'bus') {
    const ps = [...room.players.values()];
    const pls = ps.filter(p => p.role === 'player').length;
    if (ps.filter(p => p.role === 'referee').length > 1) return send(ws, { type: 'error', message: 'حكم واحد بالكتير ⚖️' });
    if (pls < BUS_MIN || pls > BUS_MAX_PLAYERS)
      return send(ws, { type: 'error', message: `اللعبة محتاجة من ${BUS_MIN} لـ${BUS_MAX_PLAYERS} لاعبين (الحكم والمشاهدين زيادة عادي)` });
  }
  startGame(room);
}
function handleGameAction(room, player, msg) {
  const g = room.engine;
  if (!g) return send(player.ws, { type: 'error', message: 'اللعبة لم تبدأ بعد' });
  let r = { ok: false, error: 'unknown action' };
  if (room.game === 'uno') {
    switch (msg.action) {
      case 'play': r = g.playCard(player.id, msg.cardId, { chosenColor: msg.chosenColor, targetId: msg.targetId, calledUno: !!msg.calledUno }); break;
      case 'draw': r = g.drawForTurn(player.id, { calledUno: !!msg.calledUno }); break;
      case 'drawStack': r = g.drawStack(player.id); break;
      case 'choose': r = g.chooseOption(player.id, { chosenColor: msg.chosenColor, targetId: msg.targetId, calledUno: !!msg.calledUno }); break;
      case 'callUno': r = g.callUno(player.id); break;
      case 'catch': r = g.catchUno(player.id); break;
      case 'nextRound':
        if (player.id !== room.hostId || g.phase !== 'roundOver') r = { ok: false, error: 'فقط المضيف يبدأ الجولة التالية' };
        else if (g.players.filter(p => !p.removed).length < UNO_MIN) {
          backToLobby(room);
          return send(player.ws, { type: 'error', message: 'مش باقي لاعبين كفاية لجولة جديدة — رجعنا للوبي' });
        } else { g.startRound(); r = { ok: true, events: g.lastEvents }; }
        break;
    }
  } else if (room.game === 'domino') {
    switch (msg.action) {
      case 'playTile': r = g.playTile(player.id, msg.tileId, msg.end); break;
      case 'drawTile': r = g.drawTile(player.id); break;
      case 'pass': r = g.pass(player.id); break;
      case 'nextRound':
        if (player.id !== room.hostId || g.phase !== 'roundOver') r = { ok: false, error: 'فقط المضيف يبدأ الجولة التالية' };
        else if (g.activePlayers().length < DOMINO_MIN) {
          backToLobby(room);
          return send(player.ws, { type: 'error', message: 'مش باقي لاعبين كفاية لجولة جديدة — رجعنا للوبي' });
        } else { g.startRound(); r = { ok: true, events: g.lastEvents }; }
        break;
    }
  } else if (room.game === 'guess') {
    switch (msg.action) {
      case 'ask': r = g.askQuestion(player.id, msg.text); break;
      case 'guess': r = g.submitGuess(player.id, msg.text); break;
      case 'answer': r = g.answerQuestion(player.id, !!msg.yes); break;
      case 'useCard': r = g.useCard(player.id, msg.card); break;
      case 'giveHint': r = g.giveHint(player.id, msg.text); break;
      case 'refConfirm': r = g.refereeConfirmQuestion(player.id); break;
      case 'refReject': r = g.refereeRejectQuestion(player.id); break;
      case 'refJudge': r = g.refereeJudgeGuess(player.id, !!msg.correct); break;
      case 'refTimer': r = g.refereeStartTimer(player.id); break;
      case 'refPauseTimer': r = g.refereePauseTimer(player.id); break;
      case 'refResumeTimer': r = g.refereeResumeTimer(player.id); break;
      case 'refEndRound': r = g.refereeEndRound(player.id, msg.winner || null); break;
      case 'nextRound': r = g.nextRound(player.id, player.id === room.hostId); break;
    }
  } else if (room.game === 'hotseat') {
    switch (msg.action) {
      case 'ask': r = g.askQuestion(player.id, msg.text); break;
      case 'answer': r = g.answerQuestion(player.id, msg.answer); break;
      case 'guess': r = g.submitGuess(player.id, msg.text); break;
      case 'refJudge': r = g.refereeJudgeGuess(player.id, !!msg.correct); break;
      case 'pauseTimer': r = g.pauseTimer(player.id, player.id === room.hostId); break;
      case 'resumeTimer': r = g.resumeTimer(player.id, player.id === room.hostId); break;
      case 'endSeat': r = g.endSeatManually(player.id, player.id === room.hostId, msg.outcome); break;
      case 'nextSeat': r = g.nextSeat(player.id, player.id === room.hostId); break;
    }
  } else if (room.game === 'hidden') {
    switch (msg.action) {
      case 'answer': r = g.answer(player.id, msg.text); break;
      case 'vote': r = g.vote(player.id, msg.targetId); break;
      case 'pauseTimer': r = g.pauseTimer(player.id === room.hostId); break;
      case 'resumeTimer': r = g.resumeTimer(player.id === room.hostId); break;
      case 'hostAdvance': r = g.hostAdvance(player.id === room.hostId); break;
      case 'nextRound': r = g.nextRound(player.id, player.id === room.hostId); break;
    }
  } else if (['insight', 'wink', 'bus', 'imposter', 'arena', 'forbidden', 'pretend'].includes(room.game)) {
    const call = (fn, ...args) => (typeof g[fn] === 'function' ? g[fn](...args) : { ok: false, error: 'unknown action' });
    switch (msg.action) {
      case 'answer': r = call('answer', player.id, msg.text); break;
      case 'ready': r = call('ready', player.id); break;
      case 'pick': r = call('pick', player.id, msg.key); break;
      case 'vote': r = call('vote', player.id, msg.key ?? msg.targetId); break;
      case 'accuse': r = call('accuse', player.id, msg.targetId); break;
      case 'die': r = call('die', player.id); break;
      case 'hostDie': r = call('hostDie', player.id === room.hostId, msg.targetId, player.id); break;
      case 'stroke': r = call('stroke', player.id, msg.points, !!msg.start); break;
      case 'endTurn': r = call('endTurn', player.id); break;
      case 'guessWord': r = call('guessWord', player.id, msg.text); break;
      case 'hostAcceptGuess': r = call('hostAcceptGuess', player.id === room.hostId); break;
      case 'hostAccept': r = call('hostAccept', player.id === room.hostId, msg.targetId); break;
      case 'submit': r = call('submit', player.id, msg.answers); break;
      case 'stop': r = call('stop', player.id, msg.answers); break;
      case 'object': r = call('object', player.id, msg.targetId, msg.field); break;
      case 'judge': r = call('judge', player.id, player.id === room.hostId, msg.targetId, msg.field, !!msg.valid); break;
      case 'pauseTimer': r = call('pauseTimer', player.id === room.hostId); break;
      case 'resumeTimer': r = call('resumeTimer', player.id === room.hostId); break;
      case 'hostAdvance': r = call('hostAdvance', player.id === room.hostId); break;
      case 'nextRound': r = call('nextRound', player.id, player.id === room.hostId); break;
    }
  } else if (room.game === 'dropcard') {
    switch (msg.action) {
      case 'setPrompt': r = g.setPrompt(player.id, msg.text); break;
      case 'declare': r = g.declare(player.id, !!msg.me); break;
      case 'finishStory': r = g.finishStory(player.id, msg.text); break;
      case 'vote': r = g.vote(player.id, !!msg.convincing); break;
      case 'pauseTimer': r = g.pauseTimer(player.id === room.hostId); break;
      case 'resumeTimer': r = g.resumeTimer(player.id === room.hostId); break;
      case 'hostAdvance': r = g.hostAdvance(player.id === room.hostId); break;
    }
  } else {
    switch (msg.action) {
      case 'begin': if (player.id === room.hostId) r = g.begin(); break;
      case 'nightAction': r = g.nightAction(player.id, msg.targetId); break;
      case 'startVoting': if (player.id === room.hostId) r = g.startVoting(); break;
      case 'vote': r = g.vote(player.id, msg.targetId ?? null); break;
    }
  }
  if (!r.ok) return send(player.ws, { type: 'error', message: r.error || 'حركة غير قانونية' });
  // Drawing segments stream as events only; a full state (with the whole
  // canvas) goes out when the turn changes or any other action happens.
  if (room.game === 'imposter' && msg.action === 'stroke' && !r.turnChanged) {
    broadcastEventsOnly(room, r.events || []);
    return;
  }
  broadcastState(room, r.events || []);
}

// ---------- WebSocket ----------
const server = http.createServer(handleHttp);
const wss = new WebSocketServer({ server });

wss.on('connection', ws => {
  let room = null, player = null, watchRoom = null;
  ws.on('message', raw => {
    let msg; try { msg = JSON.parse(raw); } catch { return; }
    try {
      switch (msg.type) {
        case 'create': {
          const game = ['mafia', 'domino', 'guess', 'hotseat', 'dropcard', 'hidden', 'insight', 'wink', 'imposter', 'arena', 'forbidden', 'pretend', 'bus'].includes(msg.game) ? msg.game : 'uno';
          const made = makeRoom(game, msg.name, msg.role, msg.team);
          room = made.room; player = made.host; player.ws = ws;
          send(ws, { type: 'created', code: room.code, playerId: player.id, token: player.token });
          broadcastLobby(room);
          break;
        }
        case 'join': {
          const r = rooms.get(String(msg.code || '').toUpperCase());
          if (!r) return send(ws, { type: 'error', message: 'Room not found / الغرفة غير موجودة' });
          if (r.engine) return send(ws, { type: 'error', message: 'Game already started / اللعبة بدأت' });
          const max = r.game === 'uno' ? UNO_MAX : r.game === 'domino' ? DOMINO_MAX : r.game === 'guess' ? GUESS_MAX : r.game === 'hotseat' ? HOTSEAT_MAX : r.game === 'dropcard' ? DROPCARD_MAX : r.game === 'hidden' ? HIDDEN_MAX : r.game === 'insight' ? INSIGHT_MAX : r.game === 'wink' ? WINK_MAX : r.game === 'imposter' ? IMPOSTER_MAX : r.game === 'arena' ? ARENA_MAX : r.game === 'forbidden' ? FORBIDDEN_MAX : r.game === 'pretend' ? PRETEND_MAX : r.game === 'bus' ? BUS_MAX : MAFIA_MAX;
          if (r.players.size >= max) return send(ws, { type: 'error', message: 'Room is full / الغرفة ممتلئة' });
          room = r; player = addPlayer(room, msg.name, false, msg.role, msg.team); player.ws = ws;
          send(ws, { type: 'joined', code: room.code, playerId: player.id, token: player.token });
          broadcastLobby(room);
          break;
        }
        case 'rejoin': {
          const r = rooms.get(String(msg.code || '').toUpperCase());
          if (!r) return send(ws, { type: 'error', message: 'Room not found' });
          if (r.bannedTokens.has(msg.token)) return send(ws, { type: 'kicked', code: r.code });
          const p = [...r.players.values()].find(x => x.token === msg.token && !x.isBot);
          if (!p) return send(ws, { type: 'error', message: 'Session expired' });
          room = r; player = p; player.ws = ws;
          clearTimeout(player.disconnectTimer); player.disconnectTimer = null;
          send(ws, { type: 'joined', code: room.code, playerId: player.id, token: player.token });
          broadcastLobby(room);
          if (room.engine) { send(ws, { type: 'state', state: room.engine.stateFor(player.id) }); }
          break;
        }
        case 'addBot': {
          if (!room || player.id !== room.hostId || room.game !== 'uno' || room.engine) return;
          if (room.players.size >= UNO_MAX) return send(ws, { type: 'error', message: `Max ${UNO_MAX} players` });
          const bot = addPlayer(room, '🤖 Bot ' + [...room.players.values()].filter(p => p.isBot).length, true);
          bot.name = '🤖 Bot ' + [...room.players.values()].filter(p => p.isBot).length;
          broadcastLobby(room);
          break;
        }
        case 'removeBot': {
          if (!room || player.id !== room.hostId || room.engine) return;
          const b = room.players.get(msg.playerId);
          if (b && b.isBot) { room.players.delete(b.id); broadcastLobby(room); }
          break;
        }
        case 'setOptions': {
          if (!room || player.id !== room.hostId || room.engine) return;
          applyOptions(room, msg.options || {});
          break;
        }
        case 'setRole': {
          // Guessing game: pick لاعب / حكم / مشاهد (+ team) in the lobby.
          if (!room || !player || (room.game !== 'guess' && room.game !== 'hotseat' && room.game !== 'dropcard' && room.game !== 'hidden' && room.game !== 'insight' && room.game !== 'wink' && room.game !== 'imposter' && room.game !== 'arena' && room.game !== 'forbidden' && room.game !== 'pretend' && room.game !== 'bus') || room.engine) return;
          if (['player', 'referee', 'spectator'].includes(msg.role)) player.role = msg.role;
          if (msg.team === 'A' || msg.team === 'B') player.team = msg.team;
          broadcastLobby(room);
          break;
        }
        case 'kick': {
          // Host can remove anyone who joined — LOBBY ONLY, before the game
          // starts. Mid-game kicks are refused (ممنوع الطرد أثناء اللعب).
          if (!room || player.id !== room.hostId) return;
          if (room.engine) return send(ws, { type: 'error', message: 'الطرد في اللوبي بس — ممنوع أثناء اللعب' });
          const target = room.players.get(msg.playerId);
          if (!target || target.id === room.hostId) return;
          detachPlayer(room, target, 'kick');
          break;
        }
        case 'leave': {
          if (!room || !player) return;
          const r = room, p = player;
          room = null; player = null;
          detachPlayer(r, p, 'leave');
          break;
        }
        case 'renameBot': {
          if (!room || player.id !== room.hostId) return;
          const b = room.players.get(msg.playerId);
          const name = String(msg.name || '').trim().slice(0, 20);
          if (!b || !b.isBot || !name) return;
          b.name = name;
          if (room.engine && room.game === 'uno') {
            const ep = room.engine.playerById(b.id);
            if (ep) ep.name = name;
            broadcastState(room, []);
          }
          broadcastLobby(room);
          break;
        }
        case 'reorder': {
          // Host sets the seat order in the lobby; seat order = play order.
          if (!room || player.id !== room.hostId || room.engine) return;
          const order = Array.isArray(msg.order) ? msg.order : [];
          if (order.length !== room.players.size) return;
          if (!order.every(id => room.players.has(id)) || new Set(order).size !== order.length) return;
          room.players = new Map(order.map(id => [id, room.players.get(id)]));
          broadcastLobby(room);
          break;
        }
        case 'start': {
          if (!room || player.id !== room.hostId) return;
          tryStart(room, ws);
          break;
        }
        case 'watch': {
          // Host display screen (شاشة الهوست): attaches to a room as a pure
          // spectator. Never becomes a player, only ever receives public state.
          const r = rooms.get(String(msg.code || '').toUpperCase());
          if (!r) return send(ws, { type: 'error', message: 'Room not found / الغرفة غير موجودة' });
          if (watchRoom) watchRoom.watchers.delete(ws);
          watchRoom = r;
          r.watchers.add(ws);
          send(ws, { type: 'watching', code: r.code, game: r.game });
          send(ws, lobbyState(r));
          if (r.engine) send(ws, { type: 'state', state: r.engine.publicState() });
          break;
        }
        case 'displayCreate': {
          // 🎬 Create the room FROM the display screen: it opens straight
          // on this screen (QR + code for phones), display-only, not a player.
          const game = ['mafia', 'domino', 'guess', 'hotseat', 'dropcard', 'hidden', 'insight', 'wink', 'imposter', 'arena', 'forbidden', 'pretend', 'bus'].includes(msg.game) ? msg.game : 'uno';
          if (watchRoom) { watchRoom.watchers.delete(ws); if (watchRoom.displayWs === ws) { watchRoom.displayWs = null; cleanupRoom(watchRoom); } }
          const r = makeDisplayRoom(game);
          watchRoom = r;
          r.watchers.add(ws);
          r.displayWs = ws;
          send(ws, { type: 'displayCreated', code: r.code, game: r.game });
          send(ws, { type: 'watching', code: r.code, game: r.game });
          send(ws, lobbyState(r));
          break;
        }
        case 'displaySetOptions': {
          if (!watchRoom || watchRoom.displayWs !== ws || watchRoom.engine) return;
          applyOptions(watchRoom, msg.options || {});
          break;
        }
        case 'displayStart': {
          if (!watchRoom || watchRoom.displayWs !== ws) return;
          if (watchRoom.engine) { // Mafia: display presses "begin" after roles
            if (watchRoom.game === 'mafia') { const r = watchRoom.engine.begin(); if (r.ok) broadcastState(watchRoom, r.events); }
            return;
          }
          tryStart(watchRoom, ws);
          break;
        }
        case 'displayKick': {
          if (!watchRoom || watchRoom.displayWs !== ws) return;
          if (watchRoom.engine) return send(ws, { type: 'error', message: 'الطرد في اللوبي بس — ممنوع أثناء اللعب' });
          const target = watchRoom.players.get(msg.playerId);
          if (target) detachPlayer(watchRoom, target, 'kick');
          break;
        }
        case 'displayNextRound': {
          if (!watchRoom || watchRoom.displayWs !== ws || !watchRoom.engine) return;
          const g = watchRoom.engine;
          if (watchRoom.game === 'hotseat') {
            const r = g.nextSeat(null, true);
            if (!r.ok) return send(ws, { type: 'error', message: r.error });
            broadcastState(watchRoom, r.events);
          } else if (watchRoom.game === 'hidden') {
            const r = g.phase === 'reveal' ? g.nextRound(null, true) : g.hostAdvance(true);
            if (!r.ok) return send(ws, { type: 'error', message: r.error });
            broadcastState(watchRoom, r.events);
          } else if (['insight', 'wink', 'bus', 'imposter', 'arena', 'forbidden', 'pretend'].includes(watchRoom.game)) {
            const r = g.hostAdvance(true);
            if (!r.ok) return send(ws, { type: 'error', message: r.error });
            broadcastState(watchRoom, r.events);
          } else if (watchRoom.game === 'dropcard') {
            const r = g.hostAdvance(true);
            if (!r.ok) return send(ws, { type: 'error', message: r.error });
            broadcastState(watchRoom, r.events);
          } else if (watchRoom.game === 'guess') {
            const r = g.nextRound(null, true);
            if (!r.ok) return send(ws, { type: 'error', message: r.error });
            broadcastState(watchRoom, r.events);
          } else if ((watchRoom.game === 'uno' || watchRoom.game === 'domino') && g.phase === 'roundOver') {
            g.startRound();
            broadcastState(watchRoom, g.lastEvents || []);
          }
          break;
        }
        case 'displayBackToLobby': {
          if (!watchRoom || watchRoom.displayWs !== ws) return;
          backToLobby(watchRoom);
          break;
        }
        case 'backToLobby': {
          if (!room || player.id !== room.hostId) return;
          backToLobby(room);
          break;
        }
        case 'gameAction': {
          if (!room || !player) return;
          handleGameAction(room, player, msg);
          break;
        }
      }
    } catch (e) {
      send(ws, { type: 'error', message: e.message });
    }
  });
  ws.on('close', () => {
    if (watchRoom) {
      watchRoom.watchers.delete(ws);
      if (watchRoom.displayWs === ws) { watchRoom.displayWs = null; cleanupRoom(watchRoom); }
    }
    if (room && player && !player.detached && player.ws === ws) {
      // Grace period: brief drops (screen lock, Wi-Fi hiccup) can rejoin
      // with the token; after that the seat is removed / bot-converted.
      player.ws = null;
      broadcastLobby(room);
      const r = room, p = player;
      clearTimeout(p.disconnectTimer);
      p.disconnectTimer = setTimeout(() => onGraceExpired(r, p), r.engine ? GRACE_GAME_MS : GRACE_LOBBY_MS);
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  const ip = lanIp();
  console.log('==================================================');
  console.log('  🎮  LAN Games Server is running!');
  console.log('  UNO Show \'Em No Mercy  +  Mafia (محمد عدنان ستايل)  +  Domino (دومينو مصري)  +  Guess (لعبة التخمين)  +  Hot Seat (الكرسي السخن)  +  Drop a Card (نزّل كارت لو عليك)  +  Don\'t Get Exposed (لا تنكشف)  +  Insight (إنسايت)  +  Wink Murder (غمزة)  +  Fake Artist (الرسام الدخيل)  +  أتوبيس كومبليت (اسم حيوان جماد)  +  All vs All (الكل ضد الكل)  +  ممنوع تجاوب متلي  +  عامل حالك (Act Like You Know)');
  console.log('--------------------------------------------------');
  console.log(`  📱  Players join at:  http://${ip}:${PORT}`);
  for (const c of lanCandidates()) if (c.ip !== ip) console.log(`      (also: http://${c.ip}:${PORT} via ${c.name})`);
  console.log(`  📺  Host screen:      http://${ip}:${PORT}/host  (شاشة الهوست — display only)`);
  console.log(`  💻  On this device:   http://localhost:${PORT}`);
  console.log('  Everyone must be on the SAME Wi-Fi / hotspot.');
  console.log('==================================================');
});
