'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { mergeOrder, moveId } = require('../public/js/hand-order.js');

const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));

test('hand order: saved order wins, new cards append, played cards drop', () => {
  assert.deepEqual(mergeOrder(['c', 'a', 'gone'], ['a', 'b', 'c', 'd']), ['c', 'a', 'b', 'd']);
  assert.deepEqual(mergeOrder([], ['x', 'y']), ['x', 'y']);
  assert.deepEqual(moveId(['a', 'b', 'c'], 'b', -1), ['b', 'a', 'c']);
  assert.deepEqual(moveId(['a', 'b', 'c'], 'b', 1), ['a', 'c', 'b']);
  assert.deepEqual(moveId(['a', 'b'], 'a', -1), ['a', 'b'], 'edge move is a no-op');
});

test('UI: team only in lobby, switch-game controls, hand button placement, i18n scripts', () => {
  const html = read('public/index.html');
  const hostHtml = read('public/host.html');
  const guide = read('public/guide.html');
  const app = read('public/js/app.js');
  assert.ok(!html.includes('id="teamSelect"'), 'no team select before entering a room');
  assert.ok(html.includes('id="roleSelect"'), 'role select stays before entry');
  assert.ok(!app.includes('teamSelect'), 'create/join no longer send a pre-room team');
  assert.ok(app.includes("type: 'setTeam'"), 'team is set from the lobby');
  assert.ok(app.includes("type: 'switchGame'"), 'host phone can switch game in room');
  for (const id of ['switchGameSelect', 'switchGameBtn', 'basraModeSelect',
    'basraExtraDecksInput', 'unoExtraDecksInput', 'handEditBtn'])
    assert.ok(html.includes(`id="${id}"`), id + ' present on phone UI');
  for (const id of ['displaySwitchGameSelect', 'displaySwitchGameBtn'])
    assert.ok(hostHtml.includes(`id="${id}"`), id + ' present on host display');
  const phoneSwitch = html.slice(html.indexOf('id="switchGameSelect"'), html.indexOf('id="switchGameBtn"'));
  const displaySwitch = hostHtml.slice(hostHtml.indexOf('id="displaySwitchGameSelect"'),
    hostHtml.indexOf('id="displaySwitchGameBtn"'));
  assert.equal((phoneSwitch.match(/<option /g) || []).length, 17, 'phone switch lists all 17 games');
  assert.equal((displaySwitch.match(/<option /g) || []).length, 17, 'display switch lists all 17 games');
  const mute = html.indexOf('id="muteBtn"');
  const hand = html.indexOf('id="handEditBtn"');
  const leave = html.indexOf('id="topbarLeaveBtn"');
  assert.ok(mute < hand && hand < leave, 'hand edit button is exactly between sound and Leave');
  for (const [name, doc] of [['index', html], ['host', hostHtml], ['guide', guide]])
    assert.ok(doc.includes('/js/i18n.js'), name + ' loads the per-device i18n module');
  assert.ok(html.includes('/js/hand-order.js'), 'phone loads hand-order module');
  assert.ok(html.includes('👥 2–12'), 'Basra card advertises 2-12 players');
  assert.ok(guide.includes('id="guideEn"') && guide.includes('id="guideAr"'),
    'guide has per-device Arabic/English sections');
  const guideEn = guide.slice(guide.indexOf('id="guideEn"'));
  assert.ok(!/[\u0600-\u06FF]/.test(guideEn.replace(/<script>[\s\S]*?<\/script>/, '')),
    'English guide section contains no Arabic UI');
  for (const needle of ['Switch game inside the room', 'Manual hand ordering',
    'Free-for-all', 'never executed on it', 'final partial deal'])
    assert.ok(guideEn.includes(needle), 'English guide documents: ' + needle);
});

test('UI: every hand renderer exposes stable card ids for manual ordering', () => {
  assert.ok(read('public/js/uno.js').includes('div.dataset.cardId = card.id'));
  assert.ok(read('public/js/domino.js').includes('data-card-id="${t.id}"'));
  const eg = read('public/js/egyptian.js');
  assert.ok(eg.includes('class="eg-hand-item" data-card-id="${c.id}"'), 'Basra hand item id');
  assert.ok(eg.includes("'', '', c.id)"), 'Shayeb hand card id');
  assert.ok(eg.includes('this.tileHTML(item, cls, onclick, item.id)'), 'Ashak domino tile id');
  assert.ok(eg.includes('EgCards.cardHTML(item, cls, onclick, item.id)'), 'Ashak card id');
  const handOrder = read('public/js/hand-order.js');
  for (const game of ['uno', 'domino', 'basra', 'shayeb', 'ashak'])
    assert.ok(handOrder.includes(game + ':'), 'hand order covers ' + game);
  assert.ok(handOrder.includes('localStorage'), 'order is local to the device');
  assert.ok(handOrder.includes("addEventListener('click'") && handOrder.includes('stopPropagation'),
    'edit-mode taps are captured so they cannot play a card');
});

test('docs: guide and README document every public feature', () => {
  const guide = read('public/guide.html');
  const readme = read('README.md');
  for (const needle of ['اللغة لكل جهاز', 'تبديل اللعبة من جوه الروم', 'الفريق من اللوبي',
    'ترتيب الإيد يدوياً', 'الكومات الديناميكية', 'كل واحد ضد الكل',
    'العقاب ميتنفذش عليه أبداً', 'آخر توزيع لو الكومة مكفتش'])
    assert.ok(guide.includes(needle), 'guide documents: ' + needle);
  for (const needle of ['Arabic/English per device', 'Teams are chosen inside the lobby',
    'Manual hand ordering', 'Switch game inside the room', 'Dynamic decks',
    'free-for-all', 'executed on:', 'final partial deal'])
    assert.ok(readme.includes(needle), 'README documents: ' + needle);
});

// ---------- live server integration ----------
const PORT = 3217;
let server;
class Client {
  constructor() { this.inbox = []; }
  connect() {
    return new Promise(resolve => {
      this.ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('message', ev => {
        const m = JSON.parse(ev.data);
        this.inbox.push(m);
        if (m.type === 'lobby') this.lastLobby = m;
        if (m.type === 'state') this.lastState = m.state;
        if (m.type === 'created' || m.type === 'joined') {
          this.playerId = m.playerId; this.token = m.token; this.code = m.code;
        }
        if (m.type === 'displayCreated') this.code = m.code;
      });
    });
  }
  send(o) { this.ws.send(JSON.stringify(o)); }
  clear() { this.inbox = []; }
  async waitFor(pred, label, timeout = 5000) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const hit = this.inbox.find(pred);
      if (hit) return hit;
      await sleep(30);
    }
    throw new Error('timeout: ' + label);
  }
  async lobbyWhen(pred, label) {
    return this.waitFor(m => m.type === 'lobby' && pred(m), label);
  }
  close() { try { this.ws.close(); } catch {} }
}
async function makeClient() { const c = new Client(); await c.connect(); return c; }
async function createRoom(game, name = 'Host') {
  const host = await makeClient();
  host.send({ type: 'create', game, name, role: 'player' });
  await host.waitFor(m => m.type === 'created', 'created ' + game);
  await host.lobbyWhen(m => m.game === game, 'lobby ' + game);
  return host;
}
async function joinRoom(code, name, extra = {}) {
  const c = await makeClient();
  c.send({ type: 'join', code, name, role: 'player', ...extra });
  await c.waitFor(m => m.type === 'joined', 'joined ' + name);
  return c;
}

before(async () => {
  server = spawn('node', ['server/server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(PORT), GRACE_LOBBY_MS: '30000', GRACE_GAME_MS: '30000' },
    stdio: 'pipe',
  });
  await sleep(900);
});
after(() => { if (server) server.kill(); });

test('server: pre-room team is ignored; lobby setTeam self/host authorization', async () => {
  const host = await createRoom('basra', 'HostA');
  // Joiner asks for team A before entry; balanced lobby assignment gives B.
  const p2 = await joinRoom(host.code, 'P2', { team: 'A' });
  await host.lobbyWhen(m => m.players.length === 2, 'two players');
  assert.equal(host.lastLobby.players.find(p => p.id === host.playerId).team, 'A');
  assert.equal(host.lastLobby.players.find(p => p.id === p2.playerId).team, 'B',
    'team sent before entering the room is ignored');
  p2.clear();
  p2.send({ type: 'setTeam', team: 'A', playerId: p2.playerId });
  await host.lobbyWhen(m => (m.players.find(p => p.id === p2.playerId) || {}).team === 'A',
    'player changes own team in lobby');
  p2.clear();
  p2.send({ type: 'setTeam', team: 'B', playerId: host.playerId });
  const err = await p2.waitFor(m => m.type === 'error', 'non-host cannot set another team');
  assert.ok(err.message.includes('فريقك'));
  host.send({ type: 'addBot' });
  await host.lobbyWhen(m => m.players.length === 3, 'bot added');
  const bot = host.lastLobby.players.find(p => p.isBot);
  host.send({ type: 'setTeam', team: 'B', playerId: bot.id });
  await host.lobbyWhen(m => (m.players.find(p => p.id === bot.id) || {}).team === 'B',
    'host assigns bot team in lobby');
  host.close(); p2.close();
});

test('server: UNO dynamic deck floor at 6/7 and 11/12, extra decks above floor', async () => {
  const host = await createRoom('uno', 'UnoHost');
  for (let i = 0; i < 5; i++) host.send({ type: 'addBot' }); // 6 players
  let lobby = await host.lobbyWhen(m => m.players.length === 6, '6 uno players');
  assert.equal(lobby.options.autoDeckCopies, 1);
  assert.equal(lobby.options.effectiveDeckCopies, 1);
  assert.equal(lobby.options.effectiveMercyLimit, 25);
  host.send({ type: 'addBot' }); // 7 players: floor doubles by itself
  lobby = await host.lobbyWhen(m => m.players.length === 7, '7 uno players');
  assert.equal(lobby.options.autoDeckCopies, 2, '7 players -> automatic 2 decks');
  assert.equal(lobby.options.effectiveDeckCopies, 2, 'single mode cannot go below floor');
  assert.equal(lobby.options.effectiveMercyLimit, 35);
  host.clear();
  host.send({ type: 'setOptions', options: { deckMode: 'single', extraDecks: 1 } });
  lobby = await host.lobbyWhen(m => m.options.extraDecks === 1, 'uno extra deck');
  assert.equal(lobby.options.effectiveDeckCopies, 3, 'extra deck stacks above floor');
  host.clear();
  host.send({ type: 'setOptions', options: { deckMode: 'custom', deckCopies: 1, mercyLimit: 8, extraDecks: 0 } });
  lobby = await host.lobbyWhen(m => m.options.deckMode === 'custom', 'uno custom below floor');
  assert.equal(lobby.options.effectiveDeckCopies, 2, 'custom copies cannot go below floor');
  assert.equal(lobby.options.effectiveMercyLimit, 35, 'custom mercy cannot go below floor');
  for (let i = 0; i < 4; i++) host.send({ type: 'addBot' }); // 11 players
  lobby = await host.lobbyWhen(m => m.players.length === 11, '11 uno players');
  assert.equal(lobby.options.autoDeckCopies, 2);
  host.send({ type: 'addBot' }); // 12 players
  lobby = await host.lobbyWhen(m => m.players.length === 12, '12 uno players');
  assert.equal(lobby.options.autoDeckCopies, 3, '12 players -> automatic 3 decks');
  assert.equal(lobby.options.effectiveDeckCopies, 3);
  assert.equal(lobby.options.effectiveMercyLimit, 45);
  host.send({ type: 'start' });
  await host.waitFor(m => m.type === 'state' && m.state.game === 'uno', 'uno started');
  assert.equal(host.lastState.deckCopies, 3);
  assert.equal(host.lastState.mercyLimit, 45);
  const total = host.lastState.players.reduce((n, p) => n + p.count, 0)
    + host.lastState.drawPileCount + host.lastState.discardPileCount
    + (host.lastState.awaiting ? 1 : 0);
  assert.equal(total, 504, 'three 168-card decks in play');
  host.close();
});

test('server: Basra teams validation, FFA mode, automatic + extra decks', async () => {
  const host = await createRoom('basra', 'BasraHost');
  const joiners = [];
  for (let i = 0; i < 4; i++) joiners.push(await joinRoom(host.code, 'B' + i));
  let lobby = await host.lobbyWhen(m => m.players.length === 5, '5 basra players');
  assert.equal(lobby.options.autoDecks, 2, '5 players -> automatic 2 decks');
  assert.equal(lobby.options.effectiveDecks, 2);
  // Put everyone on team A: teams mode must refuse to start.
  for (const p of lobby.players) host.send({ type: 'setTeam', team: 'A', playerId: p.id });
  await host.lobbyWhen(m => m.players.every(p => p.team === 'A'), 'all team A');
  host.clear();
  host.send({ type: 'start' });
  const err = await host.waitFor(m => m.type === 'error', 'teams validation error');
  assert.ok(err.message.includes('كل فريق') || err.message.includes('فريق'));
  // Switch to FFA + one extra deck: 2 automatic + 1 extra = 3 decks.
  host.clear();
  host.send({ type: 'setOptions', options: { mode: 'ffa', extraDecks: 1 } });
  lobby = await host.lobbyWhen(m => m.options.mode === 'ffa' && m.options.extraDecks === 1,
    'basra ffa + extra');
  assert.equal(lobby.options.autoDecks, 2);
  assert.equal(lobby.options.effectiveDecks, 3);
  host.send({ type: 'start' });
  await host.waitFor(m => m.type === 'state' && m.state.game === 'basra', 'basra started');
  assert.equal(host.lastState.mode, 'ffa');
  assert.equal(host.lastState.deckCopies, 3);
  assert.equal(host.lastState.totalCards, 156);
  assert.equal(host.lastState.me.hand.length, 4);
  assert.equal(host.lastState.table.length, 4);
  host.close(); joiners.forEach(c => c.close());
});

test('server: switch game keeps code/players, trims bots, resets roles/options, blocks over cap', async () => {
  const host = await createRoom('uno', 'SwitchHost');
  const p2 = await joinRoom(host.code, 'S2');
  const p3 = await joinRoom(host.code, 'S3');
  host.send({ type: 'addBot' }); host.send({ type: 'addBot' }); host.send({ type: 'addBot' });
  await host.lobbyWhen(m => m.players.length === 6, '6 in uno room');
  const code = host.code;
  host.clear();
  host.send({ type: 'switchGame', game: 'domino' }); // cap 4, 3 humans -> 1 bot stays
  let lobby = await host.lobbyWhen(m => m.game === 'domino', 'switched to domino');
  assert.equal(lobby.code, code, 'same room code after switch');
  assert.equal(lobby.players.filter(p => !p.isBot).length, 3, 'same humans');
  assert.equal(lobby.players.filter(p => p.isBot).length, 1, 'excess bots removed to cap');
  assert.ok(lobby.players.every(p => p.role === 'player'), 'roles reset to player');
  assert.equal(lobby.options.mode, 'rounds', 'options reset to domino defaults');
  host.clear();
  host.send({ type: 'switchGame', game: 'mafia' }); // bots unsupported
  lobby = await host.lobbyWhen(m => m.game === 'mafia', 'switched to mafia');
  assert.equal(lobby.players.length, 3, 'bots removed where unsupported');
  assert.equal(lobby.code, code);
  // Over-cap block: 3 humans cannot switch to a 2-player-capped game is not
  // available, so grow the room first via a fresh arena room below.
  host.close(); p2.close(); p3.close();

  const big = await createRoom('arena', 'BigHost');
  const joiners = [];
  for (let i = 0; i < 12; i++) joiners.push(await joinRoom(big.code, 'A' + i));
  await big.lobbyWhen(m => m.players.length === 13, '13 arena players');
  big.clear();
  big.send({ type: 'switchGame', game: 'bus' }); // bus cap 12 players
  const err = await big.waitFor(m => m.type === 'error', 'over-cap switch blocked');
  assert.ok(err.message.includes('12'), 'clear cap message: ' + err.message);
  await sleep(200);
  assert.equal(big.lastLobby.game, 'arena', 'game unchanged after blocked switch');
  big.close(); joiners.forEach(c => c.close());
});

test('server: display screen switches game and assigns teams in lobby', async () => {
  const display = await makeClient();
  display.send({ type: 'displayCreate', game: 'guess' });
  await display.waitFor(m => m.type === 'displayCreated', 'display room created');
  const phone = await joinRoom(display.code, 'Phone1');
  await display.lobbyWhen(m => m.players.length === 1, 'phone joined display room');
  display.send({ type: 'displaySetTeam', playerId: phone.playerId, team: 'B' });
  await display.lobbyWhen(m => m.players[0] && m.players[0].team === 'B', 'display assigned team B');
  const code = display.code;
  display.clear();
  display.send({ type: 'displaySwitchGame', game: 'basra' });
  const lobby = await display.lobbyWhen(m => m.game === 'basra', 'display switched to basra');
  assert.equal(lobby.code, code, 'same code after display switch');
  assert.equal(lobby.players.length, 1, 'same player kept');
  assert.equal(lobby.players[0].role, 'player', 'role reset');
  assert.equal(lobby.options.mode, 'teams', 'basra defaults after switch');
  display.clear();
  display.send({ type: 'displaySetOptions', options: { mode: 'ffa', extraDecks: 2 } });
  const lobby2 = await display.lobbyWhen(
    m => m.options.mode === 'ffa' && m.options.extraDecks === 2, 'display basra options');
  assert.equal(lobby2.options.effectiveDecks, lobby2.options.autoDecks + 2);
  display.close(); phone.close();
});
