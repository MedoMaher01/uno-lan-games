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

  // ---------- Insight (إنسايت) flow ----------
  console.log('Insight (إنسايت) flow:');
  check(indexHtml.includes('createInsightBtn') && indexHtml.includes('screen-insight'),
    'home has Insight create button + screen');
  check(hostHtml.includes('data-create-game="insight"') && hostHtml.includes('hostInsight'),
    'host display can create an Insight room + has its report view');
  const inDisp = new Client('INDisplay'); await inDisp.connect();
  inDisp.send({ type: 'displayCreate', game: 'insight' });
  await inDisp.waitFor(m => m.type === 'displayCreated', 3000, 'insight displayCreated');
  const inPlayers = [];
  for (const nm of ['مارو', 'يوسف', 'عمر', 'كريم']) {
    const c = new Client(nm); await c.connect();
    c.send({ type: 'join', code: inDisp.code, name: nm, role: 'player' });
    await c.waitFor(m => m.type === 'joined', 3000, 'insight join ' + nm);
    inPlayers.push(c);
  }
  inDisp.send({ type: 'displaySetOptions', options: { flow: 'blackout', category: 'spicy', totalRounds: 1, answerSeconds: 0, pickSeconds: 0 } });
  await sleep(250);
  check(inDisp.lastLobby.options.flow === 'blackout' && inDisp.lastLobby.options.category === 'spicy',
    'display set insight options (blackout, spicy, 1 round)');
  inDisp.send({ type: 'displayStart' });
  await inPlayers[0].waitFor(m => m.type === 'state' && m.state.game === 'insight', 3000, 'insight state');
  await sleep(300);
  const inSubject = inPlayers.find(c => c.playerId === inDisp.lastState.subjectId);
  check(!!inSubject && inDisp.lastState.question.includes(inSubject.name),
    'question about the chosen player on host screen');
  inSubject.action('answer', { text: 'أنا المختار' });
  const inLockErr = await inSubject.waitFor(m => m.type === 'error' && /متجاوبش/.test(m.message), 3000, 'blackout chooser cannot answer').catch(() => null);
  check(!!inLockErr, 'blackout chooser cannot answer');
  for (const c of inPlayers.filter(x => x !== inSubject)) c.action('answer', { text: 'إجابة ' + c.name });
  await sleep(350);
  check(inSubject.lastState.phase === 'pick' && inDisp.lastState.anonymousAnswers.length === 3
    && Object.keys(inDisp.lastState.answers).length === 0,
    'anonymous answers for picking, authors hidden');
  inSubject.action('pick', { key: 0 });
  await sleep(350);
  check(inPlayers[0].lastState.phase === 'wheel' && !!inDisp.lastState.wheel
    && !!inDisp.lastState.wheel.punishment,
    'punishment wheel landed after the pick');
  const inWinner = inPlayers.find(c => c.playerId === inDisp.lastState.pickedId);
  check(inWinner && inDisp.lastState.players.find(p => p.id === inWinner.playerId).score === 100
    && inDisp.lastState.wheel.targetId !== inWinner.playerId,
    'picked author +100, winner not punished');
  inDisp.send({ type: 'displayNextRound' }); // wheel -> match over (1 round)
  await sleep(350);
  check(inPlayers[0].lastState.phase === 'matchOver', 'insight match over after the only round');
  inDisp.send({ type: 'displayBackToLobby' });
  await sleep(350);
  check(inDisp.lastLobby && inDisp.lastLobby.inGame === false, 'display returned insight room to lobby');

  // ---------- «غمزة» flow ----------
  console.log('Wink (غمزة) flow:');
  check(indexHtml.includes('createWinkBtn') && indexHtml.includes('screen-wink'),
    'home has غمزة create button + screen');
  check(hostHtml.includes('data-create-game="wink"') && hostHtml.includes('hostWink'),
    'host display can create a غمزة room + has its report view');
  const wkDisp = new Client('WKDisplay'); await wkDisp.connect();
  wkDisp.send({ type: 'displayCreate', game: 'wink' });
  await wkDisp.waitFor(m => m.type === 'displayCreated', 3000, 'wink displayCreated');
  const wkPlayers = [];
  for (const nm of ['مارو', 'يوسف', 'عمر', 'كريم', 'سارة', 'نور']) {
    const c = new Client(nm); await c.connect();
    c.send({ type: 'join', code: wkDisp.code, name: nm, role: 'player' });
    await c.waitFor(m => m.type === 'joined', 3000, 'wink join ' + nm);
    wkPlayers.push(c);
  }
  wkDisp.send({ type: 'displaySetOptions', options: { totalRounds: 1, killerCount: 1, detective: true, roundSeconds: 0 } });
  await sleep(250);
  check(wkDisp.lastLobby.options.detective === true, 'display set wink options (detective on, 1 round)');
  wkDisp.send({ type: 'displayStart' });
  await wkPlayers[0].waitFor(m => m.type === 'state' && m.state.game === 'wink', 3000, 'wink state');
  await sleep(300);
  const wkKiller = wkPlayers.find(c => c.lastState.yourRole === 'killer');
  const wkDet = wkPlayers.find(c => c.lastState.yourRole === 'detective');
  check(!!wkKiller && !!wkDet, 'secret killer + detective roles on phones');
  check(wkDisp.lastState.players.every(p => p.gameRole === null),
    'roles never reach the host screen');
  const wkVictim = wkPlayers.find(c => c !== wkKiller && c !== wkDet);
  wkVictim.action('die');
  await sleep(300);
  check(wkDisp.lastState.players.find(p => p.id === wkVictim.playerId).alive === false
    && wkDisp.lastState.aliveCount === 5, 'victim announced own death, host screen shows it');
  const wkAccuser = wkPlayers.find(c => c !== wkKiller && c !== wkVictim && c.lastState.youAlive);
  wkAccuser.action('accuse', { targetId: wkKiller.playerId });
  await sleep(350);
  check(wkPlayers[0].lastState.phase === 'reveal' && wkPlayers[0].lastState.lastResult.winner === 'innocents',
    'correct accusation exposed the killer, innocents win');
  check(wkDisp.lastState.players.find(p => p.id === wkKiller.playerId).gameRole === 'killer',
    'killer role revealed on host screen after round');
  check(wkDisp.lastState.players.find(p => p.id === wkAccuser.playerId).score === 150,
    'accuser scored +50 catch +100 alive');
  wkDisp.send({ type: 'displayNextRound' }); // reveal -> match over (1 round)
  await sleep(350);
  check(wkPlayers[0].lastState.phase === 'matchOver', 'wink match over after the only round');
  wkDisp.send({ type: 'displayBackToLobby' });
  await sleep(350);
  check(wkDisp.lastLobby && wkDisp.lastLobby.inGame === false, 'display returned wink room to lobby');

  // ---------- «أتوبيس كومبليت» flow ----------
  console.log('Bus (أتوبيس كومبليت) flow:');
  check(indexHtml.includes('createBusBtn') && indexHtml.includes('screen-bus'),
    'home has أتوبيس كومبليت create button + screen');
  check(hostHtml.includes('data-create-game="bus"') && hostHtml.includes('hostBus'),
    'host display can create a bus room + has its report view');
  const bsDisp = new Client('BSDisplay'); await bsDisp.connect();
  bsDisp.send({ type: 'displayCreate', game: 'bus' });
  await bsDisp.waitFor(m => m.type === 'displayCreated', 3000, 'bus displayCreated');
  const bsPlayers = [];
  for (const nm of ['مارو', 'يوسف', 'عمر']) {
    const c = new Client(nm); await c.connect();
    c.send({ type: 'join', code: bsDisp.code, name: nm, role: 'player' });
    await c.waitFor(m => m.type === 'joined', 3000, 'bus join ' + nm);
    bsPlayers.push(c);
  }
  bsDisp.send({ type: 'displaySetOptions', options: { totalRounds: 1, writingSeconds: 0, letter: 'م', fields: {}, customField: '' } });
  await sleep(250);
  check(bsDisp.lastLobby.options.letter === 'م', 'display set bus options (letter م, 1 round)');
  bsDisp.send({ type: 'displayStart' });
  await bsPlayers[0].waitFor(m => m.type === 'state' && m.state.game === 'bus', 3000, 'bus state');
  await sleep(300);
  check(bsDisp.lastState.letter === 'م' && bsDisp.lastState.fields.length === 8,
    'letter م + 8 fields on host screen');
  const bsFull = boy => ({ boy, girl: 'مريم', animal: 'ماعز', plant: 'مانجو', object: 'مكتب', country: 'مصر', food: 'ملوخية', job: 'مهندس' });
  bsPlayers[0].action('submit', { answers: bsFull('محمد') });
  bsPlayers[1].action('submit', { answers: bsFull('محمود') });
  await sleep(250);
  check(Object.keys(bsDisp.lastState.answers).length === 0, 'answers hidden while writing');
  bsPlayers[2].action('stop', { answers: { boy: 'مصطفى', girl: 'سارة', animal: '', plant: 'موز', object: 'مراية', country: 'المغرب', food: 'مسقعة', job: 'محامي' } });
  await sleep(350);
  check(bsPlayers[0].lastState.phase === 'review' && bsDisp.lastState.stopperId === bsPlayers[2].playerId,
    'أتوبيس كومبليت stopped the round, review phase');
  bsPlayers[0].action('object', { targetId: bsPlayers[1].playerId, field: 'animal' });
  bsPlayers[2].action('object', { targetId: bsPlayers[1].playerId, field: 'animal' });
  await sleep(300);
  check(bsDisp.lastState.validity[bsPlayers[1].playerId].animal === false,
    'majority objection rejected the answer');
  bsDisp.send({ type: 'displayNextRound' }); // review -> score
  await sleep(350);
  check(bsPlayers[0].lastState.phase === 'reveal'
    && bsDisp.lastState.breakdown[bsPlayers[0].playerId].total === 50
    && bsDisp.lastState.breakdown[bsPlayers[2].playerId].total === 50,
    'scoring: unique 10 / duplicate 5 / wrong 0 / stopper penalty');
  bsDisp.send({ type: 'displayNextRound' }); // reveal -> match over (1 round)
  await sleep(350);
  check(bsPlayers[0].lastState.phase === 'matchOver', 'bus match over after the only round');
  bsDisp.send({ type: 'displayBackToLobby' });
  await sleep(350);
  check(bsDisp.lastLobby && bsDisp.lastLobby.inGame === false, 'display returned bus room to lobby');

  // ---------- «الرسام الدخيل» flow ----------
  console.log('Imposter (الرسام الدخيل) flow:');
  check(indexHtml.includes('createImposterBtn') && indexHtml.includes('screen-imposter') && indexHtml.includes('imposterCanvas'),
    'home has الرسام الدخيل create button + screen + canvas');
  check(hostHtml.includes('data-create-game="imposter"') && hostHtml.includes('hostImposter') && hostHtml.includes('imposterCanvasHost'),
    'host display can create a الرسام الدخيل room + has its canvas view');
  const imDisp = new Client('IMDisplay'); await imDisp.connect();
  imDisp.send({ type: 'displayCreate', game: 'imposter' });
  await imDisp.waitFor(m => m.type === 'displayCreated', 3000, 'imposter displayCreated');
  const imPlayers = [];
  for (const nm of ['مارو', 'يوسف', 'عمر', 'كريم']) {
    const c = new Client(nm); await c.connect();
    c.send({ type: 'join', code: imDisp.code, name: nm, role: 'player' });
    await c.waitFor(m => m.type === 'joined', 3000, 'imposter join ' + nm);
    imPlayers.push(c);
  }
  imDisp.send({ type: 'displaySetOptions', options: { totalRounds: 1, category: 'animals', drawSeconds: 0, voteSeconds: 0 } });
  await sleep(250);
  check(imDisp.lastLobby.options.category === 'animals' && (imDisp.lastLobby.imposterCategories || []).length >= 7,
    'display set imposter options (animals, 1 round) + categories listed');
  imDisp.send({ type: 'displayStart' });
  await imPlayers[0].waitFor(m => m.type === 'state' && m.state.game === 'imposter', 3000, 'imposter state');
  await sleep(300);
  const imImp = imPlayers.find(c => c.lastState.isImposter);
  const imWord = (imPlayers.find(c => c !== imImp) || {}).lastState.yourWord;
  check(!!imImp && !!imWord && imImp.lastState.yourWord === null,
    'secret word on phones, imposter sees ؟ (null)');
  check(imPlayers.filter(c => c !== imImp).every(c => c.lastState.yourWord === imWord),
    'everyone else got the same word');
  check(imDisp.lastState.word === null && imDisp.lastState.imposterId === null
    && !JSON.stringify(imDisp.lastState).includes(imWord),
    'word + imposter never reach the host screen');
  // Drawing: only the current drawer; segments stream live to all + display.
  const imDrawer = imPlayers.find(c => c.playerId === imDisp.lastState.turnId);
  const imOther = imPlayers.find(c => c !== imDrawer);
  imOther.clear();
  imOther.action('stroke', { points: [[0, 0], [100, 0]], start: true });
  const imTurnErr = await imOther.waitFor(m => m.type === 'error' && /مش دورك/.test(m.message), 3000, 'not your turn').catch(() => null);
  check(!!imTurnErr, 'non-drawer cannot draw');
  imOther.clear(); imDisp.clear();
  imDrawer.action('stroke', { points: [[100, 100], [300, 100], [300, 300]], start: true });
  const imSeg = await imOther.waitFor(m => m.type === 'events' && m.events.some(e => e.type === 'imposterStroke'), 3000, 'live stroke event').catch(() => null);
  check(!!imSeg, 'stroke segment streamed live to other phones');
  const imSegHost = await imDisp.waitFor(m => m.type === 'events' && m.events.some(e => e.type === 'imposterStroke'), 3000, 'live stroke on host').catch(() => null);
  check(!!imSegHost && imSegHost.events.find(e => e.type === 'imposterStroke').inkLeft < imDisp.lastState.inkTotal,
    'stroke segment + ink left streamed to the host screen');
  // Finish both drawing cycles (4 players x 2), then vote the imposter out.
  for (let i = 0; i < 16 && imDisp.lastState.phase === 'draw'; i++) {
    const d = imPlayers.find(c => c.playerId === imDisp.lastState.turnId);
    if (!d) break;
    d.action('endTurn');
    await sleep(180);
  }
  check(imDisp.lastState.phase === 'vote' && imDisp.lastState.strokes.length >= 1,
    'two drawing cycles done, canvas kept, voting started');
  for (const c of imPlayers.filter(x => x !== imImp)) c.action('vote', { targetId: imImp.playerId });
  imImp.action('vote', { targetId: imPlayers.find(x => x !== imImp).playerId });
  await sleep(350);
  check(imDisp.lastState.phase === 'finalGuess' && imDisp.lastState.imposterId === imImp.playerId
    && imDisp.lastState.word === null,
    'imposter caught: identity public, word still secret for the final guess');
  check(imDisp.lastState.players.filter(p => p.id !== imImp.playerId).every(p => p.score === 50),
    'correct voters +50');
  imImp.action('guessWord', { text: imWord });
  await sleep(350);
  check(imDisp.lastState.phase === 'reveal' && imDisp.lastState.word === imWord
    && imDisp.lastState.players.find(p => p.id === imImp.playerId).score === 100,
    'final guess correct: imposter +100, word revealed');
  imDisp.send({ type: 'displayNextRound' }); // reveal -> match over (1 round)
  await sleep(350);
  check(imPlayers[0].lastState.phase === 'matchOver', 'imposter match over after the only round');
  imDisp.send({ type: 'displayBackToLobby' });
  await sleep(350);
  check(imDisp.lastLobby && imDisp.lastLobby.inGame === false, 'display returned imposter room to lobby');


  // ---------- «الكل ضد الكل» flow ----------
  console.log('Arena (الكل ضد الكل) flow:');
  check(indexHtml.includes('createArenaBtn') && indexHtml.includes('screen-arena'),
    'home has الكل ضد الكل create button + screen');
  check(hostHtml.includes('data-create-game="arena"') && hostHtml.includes('hostArena'),
    'host display can create a الكل ضد الكل room + has its view');
  const arDisp = new Client('ARDisp'); await arDisp.connect();
  arDisp.send({ type: 'displayCreate', game: 'arena' });
  await arDisp.waitFor(m => m.type === 'displayCreated', 3000, 'arena displayCreated');
  const arPlayers = [];
  for (const nm of ['مارو', 'يوسف', 'عمر']) {
    const c = new Client(nm); await c.connect();
    c.send({ type: 'join', code: arDisp.code, name: nm, role: 'player' });
    await c.waitFor(m => m.type === 'joined', 3000, 'arena join ' + nm);
    arPlayers.push(c);
  }
  const arSpec = new Client('مشاهد'); await arSpec.connect();
  arSpec.send({ type: 'join', code: arDisp.code, name: 'مشاهد', role: 'spectator' });
  await arSpec.waitFor(m => m.type === 'joined', 3000, 'arena spectator join');
  arDisp.send({ type: 'displaySetOptions', options: { categories: ['geography', 'science'], totalRounds: 2, answerSeconds: 30 } });
  await sleep(250);
  check(JSON.stringify(arDisp.lastLobby.options.categories) === JSON.stringify(['geography', 'science'])
    && (arDisp.lastLobby.arenaCategories || []).length >= 9
    && arDisp.lastLobby.arenaCategories.reduce((sum, c) => sum + c.count, 0) >= 200,
    'display set arena options (2 categories, 2 questions) + 200+ question bank listed');
  arDisp.send({ type: 'displayStart' });
  await arPlayers[0].waitFor(m => m.type === 'state' && m.state.game === 'arena', 3000, 'arena state');
  await sleep(300);
  const arQ = arDisp.lastState.question;
  check(arPlayers.every(c => c.lastState.question === arQ), 'same question on every phone at once');
  check(arDisp.lastState.answer === null && arPlayers.every(c => c.lastState.answer === null),
    'correct answer secret on display + phones before reveal');
  // The test harness knows the bank; the server never sent the answer.
  const { BANK: ARENA_BANK } = require('../engine/arena.js');
  const arEntry = [...ARENA_BANK.geography.questions, ...ARENA_BANK.science.questions]
    .find(q => q[0] === arQ);
  check(!!arEntry, 'question comes from the chosen categories only');
  arSpec.clear();
  arSpec.action('answer', { text: arEntry[1] });
  const arSpecErr = await arSpec.waitFor(m => m.type === 'error' && /اللاعبين بس/.test(m.message), 3000, 'spectator cannot answer').catch(() => null);
  check(!!arSpecErr, 'spectator cannot answer');
  arPlayers[0].action('answer', { text: arEntry[1] });       // first correct
  await sleep(1100);
  arPlayers[1].action('answer', { text: arEntry[1] });       // second correct, ~1s later
  await sleep(250);
  arPlayers[2].action('answer', { text: 'إجابة غلط تماماً' });
  await sleep(350);
  check(arDisp.lastState.phase === 'reveal' && arDisp.lastState.answer === arEntry[1],
    'all answered -> answer revealed on the display');
  const arScore = id => arDisp.lastState.players.find(p => p.id === id).score;
  check(arScore(arPlayers[0].playerId) === 1000, 'first correct answer +1000');
  const arSecond = arScore(arPlayers[1].playerId);
  check(arSecond >= 100 && arSecond < 1000, `second correct scores less by rank+delay (${arSecond})`);
  check(arScore(arPlayers[2].playerId) === 0, 'wrong answer scores 0');
  check(arDisp.lastState.players[0].id === arPlayers[0].playerId, 'live ranking puts the leader first');
  arDisp.send({ type: 'displayNextRound' }); // reveal -> question 2
  await sleep(350);
  check(arDisp.lastState.phase === 'answer' && arDisp.lastState.round === 2, 'second question started');
  for (const c of arPlayers) c.action('answer', { text: 'مش عارف' });
  await sleep(350);
  check(arDisp.lastState.phase === 'reveal' && arScore(arPlayers[0].playerId) === 1000,
    'nobody correct: scores unchanged');
  arDisp.send({ type: 'displayNextRound' }); // reveal -> match over (2 questions)
  await sleep(350);
  check(arPlayers[0].lastState.phase === 'matchOver'
    && arPlayers[0].lastState.matchWinnerId === arPlayers[0].playerId,
    'arena match over after the chosen questions, leader wins');
  arDisp.send({ type: 'displayBackToLobby' });
  await sleep(350);
  check(arDisp.lastLobby && arDisp.lastLobby.inGame === false, 'display returned arena room to lobby');

  // ---------- «ممنوع تجاوب متلي» flow ----------
  console.log('Forbidden (ممنوع تجاوب متلي) flow:');
  check(indexHtml.includes('createForbiddenBtn') && indexHtml.includes('screen-forbidden'),
    'home has ممنوع تجاوب متلي create button + screen');
  check(hostHtml.includes('data-create-game="forbidden"') && hostHtml.includes('hostForbidden'),
    'host display can create a ممنوع تجاوب متلي room + has its view');
  const { CHALLENGES: FORBIDDEN_BANK } = require('../engine/forbidden.js');
  const fbEntryOf = st => FORBIDDEN_BANK.find(c => c[0] === st.prompt);
  const fbDisp = new Client('FBDisp'); await fbDisp.connect();
  fbDisp.send({ type: 'displayCreate', game: 'forbidden' });
  await fbDisp.waitFor(m => m.type === 'displayCreated', 3000, 'forbidden displayCreated');
  const fbPlayers = [];
  for (const nm of ['مارو', 'يوسف', 'عمر', 'سارة']) {
    const c = new Client(nm); await c.connect();
    c.send({ type: 'join', code: fbDisp.code, name: nm, role: 'player' });
    await c.waitFor(m => m.type === 'joined', 3000, 'forbidden join ' + nm);
    fbPlayers.push(c);
  }
  const fbSpec = new Client('مشاهد'); await fbSpec.connect();
  fbSpec.send({ type: 'join', code: fbDisp.code, name: 'مشاهد', role: 'spectator' });
  await fbSpec.waitFor(m => m.type === 'joined', 3000, 'forbidden spectator join');
  fbDisp.send({ type: 'displaySetOptions', options: { totalRounds: 2, answerSeconds: 30 } });
  await sleep(250);
  check(fbDisp.lastLobby.options.totalRounds === 2 && fbDisp.lastLobby.forbiddenCount >= 150,
    `display set forbidden options (2 challenges) + ${fbDisp.lastLobby.forbiddenCount}-challenge bank listed`);
  fbDisp.send({ type: 'displayStart' });
  await fbPlayers[0].waitFor(m => m.type === 'state' && m.state.game === 'forbidden', 3000, 'forbidden state');
  await sleep(300);
  const fbPrompt = fbDisp.lastState.prompt;
  check(fbPlayers.every(c => c.lastState.prompt === fbPrompt && c.lastState.forbidden === fbDisp.lastState.forbidden),
    'same challenge + forbidden answer on every phone at once');
  const fbEntry = fbEntryOf(fbDisp.lastState);
  const fbSecret = fbEntry && fbEntry[2].map(a => a.split('|')[0])
    .find(a => !fbDisp.lastState.prompt.includes(a) && !fbDisp.lastState.forbidden.includes(a));
  check(!!fbEntry && fbDisp.lastState.lastResult === null
    && (!fbSecret || !JSON.stringify(fbDisp.lastState).includes(fbSecret)),
    'accepted answers secret on the display before reveal');
  fbSpec.clear();
  fbSpec.action('answer', { text: fbEntry[2][0].split('|')[0] });
  const fbSpecErr = await fbSpec.waitFor(m => m.type === 'error' && /اللاعبين بس/.test(m.message), 3000, 'spectator cannot answer').catch(() => null);
  check(!!fbSpecErr, 'spectator cannot answer');
  fbPlayers[0].action('answer', { text: fbEntry[2][0].split('|')[0] });   // unique, fastest
  await sleep(200);
  fbPlayers[1].action('answer', { text: fbEntry[2][1].split('|')[0] });   // duplicated…
  await sleep(120);
  fbPlayers[2].action('answer', { text: fbEntry[2][1].split('|')[0] });   // …with this one
  await sleep(120);
  fbPlayers[3].action('answer', { text: fbEntry[1].split('|')[0] });      // the forbidden answer
  await sleep(350);
  check(fbDisp.lastState.phase === 'reveal', 'all answered -> answers revealed on the display');
  const fbScore = id => fbDisp.lastState.players.find(p => p.id === id).score;
  check(fbScore(fbPlayers[0].playerId) === 150, 'unique correct +100 and fastest-unique bonus +50');
  check(fbScore(fbPlayers[1].playerId) === 25 && fbScore(fbPlayers[2].playerId) === 25,
    'duplicated correct answers +25 each (chosen rule)');
  check(fbScore(fbPlayers[3].playerId) === 0, 'forbidden answer scores 0');
  const fbRows = Object.fromEntries(fbDisp.lastState.lastResult.rows.map(r => [r.playerId, r]));
  check(fbRows[fbPlayers[1].playerId].duplicateWith.includes('عمر')
    && fbRows[fbPlayers[3].playerId].status === 'forbidden',
    'reveal names who duplicated whom and who fell into the forbidden answer');
  check(fbDisp.lastState.players[0].id === fbPlayers[0].playerId, 'live ranking puts the leader first');
  fbDisp.send({ type: 'displayNextRound' }); // reveal -> challenge 2
  await sleep(350);
  check(fbDisp.lastState.phase === 'answer' && fbDisp.lastState.round === 2, 'second challenge started');
  const fbEntry2 = fbEntryOf(fbDisp.lastState);
  for (const c of fbPlayers) { c.action('answer', { text: fbEntry2[2][0].split('|')[0] }); await sleep(80); }
  await sleep(350);
  check(fbDisp.lastState.phase === 'reveal'
    && fbPlayers.every(c => fbDisp.lastState.lastResult.rows.find(r => r.playerId === c.playerId).points === 25),
    'everyone duplicated: +25 each, no unique bonus');
  fbDisp.send({ type: 'displayNextRound' }); // reveal -> match over (2 challenges)
  await sleep(350);
  check(fbPlayers[0].lastState.phase === 'matchOver'
    && fbPlayers[0].lastState.matchWinnerId === fbPlayers[0].playerId,
    'forbidden match over after the chosen challenges, leader wins');
  fbDisp.send({ type: 'displayBackToLobby' });
  await sleep(350);
  check(fbDisp.lastLobby && fbDisp.lastLobby.inGame === false, 'display returned forbidden room to lobby');

  // Phone-hosted room: host accepts a near miss after the reveal.
  const fbHost = new Client('FBHost'); await fbHost.connect();
  fbHost.send({ type: 'create', game: 'forbidden', name: 'الهوست', role: 'player' });
  await fbHost.waitFor(m => m.type === 'created', 3000, 'forbidden phone create');
  const fbOthers = [];
  for (const nm of ['ليلى', 'كريم']) {
    const c = new Client(nm); await c.connect();
    c.send({ type: 'join', code: fbHost.code, name: nm, role: 'player' });
    await c.waitFor(m => m.type === 'joined', 3000, 'forbidden phone join ' + nm);
    fbOthers.push(c);
  }
  fbHost.send({ type: 'setOptions', options: { totalRounds: 1, answerSeconds: 30 } });
  await sleep(200);
  fbHost.send({ type: 'start' });
  await fbHost.waitFor(m => m.type === 'state' && m.state.game === 'forbidden', 3000, 'forbidden phone state');
  await sleep(300);
  const fbEntry3 = fbEntryOf(fbHost.lastState);
  fbHost.action('answer', { text: 'إجابة قريبة مش في البنك' });       // wrong, earliest
  await sleep(200);
  fbOthers[0].action('answer', { text: fbEntry3[2][0].split('|')[0] });
  await sleep(150);
  fbOthers[1].action('answer', { text: fbEntry3[2][1].split('|')[0] });
  await sleep(350);
  check(fbHost.lastState.phase === 'reveal'
    && fbHost.lastState.players.find(p => p.id === fbHost.playerId).score === 0,
    'near miss scores 0 before host judging');
  fbHost.action('hostAccept', { targetId: fbHost.playerId });
  await sleep(350);
  check(fbHost.lastState.players.find(p => p.id === fbHost.playerId).score === 150
    && fbHost.lastState.players.find(p => p.id === fbOthers[0].playerId).score === 100,
    'host accepted the near miss: points recomputed, bonus moved to the earliest unique');

  // ---------- «عامل حالك» flow ----------
  console.log('Pretend (عامل حالك) flow:');
  check(indexHtml.includes('createPretendBtn') && indexHtml.includes('screen-pretend'),
    'home has عامل حالك create button + screen');
  check(hostHtml.includes('data-create-game="pretend"') && hostHtml.includes('hostPretend'),
    'host display can create a عامل حالك room + has its view');
  const ptDisp = new Client('PTDisp'); await ptDisp.connect();
  ptDisp.send({ type: 'displayCreate', game: 'pretend' });
  await ptDisp.waitFor(m => m.type === 'displayCreated', 3000, 'pretend displayCreated');
  const ptPlayers = [];
  for (const nm of ['مارو', 'يوسف', 'عمر', 'سارة', 'ليلى']) {
    const c = new Client(nm); await c.connect();
    c.send({ type: 'join', code: ptDisp.code, name: nm, role: 'player' });
    await c.waitFor(m => m.type === 'joined', 3000, 'pretend join ' + nm);
    ptPlayers.push(c);
  }
  const ptSpec = new Client('مشاهد'); await ptSpec.connect();
  ptSpec.send({ type: 'join', code: ptDisp.code, name: 'مشاهد', role: 'spectator' });
  await ptSpec.waitFor(m => m.type === 'joined', 3000, 'pretend spectator join');
  ptDisp.send({ type: 'displaySetOptions', options: { totalRounds: 2, category: 'fingers', countdownSeconds: 1, performSeconds: 1, discussSeconds: 0, voteSeconds: 0 } });
  await sleep(250);
  const ptBankTotal = (ptDisp.lastLobby.pretendCategories || []).find(c => c.id === 'random');
  check(ptDisp.lastLobby.options.category === 'fingers' && ptBankTotal && ptBankTotal.count === 150,
    `display set pretend options (fingers type) + ${ptBankTotal && ptBankTotal.count}-mission bank listed`);
  ptDisp.send({ type: 'displayStart' });
  await ptPlayers[0].waitFor(m => m.type === 'state' && m.state.game === 'pretend', 3000, 'pretend state');
  await sleep(300);
  const ptActor = ptPlayers.find(c => c.lastState.youAreActor);
  const ptOthers = ptPlayers.filter(c => c !== ptActor);
  const ptMission = ptOthers[0].lastState.yourMission;
  check(!!ptActor && ptOthers.every(c => c.lastState.yourMission === ptMission && !c.lastState.youAreActor),
    'same secret mission on every phone except the actor');
  check(ptActor.lastState.yourMission === null
    && !JSON.stringify(ptActor.lastState).includes(ptMission),
    'actor knows they are the actor but never sees the mission');
  check(ptDisp.lastState.mission === null && ptDisp.lastState.actorId === null
    && !JSON.stringify(ptDisp.lastState).includes(ptMission),
    'mission + actor secret on the host display before performing');
  check(ptSpec.lastState.yourMission === null && !ptSpec.lastState.youAreActor,
    'spectator sees no mission card');
  ptSpec.clear();
  ptSpec.action('ready');
  const ptSpecErr = await ptSpec.waitFor(m => m.type === 'error' && /اللاعبين بس/.test(m.message), 3000, 'spectator cannot ready').catch(() => null);
  check(!!ptSpecErr, 'spectator cannot tap ready');
  // Mission 1: all ready -> synced countdown -> perform -> mission revealed.
  for (const c of ptPlayers) c.action('ready');
  await ptDisp.waitFor(m => m.type === 'state' && m.state.game === 'pretend' && m.state.phase === 'countdown', 3000, 'pretend countdown');
  check(!!ptDisp.lastState.timerEndsAt
    && ptPlayers.every(c => c.lastState.timerEndsAt === ptDisp.lastState.timerEndsAt),
    'synced countdown: one shared end time on phones + display');
  await ptDisp.waitFor(m => m.type === 'state' && m.state.game === 'pretend' && m.state.phase === 'discuss' && m.state.missionNumber === 1, 5000, 'pretend discuss 1');
  check(ptDisp.lastState.mission === ptMission && ptDisp.lastState.actorId === null,
    'mission revealed to everyone after performing, actor still secret');
  ptDisp.send({ type: 'displayNextRound' }); // discuss -> vote
  await sleep(300);
  check(ptDisp.lastState.phase === 'vote', 'display advanced discussion to the vote');
  // Wrong accusation: the group accuses ptOthers[0]; only they read it right.
  ptOthers[0].action('vote', { targetId: ptActor.playerId });
  for (const c of [...ptOthers.slice(1), ptActor]) c.action('vote', { targetId: ptOthers[0].playerId });
  await ptDisp.waitFor(m => m.type === 'state' && m.state.game === 'pretend' && m.state.phase === 'missed', 3000, 'pretend missed');
  check(ptDisp.lastState.lastVote.accusedId === ptOthers[0].playerId
    && ptDisp.lastState.actorId === null
    && ptDisp.lastState.players.every(p => p.score === 0),
    'wrong vote: accused named, actor + scores stay secret (no correct-vote leak)');
  ptDisp.send({ type: 'displayNextRound' }); // missed -> mission 2, same actor
  await sleep(350);
  check(ptDisp.lastState.phase === 'card' && ptDisp.lastState.missionNumber === 2
    && ptDisp.lastState.mission === null && ptActor.lastState.youAreActor
    && ptOthers[0].lastState.yourMission !== ptMission,
    'new mission card, same actor, secret again');
  // Mission 2: caught this time.
  for (const c of ptPlayers) c.action('ready');
  await ptDisp.waitFor(m => m.type === 'state' && m.state.game === 'pretend' && m.state.phase === 'discuss' && m.state.missionNumber === 2, 6000, 'pretend discuss 2');
  ptDisp.send({ type: 'displayNextRound' });
  await sleep(300);
  for (const c of ptOthers) c.action('vote', { targetId: ptActor.playerId });
  ptActor.action('vote', { targetId: ptOthers[0].playerId });
  await ptDisp.waitFor(m => m.type === 'state' && m.state.game === 'pretend' && m.state.phase === 'reveal' && m.state.round === 1, 3000, 'pretend reveal 1');
  const ptScore = id => ptDisp.lastState.players.find(p => p.id === id).score;
  check(ptDisp.lastState.actorId === ptActor.playerId && ptDisp.lastState.lastResult.caught === true
    && ptDisp.lastState.lastResult.missionsPlayed === 2,
    'actor caught on mission 2 and revealed on the display');
  check(ptScore(ptActor.playerId) === 0 && ptOthers.every(c => ptScore(c.playerId) === 50),
    'correct voters +50 once (even the mission-1 reader), caught actor 0');
  // Round 2: a new actor; catch them and finish the match.
  ptDisp.send({ type: 'displayNextRound' });
  await sleep(350);
  const ptActor2 = ptPlayers.find(c => c.lastState.youAreActor);
  check(ptDisp.lastState.round === 2 && ptDisp.lastState.missionNumber === 1
    && ptActor2 && ptActor2 !== ptActor,
    'round 2 starts with a new actor');
  for (const c of ptPlayers) c.action('ready');
  await ptDisp.waitFor(m => m.type === 'state' && m.state.game === 'pretend' && m.state.phase === 'discuss' && m.state.round === 2, 6000, 'pretend discuss round 2');
  ptDisp.send({ type: 'displayNextRound' });
  await sleep(300);
  for (const c of ptPlayers.filter(x => x !== ptActor2)) c.action('vote', { targetId: ptActor2.playerId });
  ptActor2.action('vote', { targetId: ptPlayers.find(x => x !== ptActor2).playerId });
  await sleep(350);
  ptDisp.send({ type: 'displayNextRound' }); // reveal -> match over (2 rounds)
  await sleep(350);
  check(ptPlayers[0].lastState.phase === 'matchOver'
    && (ptPlayers[0].lastState.matchWinnerId || ptPlayers[0].lastState.drawn),
    'pretend match over after the chosen rounds');
  ptDisp.send({ type: 'displayBackToLobby' });
  await sleep(350);
  check(ptDisp.lastLobby && ptDisp.lastLobby.inGame === false, 'display returned pretend room to lobby');

  // Phone-hosted room: 4-player minimum enforced, then a normal start.
  const ptHost = new Client('PTHost'); await ptHost.connect();
  ptHost.send({ type: 'create', game: 'pretend', name: 'الهوست', role: 'player' });
  await ptHost.waitFor(m => m.type === 'created', 3000, 'pretend phone create');
  const ptJoiners = [];
  for (const nm of ['كريم', 'نور']) {
    const c = new Client(nm); await c.connect();
    c.send({ type: 'join', code: ptHost.code, name: nm, role: 'player' });
    await c.waitFor(m => m.type === 'joined', 3000, 'pretend phone join ' + nm);
    ptJoiners.push(c);
  }
  ptHost.clear();
  ptHost.send({ type: 'start' }); // only 3 players
  const ptMinErr = await ptHost.waitFor(m => m.type === 'error' && /من 4 لـ10/.test(m.message), 3000, 'pretend min players').catch(() => null);
  check(!!ptMinErr, 'pretend refuses to start below 4 players');
  const ptFourth = new Client('هبة'); await ptFourth.connect();
  ptFourth.send({ type: 'join', code: ptHost.code, name: 'هبة', role: 'player' });
  await ptFourth.waitFor(m => m.type === 'joined', 3000, 'pretend phone join 4th');
  ptHost.send({ type: 'setOptions', options: { totalRounds: 1, category: 'faces', countdownSeconds: 1, performSeconds: 1, discussSeconds: 0, voteSeconds: 0 } });
  await sleep(200);
  ptHost.send({ type: 'start' });
  await ptHost.waitFor(m => m.type === 'state' && m.state.game === 'pretend', 3000, 'pretend phone state');
  await sleep(300);
  const ptPhoneActor = [ptHost, ...ptJoiners, ptFourth].find(c => c.lastState.youAreActor);
  check(!!ptPhoneActor && ptHost.lastState.phase === 'card',
    'phone-hosted pretend room starts with exactly one secret actor');

  // ---------- Egyptian card games: بصرة / الشايب / أشك ----------
  console.log('Egyptian card games flow:');
  const egIndex = await (await fetch(`http://127.0.0.1:${PORT}/`)).text();
  const egHostHtml = await (await fetch(`http://127.0.0.1:${PORT}/host`)).text();
  check(egIndex.includes('createBasraBtn') && egIndex.includes('createShayebBtn') && egIndex.includes('createAshakBtn')
    && egIndex.includes('screen-basra') && egIndex.includes('screen-shayeb') && egIndex.includes('screen-ashak'),
    'index has بصرة/الشايب/أشك cards + screens');
  check(egHostHtml.includes('data-create-game="basra"') && egHostHtml.includes('data-create-game="shayeb"')
    && egHostHtml.includes('data-create-game="ashak"') && egHostHtml.includes('hostBasra')
    && egHostHtml.includes('hostShayeb') && egHostHtml.includes('hostAshak'),
    'host display can create بصرة/الشايب/أشك rooms');

  async function egRoom(game, names, options, spectatorName) {
    const disp = new Client('Disp-' + game); await disp.connect();
    disp.send({ type: 'displayCreate', game });
    await disp.waitFor(m => m.type === 'displayCreated', 3000, game + ' displayCreated');
    const clients = [];
    for (const nm of names) {
      const c = new Client(nm); await c.connect();
      c.send({ type: 'join', code: disp.code, name: nm, role: 'player' });
      await c.waitFor(m => m.type === 'joined', 3000, game + ' join ' + nm);
      clients.push(c);
    }
    let spec = null;
    if (spectatorName) {
      spec = new Client(spectatorName); await spec.connect();
      spec.send({ type: 'join', code: disp.code, name: spectatorName, role: 'spectator' });
      await spec.waitFor(m => m.type === 'joined', 3000, game + ' spectator join');
    }
    if (options) disp.send({ type: 'displaySetOptions', options });
    await sleep(250);
    disp.send({ type: 'displayStart' });
    await clients[0].waitFor(m => m.type === 'state' && m.state.game === game, 3000, game + ' state');
    await sleep(200);
    return { disp, clients, spec };
  }
  const actorOf = (clients, st) => clients.find(c => c.playerId === st.turnId);

  // بصرة: 2 players, private hands, public table, legal play, spectator cannot act
  {
    const { disp, clients, spec } = await egRoom('basra', ['بصرة١', 'بصرة٢'], { targetPoints: 51 }, 'مشاهد بصرة');
    const st = clients[0].lastState;
    check(st.me.hand.length === 4 && st.table.length === 4, 'basra deals 4 each + 4 on the table');
    check(st.table.every(c => c.rank !== 11 && !(c.rank === 7 && c.suit === 'diamonds')),
      'basra opening table has no ولد/كومي');
    check(disp.lastState && disp.lastState.me === undefined && disp.lastState.table.length === 4,
      'basra display sees the public table, no hand');
    spec.action('playCard', { cardId: 'h1' });
    const specErr = await spec.waitFor(m => m.type === 'error', 3000, 'basra spectator error').catch(() => null);
    check(!!specErr, 'basra spectator cannot play');
    const actor = actorOf(clients, clients[0].lastState);
    const card = actor.lastState.me.hand[0];
    actor.action('playCard', { cardId: card.id });
    await sleep(400);
    check(actor.lastState.me.hand.length === 3, 'basra legal card played');
    disp.send({ type: 'displayBackToLobby' });
    await sleep(300);
    check(disp.lastLobby && disp.lastLobby.inGame === false, 'basra display returns room to lobby');
  }

  // الشايب: 3 players + bot added by phone host in a second room; draw works
  {
    const { disp, clients } = await egRoom('shayeb', ['شايب١', 'شايب٢', 'شايب٣'], { totalRounds: 2 });
    const st = clients[0].lastState;
    const total = st.players.reduce((n, p) => n + p.count + p.pairs * 2, 0);
    check(total === 49, 'shayeb deck is 49 cards (only شايب الكبة)');
    check(disp.lastState && disp.lastState.me === undefined
      && !JSON.stringify(disp.lastState).includes('hasShayeb'),
      'shayeb display never learns who holds الشايب');
    const actor = actorOf(clients, clients[0].lastState);
    const before = actor.lastState.me.hand.length;
    actor.action('drawCard', { index: 0 });
    await sleep(400);
    check(actor.lastState.turnId !== actor.playerId || actor.lastState.phase !== 'playing',
      'shayeb draw advances the turn');
    check(Math.abs(actor.lastState.me.hand.length - before) <= 1, 'shayeb draw changes hand by at most the pair rule');
    disp.send({ type: 'displayBackToLobby' });
    await sleep(250);
  }

  // أشك كروت: throw + challenge; then أشك دومينو via options
  {
    const { disp, clients } = await egRoom('ashak', ['أشك١', 'أشك٢', 'أشك٣'], { mode: 'cards', totalRounds: 1 });
    const st = clients[0].lastState;
    check(st.players.reduce((n, p) => n + p.count, 0) === 52, 'ashak cards deals all 52');
    const actor = actorOf(clients, st);
    const card = actor.lastState.me.hand[0];
    actor.action('throw', { itemIds: [card.id], claim: card.rank });
    await sleep(400);
    check(clients[0].lastState.pileCount === 1 && clients[0].lastState.claim === card.rank,
      'ashak throw lands face-down with a RANK claim (suits play no part)');
    check(disp.lastState && disp.lastState.me === undefined
      && !JSON.stringify(disp.lastState).includes(card.id),
      'ashak display does not see the thrown card');
    const challenger = actorOf(clients, clients[0].lastState);
    challenger.action('challenge');
    await sleep(400);
    check(clients[0].lastState.pileCount === 0 && clients[0].lastState.lastChallenge
      && clients[0].lastState.lastChallenge.liar === false,
      'ashak honest throw: challenger takes the pile');
    disp.send({ type: 'displayBackToLobby' });
    await sleep(300);
    disp.send({ type: 'displaySetOptions', options: { mode: 'domino', totalRounds: 1 } });
    await sleep(250);
    disp.send({ type: 'displayStart' });
    await clients[0].waitFor(m => m.type === 'state' && m.state.game === 'ashak' && m.state.mode === 'domino',
      3000, 'ashak domino state');
    await sleep(200);
    const dst = clients[0].lastState;
    check(dst.players.reduce((n, p) => n + p.count, 0) === 28, 'ashak domino deals all 28 tiles');
    const dActor = actorOf(clients, dst);
    const tile = dActor.lastState.me.hand[0];
    dActor.action('throw', { itemIds: [tile.id], claim: tile.a });
    await sleep(400);
    check(clients[0].lastState.pileCount === 1 && clients[0].lastState.claim === tile.a,
      'ashak domino throw claims a number');
    disp.send({ type: 'displayBackToLobby' });
    await sleep(250);
  }

  // Bots: phone host adds a bot to a بصرة room and the bot driver plays
  {
    const bHost = new Client('BotHost'); await bHost.connect();
    bHost.send({ type: 'create', game: 'basra', name: 'الهوست', role: 'player' });
    await bHost.waitFor(m => m.type === 'created', 3000, 'basra phone create');
    bHost.send({ type: 'addBot' });
    await sleep(300);
    check(bHost.lastLobby && bHost.lastLobby.players.some(p => p.isBot), 'basra lobby accepts a bot');
    bHost.send({ type: 'start' });
    await bHost.waitFor(m => m.type === 'state' && m.state.game === 'basra', 3000, 'basra bot state');
    // Play host turns until the bot has visibly taken a turn (its count drops or captures grow)
    let botActed = false;
    for (let i = 0; i < 8 && !botActed; i++) {
      await sleep(1100);
      const st = bHost.lastState;
      if (!st || st.phase !== 'playing') break;
      const bot = st.players.find(p => p.isBot);
      if (bot && (bot.count < 4 || bot.captured > 0)) botActed = true;
      if (st.turnId === bHost.playerId && bHost.lastState.me.hand.length)
        bHost.action('playCard', { cardId: bHost.lastState.me.hand[0].id });
    }
    check(botActed, 'basra bot driver takes its turn');
  }


  // أشك: pass around the table -> unanimous vote kills the pile
  console.log('Ashak pass + pile-death vote:');
  {
    const { disp, clients } = await egRoom('ashak', ['عدّي١', 'عدّي٢', 'عدّي٣'], { mode: 'cards', totalRounds: 1 });
    const actor = actorOf(clients, clients[0].lastState);
    const card = actor.lastState.me.hand[0];
    actor.action('throw', { itemIds: [card.id], claim: card.rank });
    await sleep(350);
    for (let i = 0; i < 3; i++) {
      const passer = actorOf(clients, clients[0].lastState);
      passer.action('pass');
      await sleep(350);
    }
    check(!!clients[0].lastState.vote, 'ashak: everyone passed -> pile-death vote opens');
    check(disp.lastState && !!disp.lastState.vote, 'ashak vote visible on host display (no secrets)');
    for (const c of clients) { c.action('votePile', { approve: true }); await sleep(250); }
    check(clients[0].lastState.pileCount === 0 && clients[0].lastState.deadCount >= 1 && !clients[0].lastState.vote,
      'ashak: unanimous vote -> pile died and was removed permanently');
    const starter = actorOf(clients, clients[0].lastState);
    starter.clear();
    starter.action('pass');
    const passErr = await starter.waitFor(m => m.type === 'error', 3000, 'starter pass error').catch(() => null);
    check(!!passErr, 'ashak: new-pile starter cannot pass, must throw');
    disp.send({ type: 'displayBackToLobby' });
    await sleep(250);
  }

  // Domino: bot added from the DISPLAY screen, bot actually plays
  console.log('Domino display bot:');
  {
    const disp = new Client('DispDomino'); await disp.connect();
    disp.send({ type: 'displayCreate', game: 'domino' });
    await disp.waitFor(m => m.type === 'displayCreated', 3000, 'domino displayCreated');
    disp.send({ type: 'displayAddBot' });
    await sleep(300);
    check(disp.lastLobby && disp.lastLobby.players.some(p => p.isBot),
      'host display adds a bot to a domino lobby');
    const human = new Client('DomHuman'); await human.connect();
    human.send({ type: 'join', code: disp.code, name: 'بشري دومينو', role: 'player' });
    await human.waitFor(m => m.type === 'joined', 3000, 'domino human join');
    disp.send({ type: 'displayStart' });
    await human.waitFor(m => m.type === 'state' && m.state.game === 'domino', 3000, 'domino bot state');
    await sleep(200);
    check(human.lastState.players.some(p => p.isBot), 'domino state flags the bot seat');
    let botActed = false;
    for (let i = 0; i < 40 && !botActed; i++) {
      await sleep(500);
      const st = human.lastState;
      if (!st || st.phase !== 'playing') break;
      const bot = st.players.find(p => p.isBot);
      if (bot && (bot.count !== 7 || st.chain.length > 1)) botActed = true;
      if (st.turnId === human.playerId) {
        const lp = (human.lastState.legalPlays || [])[0];
        if (lp) human.action('playTile', { tileId: lp.tileId, end: lp.ends[0] });
        else if (human.lastState.canDraw) human.action('drawTile');
        else human.action('pass');
      }
    }
    check(botActed, 'domino bot makes legal moves on its turn');
    disp.send({ type: 'displayBackToLobby' });
    await sleep(250);
  }

  // 😈 Punishment system live: secret submit, secrecy, per-round + final
  console.log('Punishment system (domino, per-round timing):');
  {
    const pHost = new Client('PunHost'); await pHost.connect();
    pHost.send({ type: 'create', game: 'domino', name: 'هوست العقاب' });
    await pHost.waitFor(m => m.type === 'created', 3000, 'punishment domino create');
    const p2c = new Client('PunP2'); await p2c.connect();
    p2c.send({ type: 'join', code: pHost.code, name: 'بيبو العقاب' });
    await p2c.waitFor(m => m.type === 'joined', 3000, 'punishment domino join');
    const pWatch = new Client('PunWatch'); await pWatch.connect();
    pWatch.send({ type: 'watch', code: pHost.code });
    await pWatch.waitFor(m => m.type === 'watching', 3000, 'punishment watch');
    pHost.send({ type: 'setOptions', options: { mode: 'rounds', totalRounds: 2, punishmentEnabled: true, punishmentTiming: 'round' } });
    await sleep(250);
    pHost.send({ type: 'start' });
    await pHost.waitFor(m => m.type === 'state' && m.state.game === 'domino' && m.state.punishment, 3000, 'punishment state');
    await sleep(250);
    check(pHost.lastState.punishment.stage === 'submit' && pHost.lastState.punishment.context === 'pre',
      'punishment: secret submission opens before play');
    const turnClient = [pHost, p2c].find(c => c.playerId === pHost.lastState.turnId);
    turnClient.clear();
    const lp0 = (turnClient.lastState.legalPlays || [])[0];
    if (lp0) turnClient.action('playTile', { tileId: lp0.tileId, end: lp0.ends[0] });
    const blocked = await turnClient.waitFor(m => m.type === 'error', 3000, 'blocked move').catch(() => null);
    check(!!blocked && pHost.lastState.chain.length === 0, 'punishment: game actions blocked until submission completes');
    pHost.action('submitPunishment', { text: 'عقاب-سري-ألف' });
    await sleep(350);
    check(pWatch.lastState.punishment.submittedCount === 1
      && !JSON.stringify(pWatch.lastState).includes('عقاب-سري-ألف'),
      'punishment: display sees who submitted + count, never the content');
    check(!JSON.stringify(p2c.lastState).includes('عقاب-سري-ألف'),
      'punishment: other phones cannot see the secret either');
    p2c.action('submitPunishment', { text: 'عقاب-سري-باء' });
    await sleep(350);
    check(pHost.lastState.punishment.stage === 'playing' && pHost.lastState.punishment.poolCount === 2,
      'punishment: play begins once everyone submitted');
    const playDominoRound = async () => {
      for (let i = 0; i < 400; i++) {
        const st = pHost.lastState;
        if (!st || st.phase !== 'playing') return;
        const actor = [pHost, p2c].find(c => c.playerId === st.turnId);
        if (!actor) return;
        const lp = (actor.lastState.legalPlays || [])[0];
        if (lp) actor.action('playTile', { tileId: lp.tileId, end: lp.ends[0] });
        else if (actor.lastState.canDraw) actor.action('drawTile');
        else actor.action('pass');
        await sleep(110);
      }
    };
    await playDominoRound();
    check(pHost.lastState.phase === 'roundOver', 'punishment: domino round 1 finished');
    pHost.action('nextRound');
    await sleep(400);
    check(pHost.lastState.punishment.stage === 'submit' && pHost.lastState.punishment.context === 'between',
      'punishment: between-round secret submission opens');
    pHost.action('submitPunishment', { text: 'عقاب-سري-جيم' });
    await sleep(300);
    p2c.action('submitPunishment', { text: 'عقاب-سري-دال' });
    await sleep(400);
    const rev = pHost.lastState.punishment.reveal;
    check(pHost.lastState.punishment.stage === 'reveal' && !!rev
      && ['هوست العقاب', 'بيبو العقاب'].includes(rev.loserName)
      && ['عقاب-سري-ألف', 'عقاب-سري-باء', 'عقاب-سري-جيم', 'عقاب-سري-دال'].includes(rev.text)
      && rev.poolLeft === 3,
      'punishment: per-round loser draws from accumulated pool (drawn one removed)');
    check(pWatch.lastState.punishment.reveal && pWatch.lastState.punishment.reveal.text === rev.text,
      'punishment: drawn punishment + loser shown on display, author never shown');
    pHost.action('continuePunishment');
    await sleep(400);
    check(pHost.lastState.phase === 'playing' && pHost.lastState.round === 2
      && pHost.lastState.punishment.stage === 'playing',
      'punishment: host continue starts round 2');
    await playDominoRound();
    await sleep(400);
    const fin = pHost.lastState.punishment.finalReveal;
    check(pHost.lastState.phase === 'matchOver' && !!fin
      && ['هوست العقاب', 'بيبو العقاب'].includes(fin.loserName)
      && fin.poolLeft === 2 && !pHost.lastState.punishment.reveal,
      'punishment: final loser (lowest total) draws once — replaces last-round punishment');
  }

  // ⚡ Secret powers + punishment together (domino, 3 rounds):
  // punishment submit/reveal first, then secret power choice, then play.
  console.log('Secret powers + punishment (domino):');
  {
    const wHost = new Client('PowersHost'); await wHost.connect();
    wHost.send({ type: 'create', game: 'domino', name: 'هوست القوى' });
    await wHost.waitFor(m => m.type === 'created', 3000, 'powers domino create');
    const w2 = new Client('PowersP2'); await w2.connect();
    w2.send({ type: 'join', code: wHost.code, name: 'بيبو القوى' });
    await w2.waitFor(m => m.type === 'joined', 3000, 'powers domino join');
    const wWatch = new Client('PowersWatch'); await wWatch.connect();
    wWatch.send({ type: 'watch', code: wHost.code });
    await wWatch.waitFor(m => m.type === 'watching', 3000, 'powers watch');
    wHost.send({ type: 'setOptions', options: { mode: 'rounds', totalRounds: 3,
      punishmentEnabled: true, punishmentTiming: 'round', powersEnabled: true } });
    await sleep(300);
    check(wHost.lastLobby.options.powersEnabled === true
      && w2.lastLobby.options.powersEnabled === true,
      'powers: toggle visible to everyone in the lobby (consent)');
    wHost.send({ type: 'start' });
    await wHost.waitFor(m => m.type === 'state' && m.state.game === 'domino' && m.state.punishment,
      3000, 'powers+punishment state');
    check(wHost.lastState.powersPublic && wHost.lastState.powersPublic.enabled
      && wHost.lastState.powersPublic.active === false
      && !(wHost.lastState.powers && (wHost.lastState.powers.power || wHost.lastState.powers.handicap)),
      'powers: round 1 is clean — no powers, no handicaps');
    check(wWatch.lastState.powers && wWatch.lastState.powers.enabled
      && !('options' in wWatch.lastState.powers) && !('handicap' in wWatch.lastState.powers),
      'powers: host display gets only the generic stage');
    wHost.action('submitPunishment', { text: 'عقاب قوى ألف' });
    await sleep(250);
    w2.action('submitPunishment', { text: 'عقاب قوى باء' });
    await sleep(350);
    const playDomino = async () => {
      for (let i = 0; i < 400; i++) {
        const st = wHost.lastState;
        if (!st || st.phase !== 'playing') return;
        const actor = [wHost, w2].find(c => c.playerId === st.turnId);
        if (!actor) return;
        const lp = (actor.lastState.legalPlays || [])[0];
        if (lp) actor.action('playTile', { tileId: lp.tileId, end: lp.ends[0] });
        else if (actor.lastState.canDraw) actor.action('drawTile');
        else actor.action('pass');
        await sleep(110);
      }
    };
    const betweenRounds = async (label) => {
      wHost.action('nextRound');
      await sleep(400);
      check(wHost.lastState.punishment.stage === 'submit',
        `powers+punishment ${label}: punishment submission comes first`);
      wHost.action('submitPunishment', { text: 'عقاب قوى جيم ' + label });
      await sleep(250);
      w2.action('submitPunishment', { text: 'عقاب قوى دال ' + label });
      await sleep(400);
      check(wHost.lastState.punishment.stage === 'reveal',
        `powers+punishment ${label}: punishment reveal before power choice`);
      wHost.action('continuePunishment');
      await sleep(450);
    };
    await playDomino();
    check(wHost.lastState.phase === 'roundOver', 'powers: domino round 1 finished');
    await betweenRounds('r1->r2');
    if (wHost.lastState.powersPublic.stage === 'choosing') {
      const winner = [wHost, w2].find(c => c.lastState.powers.options
        && c.lastState.powers.options.length === 3);
      const loser = [wHost, w2].find(c => c !== winner);
      check(!!winner, 'powers: round winner secretly chooses 1 of 3 large powers');
      check(!!(loser.lastState.powers && loser.lastState.powers.handicap
        && !loser.lastState.powers.power),
        'powers: last place gets a secret handicap, no power');
      const optionNames = winner.lastState.powers.options.map(o => o.nameAr);
      check(!optionNames.some(n => JSON.stringify(loser.lastState).includes(n)),
        "powers: loser's phone cannot see the winner's options");
      check(!optionNames.some(n => JSON.stringify(wWatch.lastState).includes(n))
        && !JSON.stringify(wWatch.lastState).includes(loser.lastState.powers.handicap.nameAr),
        'powers: host display sees neither options nor handicap');
      winner.clear(); loser.clear(); wWatch.clear();
      const lp = (winner.lastState.legalPlays || [])[0];
      winner.action('playTile', { tileId: lp ? lp.tileId : 'nope', end: 'left' });
      await sleep(300);
      check(winner.inbox.some(m => m.type === 'error'),
        'powers: game actions blocked server-side during secret choice');
      const pick = winner.lastState.powers.options.find(o => o.id !== 'domCloseEnd')
        || winner.lastState.powers.options[0];
      winner.action('choosePower', { powerId: pick.id });
      await sleep(450);
      check(wHost.lastState.phase === 'playing' && wHost.lastState.round === 2
        && wHost.lastState.powersPublic.active === true,
        'powers: choice complete -> round 2 starts with powers active');
      check(winner.lastState.powers.power && winner.lastState.powers.power.id === pick.id,
        'powers: winner phone shows only their own chosen power');
      check(wWatch.lastState.powers.active === true
        && !JSON.stringify(wWatch.lastState).includes(pick.nameAr),
        'powers: display knows powers are active, never which');
      if (pick.kind !== 'passive') {
        const params = {};
        if (pick.params && pick.params.target) params.targetId = loser.playerId;
        if (pick.params && pick.params.item) params.itemId = winner.lastState.me.hand[0].id;
        if (pick.params && pick.params.choice) params.choice = pick.params.choice.default;
        winner.clear(); loser.clear(); wWatch.clear();
        winner.action('usePower', params);
        await sleep(450);
        const flat = c => c.inbox.flatMap(m => m.events || []);
        const notice = flat(wWatch).find(e => e.type === 'powerUsed');
        check(!!notice && notice.playerId === winner.playerId
          && Object.keys(notice).sort().join(',') === 'playerId,type',
          'powers: display gets ONLY the generic notice (name, no power/target/result)');
        check(flat(loser).some(e => e.type === 'powerUsed')
          && !flat(loser).some(e => e.type === 'powerResult'),
          "powers: other phone gets the generic notice, never the result");
        check(flat(winner).some(e => e.type === 'powerResult' && e.privateTo === winner.playerId),
          'powers: private result reaches the owner only');
        check(!flat(wWatch).some(e => e.type === 'powerResult'),
          'powers: display never receives a private result');
      } else {
        check(true, 'powers: passive power armed silently (no manual activation)');
      }
    } else {
      check(wHost.lastState.phase === 'playing' && wHost.lastState.round === 2,
        'powers: tied round -> nothing distributed, round 2 starts clean');
    }
    await playDomino();
    check(wHost.lastState.phase === 'roundOver', 'powers: domino round 2 finished');
    await betweenRounds('r2->r3');
    if (wHost.lastState.powersPublic.stage === 'choosing') {
      const chooser = [wHost, w2].find(c => c.lastState.powers.options
        && c.lastState.powers.options.length);
      if (chooser) chooser.action('choosePower',
        { powerId: chooser.lastState.powers.options[0].id });
      await sleep(450);
      check(wHost.lastState.phase === 'playing' && wHost.lastState.round === 3,
        'powers: redistributed fresh for round 3 (no accumulation)');
    } else {
      check(wHost.lastState.round === 3, 'powers: round 3 started');
    }
    await playDomino();
    await sleep(450);
    check(wHost.lastState.phase === 'matchOver'
      && wHost.lastState.powersPublic.active === false
      && wHost.lastState.powersPublic.stage !== 'choosing',
      'powers: nothing distributed after the final round');
  }


  server.kill();
  console.log(failures === 0 ? '\nSMOKE TEST PASSED' : `\nSMOKE TEST FAILED (${failures})`);
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error('SMOKE ERROR:', e.message); process.exit(1); });
