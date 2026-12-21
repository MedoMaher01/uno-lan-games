'use strict';
/* App shell: connection, session restore, lobby. Game screens live in uno.js / mafia.js / domino.js. */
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
    $('createDominoBtn').onclick = () => this.create('domino');
    $('createGuessBtn').onclick = () => this.create('guess');
    $('createHotseatBtn').onclick = () => this.create('hotseat');
    $('createDropcardBtn').onclick = () => this.create('dropcard');
    $('createHiddenBtn').onclick = () => this.create('hidden');
    $('joinBtn').onclick = () => this.join();
    $('startBtn').onclick = () => this.send({ type: 'start' });
    $('addBotBtn').onclick = () => this.send({ type: 'addBot' });
    const leave = () => {
      if (!confirm('تخرج من الغرفة؟ / Leave this room?')) return;
      this.send({ type: 'leave' });
      this.exitToHome('خرجت من الغرفة 🚪');
    };
    // Leave lives in the topbar, right next to the sound button — never
    // near the draw buttons at the bottom center (خط أحمر).
    $('topbarLeaveBtn').onclick = leave;
    const sendMode = () => this.send({ type: 'setOptions', options: {
      mode: $('modeSelect').value,
      totalRounds: +$('roundsInput').value || 3,
    } });
    $('modeSelect').onchange = sendMode;
    $('roundsInput').onchange = sendMode;
    const sendDeck = () => this.send({ type: 'setOptions', options: {
      deckMode: $('deckSelect').value,
      deckCopies: +$('deckCopiesInput').value || 1,
      mercyLimit: +$('mercyLimitInput').value || 25,
    } });
    $('deckSelect').onchange = sendDeck;
    $('deckCopiesInput').onchange = sendDeck;
    $('mercyLimitInput').onchange = sendDeck;
    $('discussSelect').onchange = e => this.send({ type: 'setOptions', options: { discussionSeconds: +e.target.value } });
    const sendDomino = () => this.send({ type: 'setOptions', options: {
      mode: $('dominoModeSelect').value,
      totalRounds: +$('dominoRoundsInput').value || 3,
      targetPoints: +$('dominoPointsInput').value || 100,
    } });
    const sendGuess = () => this.send({ type: 'setOptions', options: {
      mode: $('guessModeSelect').value,
      totalRounds: +$('guessRoundsInput').value || 3,
      maxGuesses: +$('guessMaxGuessesInput').value || 3,
      category: $('guessCategorySelect').value,
    } });
    $('guessModeSelect').onchange = sendGuess;
    $('guessRoundsInput').onchange = sendGuess;
    $('guessCategorySelect').onchange = sendGuess;
    $('guessMaxGuessesInput').onchange = sendGuess;
    const sendHot = () => this.send({ type: 'setOptions', options: {
      totalRounds: +$('hotRoundsInput').value || 2,
      seatSeconds: +$('hotSecondsInput').value || 90,
      category: $('hotCategorySelect').value,
    } });
    $('hotRoundsInput').onchange = sendHot;
    $('hotSecondsInput').onchange = sendHot;
    $('hotCategorySelect').onchange = sendHot;
    const sendDrop = () => this.send({ type: 'setOptions', options: {
      startCards: +$('dropCardsInput').value || 5,
      storySeconds: +$('dropStorySecondsInput').value || 0,
      voteSeconds: +$('dropVoteSecondsInput').value || 0,
    } });
    const sendHidden = () => this.send({ type: 'setOptions', options: {
      totalRounds: +$('hiddenRoundsInput').value || 5,
      category: $('hiddenCategorySelect').value,
      discussSeconds: +$('hiddenDiscussSecondsInput').value || 0,
      voteSeconds: +$('hiddenVoteSecondsInput').value || 0,
    } });
    $('hiddenRoundsInput').onchange = sendHidden;
    $('hiddenCategorySelect').onchange = sendHidden;
    $('hiddenDiscussSecondsInput').onchange = sendHidden;
    $('hiddenVoteSecondsInput').onchange = sendHidden;
    $('dropCardsInput').onchange = sendDrop;
    $('dropStorySecondsInput').onchange = sendDrop;
    $('dropVoteSecondsInput').onchange = sendDrop;
    $('dominoModeSelect').onchange = sendDomino;
    $('dominoRoundsInput').onchange = sendDomino;
    $('dominoPointsInput').onchange = sendDomino;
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
  create(game) { const name = this.myName(); if (name) this.send({ type: 'create', game, name, role: $('roleSelect').value, team: $('teamSelect').value }); },
  join() {
    const name = this.myName(); if (!name) return;
    const code = $('joinCodeInput').value.trim().toUpperCase();
    if (code.length !== 4) { this.toast('Enter the 4-letter room code'); return; }
    this.send({ type: 'join', code, name, role: $('roleSelect').value, team: $('teamSelect').value });
  },

  exitToHome(note) {
    sessionStorage.removeItem('lanGamesSession');
    this.code = null; this.token = null; this.playerId = null; this.lobby = null; this.isHost = false;
    hideModal();
    this.showScreen('home');
    if (note) this.toast(note, 3400);
  },

  onMessage(msg) {
    if (msg.type === 'kicked') {
      this.exitToHome('الهوست شالك من الغرفة 🚫');
    } else if (msg.type === 'left' || msg.type === 'roomClosed') {
      if (this.code) this.exitToHome(msg.type === 'roomClosed' ? 'الغرفة اتقفلت' : null);
    } else if (msg.type === 'created' || msg.type === 'joined') {
      this.code = msg.code; this.playerId = msg.playerId; this.token = msg.token;
      sessionStorage.setItem('lanGamesSession', JSON.stringify({ code: this.code, token: this.token, playerId: this.playerId }));
    } else if (msg.type === 'lobby') {
      this.lobby = msg; this.game = msg.game;
      this.isHost = msg.hostId === this.playerId;
      if (!msg.inGame) { this.showScreen('lobby'); this.renderLobby(); }
      else this.showScreen(msg.game);
    } else if (msg.type === 'state') {
      if (msg.state.game === 'uno') { this.showScreen('uno'); UnoUI.onState(msg.state); }
      else if (msg.state.game === 'domino') { this.showScreen('domino'); DominoUI.onState(msg.state); }
      else if (msg.state.game === 'guess') { this.showScreen('guess'); GuessUI.onState(msg.state); }
      else if (msg.state.game === 'hotseat') { this.showScreen('hotseat'); HotSeatUI.onState(msg.state); }
      else if (msg.state.game === 'dropcard') { this.showScreen('dropcard'); DropCardUI.onState(msg.state); }
      else if (msg.state.game === 'hidden') { this.showScreen('hidden'); HiddenUI.onState(msg.state); }
      else { this.showScreen('mafia'); MafiaUI.onState(msg.state); }
    } else if (msg.type === 'events') {
      if (this.game === 'uno') UnoUI.onEvents(msg.events);
      else if (this.game === 'domino') DominoUI.onEvents(msg.events);
      else if (this.game === 'guess') GuessUI.onEvents(msg.events);
      else if (this.game === 'hotseat') HotSeatUI.onEvents(msg.events);
      else if (this.game === 'dropcard') DropCardUI.onEvents(msg.events);
      else if (this.game === 'hidden') HiddenUI.onEvents(msg.events);
      else MafiaUI.onEvents(msg.events);
    } else if (msg.type === 'error') {
      this.toast(msg.message);
    }
  },

  showScreen(name) {
    for (const s of ['home', 'lobby', 'uno', 'mafia', 'domino', 'guess', 'hotseat', 'dropcard', 'hidden']) $('screen-' + s).classList.toggle('hidden', s !== name);
    $('roomBadge').classList.toggle('hidden', !this.code || name === 'home');
    $('topbarLeaveBtn').classList.toggle('hidden', !this.code || name === 'home');
    if (this.code) $('roomCodeBadge').textContent = this.code;
  },

  renderLobby() {
    const L = this.lobby;
    $('lobbyTitle').textContent = L.game === 'uno' ? "🃏 UNO — Show 'Em No Mercy" : L.game === 'domino' ? '🁢 الدومينو المصري' : L.game === 'guess' ? '🖼️ لعبة التخمين' : L.game === 'hotseat' ? '🔥 الكرسي السخن — Who Said It' : L.game === 'dropcard' ? '🃏 نزّل كارت لو عليك — دسوت جانج' : L.game === 'hidden' ? '🕵️ لا تنكشف' : '🌙 لعبة المافيا';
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
    $('dominoOptions').classList.toggle('hidden', L.game !== 'domino');
    $('guessOptions').classList.toggle('hidden', L.game !== 'guess');
    $('hotseatOptions').classList.toggle('hidden', L.game !== 'hotseat');
    $('dropcardOptions').classList.toggle('hidden', L.game !== 'dropcard');
    $('hiddenOptions').classList.toggle('hidden', L.game !== 'hidden');
    $('hostControls').classList.toggle('hidden', !this.isHost);
    $('waitHost').classList.toggle('hidden', this.isHost);
    if (L.game === 'uno') {
      const o = L.options;
      $('modeSelect').value = o.mode || 'single';
      $('roundsBox').classList.toggle('hidden', $('modeSelect').value !== 'rounds');
      if (document.activeElement !== $('roundsInput')) $('roundsInput').value = o.totalRounds || 3;
      $('deckSelect').value = o.deckMode || (o.doubleDeck ? 'double' : 'single');
      $('customDeckBox').classList.toggle('hidden', $('deckSelect').value !== 'custom');
      if (document.activeElement !== $('deckCopiesInput')) $('deckCopiesInput').value = o.deckCopies || 1;
      if (document.activeElement !== $('mercyLimitInput')) $('mercyLimitInput').value = o.mercyLimit || 25;
      const cards = (o.deckCopies || 1) * 168;
      $('lobbyDeckInfo').textContent =
        o.deckMode === 'custom' ? `🎛️ مود مخصص: ${o.deckCopies} نسخة كومة = ${cards} كارت — الخسارة عند ${o.mercyLimit} كارت`
        : o.deckMode === 'double' ? '🃏🃏 مود ضعف الورق: 336 كارت — الخروج عند 35 كارت'
        : '🃏 المود العادي: 168 كارت — الخروج عند 25 كارت';
      if (o.mode === 'rounds') $('lobbyDeckInfo').textContent += ` · 🔁 الجيم ${o.totalRounds || 3} راوندات — النقط بتتراكم واللي يخسر يطلع من الراوند بس ويرجع اللي بعده`;
      else if (o.mode === 'match') $('lobbyDeckInfo').textContent += ' · 🏆 ماتش: أول واحد يوصل 1000 نقطة';
    } else if (L.game === 'domino') {
      const o = L.options;
      $('dominoModeSelect').value = o.mode || 'rounds';
      $('dominoRoundsBox').classList.toggle('hidden', $('dominoModeSelect').value !== 'rounds');
      $('dominoPointsBox').classList.toggle('hidden', $('dominoModeSelect').value !== 'points');
      if (document.activeElement !== $('dominoRoundsInput')) $('dominoRoundsInput').value = o.totalRounds || 3;
      if (document.activeElement !== $('dominoPointsInput')) $('dominoPointsInput').value = o.targetPoints || 100;
      const deal = { 2: 'كل واحد 7 ورقات والباقي على جنب للسحب', 3: 'كل واحد 9 ورقات والبلانكة (0/0) بتتشال', 4: 'كل واحد 7 ورقات' }[L.players.length]
        || '2 لاعبين: 7 + سحب · 3 لاعبين: 9 من غير بلانكة · 4 لاعبين: 7';
      $('lobbyDeckInfo').textContent = `🁢 ${deal} · ` + (o.mode === 'points'
        ? `🏆 مود النقط: أول واحد يوصل ${o.targetPoints || 100} نقطة — فائز الراوند ياخد نقط ورق الخاسرين`
        : `🔁 مود الراوندات: الجيم ${o.totalRounds || 3} راوندات — النقط بتتراكم وأعلى مجموع يكسب`);
    } else $('lobbyDeckInfo').textContent = '';
    if (L.game === 'guess') {
      const o = L.options;
      $('guessModeSelect').value = o.mode || 'solo';
      if (document.activeElement !== $('guessRoundsInput')) $('guessRoundsInput').value = o.totalRounds || 3;
      if (document.activeElement !== $('guessMaxGuessesInput')) $('guessMaxGuessesInput').value = o.maxGuesses || 3;
      const sel = $('guessCategorySelect');
      const cats = L.guessCategories || [];
      if (sel.options.length !== cats.length)
        sel.innerHTML = cats.map(c => `<option value="${c.id}">${escapeHtml(c.label)} (${c.count})</option>`).join('');
      sel.value = o.category;
      const refs = L.players.filter(p => p.role === 'referee').length;
      const pls = L.players.filter(p => p.role === 'player');
      $('lobbyDeckInfo').textContent = `🖼️ ${o.mode === 'team' ? 'تيم ضد تيم' : 'فردي 2 ضد بعض'} · ${o.totalRounds || 3} راوندات · 🎯 ${o.maxGuesses || 3} تخمينات لكل طرف · الحكم: ${refs === 1 ? '✅' : '⚠️ لازم حكم واحد'} · لاعبين: 🅰️${pls.filter(p => p.team === 'A').length} 🅱️${pls.filter(p => p.team === 'B').length} · مشاهدين: ${L.players.filter(p => p.role === 'spectator').length} — اختار دورك من الأزرار جنب اسمك`;
    }
    if (L.game === 'hotseat') {
      const o = L.options;
      if (document.activeElement !== $('hotRoundsInput')) $('hotRoundsInput').value = o.totalRounds || 2;
      if (document.activeElement !== $('hotSecondsInput')) $('hotSecondsInput').value = o.seatSeconds || 90;
      const sel = $('hotCategorySelect');
      const cats = L.guessCategories || [];
      if (sel.options.length !== cats.length)
        sel.innerHTML = cats.map(c => `<option value="${c.id}">${escapeHtml(c.label)} (${c.count})</option>`).join('');
      sel.value = o.category;
      const pls = L.players.filter(p => p.role === 'player').length;
      $('lobbyDeckInfo').textContent = `🔥 كل لاعب يقعد في الكرسي بكلمة سرية والباقيين يستجوبوه أيوه/لأ — الكذب ممنوع والمراوغة مسموحة · ${o.totalRounds || 2} راوندات · ⏰ ${o.seatSeconds || 90} ثانية للكرسي · لاعبين: ${pls} (محتاج 3 على الأقل) · حكم اختياري · اختار دورك من الأزرار جنب اسمك`;
    }
    if (L.game === 'dropcard') {
      const o = L.options;
      if (document.activeElement !== $('dropCardsInput')) $('dropCardsInput').value = o.startCards || 5;
      if (document.activeElement !== $('dropStorySecondsInput')) $('dropStorySecondsInput').value = o.storySeconds || 0;
      if (document.activeElement !== $('dropVoteSecondsInput')) $('dropVoteSecondsInput').value = o.voteSeconds || 0;
      const pls = L.players.filter(p => p.role === 'player').length;
      $('lobbyDeckInfo').textContent = `🃏 كل لاعب يبدأ بـ${o.startCards || 5} كروت — صاحب الدور يقول «نزّل كارت لو انت…» واللي عليه ينزّل كارت ويحكي قصته، والتصويت يقرر الكارت يرجع ولا يفضل مرمي · لاعبين: ${pls} (محتاج 3 على الأقل) · اختار دورك من الأزرار جنب اسمك`;
    }
    if (L.game === 'hidden') {
      const o = L.options;
      if (document.activeElement !== $('hiddenRoundsInput')) $('hiddenRoundsInput').value = o.totalRounds || 5;
      if (document.activeElement !== $('hiddenDiscussSecondsInput')) $('hiddenDiscussSecondsInput').value = o.discussSeconds ?? 60;
      if (document.activeElement !== $('hiddenVoteSecondsInput')) $('hiddenVoteSecondsInput').value = o.voteSeconds || 0;
      const sel = $('hiddenCategorySelect');
      const cats = L.hiddenCategories || [];
      if (sel.options.length !== cats.length)
        sel.innerHTML = cats.map(c => `<option value="${c.id}">${escapeHtml(c.label)} (${c.count})</option>`).join('');
      sel.value = o.category || 'random';
      const pls = L.players.filter(p => p.role === 'player').length;
      $('lobbyDeckInfo').textContent = `🕵️ الكل يجيه نفس السؤال ما عدا واحد يجيه سؤال مختلف قريب منه — جاوبوا، ناقشوا، وصوتوا على المكشوف · ${o.totalRounds || 5} جولات · لاعبين: ${pls} (محتاج 3-10) · اختار دورك من الأزرار جنب اسمك`;
    }
    if (L.game === 'mafia') $('discussSelect').value = String(L.options.discussionSeconds || 60);
    // Seat order = play order. Host can reorder (▲▼), rename bots (✏️),
    // and kick anyone (✕) — bots and humans alike.
    $('playerList').innerHTML = L.players.map((p, i) => `
      <li><span class="dot ${p.connected || p.isBot ? '' : 'off'}"></span>
      <span class="seat-num">${i + 1}</span>
      <span class="p-name">${escapeHtml(p.name)}${p.id === L.hostId ? ' 👑' : ''}${p.id === this.playerId ? ' (you)' : ''}${!p.isBot && !p.connected ? ' 📴' : ''}${L.game === 'guess' ? ' ' + (p.role === 'referee' ? '⚖️ حكم' : p.role === 'spectator' ? '👀 مشاهد' : (p.team === 'B' ? '🅱️' : '🅰️') + ' لاعب') : L.game === 'hotseat' ? ' ' + (p.role === 'referee' ? '⚖️ حكم' : p.role === 'spectator' ? '👀 مشاهد' : '🎤 لاعب') : L.game === 'dropcard' || L.game === 'hidden' ? ' ' + (p.role === 'spectator' ? '👀 مشاهد' : '🎤 لاعب') : ''}</span>
      ${L.game === 'guess' && p.id === this.playerId ? `<span class="lobby-tools">
        <button class="btn small" onclick="App.setRole('player','A')">🅰️ لاعب</button>
        <button class="btn small" onclick="App.setRole('player','B')">🅱️ لاعب</button>
        <button class="btn small" onclick="App.setRole('referee')">⚖️ حكم</button>
        <button class="btn small" onclick="App.setRole('spectator')">👀 مشاهد</button>
      </span>` : ''}
      ${L.game === 'hotseat' && p.id === this.playerId ? `<span class="lobby-tools">
        <button class="btn small" onclick="App.setRole('player')">🎤 لاعب</button>
        <button class="btn small" onclick="App.setRole('referee')">⚖️ حكم</button>
        <button class="btn small" onclick="App.setRole('spectator')">👀 مشاهد</button>
      </span>` : ''}
      ${L.game === 'dropcard' && p.id === this.playerId ? `<span class="lobby-tools">
        <button class="btn small" onclick="App.setRole('player')">🎤 لاعب</button>
        <button class="btn small" onclick="App.setRole('spectator')">👀 مشاهد</button>
      </span>` : ''}
      ${L.game === 'hidden' && p.id === this.playerId ? `<span class="lobby-tools">
        <button class="btn small" onclick="App.setRole('player')">🎤 لاعب</button>
        <button class="btn small" onclick="App.setRole('spectator')">👀 مشاهد</button>
      </span>` : ''}
      ${this.isHost ? `<span class="lobby-tools">
        <button class="btn small" title="قدّم" ${i === 0 ? 'disabled' : ''} onclick="App.moveSeat(${i},-1)">▲</button>
        <button class="btn small" title="أخّر" ${i === L.players.length - 1 ? 'disabled' : ''} onclick="App.moveSeat(${i},1)">▼</button>
        ${p.isBot ? `<button class="btn small" title="غيّر اسم البوت" onclick="App.renameBot('${p.id}')">✏️</button>` : ''}
        ${p.id !== L.hostId ? `<button class="btn small danger" title="شيله من الغرفة" onclick="App.kickPlayer('${p.id}')">✕</button>` : ''}
      </span>` : ''}
      </li>`).join('');
    const n = L.players.length;
    const need = (L.game === 'guess' || L.game === 'hotseat' || L.game === 'dropcard' || L.game === 'hidden') ? ''
      : L.game === 'uno' ? (n < 2 ? ` — need ${2 - n} more` : '')
      : L.game === 'domino' ? (n < 2 ? ' — محتاج لاعب كمان (2-4)' : n > 4 ? ' — أقصى عدد 4' : '')
      : (n < 5 ? ` — need ${5 - n} more (٥-١٥ لاعباً)` : '');
    $('startBtn').textContent = `▶ Start Game (${n} players)${need}`;
  },

  setRole(role, team) { this.send({ type: 'setRole', role, team }); },
  moveSeat(i, dir) {
    const order = this.lobby.players.map(p => p.id);
    const j = i + dir;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    this.send({ type: 'reorder', order });
  },
  renameBot(playerId) {
    const bot = this.lobby.players.find(p => p.id === playerId);
    const name = prompt('اسم البوت الجديد:', bot ? bot.name : '');
    if (name && name.trim()) this.send({ type: 'renameBot', playerId, name: name.trim() });
  },
  kickPlayer(playerId) {
    const p = this.lobby.players.find(x => x.id === playerId);
    if (confirm(`تشيل ${p ? p.name : 'اللاعب'} من الغرفة؟`)) this.send({ type: 'kick', playerId });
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
