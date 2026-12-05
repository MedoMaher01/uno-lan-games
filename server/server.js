'use strict';
/**
 * LAN Games Server — UNO Show 'Em No Mercy + Mafia.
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
const { ScrewGame } = require('../engine/screw.js');

const PORT = process.env.PORT || 3000;
const UNO_MIN = 2, UNO_MAX = 15;
const MAFIA_MIN = 5, MAFIA_MAX = 15;
const SCREW_MIN = 2, SCREW_MAX = 10;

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

function makeRoom(game, hostName) {
  const room = {
    code: newCode(), game, hostId: null,
    players: new Map(), // id -> {id,name,token,isBot,ws}
    watchers: new Set(), // host display screens (شاشة الهوست) — never players, public state only
    engine: null, options: game === 'uno' ? { mode: 'single' } : game === 'screw' ? { version: 'classic', deckConfig: null, matchTarget: 100 } : { discussionSeconds: 60 },
    timer: null, botTimer: null,
  };
  const host = addPlayer(room, hostName, false);
  room.hostId = host.id;
  rooms.set(room.code, room);
  return { room, host };
}
function addPlayer(room, name, isBot) {
  const p = { id: newId(), name: String(name || 'Player').slice(0, 20), token: newToken(), isBot: !!isBot, ws: null };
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
    players: [...room.players.values()].map(p => ({ id: p.id, name: p.name, isBot: p.isBot, connected: !!p.ws })),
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
    .filter(e => !e.privateTo) // per-player secrets (e.g. Screw peeks) never reach the host screen
    .map(e => (e.type === 'awaitingChoice' ? { ...e, card: undefined } : e)); // drawn card stays private until played
}

function broadcastState(room, events = []) {
  if (!room.engine) return;
  for (const p of room.players.values()) {
    if (!p.ws) continue;
    // detective investigation results are private — filter those events per player;
    // events carrying `privateTo` (Screw peeks) go only to that player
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
  driveBots(room);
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

// ---------- game lifecycle ----------
function startGame(room) {
  const humansAndBots = [...room.players.values()];
  if (room.game === 'uno') {
    room.engine = new UnoGame(humansAndBots.map(p => ({ id: p.id, name: p.name, isBot: p.isBot })), { mode: room.options.mode });
  } else if (room.game === 'screw') {
    room.engine = new ScrewGame(humansAndBots.map(p => ({ id: p.id, name: p.name })), { version: room.options.version, deckConfig: room.options.deckConfig || undefined, matchTarget: room.options.matchTarget });
  } else {
    room.engine = new MafiaGame(humansAndBots.map(p => ({ id: p.id, name: p.name })), { discussionSeconds: room.options.discussionSeconds });
  }
  broadcastLobby(room);
  broadcastState(room, [{ type: 'gameStart', game: room.game }]);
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
        if (player.id === room.hostId && (g.phase === 'roundOver')) { g.startRound(); r = { ok: true, events: g.lastEvents }; }
        else r = { ok: false, error: 'فقط المضيف يبدأ الجولة التالية' };
        break;
    }
  } else if (room.game === 'screw') {
    switch (msg.action) {
      case 'peek': r = g.peek(player.id, msg.cardIndex); break;
      case 'drawDeck': r = g.drawDeck(player.id); break;
      case 'swapDrawn': r = g.swapDrawn(player.id, msg.cardIndex); break;
      case 'discardDrawn': r = g.discardDrawn(player.id); break;
      case 'activate': r = g.activateDrawn(player.id); break;
      case 'command': r = g.command(player.id, msg.payload || {}); break;
      case 'takeDiscard': r = g.takeDiscard(player.id, msg.cardIndex); break;
      case 'basra': r = g.basra(player.id, msg.cardIndex); break;
      case 'callScrew': r = g.callScrew(player.id, msg.guessId ?? null); break;
      case 'boomDiscard': r = g.boomDiscard(player.id, msg.cardIndex); break;
      case 'playOscar': r = g.playOscar(player.id); break;
      case 'nextRound':
        if (player.id === room.hostId && g.phase === 'roundOver') r = g.nextRound();
        else r = { ok: false, error: 'فقط المضيف يبدأ الجولة التالية' };
        break;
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
          const game = msg.game === 'mafia' ? 'mafia' : msg.game === 'screw' ? 'screw' : 'uno';
          const made = makeRoom(game, msg.name);
          room = made.room; player = made.host; player.ws = ws;
          send(ws, { type: 'created', code: room.code, playerId: player.id, token: player.token });
          broadcastLobby(room);
          break;
        }
        case 'join': {
          const r = rooms.get(String(msg.code || '').toUpperCase());
          if (!r) return send(ws, { type: 'error', message: 'Room not found / الغرفة غير موجودة' });
          if (r.engine) return send(ws, { type: 'error', message: 'Game already started / اللعبة بدأت' });
          const max = r.game === 'uno' ? UNO_MAX : r.game === 'screw' ? SCREW_MAX : MAFIA_MAX;
          if (r.players.size >= max) return send(ws, { type: 'error', message: 'Room is full / الغرفة ممتلئة' });
          room = r; player = addPlayer(room, msg.name, false); player.ws = ws;
          send(ws, { type: 'joined', code: room.code, playerId: player.id, token: player.token });
          broadcastLobby(room);
          break;
        }
        case 'rejoin': {
          const r = rooms.get(String(msg.code || '').toUpperCase());
          if (!r) return send(ws, { type: 'error', message: 'Room not found' });
          const p = [...r.players.values()].find(x => x.token === msg.token);
          if (!p) return send(ws, { type: 'error', message: 'Session expired' });
          room = r; player = p; player.ws = ws;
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
          Object.assign(room.options, msg.options || {});
          broadcastLobby(room);
          break;
        }
        case 'start': {
          if (!room || player.id !== room.hostId) return;
          const n = room.players.size;
          if (room.game === 'uno' && (n < UNO_MIN || n > UNO_MAX)) return send(ws, { type: 'error', message: `UNO needs ${UNO_MIN}-${UNO_MAX} players` });
          if (room.game === 'mafia' && (n < MAFIA_MIN || n > MAFIA_MAX)) return send(ws, { type: 'error', message: `المافيا تحتاج ${MAFIA_MIN}-${MAFIA_MAX} لاعباً` });
          if (room.game === 'screw' && (n < SCREW_MIN || n > SCREW_MAX)) return send(ws, { type: 'error', message: `سكرو تحتاج ${SCREW_MIN}-${SCREW_MAX} لاعبين` });
          if (room.game === 'screw' && room.options.version === 'saheb' && n < 4) return send(ws, { type: 'error', message: 'صاحب صاحبه تحتاج ٤ لاعبين على الأقل (فرق)' });
          startGame(room);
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
        case 'backToLobby': {
          if (!room || player.id !== room.hostId) return;
          room.engine = null;
          clearTimeout(room.timer); clearTimeout(room.botTimer);
          broadcastLobby(room);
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
    if (watchRoom) watchRoom.watchers.delete(ws);
    if (player) player.ws = null;
    if (room) broadcastLobby(room);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  const ip = lanIp();
  console.log('==================================================');
  console.log('  🎮  LAN Games Server is running!');
  console.log('  UNO Show \'Em No Mercy  +  Mafia (محمد عدنان ستايل)');
  console.log('--------------------------------------------------');
  console.log(`  📱  Players join at:  http://${ip}:${PORT}`);
  for (const c of lanCandidates()) if (c.ip !== ip) console.log(`      (also: http://${c.ip}:${PORT} via ${c.name})`);
  console.log(`  📺  Host screen:      http://${ip}:${PORT}/host  (شاشة الهوست — display only)`);
  console.log(`  💻  On this device:   http://localhost:${PORT}`);
  console.log('  Everyone must be on the SAME Wi-Fi / hotspot.');
  console.log('==================================================');
});
