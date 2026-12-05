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
  const server = spawn('node', ['server/server.js'], { cwd: __dirname + '/..', env: { ...process.env, PORT }, stdio: 'pipe' });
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

  // ---------- Screw flow ----------
  console.log('Screw flow:');
  const shost = new Client('SHost'); await shost.connect();
  shost.send({ type: 'create', game: 'screw', name: 'SHost' });
  await shost.waitFor(m => m.type === 'created', 3000, 'screw created');
  const scode = shost.code;
  const sp2 = new Client('SP2'); await sp2.connect();
  sp2.send({ type: 'join', code: scode, name: 'SP2' });
  await sp2.waitFor(m => m.type === 'joined', 3000, 'screw joined');
  shost.send({ type: 'setOptions', options: { version: 'mesaharaty', deckConfig: null, matchTarget: 100 } });
  shost.send({ type: 'start' });
  await shost.waitFor(m => m.type === 'state' && m.state.game === 'screw', 3000, 'screw state');
  check(shost.lastState.version === 'mesaharaty', 'screw room runs the mesaharaty (Ramadan) version');
  check(shost.lastState.phase === 'peek' && shost.lastState.me.hand.length === 4, 'screw deals 4 face-down cards');
  check(shost.lastState.me.hand.every(c => !c.known), 'all cards start hidden');
  for (const c of [shost, sp2]) { c.action('peek', { cardIndex: 0 }); c.action('peek', { cardIndex: 1 }); }
  await sleep(300);
  check(shost.lastState.phase === 'playing', 'peek phase ends after everyone peeked 2');
  check(shost.lastState.me.hand.every(c => !c.known), 'peek-once: peeked cards flipped back — state keeps nothing known (memory is the game)');
  check(shost.inbox.some(m => m.type === 'events' && m.events.some(e => e.type === 'peekReveal' && e.cardType)), 'the peek identity arrived as a one-time private event');
  check(!sp2.inbox.some(m => m.type === 'events' && m.events.some(e => e.type === 'peekReveal' && e.privateTo === shost.playerId)), 'no peek reveal of the host\'s cards reached the other player');
  check(shost.lastState.players.find(p => p.id === sp2.playerId).cards.every(c => !c.known), 'opponent cards stay hidden from me');
  // current player draws and throws the card away
  const sActor = [shost, sp2].find(c => c.playerId === shost.lastState.turnId);
  sActor.action('drawDeck');
  await sleep(300);
  check(!!(sActor.lastState.drawn && sActor.lastState.drawn.type), 'drawer privately sees the drawn card');
  const sOther = sActor === shost ? sp2 : shost;
  check(!(sOther.lastState.drawn && sOther.lastState.drawn.type), 'the other player does not see the drawn card');
  sActor.action('discardDrawn');
  await sleep(300);
  // the other player calls Screw; the first player takes the last lap turn
  const caller = sOther;
  caller.action('callScrew');
  await sleep(300);
  check(shost.lastState.screwCallerId === caller.playerId, 'screw call registered');
  const lapper = caller === shost ? sp2 : shost;
  lapper.action('drawDeck');
  await sleep(250);
  lapper.action('discardDrawn');
  await sleep(400);
  check(shost.lastState.phase === 'roundOver' && !!shost.lastState.lastRound, 'round ends after the final lap with a scoring breakdown');
  // host screen for screw: public info only
  const swatch = new Client('SHostScreen'); await swatch.connect();
  swatch.send({ type: 'watch', code: scode });
  await swatch.waitFor(m => m.type === 'watching', 3000, 'screw watching');
  await swatch.waitFor(m => m.type === 'state' && m.state.game === 'screw', 3000, 'screw host state');
  const spub = swatch.lastState;
  check(spub.me === undefined, 'screw host screen is not a player');
  check(spub.players.every(p => typeof p.count === 'number' || Array.isArray(p.hand)), 'screw host sees counts (hands only at round end)');
  check(!JSON.stringify(spub).includes('"knownBy"'), 'screw host payload has no private knowledge fields');
  // host starts round 2
  shost.action('nextRound');
  await sleep(300);
  check(shost.lastState.phase === 'peek' && shost.lastState.round === 2, 'host starts round 2, scores kept');

  server.kill();
  console.log(failures === 0 ? '\nSMOKE TEST PASSED' : `\nSMOKE TEST FAILED (${failures})`);
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error('SMOKE ERROR:', e.message); process.exit(1); });
