'use strict';
/** End-to-end smoke test against a running server (spawn one with PORT env). */
const { spawn } = require('child_process');
// Zero-dependency: use Node's built-in global WebSocket client (Node >= 22).

const PORT = 3100;
const BASE = `ws://127.0.0.1:${PORT}/ws`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failures = 0;
const check = (cond, label) => { console.log((cond ? '  ✔ ' : '  ✖ ') + label); if (!cond) failures++; };

class Client {
  constructor(name) { this.name = name; this.inbox = []; this.waiters = []; }
  connect() {
    return new Promise(res => {
      this.ws = new WebSocket(BASE);
      this.ws.addEventListener('open', () => res(), { once: true });
      this.ws.addEventListener('message', ev => {
        const m = JSON.parse(ev.data);
        this.inbox.push(m);
        this.waiters = this.waiters.filter(w => !w(m));
        if (m.type === 'state') this.lastState = m.state;
        if (m.type === 'lobby') this.lastLobby = m;
        if (m.type === 'created' || m.type === 'joined') { this.playerId = m.playerId; this.token = m.token; this.code = m.code; }
        if (m.type === 'displayCreated') { this.code = m.code; }
      });
    });
  }
  send(o) { this.ws.send(JSON.stringify(o)); }
  action(action, extra = {}) { this.send({ type: 'gameAction', action, ...extra }); }
  async waitFor(pred, timeout = 4000, label = '') {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const hit = this.inbox.find(pred);
      if (hit) return hit;
      await sleep(40);
    }
    throw new Error(`timeout waiting: ${label}`);
  }
  clear() { this.inbox = []; }
}

(async () => {
  const server = spawn('node', ['server/server.js'], { cwd: __dirname + '/..', env: { ...process.env, PORT, GRACE_LOBBY_MS: '700', GRACE_GAME_MS: '900' }, stdio: 'pipe' });
  let banner = '';
  server.stdout.on('data', d => { banner += d; });
  await sleep(1200);
  check(banner.includes('Players join at:'), 'server boots and prints a join URL: ' + (banner.match(/http:\/\/[^\s]+/) || [''])[0]);

  // ---------- UNO flow ----------
  console.log('UNO flow:');
  const host = new Client('Host'); await host.connect();
  host.send({ type: 'create', game: 'uno', name: 'Host' });
  await host.waitFor(m => m.type === 'created', 3000, 'created');
  const code = host.code;
  const p2 = new Client('P2'); await p2.connect();
  p2.send({ type: 'join', code, name: 'P2' });
  await p2.waitFor(m => m.type === 'joined', 3000, 'joined');
  host.send({ type: 'addBot' });
  await sleep(300);
  check(host.lastLobby && host.lastLobby.players.length === 3, 'lobby has host + player + bot');
  host.send({ type: 'setOptions', options: { mode: 'single' } });
  host.send({ type: 'start' });
  await host.waitFor(m => m.type === 'state' && m.state.game === 'uno', 3000, 'uno state');
  check(host.lastState.me.hand.length === 7, 'host dealt 7 cards');
  check(p2.lastState && p2.lastState.me.hand.length === 7, 'p2 dealt 7 cards');
  check(JSON.stringify(host.lastState.me.hand) !== JSON.stringify(p2.lastState.me.hand), 'hands are private/different per player');
  check(host.lastState.players.find(p => p.id === p2.playerId).hand === undefined, 'opponent hand cards are not leaked (count only)');

  // Whoever's turn it is makes a legal move (play a legal card, else draw).
  for (let turn = 0; turn < 6; turn++) {
    await sleep(900); // allow bot driver to act if it is the bot's turn
    const st = host.lastState;
    if (!st || st.phase !== 'playing') break;
    const actor = [host, p2].find(c => c.playerId === st.turnId);
    if (!actor) continue; // bot's turn — the driver handles it
    const s = actor.lastState;
    if (s.awaiting) { actor.action('choose', { chosenColor: 'red', targetId: s.players.find(p => p.id !== actor.playerId && !p.eliminated)?.id }); await sleep(250); continue; }
    if (s.pendingStack) {
      const stackCard = s.me.hand.find(c => (s.legalCardIds || []).includes(c.id));
      if (stackCard) actor.action('play', { cardId: stackCard.id, chosenColor: 'red', targetId: undefined, calledUno: true });
      else actor.action('drawStack');
    } else if ((s.legalCardIds || []).length) {
      const card = s.me.hand.find(c => s.legalCardIds.includes(c.id));
      const target = s.players.find(p => p.id !== actor.playerId && !p.eliminated);
      actor.action('play', { cardId: card.id, chosenColor: 'green', targetId: target && target.id, calledUno: true });
    } else {
      actor.action('draw', { calledUno: true });
    }
    await sleep(250);
  }
  check(host.lastState && host.lastState.phase === 'playing', 'game still in play after several moves (no crash)');
  const totalCards = host.lastState.players.reduce((s, p) => s + p.count, 0) + host.lastState.drawPileCount + host.lastState.discardPileCount + (host.lastState.awaiting ? 1 : 0);
  check(totalCards === 168, `card conservation: ${totalCards} cards accounted for (168 expected)`);

  // ---------- Host screen (watcher) ----------
  console.log('Host screen:');
  const hostPage = await fetch(`http://127.0.0.1:${PORT}/host`);
  const hostHtml = await hostPage.text();
  check(hostPage.status === 200 && hostHtml.includes('host.js'), '/host serves the host display page');
  const watcher = new Client('HostScreen'); await watcher.connect();
  watcher.send({ type: 'watch', code });
  await watcher.waitFor(m => m.type === 'watching', 3000, 'watching');
  await watcher.waitFor(m => m.type === 'state' && m.state.game === 'uno', 3000, 'host public state');
  const pub = watcher.lastState;
  check(pub.me === undefined, 'host screen is not a player (no "me")');
  check(pub.players.every(p => p.hand === undefined && typeof p.count === 'number'), 'host sees card counts only — no hands');
  check(!!pub.topCard && !!pub.turnId, 'host sees top card + whose turn it is');
  check(hostHtml.includes('lobbyQr') && hostHtml.includes('qrCorner') && hostHtml.includes('qrcode-generator'),
    'host screen has join QR (big in lobby + corner badge during play)');
  const indexHtml = await (await fetch(`http://127.0.0.1:${PORT}/`)).text();
  check(indexHtml.includes('topbarLeaveBtn') && indexHtml.indexOf('topbarLeaveBtn') > indexHtml.indexOf('muteBtn'),
    'Leave button sits in the topbar next to the sound button');
  check(!indexHtml.includes('leaveUnoBtn') && !indexHtml.includes('leaveMafiaBtn'),
    'no Leave button near the draw buttons (red line) or elsewhere');

  // ---------- 15-player cap ----------
  console.log('Player caps:');
  const big = new Client('BigHost'); await big.connect();
  big.send({ type: 'create', game: 'uno', name: 'BigHost' });
  await big.waitFor(m => m.type === 'created', 3000, 'big room created');
  const joiners = [];
  for (let i = 0; i < 14; i++) {
    const c = new Client('J' + i); await c.connect();
    c.send({ type: 'join', code: big.code, name: 'J' + i });
    await c.waitFor(m => m.type === 'joined', 3000, 'joiner ' + i);
    joiners.push(c);
  }
  await sleep(200);
  check(big.lastLobby.players.length === 15, 'UNO room accepts 15 players');
  const extra = new Client('Extra'); await extra.connect();
  extra.send({ type: 'join', code: big.code, name: 'Extra' });
  const fullErr = await extra.waitFor(m => m.type === 'error', 3000, 'room full error').catch(() => null);
  check(!!fullErr, '16th UNO player is rejected (room full)');
  big.send({ type: 'start' });
  await big.waitFor(m => m.type === 'state' && m.state.game === 'uno', 4000, '15-player game starts');
  check(big.lastState.me.hand.length === 7, '15-player game deals 7 cards each');


  // ---------- Lobby management: rename bot, reorder, kick, leave, disconnect ----------
  console.log('Lobby management:');
  const lh = new Client('LH'); await lh.connect();
  lh.send({ type: 'create', game: 'uno', name: 'LH' });
  await lh.waitFor(m => m.type === 'created', 3000, 'lobby room created');
  const la = new Client('LA'); await la.connect();
  la.send({ type: 'join', code: lh.code, name: 'LA' });
  await la.waitFor(m => m.type === 'joined', 3000, 'LA joined');
  const lb = new Client('LB'); await lb.connect();
  lb.send({ type: 'join', code: lh.code, name: 'LB' });
  await lb.waitFor(m => m.type === 'joined', 3000, 'LB joined');
  lh.send({ type: 'addBot' }); lh.send({ type: 'addBot' });
  await sleep(350);
  check(lh.lastLobby.players.length === 5, 'lobby: host + 2 humans + 2 bots');
  const bot1 = lh.lastLobby.players.find(p => p.isBot);
  lh.send({ type: 'renameBot', playerId: bot1.id, name: 'روبوت مارو' });
  await sleep(300);
  check(lh.lastLobby.players.find(p => p.id === bot1.id).name === 'روبوت مارو', 'bot renamed from lobby');
  // reorder: move LB to seat 2 (right after host)
  const order = lh.lastLobby.players.map(p => p.id);
  const lbIdx = order.indexOf(lb.playerId);
  order.splice(lbIdx, 1); order.splice(1, 0, lb.playerId);
  lh.send({ type: 'reorder', order });
  await sleep(300);
  check(lh.lastLobby.players[1].id === lb.playerId, 'seat order changed manually (LB now seat 2)');
  // kick LA in the lobby; their token must never rejoin
  const laToken = la.token;
  lh.send({ type: 'kick', playerId: la.playerId });
  await la.waitFor(m => m.type === 'kicked', 3000, 'LA got kicked notice');
  await sleep(250);
  check(!lh.lastLobby.players.some(p => p.id === la.playerId), 'kicked player removed from lobby list');
  const la2 = new Client('LA2'); await la2.connect();
  la2.send({ type: 'rejoin', code: lh.code, token: laToken });
  const kickBack = await la2.waitFor(m => m.type === 'kicked', 3000, 'kicked token rejected').catch(() => null);
  check(!!kickBack, 'kicked player cannot rejoin with the same token');
  // disconnect in lobby: after grace the player is gone from the list
  const lc = new Client('LC'); await lc.connect();
  lc.send({ type: 'join', code: lh.code, name: 'LC' });
  await lc.waitFor(m => m.type === 'joined', 3000, 'LC joined');
  lc.ws.close();
  await sleep(1400); // > GRACE_LOBBY_MS
  check(!lh.lastLobby.players.some(p => p.id === lc.playerId), 'disconnected lobby player removed after grace');
  // leave room voluntarily
  lb.send({ type: 'leave' });
  await sleep(350);
  check(!lh.lastLobby.players.some(p => p.id === lb.playerId), 'leave room removes the player');

  // ---------- Custom deck mode + mid-game kick/leave/disconnect ----------
  console.log('Custom mode + mid-game removal:');
  const ch = new Client('CH'); await ch.connect();
  ch.send({ type: 'create', game: 'uno', name: 'CH' });
  await ch.waitFor(m => m.type === 'created', 3000, 'custom room created');
  const cps = [];
  for (const nm of ['C2', 'C3', 'C4']) {
    const c = new Client(nm); await c.connect();
    c.send({ type: 'join', code: ch.code, name: nm });
    await c.waitFor(m => m.type === 'joined', 3000, nm + ' joined');
    cps.push(c);
  }
  ch.send({ type: 'addBot' });
  ch.send({ type: 'setOptions', options: { deckMode: 'custom', deckCopies: 3, mercyLimit: 40 } });
  await sleep(350);
  check(ch.lastLobby.options.deckMode === 'custom' && ch.lastLobby.options.deckCopies === 3
    && ch.lastLobby.options.mercyLimit === 40, 'custom options stored (3 copies, limit 40)');
  ch.send({ type: 'start' });
  await ch.waitFor(m => m.type === 'state' && m.state.game === 'uno', 3000, 'custom game state');
  check(ch.lastState.deckCopies === 3 && ch.lastState.mercyLimit === 40, 'engine running custom mode');
  const customTotal = ch.lastState.players.reduce((s2, p) => s2 + p.count, 0)
    + ch.lastState.drawPileCount + ch.lastState.discardPileCount + (ch.lastState.awaiting ? 1 : 0);
  check(customTotal === 504, `custom card conservation: ${customTotal} (504 expected)`);
  // kick C4 mid-game: REFUSED — host can only kick in the lobby
  ch.clear();
  ch.send({ type: 'kick', playerId: cps[2].playerId });
  const kickErr = await ch.waitFor(m => m.type === 'error', 3000, 'mid-game kick refused').catch(() => null);
  await sleep(350);
  check(!!kickErr, 'mid-game kick refused by the server');
  check(!cps[2].inbox.some(m => m.type === 'kicked'), 'C4 was NOT kicked mid-game');
  check(ch.lastState.players.find(p => p.id === cps[2].playerId).removed === false, 'C4 seat still in the game after refused kick');
  // C3 leaves mid-game
  cps[1].send({ type: 'leave' });
  await sleep(400);
  check(ch.lastState.players.find(p => p.id === cps[1].playerId).removed === true, 'mid-game leave removes the seat');
  // C2 disconnects mid-game: after grace the seat becomes a bot
  cps[0].ws.close();
  await sleep(1800); // > GRACE_GAME_MS
  const c2Seat = ch.lastLobby.players.find(p => p.id === cps[0].playerId);
  check(!!c2Seat && c2Seat.isBot === true, 'disconnected mid-game seat converted to bot');
  check(ch.lastState.phase === 'playing', 'game continues after refused kick + leave + disconnect');
  // host leaves: host duty transfers to a remaining human (add one first via back-to-lobby is
  // not possible mid-game, so verify transfer in a fresh lobby instead)
  const th = new Client('TH'); await th.connect();
  th.send({ type: 'create', game: 'uno', name: 'TH' });
  await th.waitFor(m => m.type === 'created', 3000, 'transfer room created');
  const tp = new Client('TP'); await tp.connect();
  tp.send({ type: 'join', code: th.code, name: 'TP' });
  await tp.waitFor(m => m.type === 'joined', 3000, 'TP joined');
  th.send({ type: 'leave' });
  await sleep(400);
  check(tp.lastLobby && tp.lastLobby.hostId === tp.playerId, 'host leaving transfers host to next human');
  // disconnected player does not start the game
  const dh = new Client('DH'); await dh.connect();
  dh.send({ type: 'create', game: 'uno', name: 'DH' });
  await dh.waitFor(m => m.type === 'created', 3000, 'disconnect-start room created');
  const dp = new Client('DP'); await dp.connect();
  dp.send({ type: 'join', code: dh.code, name: 'DP' });
  await dp.waitFor(m => m.type === 'joined', 3000, 'DP joined');
  dh.send({ type: 'addBot' });
  await sleep(250);
  dp.ws.close();
  await sleep(250); // disconnected but still inside grace
  dh.send({ type: 'start' });
  await dh.waitFor(m => m.type === 'state' && m.state.game === 'uno', 3000, 'game starts without disconnected player');
  check(!dh.lastState.players.some(p => p.id === dp.playerId), 'disconnected player was not dealt into the game');
  check(dh.lastState.players.length === 2, 'game started with host + bot only');

  // ---------- Rounds mode (نظام الراوندات) ----------
  console.log('Rounds mode:');
  const rh = new Client('RH'); await rh.connect();
  rh.send({ type: 'create', game: 'uno', name: 'RH' });
  await rh.waitFor(m => m.type === 'created', 3000, 'rounds room created');
  rh.send({ type: 'addBot' }); rh.send({ type: 'addBot' });
  rh.send({ type: 'setOptions', options: { mode: 'rounds', totalRounds: 2 } });
  await sleep(350);
  check(rh.lastLobby.options.mode === 'rounds' && rh.lastLobby.options.totalRounds === 2,
    'rounds options stored (2 rounds)');
  rh.send({ type: 'start' });
  await rh.waitFor(m => m.type === 'state' && m.state.game === 'uno', 3000, 'rounds game state');
  check(rh.lastState.mode === 'rounds' && rh.lastState.totalRounds === 2 && rh.lastState.round === 1,
    'engine running rounds mode, round 1/2');
  // host screen watcher receives the join URL for the QR
  const rwatch = new Client('RoundsHostScreen'); await rwatch.connect();
  rwatch.send({ type: 'watch', code: rh.code });
  const rLobby = await rwatch.waitFor(m => m.type === 'lobby' && m.joinUrl, 3000, 'watcher lobby with joinUrl');
  check(rLobby.joinUrl.includes('room=' + rh.code), 'host screen gets join URL to render the QR: ' + rLobby.joinUrl);

  // ---------- Domino flow ----------
  console.log('Domino flow:');
  check(indexHtml.includes('createDominoBtn') && indexHtml.includes('screen-domino')
    && indexHtml.includes('dominoDrawRow'), 'home screen has Domino create button + domino screen + draw row');
  const dhost = new Client('DHost'); await dhost.connect();
  dhost.send({ type: 'create', game: 'domino', name: 'مارو' });
  await dhost.waitFor(m => m.type === 'created', 3000, 'domino created');
  const dcode = dhost.code;
  const d2 = new Client('D2'); await d2.connect();
  d2.send({ type: 'join', code: dcode, name: 'يوسف' });
  await d2.waitFor(m => m.type === 'joined', 3000, 'domino joined');
  dhost.send({ type: 'setOptions', options: { mode: 'rounds', totalRounds: 2 } });
  await sleep(300);
  check(dhost.lastLobby.game === 'domino' && dhost.lastLobby.options.mode === 'rounds'
    && dhost.lastLobby.options.totalRounds === 2, 'domino lobby + rounds options stored');
  // host screen watches the domino room from the lobby (QR join URL included)
  const dwatch = new Client('DominoHostScreen'); await dwatch.connect();
  dwatch.send({ type: 'watch', code: dcode });
  const dLobby = await dwatch.waitFor(m => m.type === 'lobby' && m.joinUrl, 3000, 'domino watcher lobby');
  check(dLobby.game === 'domino' && dLobby.joinUrl.includes('room=' + dcode),
    'domino host screen gets join URL for the QR');
  dhost.send({ type: 'start' });
  await dhost.waitFor(m => m.type === 'state' && m.state.game === 'domino', 3000, 'domino state');
  check(dhost.lastState.me.hand.length === 7 && d2.lastState.me.hand.length === 7,
    '2-player domino deals 7 tiles each');
  check(dhost.lastState.boneyardCount === 14, 'boneyard holds the other 14 tiles');
  check(JSON.stringify(dhost.lastState.me.hand) !== JSON.stringify(d2.lastState.me.hand),
    'domino hands are private/different per player');
  await dwatch.waitFor(m => m.type === 'state' && m.state.game === 'domino', 3000, 'domino host public state');
  check(dwatch.lastState.me === undefined
    && dwatch.lastState.players.every(p => p.hand === undefined && typeof p.count === 'number'),
    'domino host screen sees counts only — no hands');
  // play a FULL round: whoever's turn it is plays a legal tile, draws, or passes
  const dclients = [dhost, d2];
  let dmoves = 0;
  while (dhost.lastState.phase === 'playing' && dmoves++ < 200) {
    const actor = dclients.find(c => c.playerId === dhost.lastState.turnId);
    const s = actor.lastState;
    if (s.legalPlays.length) actor.action('playTile', { tileId: s.legalPlays[0].tileId, end: s.legalPlays[0].ends[0] });
    else if (s.canDraw) actor.action('drawTile');
    else if (s.canPass) actor.action('pass');
    else break;
    await sleep(90);
  }
  check(['roundOver', 'matchOver'].includes(dhost.lastState.phase),
    `full domino round played to the end in ${dmoves} moves -> ${dhost.lastState.phase}`);
  const chain = dhost.lastState.chain;
  check(chain.every((t, i) => i === 0 || chain[i - 1].b === t.a),
    'chain is one line: adjacent faces match, two open ends only');
  const accounted = dhost.lastState.players.reduce((sum, p) => sum + p.count, 0)
    + chain.length + dhost.lastState.boneyardCount;
  check(accounted === 28, `domino tile conservation: ${accounted} (28 expected)`);
  check(dwatch.lastState.chain.length === chain.length, 'host screen mirrors the full chain');
  if (dhost.lastState.phase === 'roundOver') {
    const winnerId = dhost.lastState.winnerId;
    dhost.action('nextRound');
    await sleep(350);
    check(dhost.lastState.round === 2 && dhost.lastState.phase === 'playing', 'round 2 started by host');
    if (winnerId) check(dhost.lastState.turnId === winnerId, 'round winner starts the next round');
    check(dhost.lastState.me.hand.length === 7 && dhost.lastState.chain.length === 0,
      'round 2 redealt fresh');
  }
  // 4-player cap: a 5th player is rejected
  const dcap = new Client('DCap'); await dcap.connect();
  dcap.send({ type: 'create', game: 'domino', name: 'DCap' });
  await dcap.waitFor(m => m.type === 'created', 3000, 'domino cap room created');
  for (let i = 0; i < 3; i++) {
    const c = new Client('DC' + i); await c.connect();
    c.send({ type: 'join', code: dcap.code, name: 'DC' + i });
    await c.waitFor(m => m.type === 'joined', 3000, 'domino cap joiner ' + i);
  }
  await sleep(200);
  check(dcap.lastLobby.players.length === 4, 'domino room accepts 4 players');
  const dExtra = new Client('DExtra'); await dExtra.connect();
  dExtra.send({ type: 'join', code: dcap.code, name: 'DExtra' });
  const dFullErr = await dExtra.waitFor(m => m.type === 'error', 3000, 'domino room full').catch(() => null);
  check(!!dFullErr, '5th domino player is rejected (max 4)');
  dcap.send({ type: 'setOptions', options: { mode: 'points', targetPoints: 50 } });
  await sleep(250);
  check(dcap.lastLobby.options.mode === 'points' && dcap.lastLobby.options.targetPoints === 50,
    'domino points-mode options stored');
  dcap.send({ type: 'start' });
  await dcap.waitFor(m => m.type === 'state' && m.state.game === 'domino', 3000, '4-player domino state');
  check(dcap.lastState.me.hand.length === 7 && dcap.lastState.boneyardCount === 0,
    '4-player domino deals 7 each, no boneyard');

  // ---------- Mafia flow ----------
  console.log('Mafia flow:');
  const mhost = new Client('MHost'); await mhost.connect();
  mhost.send({ type: 'create', game: 'mafia', name: 'MHost' });
  await mhost.waitFor(m => m.type === 'created', 3000, 'mafia created');
  const mcode = mhost.code;
  const members = [mhost];
  for (let i = 0; i < 4; i++) {
    const c = new Client('M' + i); await c.connect();
    c.send({ type: 'join', code: mcode, name: 'عضو' + i });
    await c.waitFor(m => m.type === 'joined', 3000, 'mafia joined');
    members.push(c);
  }
  mhost.send({ type: 'start' });
  await mhost.waitFor(m => m.type === 'state' && m.state.game === 'mafia', 3000, 'mafia state');
  const roles = members.map(c => c.lastState.me.role);
  check(roles.every(Boolean), 'every player received a secret role: ' + roles.join(','));
  check(new Set(members.map(c => JSON.stringify(c.lastState.me.role))).size >= 3, 'roles differ across players');
  check(members.every(c => c.lastState.players.every(p => p.roleAr === null)), 'no roles leaked in the public player list');
  mhost.action('begin');
  await sleep(400);
  check(mhost.lastState.phase === 'nightMafia', 'night 1 begins (app narrates)');
  // mafia team acts
  for (const c of members) {
    const s = c.lastState;
    if (s && s.pendingActors.includes(c.playerId)) {
      const victim = s.players.find(p => p.alive && p.id !== c.playerId && !s.me.teammates.some(t => t.id === p.id));
      c.action('nightAction', { targetId: victim.id });
      await sleep(150);
    }
  }
  await sleep(400);
  check(['nightDoctor', 'nightDetective', 'discussion', 'dawn'].includes(mhost.lastState.phase), 'night advances after mafia votes -> ' + mhost.lastState.phase);

  // host screen watching the mafia room must never see secret roles
  const mwatch = new Client('MHostScreen'); await mwatch.connect();
  mwatch.send({ type: 'watch', code: mcode });
  await mwatch.waitFor(m => m.type === 'watching', 3000, 'mafia watching');
  await mwatch.waitFor(m => m.type === 'state' && m.state.game === 'mafia', 3000, 'mafia host state');
  const mpub = mwatch.lastState;
  check(mpub.me === undefined && mpub.pendingActors === undefined, 'mafia host state has no player identity / night-role hints');
  check(mpub.players.every(p => p.roleAr === null), 'mafia host sees no secret roles while players are alive');
  const rawPub = JSON.stringify(mpub);
  check(!rawPub.includes('"role":') && !rawPub.includes('detectiveLog') && !rawPub.includes('mafiaVotes'), 'mafia host payload contains no private fields at all');

  // ---------- Guessing game flow ----------
  console.log('Guess flow:');
  check(indexHtml.includes('createGuessBtn') && indexHtml.includes('screen-guess')
    && indexHtml.includes('roleSelect'), 'home has Guess create button + role picker + guess screen');
  const gHost = new Client('GHost'); await gHost.connect();
  gHost.send({ type: 'create', game: 'guess', name: 'مارو', role: 'player', team: 'A' });
  await gHost.waitFor(m => m.type === 'created', 3000, 'guess created');
  const gcode = gHost.code;
  const gP2 = new Client('GP2'); await gP2.connect();
  gP2.send({ type: 'join', code: gcode, name: 'يوسف', role: 'player', team: 'B' });
  await gP2.waitFor(m => m.type === 'joined', 3000, 'guess p2 joined');
  const gRef = new Client('GRef'); await gRef.connect();
  gRef.send({ type: 'join', code: gcode, name: 'الحكم', role: 'referee' });
  await gRef.waitFor(m => m.type === 'joined', 3000, 'guess referee joined');
  const gSpec = new Client('GSpec'); await gSpec.connect();
  gSpec.send({ type: 'join', code: gcode, name: 'مشاهد', role: 'spectator' });
  await gSpec.waitFor(m => m.type === 'joined', 3000, 'guess spectator joined');
  await sleep(250);
  check(gHost.lastLobby.guessCategories && gHost.lastLobby.guessCategories.length >= 15,
    'guess lobby lists categories with counts: ' + (gHost.lastLobby.guessCategories || []).length);
  const catCounts = Object.fromEntries((gHost.lastLobby.guessCategories || []).map(c => [c.id, c.count]));
  check(catCounts.memes >= 30 && !catCounts.featured, 'memes category exists (no featured): memes=' + catCounts.memes);
  check(catCounts.songs >= 60, 'songs+singers category expanded: songs=' + catCounts.songs);
  check(Object.values(catCounts).every(n => n >= 30), 'every category has >=30 pictures: ' + JSON.stringify(catCounts));
  check(gHost.lastLobby.players.find(p => p.id === gRef.playerId).role === 'referee', 'referee role stored in lobby');
  // host display watches from the lobby
  const gWatch = new Client('GHostScreen'); await gWatch.connect();
  gWatch.send({ type: 'watch', code: gcode });
  await gWatch.waitFor(m => m.type === 'watching', 3000, 'guess watching');
  gHost.send({ type: 'setOptions', options: { mode: 'solo', totalRounds: 1, category: 'memes' } });
  await sleep(200);
  gHost.send({ type: 'start' });
  await gHost.waitFor(m => m.type === 'state' && m.state.game === 'guess', 3000, 'guess state');
  await sleep(300);
  check(!!gHost.lastState.mySecret && !!gHost.lastState.mySecret.img, 'player A sees the picture opponent must guess');
  check(!gHost.lastState.secrets, 'player A does not receive both secrets');
  check(!!gRef.lastState.secrets && !!gRef.lastState.secrets.A && !!gRef.lastState.secrets.B, 'referee sees both pictures');
  check(!!gSpec.lastState.secrets, 'spectator sees both pictures + report');
  const gPub = JSON.stringify(gWatch.lastState || {});
  check(gWatch.lastState && gWatch.lastState.game === 'guess' && !gPub.includes('.jpg')
    && !gPub.includes(gRef.lastState.secrets.A.name) && !gPub.includes(gRef.lastState.secrets.B.name),
    'host screen report has NO pictures and NO secret names');
  // picture file actually served over HTTP (offline LAN asset)
  const imgRes = await fetch(`http://127.0.0.1:${PORT}` + gHost.lastState.mySecret.img);
  check(imgRes.status === 200 && (await imgRes.arrayBuffer()).byteLength > 1500, 'secret picture served locally over HTTP');
  // full round: ask -> referee confirm -> answer -> hint card -> guess -> judge
  gHost.action('ask', { text: 'هل هو إنسان؟' });
  await sleep(250);
  check(gRef.lastState.pending && gRef.lastState.pending.status === 'awaitingReferee', 'question waits for referee');
  gRef.action('refConfirm');
  await sleep(250);
  gP2.action('answer', { yes: false });
  await sleep(250);
  check(gHost.lastState.asking === 'B' && gHost.lastState.questionLog.length === 1, 'answer passes turn, question logged');
  gP2.action('ask', { text: 'هل هو إنسان؟' }); // duplicate
  const dupErr = await gP2.waitFor(m => m.type === 'error' && /اتسأل/.test(m.message), 3000, 'duplicate rejected').catch(() => null);
  check(!!dupErr, 'duplicate question auto-rejected');
  gRef.action('refTimer');
  await sleep(250);
  check(!!gHost.lastState.timerEndsAt, 'referee pressure timer running');
  gP2.action('useCard', { card: 'hint' });
  await sleep(250);
  check(gHost.lastState.hintDemand === 'A', 'hint card forces opponent hint');
  gHost.action('giveHint', { text: 'تلميح تجريبي' });
  await sleep(250);
  gP2.action('guess', { text: gRef.lastState.secrets.A.name });
  await sleep(250);
  gRef.action('refJudge', { correct: true });
  await sleep(350);
  check(gHost.lastState.phase === 'matchOver' && gHost.lastState.matchWinner === 'B'
    && gHost.lastState.sides.B.score > 0, 'correct guess ends match, points scored: B=' + gHost.lastState.sides.B.score);


  // ---------- Display-created room (شاشة العرض تفتح الروم مباشرة) ----------
  console.log('Display-created room flow:');
  const disp = new Client('Display'); await disp.connect();
  disp.send({ type: 'displayCreate', game: 'guess' });
  await disp.waitFor(m => m.type === 'displayCreated', 3000, 'displayCreated');
  await sleep(250);
  check(!!disp.code && disp.lastLobby && disp.lastLobby.displayCreated === true
    && disp.lastLobby.players.length === 0 && !!disp.lastLobby.joinUrl,
    'display created an empty room with joinUrl/QR, display is not a player');
  const dA = new Client('DA'); await dA.connect();
  dA.send({ type: 'join', code: disp.code, name: 'أحمد', role: 'player', team: 'A' });
  await dA.waitFor(m => m.type === 'joined', 3000, 'display-room A joined');
  const dB = new Client('DB'); await dB.connect();
  dB.send({ type: 'join', code: disp.code, name: 'يوسف', role: 'player', team: 'B' });
  await dB.waitFor(m => m.type === 'joined', 3000, 'display-room B joined');
  const dBad = new Client('DBad'); await dBad.connect();
  dBad.send({ type: 'join', code: disp.code, name: 'مزعج', role: 'spectator' });
  await dBad.waitFor(m => m.type === 'joined', 3000, 'display-room spectator joined');
  await sleep(250);
  disp.send({ type: 'displayKick', playerId: dBad.playerId });
  await sleep(300);
  check(disp.lastLobby.players.length === 2, 'display kicked a lobby player');
  const dRef = new Client('DRef'); await dRef.connect();
  dRef.send({ type: 'join', code: disp.code, name: 'حكم', role: 'referee' });
  await dRef.waitFor(m => m.type === 'joined', 3000, 'display-room referee joined');
  disp.send({ type: 'displaySetOptions', options: { mode: 'solo', totalRounds: 2, maxGuesses: 5, category: 'songs' } });
  await sleep(250);
  check(disp.lastLobby.options.category === 'songs' && disp.lastLobby.options.maxGuesses === 5, 'display set guess options (songs+singers, 5 guesses)');
  disp.send({ type: 'displayStart' });
  await dA.waitFor(m => m.type === 'state' && m.state.game === 'guess', 3000, 'display-started guess state');
  await sleep(300);
  check(!!dA.lastState.mySecret && !!dA.lastState.mySecret.img, 'display-started game: player sees secret picture');
  const dPub = JSON.stringify(disp.lastState || {});
  check(disp.lastState && disp.lastState.game === 'guess' && !dPub.includes('.jpg'),
    'display screen report has no pictures');
  check(dA.lastState.maxGuesses === 5 && dA.lastState.sides.A.guessesLeft === 5, 'host-chosen 5 guesses per side in state');
  // referee pauses/resumes the pressure timer
  dRef.action('refTimer'); await sleep(250);
  check(!!dA.lastState.timerEndsAt, 'display game: pressure timer running');
  dRef.action('refPauseTimer'); await sleep(250);
  check(dA.lastState.timerPausedMs != null && !dA.lastState.timerEndsAt, 'referee paused the timer');
  dRef.action('refResumeTimer'); await sleep(250);
  check(!!dA.lastState.timerEndsAt && dA.lastState.timerPausedMs == null, 'referee resumed the timer');
  disp.send({ type: 'displayKick', playerId: dA.playerId });
  const dKickErr = await disp.waitFor(m => m.type === 'error' && /اللوبي/.test(m.message), 3000, 'mid-game display kick refused').catch(() => null);
  check(!!dKickErr, 'display cannot kick mid-game');
  disp.send({ type: 'displayBackToLobby' });
  await sleep(350);
  check(disp.lastLobby && disp.lastLobby.inGame === false, 'display returned room to lobby');

  // ---------- Hot Seat flow (الكرسي السخن) ----------
  console.log('Hot Seat flow:');
  check(indexHtml.includes('createHotseatBtn') && indexHtml.includes('screen-hotseat'),
    'home has Hot Seat create button + screen');
  check(hostHtml.includes('data-create-game="hotseat"') && hostHtml.includes('hostHotseat'),
    'host display can create a Hot Seat room + has its report view');
  const hDisp = new Client('HDisplay'); await hDisp.connect();
  hDisp.send({ type: 'displayCreate', game: 'hotseat' });
  await hDisp.waitFor(m => m.type === 'displayCreated', 3000, 'hotseat displayCreated');
  const hPlayers = [];
  for (const nm of ['مارو', 'يوسف', 'عمر', 'كريم']) {
    const c = new Client(nm); await c.connect();
    c.send({ type: 'join', code: hDisp.code, name: nm, role: 'player' });
    await c.waitFor(m => m.type === 'joined', 3000, 'hotseat join ' + nm);
    hPlayers.push(c);
  }
  const hSpec = new Client('HSpec'); await hSpec.connect();
  hSpec.send({ type: 'join', code: hDisp.code, name: 'مشاهد', role: 'spectator' });
  await hSpec.waitFor(m => m.type === 'joined', 3000, 'hotseat spectator joined');
  await sleep(250);
  check(hDisp.lastLobby.guessCategories && hDisp.lastLobby.guessCategories.length >= 15,
    'hotseat lobby lists word categories: ' + (hDisp.lastLobby.guessCategories || []).length);
  hDisp.send({ type: 'displaySetOptions', options: { totalRounds: 2, seatSeconds: 15, category: 'memes' } });
  await sleep(250);
  check(hDisp.lastLobby.options.seatSeconds === 15 && hDisp.lastLobby.options.category === 'memes',
    'display set hotseat options (15s seat, memes)');
  hDisp.send({ type: 'displayStart' });
  await hPlayers[0].waitFor(m => m.type === 'state' && m.state.game === 'hotseat', 3000, 'hotseat state');
  await sleep(350);
  const hHot = hPlayers.find(c => c.playerId === hPlayers[0].lastState.hotSeatId);
  const hAsker = hPlayers.find(c => c.playerId === hPlayers[0].lastState.askerId);
  check(!!hHot.lastState.word && !!hHot.lastState.word.name, 'hot seat sees the secret word');
  check(!!hSpec.lastState.word, 'spectator sees the secret word');
  check(hAsker.lastState.word === undefined
    && !JSON.stringify(hAsker.lastState).includes(hHot.lastState.word.name),
    'asker never receives the secret word');
  const hPub = JSON.stringify(hDisp.lastState || {});
  check(hDisp.lastState && hDisp.lastState.game === 'hotseat' && !hPub.includes('.jpg')
    && !hPub.includes(hHot.lastState.word.name),
    'host screen report has NO word and NO picture');
  check(!!hHot.lastState.timerEndsAt, 'seat timer running');
  // interrogation: ask -> evade -> ask -> yes -> wrong guess -> correct guess = OUT
  hAsker.action('ask', { text: 'هل هو إنسان؟' });
  await sleep(250);
  check(hHot.lastState.pending && hHot.lastState.pending.kind === 'question', 'question pending for hot seat');
  hHot.action('answer', { answer: 'evade' });
  await sleep(250);
  check(hHot.lastState.questionLog[0].answer === 'evade', 'evasion logged (مراوغة)');
  const hAsker2 = hPlayers.find(c => c.playerId === hHot.lastState.askerId);
  hAsker2.action('ask', { text: 'هل هو إنسان؟' }); // duplicate
  const hDupErr = await hAsker2.waitFor(m => m.type === 'error' && /اتسأل/.test(m.message), 3000, 'hotseat duplicate rejected').catch(() => null);
  check(!!hDupErr, 'duplicate question rejected in hot seat');
  hAsker2.action('guess', { text: 'تخمين غلط أكيد' });
  await sleep(300);
  check(hHot.lastState.phase === 'playing'
    && hHot.lastState.players.find(p => p.id === hAsker2.playerId).guessesLeft === 0,
    'wrong guess burns the asker guess, seat continues');
  const hAsker3 = hPlayers.find(c => c.playerId === hHot.lastState.askerId);
  hAsker3.action('guess', { text: hHot.lastState.word.name });
  await sleep(350);
  check(hHot.lastState.phase === 'seatOver' && hHot.lastState.seatResult.outcome === 'caught'
    && hHot.lastState.players.find(p => p.id === hHot.playerId).out === true
    && hHot.lastState.players.find(p => p.id === hAsker3.playerId).score === 50,
    'correct guess: hot seat OUT, guesser +50');
  check(hDisp.lastState.revealed && hDisp.lastState.revealed.name === hHot.lastState.word.name,
    'word revealed on host screen only after seat ends');
  // next seat from the display, then pause/resume the seat timer
  hDisp.send({ type: 'displayNextRound' });
  await sleep(400);
  check(hHot.lastState.phase === 'playing' && hHot.lastState.hotSeatId !== hHot.playerId,
    'display advanced to next seat');
  const hHot2 = hPlayers.find(c => c.playerId === hHot.lastState.hotSeatId);
  hHot2.action('pauseTimer'); // host player? no host player here (display room) -> refused for non-host
  await sleep(250);
  check(!!hHot.lastState.timerEndsAt, 'non-host cannot pause seat timer');
  hDisp.send({ type: 'displayBackToLobby' });
  await sleep(350);
  check(hDisp.lastLobby && hDisp.lastLobby.inGame === false, 'display returned hotseat room to lobby');

  // ---------- Drop a Card flow (نزّل كارت لو عليك) ----------
  console.log('Drop a Card flow:');
  check(indexHtml.includes('createDropcardBtn') && indexHtml.includes('screen-dropcard'),
    'home has Drop a Card create button + screen');
  check(hostHtml.includes('data-create-game="dropcard"') && hostHtml.includes('hostDropcard'),
    'host display can create a Drop a Card room + has its report view');
  const dcDisp = new Client('DCDisplay'); await dcDisp.connect();
  dcDisp.send({ type: 'displayCreate', game: 'dropcard' });
  await dcDisp.waitFor(m => m.type === 'displayCreated', 3000, 'dropcard displayCreated');
  const dcPlayers = [];
  for (const nm of ['مارو', 'يوسف', 'عمر', 'كريم']) {
    const c = new Client(nm); await c.connect();
    c.send({ type: 'join', code: dcDisp.code, name: nm, role: 'player' });
    await c.waitFor(m => m.type === 'joined', 3000, 'dropcard join ' + nm);
    dcPlayers.push(c);
  }
  const dcSpec = new Client('DCSpec'); await dcSpec.connect();
  dcSpec.send({ type: 'join', code: dcDisp.code, name: 'مشاهد', role: 'spectator' });
  await dcSpec.waitFor(m => m.type === 'joined', 3000, 'dropcard spectator joined');
  dcDisp.send({ type: 'displaySetOptions', options: { startCards: 2, storySeconds: 0, voteSeconds: 0 } });
  await sleep(250);
  check(dcDisp.lastLobby.options.startCards === 2, 'display set dropcard options (2 start cards)');
  dcDisp.send({ type: 'displayStart' });
  await dcPlayers[0].waitFor(m => m.type === 'state' && m.state.game === 'dropcard', 3000, 'dropcard state');
  await sleep(300);
  const dcTurn = dcPlayers.find(c => c.playerId === dcPlayers[0].lastState.turnId);
  check(dcTurn.lastState.suggestions.length === 3 && dcTurn.lastState.players.every(p => p.cards === 2),
    'turn player gets 3 bank suggestions, everyone starts with 2 cards');
  check(dcDisp.lastState && dcDisp.lastState.game === 'dropcard' && dcDisp.lastState.phase === 'prompt',
    'host screen shows dropcard report');
  dcTurn.action('setPrompt', { text: 'اتخانقت مع دكتور في الكلية قبل كده' });
  await sleep(250);
  check(dcTurn.lastState.phase === 'claim' && dcDisp.lastState.prompt.includes('دكتور'),
    'prompt set, claim phase, visible on host screen');
  const dcOthers = dcPlayers.filter(c => c !== dcTurn);
  dcOthers[0].action('declare', { me: false });
  await sleep(200);
  dcOthers[0].action('declare', { me: true }); // locked: مش عليّا cannot change
  const dcLockErr = await dcOthers[0].waitFor(m => m.type === 'error' && /مينفعش يتغير/.test(m.message), 3000, 'declaration locked').catch(() => null);
  check(!!dcLockErr, 'مش عليّا declaration is locked');
  dcOthers[1].action('declare', { me: true });
  await sleep(200);
  check(dcTurn.lastState.players.find(p => p.id === dcOthers[1].playerId).cards === 1,
    'أنا drops a card (2 -> 1)');
  dcOthers[2].action('declare', { me: false });
  await sleep(300);
  check(dcTurn.lastState.phase === 'story' && dcTurn.lastState.storytellerId === dcOthers[1].playerId,
    'story phase for the claimant');
  dcOthers[1].action('finishStory', { text: 'خناقة على الدرجات' });
  await sleep(250);
  check(dcTurn.lastState.phase === 'vote', 'vote phase after story');
  dcTurn.action('vote', { convincing: true });
  dcOthers[0].action('vote', { convincing: true });
  await sleep(200);
  check(dcTurn.lastState.phase === 'vote', 'waiting for last vote');
  dcOthers[2].action('vote', { convincing: false });
  await sleep(350);
  check(dcTurn.lastState.players.find(p => p.id === dcOthers[1].playerId).cards === 2
    && dcTurn.lastState.phase === 'prompt' && dcTurn.lastState.round === 2,
    'majority yes: card returned, next round, turn rotated');
  check(dcDisp.lastState.history.length === 1 && dcDisp.lastState.history[0].results[0].convincing === true,
    'round + vote recorded in host-screen report');
  dcDisp.send({ type: 'displayBackToLobby' });
  await sleep(350);
  check(dcDisp.lastLobby && dcDisp.lastLobby.inGame === false, 'display returned dropcard room to lobby');


  // ---------- «لا تنكشف» flow ----------
  console.log('Hidden (لا تنكشف) flow:');
  check(indexHtml.includes('createHiddenBtn') && indexHtml.includes('screen-hidden'),
    'home has لا تنكشف create button + screen');
  check(hostHtml.includes('data-create-game="hidden"') && hostHtml.includes('hostHidden'),
    'host display can create a لا تنكشف room + has its report view');
  const hdDisp = new Client('HDDisplay'); await hdDisp.connect();
  hdDisp.send({ type: 'displayCreate', game: 'hidden' });
  await hdDisp.waitFor(m => m.type === 'displayCreated', 3000, 'hidden displayCreated');
  const hdPlayers = [];
  for (const nm of ['مارو', 'يوسف', 'عمر', 'كريم']) {
    const c = new Client(nm); await c.connect();
    c.send({ type: 'join', code: hdDisp.code, name: nm, role: 'player' });
    await c.waitFor(m => m.type === 'joined', 3000, 'hidden join ' + nm);
    hdPlayers.push(c);
  }
  const hdSpec = new Client('HDSpec'); await hdSpec.connect();
  hdSpec.send({ type: 'join', code: hdDisp.code, name: 'مشاهد', role: 'spectator' });
  await hdSpec.waitFor(m => m.type === 'joined', 3000, 'hidden spectator joined');
  check((hdDisp.lastLobby.hiddenCategories || []).length === 11, 'lobby offers random + 10 question categories');
  hdDisp.send({ type: 'displaySetOptions', options: { totalRounds: 1, category: 'food', discussSeconds: 0, voteSeconds: 0 } });
  await sleep(250);
  check(hdDisp.lastLobby.options.category === 'food' && hdDisp.lastLobby.options.totalRounds === 1,
    'display set hidden options (food, 1 round)');
  hdDisp.send({ type: 'displayStart' });
  await hdPlayers[0].waitFor(m => m.type === 'state' && m.state.game === 'hidden', 3000, 'hidden state');
  await sleep(300);
  const hdQuestions = hdPlayers.map(c => c.lastState.yourQuestion);
  check(hdQuestions.every(q => !!q), 'every player got a question on their phone');
  const hdCounts = {};
  for (const q of hdQuestions) hdCounts[q] = (hdCounts[q] || 0) + 1;
  const hdSorted = Object.values(hdCounts).sort((x, y) => y - x);
  check(hdSorted[0] === 3 && hdSorted[1] === 1, 'exactly one player got a different question (3 vs 1)');
  const hdOddQ = Object.keys(hdCounts).find(q => hdCounts[q] === 1);
  const hdOdd = hdPlayers[hdQuestions.indexOf(hdOddQ)];
  check(!JSON.stringify(hdDisp.lastState).includes(hdOddQ), 'odd question never reaches the host screen');
  check(hdDisp.lastState.oddId === null && hdSpec.lastState.yourQuestion === null,
    'odd owner secret; spectator sees no question');
  hdPlayers[0].action('answer', { text: 'إجابة أولى' });
  await sleep(250);
  check(Object.keys(hdDisp.lastState.answers).length === 0, 'answers hidden until everyone answered');
  for (const c of hdPlayers.slice(1)) c.action('answer', { text: 'إجابة ' + c.name });
  await sleep(350);
  check(hdPlayers[0].lastState.phase === 'discuss' && Object.keys(hdDisp.lastState.answers).length === 4,
    'answers revealed together on phones + host screen');
  hdDisp.send({ type: 'displayNextRound' }); // discuss -> vote
  await sleep(300);
  check(hdPlayers[0].lastState.phase === 'vote', 'display advanced discussion to vote');
  for (const c of hdPlayers) {
    const target = c === hdOdd ? hdPlayers.find(x => x !== hdOdd) : hdOdd;
    c.action('vote', { targetId: target.playerId });
  }
  await sleep(400);
  check(hdPlayers[0].lastState.phase === 'reveal' && hdPlayers[0].lastState.lastResult.caught === true,
    'odd one caught by the vote');
  check(hdDisp.lastState.oddId === hdOdd.playerId && hdDisp.lastState.oddQuestion === hdOddQ,
    'odd question + owner revealed on host screen after the vote');
  check(hdPlayers.filter(c => c !== hdOdd).every(c => c.lastState.players.find(p => p.id === c.playerId).score === 50),
    'correct voters scored +50');
  hdDisp.send({ type: 'displayNextRound' }); // reveal -> match over (1 round)
  await sleep(350);
  check(hdPlayers[0].lastState.phase === 'matchOver', 'match over after the only round');
  hdDisp.send({ type: 'displayBackToLobby' });
  await sleep(350);
  check(hdDisp.lastLobby && hdDisp.lastLobby.inGame === false, 'display returned hidden room to lobby');

  server.kill();
  console.log(failures === 0 ? '\nSMOKE TEST PASSED' : `\nSMOKE TEST FAILED (${failures})`);
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error('SMOKE ERROR:', e.message); process.exit(1); });
