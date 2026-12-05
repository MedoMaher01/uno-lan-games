'use strict';
/* App shell: connection, session restore, lobby. Game screens live in uno.js / mafia.js. */
const $ = id => document.getElementById(id);
const App = {
  ws: null, code: null, playerId: null, token: null, game: null, isHost: false,
  lobby: null, reconnectTimer: null,

  init() {
    const saved = sessionStorage.getItem('lanGamesSession');
    if (saved) { try { const s = JSON.parse(saved); this.code = s.code; this.token = s.token; this.playerId = s.playerId; } catch {} }
    const urlRoom = new URLSearchParams(location.search).get('room');
    if (urlRoom) $('joinCodeInput').value = urlRoom.toUpperCase();
    const savedName = sessionStorage.getItem('lanGamesName');
    if (savedName) $('nameInput').value = savedName;

    $('createUnoBtn').onclick = () => this.create('uno');
    $('createMafiaBtn').onclick = () => this.create('mafia');
    $('createScrewBtn').onclick = () => this.create('screw');
    $('joinBtn').onclick = () => this.join();
    $('startBtn').onclick = () => this.send({ type: 'start' });
    $('addBotBtn').onclick = () => this.send({ type: 'addBot' });
    $('leaveBtn').onclick = () => { sessionStorage.removeItem('lanGamesSession'); location.href = '/'; };
    $('modeSelect').onchange = e => this.send({ type: 'setOptions', options: { mode: e.target.value } });
    $('discussSelect').onchange = e => this.send({ type: 'setOptions', options: { discussionSeconds: +e.target.value } });
    $('muteBtn').onclick = () => { $('muteBtn').textContent = SoundFX.toggleMute() ? '🔇' : '🔊'; };
    this.connect();
  },

  connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    this.ws = new WebSocket(`${proto}://${location.host}/ws`);
    this.ws.onopen = () => {
      if (this.code && this.token) this.send({ type: 'rejoin', code: this.code, token: this.token });
    };
    this.ws.onmessage = ev => this.onMessage(JSON.parse(ev.data));
    this.ws.onclose = () => {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = setTimeout(() => this.connect(), 1500); // auto-reconnect (screen lock / tab switch)
    };
  },
  send(obj) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(obj)); },
  action(action, extra = {}) { this.send({ type: 'gameAction', action, ...extra }); },

  myName() {
    const n = $('nameInput').value.trim();
    if (!n) { this.toast('Enter your name first / اكتب اسمك أولاً'); return null; }
    sessionStorage.setItem('lanGamesName', n);
    return n;
  },
  create(game) { const name = this.myName(); if (name) this.send({ type: 'create', game, name }); },
  join() {
    const name = this.myName(); if (!name) return;
    const code = $('joinCodeInput').value.trim().toUpperCase();
    if (code.length !== 4) { this.toast('Enter the 4-letter room code'); return; }
    this.send({ type: 'join', code, name });
  },

  onMessage(msg) {
    if (msg.type === 'created' || msg.type === 'joined') {
      this.code = msg.code; this.playerId = msg.playerId; this.token = msg.token;
      sessionStorage.setItem('lanGamesSession', JSON.stringify({ code: this.code, token: this.token, playerId: this.playerId }));
    } else if (msg.type === 'lobby') {
      this.lobby = msg; this.game = msg.game;
      this.isHost = msg.hostId === this.playerId;
      if (!msg.inGame) { this.showScreen('lobby'); this.renderLobby(); }
      else this.showScreen(msg.game);
    } else if (msg.type === 'state') {
      if (msg.state.game === 'uno') { this.showScreen('uno'); UnoUI.onState(msg.state); }
      else if (msg.state.game === 'screw') { this.showScreen('screw'); ScrewUI.onState(msg.state); }
      else { this.showScreen('mafia'); MafiaUI.onState(msg.state); }
    } else if (msg.type === 'events') {
      if (this.game === 'uno') UnoUI.onEvents(msg.events);
      else if (this.game === 'screw') ScrewUI.onEvents(msg.events);
      else MafiaUI.onEvents(msg.events);
    } else if (msg.type === 'error') {
      this.toast(msg.message);
    }
  },

  showScreen(name) {
    for (const s of ['home', 'lobby', 'uno', 'mafia', 'screw']) $('screen-' + s).classList.toggle('hidden', s !== name);
    $('roomBadge').classList.toggle('hidden', !this.code || name === 'home');
    if (this.code) $('roomCodeBadge').textContent = this.code;
  },

  renderLobby() {
    const L = this.lobby;
    $('lobbyTitle').textContent = L.game === 'uno' ? "🃏 UNO — Show 'Em No Mercy" : L.game === 'screw' ? '🎴 لعبة سكرو' : '🌙 لعبة المافيا';
    $('joinUrl').textContent = L.joinUrl;
    // QR is generated locally in the browser (vendored qrcode-generator,
    // MIT, by Kazuhiko Arase) — no server endpoint, works fully offline.
    try {
      const qr = qrcode(0, 'M');
      qr.addData(L.joinUrl);
      qr.make();
      $('qrBox').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 12, scalable: true });
    } catch { $('qrBox').innerHTML = ''; }
    $('roomCodeBig').textContent = L.code;
    $('unoOptions').classList.toggle('hidden', L.game !== 'uno');
    $('mafiaOptions').classList.toggle('hidden', L.game !== 'mafia');
    $('screwOptions').classList.toggle('hidden', L.game !== 'screw');
    $('hostControls').classList.toggle('hidden', !this.isHost);
    $('waitHost').classList.toggle('hidden', this.isHost);
    if (L.game === 'uno') $('modeSelect').value = L.options.mode || 'single';
    if (L.game === 'mafia') $('discussSelect').value = String(L.options.discussionSeconds || 60);
    if (L.game === 'screw') ScrewLobby.render(L);
    $('playerList').innerHTML = L.players.map(p => `
      <li><span class="dot ${p.connected || p.isBot ? '' : 'off'}"></span>
      <span>${escapeHtml(p.name)}${p.id === L.hostId ? ' 👑' : ''}${p.id === this.playerId ? ' (you)' : ''}</span>
      ${this.isHost && p.isBot ? `<button class="btn small danger kick" onclick="App.send({type:'removeBot',playerId:'${p.id}'})">✕</button>` : ''}
      </li>`).join('');
    const n = L.players.length;
    const need = L.game === 'uno' ? (n < 2 ? ` — need ${2 - n} more` : '')
      : L.game === 'screw' ? (n < 2 ? ` — محتاج ${2 - n} كمان` : (L.options.version === 'saheb' && n < 4 ? ' — صاحب صاحبه محتاجة ٤ على الأقل' : ''))
      : (n < 5 ? ` — need ${5 - n} more (٥-١٥ لاعباً)` : '');
    $('startBtn').textContent = `▶ Start Game (${n} players)${need}`;
  },

  toast(text, ms = 2600) {
    const t = $('toast');
    t.textContent = text; t.classList.remove('hidden');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.add('hidden'), ms);
  },
};

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function showModal(html) { $('modalBox').innerHTML = html; $('modal').classList.remove('hidden'); }
function hideModal() { $('modal').classList.add('hidden'); }

window.addEventListener('DOMContentLoaded', () => App.init());
