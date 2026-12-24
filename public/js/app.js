'use strict';
/* App shell: connection, session restore, lobby. Game screens live in uno.js / mafia.js / domino.js. */
const $ = id => document.getElementById(id);
const App = {
  ws: null, code: null, playerId: null, token: null, game: null, isHost: false,
  lobby: null, reconnectTimer: null,

  init() {
    // Game count is derived from the cards actually rendered, so the
    // header can never drift from reality again (كان مكتوب 14 وهما 17).
    const gameCount = document.querySelectorAll('.game-card').length;
    if (gameCount) {
      $('gamesCountChip').textContent = `🎮 ${gameCount} لعبة`;
      document.title = `LAN Games — ${gameCount} لعبة جماعية على نفس الواي فاي، بدون نت`;
      const meta = $('metaDesc');
      if (meta) meta.content = `${gameCount} لعبة جماعية على الشبكة المحلية: UNO ومافيا ودومينو وتخمين وغيرها — بدون إنترنت.`;
    }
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
    $('createBusBtn').onclick = () => this.create('bus');
    $('createWinkBtn').onclick = () => this.create('wink');
    $('createInsightBtn').onclick = () => this.create('insight');
    $('createImposterBtn').onclick = () => this.create('imposter');
    $('createArenaBtn').onclick = () => this.create('arena');
    $('createForbiddenBtn').onclick = () => this.create('forbidden');
    $('createPretendBtn').onclick = () => this.create('pretend');
    $('createBasraBtn').onclick = () => this.create('basra');
    $('createShayebBtn').onclick = () => this.create('shayeb');
    $('createAshakBtn').onclick = () => this.create('ashak');
    document.querySelectorAll('.add-bot-btn').forEach(b => b.onclick = () => this.send({ type: 'addBot' }));
    $('joinBtn').onclick = () => this.join();
    $('startBtn').onclick = () => this.send({ type: 'start' });
    $('switchGameBtn').onclick = () => {
      const game = $('switchGameSelect').value;
      if (game && game !== this.game) this.send({ type: 'switchGame', game });
    };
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
      extraDecks: Math.max(0, +$('unoExtraDecksInput').value || 0),
      mercyLimit: +$('mercyLimitInput').value || 25,
    } });
    $('deckSelect').onchange = sendDeck;
    $('deckCopiesInput').onchange = sendDeck;
    $('unoExtraDecksInput').onchange = sendDeck;
    $('mercyLimitInput').onchange = sendDeck;
    $('discussSelect').onchange = e => this.send({ type: 'setOptions', options: { discussionSeconds: +e.target.value } });
    const sendDomino = () => this.send({ type: 'setOptions', options: {
      mode: $('dominoModeSelect').value,
      totalRounds: +$('dominoRoundsInput').value || 3,
      targetPoints: +$('dominoPointsInput').value || 100,
      maxRounds: +$('dominoMaxRoundsInput').value || 0,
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
    const sendInsight = () => this.send({ type: 'setOptions', options: {
      flow: $('insightFlowSelect').value,
      category: $('insightCategorySelect').value,
      totalRounds: +$('insightRoundsInput').value || 5,
      answerSeconds: +$('insightAnswerSecondsInput').value || 0,
      pickSeconds: +$('insightPickSecondsInput').value || 0,
    } });
    $('insightFlowSelect').onchange = sendInsight;
    $('insightCategorySelect').onchange = sendInsight;
    $('insightRoundsInput').onchange = sendInsight;
    $('insightAnswerSecondsInput').onchange = sendInsight;
    $('insightPickSecondsInput').onchange = sendInsight;
    const sendWink = () => this.send({ type: 'setOptions', options: {
      totalRounds: +$('winkRoundsInput').value || 3,
      killerCount: +$('winkKillersInput').value || 1,
      detective: $('winkDetectiveSelect').value === '1',
      roundSeconds: +$('winkSecondsInput').value || 0,
    } });
    $('winkRoundsInput').onchange = sendWink;
    $('winkKillersInput').onchange = sendWink;
    $('winkDetectiveSelect').onchange = sendWink;
    $('winkSecondsInput').onchange = sendWink;
    const sendImposter = () => this.send({ type: 'setOptions', options: {
      totalRounds: +$('imposterRoundsInput').value || 3,
      category: $('imposterCategorySelect').value,
      drawSeconds: +$('imposterDrawSecondsInput').value || 0,
      voteSeconds: +$('imposterVoteSecondsInput').value || 0,
    } });
    $('imposterRoundsInput').onchange = sendImposter;
    $('imposterCategorySelect').onchange = sendImposter;
    $('imposterDrawSecondsInput').onchange = sendImposter;
    $('imposterVoteSecondsInput').onchange = sendImposter;
    const sendArena = () => this.send({ type: 'setOptions', options: {
      categories: [...document.querySelectorAll('.arena-cat:checked')].map(c => c.value),
      totalRounds: +$('arenaRoundsSelect').value || 10,
      answerSeconds: +$('arenaSecondsInput').value || 0,
    } });
    $('arenaRoundsSelect').onchange = sendArena;
    $('arenaSecondsInput').onchange = sendArena;
    $('arenaCategoryChecks').onchange = sendArena;
    const sendForbidden = () => this.send({ type: 'setOptions', options: {
      totalRounds: +$('forbiddenRoundsInput').value || 10,
      answerSeconds: +$('forbiddenSecondsInput').value || 0,
    } });
    $('forbiddenRoundsInput').onchange = sendForbidden;
    $('forbiddenSecondsInput').onchange = sendForbidden;
    const sendPretend = () => this.send({ type: 'setOptions', options: {
      totalRounds: +$('pretendRoundsInput').value || 5,
      category: $('pretendCategorySelect').value,
      countdownSeconds: +$('pretendCountdownInput').value || 3,
      performSeconds: +$('pretendPerformInput').value || 5,
      discussSeconds: +$('pretendDiscussInput').value || 0,
      voteSeconds: +$('pretendVoteInput').value || 0,
    } });
    $('pretendRoundsInput').onchange = sendPretend;
    $('pretendCategorySelect').onchange = sendPretend;
    $('pretendCountdownInput').onchange = sendPretend;
    $('pretendPerformInput').onchange = sendPretend;
    $('pretendDiscussInput').onchange = sendPretend;
    $('pretendVoteInput').onchange = sendPretend;
    const sendBus = () => this.send({ type: 'setOptions', options: {
      totalRounds: +$('busRoundsInput').value || 5,
      writingSeconds: +$('busSecondsInput').value || 0,
      letter: $('busLetterSelect').value,
      fields: Object.fromEntries(['boy','girl','animal','plant','object','country','food','job']
        .map(k => [k, $('busField_' + k).checked])),
      customField: $('busCustomInput').value.trim(),
    } });
    $('busRoundsInput').onchange = sendBus;
    $('busSecondsInput').onchange = sendBus;
    $('busLetterSelect').onchange = sendBus;
    $('busCustomInput').onchange = sendBus;
    const sendBasra = () => this.send({ type: 'setOptions', options: {
      mode: $('basraModeSelect').value,
      extraDecks: Math.max(0, +$('basraExtraDecksInput').value || 0),
      targetPoints: +$('basraTargetSelect').value || 101,
      totalRounds: +$('basraRoundsInput').value || 0 } });
    $('basraModeSelect').onchange = sendBasra;
    $('basraExtraDecksInput').onchange = sendBasra;
    $('basraTargetSelect').onchange = sendBasra;
    $('basraRoundsInput').onchange = sendBasra;
    const sendPunishment = () => this.send({ type: 'setOptions', options: {
      punishmentEnabled: $('punishmentEnabledSelect').value === '1',
      punishmentTiming: $('punishmentTimingSelect').value } });
    $('punishmentEnabledSelect').onchange = sendPunishment;
    $('punishmentTimingSelect').onchange = sendPunishment;
    $('powersEnabledSelect').onchange = () => this.send({ type: 'setOptions', options: {
      powersEnabled: $('powersEnabledSelect').value === '1' } });
    $('shayebRoundsInput').onchange = () => this.send({ type: 'setOptions', options: { totalRounds: +$('shayebRoundsInput').value || 5 } });
    const sendAshak = () => this.send({ type: 'setOptions', options: {
      mode: $('ashakModeSelect').value, totalRounds: +$('ashakRoundsInput').value || 3 } });
    $('ashakModeSelect').onchange = sendAshak;
    $('ashakRoundsInput').onchange = sendAshak;
    ['boy','girl','animal','plant','object','country','food','job']
      .forEach(k => $('busField_' + k).onchange = sendBus);
    $('dropCardsInput').onchange = sendDrop;
    $('dropStorySecondsInput').onchange = sendDrop;
    $('dropVoteSecondsInput').onchange = sendDrop;
    $('dominoModeSelect').onchange = sendDomino;
    $('dominoRoundsInput').onchange = sendDomino;
    $('dominoPointsInput').onchange = sendDomino;
    $('dominoMaxRoundsInput').onchange = sendDomino;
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
  create(game) { const name = this.myName(); if (name) this.send({ type: 'create', game, name, role: $('roleSelect').value }); },
  join() {
    const name = this.myName(); if (!name) return;
    const code = $('joinCodeInput').value.trim().toUpperCase();
    if (code.length !== 4) { this.toast('Enter the 4-letter room code'); return; }
    this.send({ type: 'join', code, name, role: $('roleSelect').value });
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
      if (!msg.inGame) { this.hidePunishment(); this.renderPowers(null); this.showScreen('lobby'); this.renderLobby(); }
      else this.showScreen(msg.game);
    } else if (msg.type === 'state') {
      if (msg.state.game === 'uno') { this.showScreen('uno'); UnoUI.onState(msg.state); }
      else if (msg.state.game === 'domino') { this.showScreen('domino'); DominoUI.onState(msg.state); }
      else if (msg.state.game === 'guess') { this.showScreen('guess'); GuessUI.onState(msg.state); }
      else if (msg.state.game === 'hotseat') { this.showScreen('hotseat'); HotSeatUI.onState(msg.state); }
      else if (msg.state.game === 'dropcard') { this.showScreen('dropcard'); DropCardUI.onState(msg.state); }
      else if (msg.state.game === 'hidden') { this.showScreen('hidden'); HiddenUI.onState(msg.state); }
      else if (msg.state.game === 'bus') { this.showScreen('bus'); BusUI.onState(msg.state); }
      else if (msg.state.game === 'wink') { this.showScreen('wink'); WinkUI.onState(msg.state); }
      else if (msg.state.game === 'insight') { this.showScreen('insight'); InsightUI.onState(msg.state); }
      else if (msg.state.game === 'imposter') { this.showScreen('imposter'); ImposterUI.onState(msg.state); }
      else if (msg.state.game === 'arena') { this.showScreen('arena'); ArenaUI.onState(msg.state); }
      else if (msg.state.game === 'forbidden') { this.showScreen('forbidden'); ForbiddenUI.onState(msg.state); }
      else if (msg.state.game === 'pretend') { this.showScreen('pretend'); PretendUI.onState(msg.state); }
      else if (msg.state.game === 'basra') { this.showScreen('basra'); BasraUI.onState(msg.state); }
      else if (msg.state.game === 'shayeb') { this.showScreen('shayeb'); ShayebUI.onState(msg.state); }
      else if (msg.state.game === 'ashak') { this.showScreen('ashak'); AshakUI.onState(msg.state); }
      else { this.showScreen('mafia'); MafiaUI.onState(msg.state); }
      this._lastState = msg.state;
      this.renderPunishment(msg.state);
      this.renderPowers(msg.state);
    } else if (msg.type === 'events') {
      this.onPowerEvents(msg.events);
      if (this.game === 'uno') UnoUI.onEvents(msg.events);
      else if (this.game === 'domino') DominoUI.onEvents(msg.events);
      else if (this.game === 'guess') GuessUI.onEvents(msg.events);
      else if (this.game === 'hotseat') HotSeatUI.onEvents(msg.events);
      else if (this.game === 'dropcard') DropCardUI.onEvents(msg.events);
      else if (this.game === 'hidden') HiddenUI.onEvents(msg.events);
      else if (this.game === 'bus') BusUI.onEvents(msg.events);
      else if (this.game === 'wink') WinkUI.onEvents(msg.events);
      else if (this.game === 'insight') InsightUI.onEvents(msg.events);
      else if (this.game === 'imposter') ImposterUI.onEvents(msg.events);
      else if (this.game === 'arena') ArenaUI.onEvents(msg.events);
      else if (this.game === 'forbidden') ForbiddenUI.onEvents(msg.events);
      else if (this.game === 'pretend') PretendUI.onEvents(msg.events);
      else if (this.game === 'basra') BasraUI.onEvents(msg.events);
      else if (this.game === 'shayeb') ShayebUI.onEvents(msg.events);
      else if (this.game === 'ashak') AshakUI.onEvents(msg.events);
      else MafiaUI.onEvents(msg.events);
    } else if (msg.type === 'error') {
      this.toast(this.powersLangEn() && msg.messageEn ? msg.messageEn : msg.message);
    }
  },

  showScreen(name) {
    const changed = this._screen !== name;
    this._screen = name;
    for (const s of ['home', 'lobby', 'uno', 'mafia', 'domino', 'guess', 'hotseat', 'dropcard', 'hidden', 'insight', 'wink', 'imposter', 'arena', 'forbidden', 'pretend', 'bus', 'basra', 'shayeb', 'ashak']) $('screen-' + s).classList.toggle('hidden', s !== name);
    // Fresh screen starts at the top; state updates on the same screen
    // never yank the scroll position away from the player.
    if (changed) { const el = $('screen-' + name); if (el) el.scrollTop = 0; }
    $('roomBadge').classList.toggle('hidden', !this.code || name === 'home');
    $('topbarLeaveBtn').classList.toggle('hidden', !this.code || name === 'home');
    if (window.HandOrder) HandOrder.syncButton(name);
    if (this.code) $('roomCodeBadge').textContent = this.code;
  },

  renderLobby() {
    const L = this.lobby;
    $('lobbyTitle').textContent = L.game === 'uno' ? "🃏 UNO — Show 'Em No Mercy" : L.game === 'domino' ? '🁢 الدومينو المصري' : L.game === 'guess' ? '🖼️ لعبة التخمين' : L.game === 'hotseat' ? '🔥 الكرسي السخن — Who Said It' : L.game === 'dropcard' ? '🃏 نزّل كارت لو عليك — دسوت جانج' : L.game === 'hidden' ? '🕵️ لا تنكشف' : L.game === 'insight' ? '💡 إنسايت — Insight' : L.game === 'wink' ? '😉 غمزة — القاتل الغمّاز' : L.game === 'imposter' ? '🎨 الرسام الدخيل' : L.game === 'arena' ? '⚔️ الكل ضد الكل' : L.game === 'forbidden' ? '🚫 ممنوع تجاوب متلي' : L.game === 'pretend' ? '🎭 عامل حالك' : L.game === 'bus' ? '🚌 أتوبيس كومبليت — اسم حيوان جماد' : L.game === 'basra' ? '🃏 بصرة (كوتشينة)' : L.game === 'shayeb' ? '👴 الشايب' : L.game === 'ashak' ? '🤥 أشك' : '🌙 لعبة المافيا';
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
    $('busOptions').classList.toggle('hidden', L.game !== 'bus');
    $('winkOptions').classList.toggle('hidden', L.game !== 'wink');
    $('insightOptions').classList.toggle('hidden', L.game !== 'insight');
    $('imposterOptions').classList.toggle('hidden', L.game !== 'imposter');
    $('arenaOptions').classList.toggle('hidden', L.game !== 'arena');
    $('forbiddenOptions').classList.toggle('hidden', L.game !== 'forbidden');
    $('pretendOptions').classList.toggle('hidden', L.game !== 'pretend');
    $('basraOptions').classList.toggle('hidden', L.game !== 'basra');
    $('shayebOptions').classList.toggle('hidden', L.game !== 'shayeb');
    $('ashakOptions').classList.toggle('hidden', L.game !== 'ashak');
    const isTable = ['uno', 'domino', 'basra', 'shayeb', 'ashak'].includes(L.game);
    $('punishmentOptions').classList.toggle('hidden', !isTable);
    $('powersOptions').classList.toggle('hidden', !isTable);
    // Everyone in the lobby sees that the mode is on (consent), even
    // though individual powers/handicaps stay secret on each phone.
    $('powersLobbyNotice').classList.toggle('hidden', !(isTable && L.options.powersEnabled));
    if (isTable) {
      $('punishmentEnabledSelect').value = L.options.punishmentEnabled ? '1' : '0';
      $('punishmentTimingSelect').value = L.options.punishmentTiming || 'end';
      $('punishmentTimingBox').classList.toggle('hidden', !L.options.punishmentEnabled);
      $('powersEnabledSelect').value = L.options.powersEnabled ? '1' : '0';
    }
    $('hostControls').classList.toggle('hidden', !this.isHost);
    $('waitHost').classList.toggle('hidden', this.isHost);
    if (document.activeElement !== $('switchGameSelect')) $('switchGameSelect').value = L.game;
    if (L.game === 'uno') {
      const o = L.options;
      $('modeSelect').value = o.mode || 'single';
      $('roundsBox').classList.toggle('hidden', $('modeSelect').value !== 'rounds');
      if (document.activeElement !== $('roundsInput')) $('roundsInput').value = o.totalRounds || 3;
      $('deckSelect').value = o.deckMode || (o.doubleDeck ? 'double' : 'single');
      $('customDeckBox').classList.toggle('hidden', $('deckSelect').value !== 'custom');
      if (document.activeElement !== $('deckCopiesInput')) $('deckCopiesInput').value = o.deckCopies || 1;
      if (document.activeElement !== $('unoExtraDecksInput')) $('unoExtraDecksInput').value = o.extraDecks || 0;
      if (document.activeElement !== $('mercyLimitInput')) $('mercyLimitInput').value = o.mercyLimit || 25;
      const playerCount = L.players.filter(p => p.role === 'player').length;
      const autoDecks = o.autoDeckCopies || (playerCount >= 12 ? 3 : playerCount >= 7 ? 2 : 1);
      const effectiveDecks = o.effectiveDeckCopies || Math.max(autoDecks, o.deckCopies || 1) + (o.extraDecks || 0);
      const effectiveMercy = o.effectiveMercyLimit || Math.max(o.mercyLimit || 25, autoDecks >= 3 ? 45 : autoDecks === 2 ? 35 : 25);
      const range = autoDecks >= 3 ? '12–15 لاعب' : autoDecks === 2 ? '7–11 لاعب' : '2–6 لاعبين';
      $('lobbyDeckInfo').textContent =
        `🃏 الكومات الفعلية: ${effectiveDecks} كومة = ${effectiveDecks * 168} كارت — الخروج عند ${effectiveMercy} كارت · ` +
        `الحد التلقائي ${autoDecks} لأن عدد اللاعبين ${playerCount} (${range})` +
        `${o.extraDecks ? ` · +${o.extraDecks} كومة إضافية من الهوست` : ''}` +
        `${o.deckMode === 'double' ? ' · مود ضعف الورق مفعّل كطلب كومتين على الأقل' : o.deckMode === 'custom' ? ` · المخصص طالب ${o.deckCopies} نسخة وحد ${o.mercyLimit}، والتلقائي حد أدنى مينزلش عنه` : ''}`;
      if (o.mode === 'rounds') $('lobbyDeckInfo').textContent += ` · 🔁 الجيم ${o.totalRounds || 3} راوندات — النقط بتتراكم واللي يخسر يطلع من الراوند بس ويرجع اللي بعده`;
      else if (o.mode === 'match') $('lobbyDeckInfo').textContent += ' · 🏆 ماتش: أول واحد يوصل 1000 نقطة';
    } else if (L.game === 'domino') {
      const o = L.options;
      $('dominoModeSelect').value = o.mode || 'rounds';
      $('dominoRoundsBox').classList.toggle('hidden', $('dominoModeSelect').value !== 'rounds');
      $('dominoPointsBox').classList.toggle('hidden', $('dominoModeSelect').value !== 'points');
      if (document.activeElement !== $('dominoRoundsInput')) $('dominoRoundsInput').value = o.totalRounds || 3;
      if (document.activeElement !== $('dominoPointsInput')) $('dominoPointsInput').value = o.targetPoints || 100;
      if (document.activeElement !== $('dominoMaxRoundsInput')) $('dominoMaxRoundsInput').value = o.maxRounds || 0;
      const deal = { 2: 'كل واحد 7 ورقات والباقي على جنب للسحب', 3: 'كل واحد 9 ورقات والبلانكة (0/0) بتتشال', 4: 'كل واحد 7 ورقات' }[L.players.length]
        || '2 لاعبين: 7 + سحب · 3 لاعبين: 9 من غير بلانكة · 4 لاعبين: 7';
      $('lobbyDeckInfo').textContent = `🁢 ${deal} · ` + (o.mode === 'points'
        ? `🏆 مود النقط: أول واحد يوصل ${o.targetPoints || 100} نقطة — فائز الراوند ياخد نقط ورق الخاسرين`
        : `🔁 مود الراوندات: الجيم ${o.totalRounds || 3} راوندات — النقط بتتراكم وأعلى مجموع يكسب`);
      if (o.mode === 'points' && o.maxRounds) $('lobbyDeckInfo').textContent += ` · حد أقصى ${o.maxRounds} راوندات`;
      $('lobbyDeckInfo').textContent += ' · البوتات متاحة 🤖';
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
    if (L.game === 'insight') {
      const o = L.options;
      $('insightFlowSelect').value = o.flow || 'classic';
      $('insightCategorySelect').value = o.category || 'normal';
      if (document.activeElement !== $('insightRoundsInput')) $('insightRoundsInput').value = o.totalRounds || 5;
      if (document.activeElement !== $('insightAnswerSecondsInput')) $('insightAnswerSecondsInput').value = o.answerSeconds || 0;
      if (document.activeElement !== $('insightPickSecondsInput')) $('insightPickSecondsInput').value = o.pickSeconds || 0;
      const pls = L.players.filter(p => p.role === 'player').length;
      $('lobbyDeckInfo').textContent = `💡 إنسايت: كلاسيك (المختار يختار أفضل إجابة عنه +100) / بلاك آوت (الكل يجاوب ما عدا واحد + عجلة عقوبات 🎡) / باتل (إكمال جمل والتصويت) · مودات أسئلة: عادي/سبايسي/عميق/مجنون/مشاكل · ${o.totalRounds || 5} جولات · لاعبين: ${pls} (محتاج 3-10) · اختار دورك من الأزرار جنب اسمك`;
    }
    if (L.game === 'wink') {
      const o = L.options;
      if (document.activeElement !== $('winkRoundsInput')) $('winkRoundsInput').value = o.totalRounds || 3;
      if (document.activeElement !== $('winkKillersInput')) $('winkKillersInput').value = o.killerCount || 1;
      $('winkDetectiveSelect').value = o.detective ? '1' : '0';
      if (document.activeElement !== $('winkSecondsInput')) $('winkSecondsInput').value = o.roundSeconds || 0;
      const pls = L.players.filter(p => p.role === 'player').length;
      $('lobbyDeckInfo').textContent = `😉 غمزة: قاتل غمّاز سري يغمز بعينه في الحقيقة، والضحية تستنى ثواني وتموت مسرحياً وتعلن موتها من تلفونها — اتهام صح يطلّع القاتل واتهام غلط يطلّع صاحب الاتهام · ${o.totalRounds || 3} جولات · قتلة: ${o.killerCount || 1}${o.detective ? ' · في محقق 🕵️' : ''} · لاعبين: ${pls} (محتاج 5-15) · اختار دورك من الأزرار جنب اسمك`;
    }
    if (L.game === 'imposter') {
      const o = L.options;
      if (document.activeElement !== $('imposterRoundsInput')) $('imposterRoundsInput').value = o.totalRounds || 3;
      if (document.activeElement !== $('imposterDrawSecondsInput')) $('imposterDrawSecondsInput').value = o.drawSeconds ?? 30;
      if (document.activeElement !== $('imposterVoteSecondsInput')) $('imposterVoteSecondsInput').value = o.voteSeconds || 0;
      const sel = $('imposterCategorySelect');
      const cats = L.imposterCategories || [];
      if (sel.options.length !== cats.length)
        sel.innerHTML = cats.map(c => `<option value="${c.id}">${escapeHtml(c.label)} (${c.count})</option>`).join('');
      sel.value = o.category || 'random';
      const pls = L.players.filter(p => p.role === 'player').length;
      $('lobbyDeckInfo').textContent = `🎨 الرسام الدخيل: الكلمة السرية توصل للكل ما عدا واحد يشوف «؟» — ارسموا بالدور على لوحة واحدة بحبر قليل (جولتين رسم)، وبعدين صوّتوا على الدخيل؛ لو اتكشف له تخمين أخير للكلمة · ${o.totalRounds || 3} جولات · لاعبين: ${pls} (محتاج 4-10) · اختار دورك من الأزرار جنب اسمك`;
    }
    if (L.game === 'arena') {
      const o = L.options;
      $('arenaRoundsSelect').value = String([10, 20, 30].includes(o.totalRounds) ? o.totalRounds : 10);
      if (document.activeElement !== $('arenaSecondsInput')) $('arenaSecondsInput').value = o.answerSeconds ?? 20;
      const box = $('arenaCategoryChecks');
      const cats = L.arenaCategories || [];
      if (box.children.length !== cats.length)
        box.innerHTML = cats.map(c =>
          `<label style="display:inline-block;margin:4px 8px"><input type="checkbox" class="arena-cat" value="${c.id}"> ${escapeHtml(c.label)} (${c.count})</label>`).join('');
      const chosen = o.categories || [];
      box.querySelectorAll('.arena-cat').forEach(c => { c.checked = chosen.includes(c.id); });
      const pls = L.players.filter(p => p.role === 'player').length;
      const catNames = chosen.length
        ? cats.filter(c => chosen.includes(c.id)).map(c => c.label).join(' · ') : 'كل الفئات';
      $('lobbyDeckInfo').textContent = `⚔️ الكل ضد الكل: نفس السؤال يظهر للكل في نفس اللحظة وكل واحد يكتب إجابته القصيرة — أول إجابة صح +1000 وبيقل بالترتيب والوقت · ${o.totalRounds || 10} أسئلة · ⏰ ${o.answerSeconds ?? 20} ثانية للسؤال · الفئات: ${catNames} · لاعبين: ${pls} (محتاج 2-16) · اختار دورك من الأزرار جنب اسمك`;
    }
    if (L.game === 'forbidden') {
      const o = L.options;
      if (document.activeElement !== $('forbiddenRoundsInput')) $('forbiddenRoundsInput').value = o.totalRounds || 10;
      if (document.activeElement !== $('forbiddenSecondsInput')) $('forbiddenSecondsInput').value = o.answerSeconds ?? 15;
      const pls = L.players.filter(p => p.role === 'player').length;
      $('lobbyDeckInfo').textContent = `🚫 ممنوع تجاوب متلي: نفس التحدي للكل مع إجابة ممنوعة — جاوب صح من التصنيف بس مختلفة عن الممنوعة وعن غيرك · فريدة +100 وأسرع فريدة +50 بونص ومكررة +25 والممنوعة صفر · ${o.totalRounds || 10} تحديات · ⏰ ${o.answerSeconds ?? 15} ثانية للتحدي · بنك ${L.forbiddenCount || ''} تحدي · لاعبين: ${pls} (محتاج 2-16) · اختار دورك من الأزرار جنب اسمك`;
    }
    if (L.game === 'pretend') {
      const o = L.options;
      if (document.activeElement !== $('pretendRoundsInput')) $('pretendRoundsInput').value = o.totalRounds || 5;
      if (document.activeElement !== $('pretendCountdownInput')) $('pretendCountdownInput').value = o.countdownSeconds ?? 3;
      if (document.activeElement !== $('pretendPerformInput')) $('pretendPerformInput').value = o.performSeconds ?? 5;
      if (document.activeElement !== $('pretendDiscussInput')) $('pretendDiscussInput').value = o.discussSeconds ?? 60;
      if (document.activeElement !== $('pretendVoteInput')) $('pretendVoteInput').value = o.voteSeconds || 0;
      const sel = $('pretendCategorySelect');
      const cats = L.pretendCategories || [];
      if (sel.options.length !== cats.length)
        sel.innerHTML = cats.map(c => `<option value="${c.id}">${escapeHtml(c.label)} (${c.count})</option>`).join('');
      sel.value = o.category || 'random';
      const pls = L.players.filter(p => p.role === 'player').length;
      $('lobbyDeckInfo').textContent = `🎭 عامل حالك: مهمة سرية على بطاقة الكل ما عدا الممثل ميعرفهاش وبيقلد الباقيين — عد تنازلي متزامن وتنفيذ في الحقيقة، وبعدين مناقشة وتصويت؛ غلط = مهمة جديدة بنفس الممثل لحد 4 مهمات · ${o.totalRounds || 5} جولات · لاعبين: ${pls} (محتاج 4-10) · اختار دورك من الأزرار جنب اسمك`;
    }
    if (L.game === 'bus') {
      const o = L.options;
      if (document.activeElement !== $('busRoundsInput')) $('busRoundsInput').value = o.totalRounds || 5;
      if (document.activeElement !== $('busSecondsInput')) $('busSecondsInput').value = o.writingSeconds ?? 120;
      $('busLetterSelect').value = o.letter || 'random';
      if (document.activeElement !== $('busCustomInput')) $('busCustomInput').value = o.customField || '';
      for (const k of ['boy','girl','animal','plant','object','country','food','job'])
        $('busField_' + k).checked = !o.fields || o.fields[k] !== false;
      const pls = L.players.filter(p => p.role === 'player').length;
      $('lobbyDeckInfo').textContent = `🚌 أتوبيس كومبليت: حرف وخانات (اسم ولد/بنت، حيوان، نبات، جماد، بلد، أكلة، مهنة) — أول واحد يخلص يدوس أتوبيس كومبليت ويوقف الجولة، فريدة 10 ومكررة 5 وغلط 0 · ${o.totalRounds || 5} جولات · لاعبين: ${pls} (محتاج 2-12) · اختار دورك من الأزرار جنب اسمك`;
    }
    if (L.game === 'basra') {
      const o = L.options;
      $('basraModeSelect').value = o.mode || 'teams';
      if (document.activeElement !== $('basraExtraDecksInput')) $('basraExtraDecksInput').value = o.extraDecks || 0;
      $('basraTargetSelect').value = String(o.targetPoints || 101);
      if (document.activeElement !== $('basraRoundsInput')) $('basraRoundsInput').value = o.totalRounds || 0;
      const pls = L.players.filter(p => p.role === 'player').length;
      const autoDecks = o.autoDecks || Math.max(1, Math.ceil(Math.max(pls, 1) / 4));
      const effectiveDecks = o.effectiveDecks || autoDecks + (o.extraDecks || 0);
      const deckText = `الكومات الفعلية ${effectiveDecks} × 52 = ${effectiveDecks * 52} كارت · التلقائي ${autoDecks} لأن اللاعبين ${pls} (كومة لكل 4)${o.extraDecks ? ` · +${o.extraDecks} إضافية من الهوست` : ''} · ممنوع النزول عن التلقائي`;
      $('basraDeckInfo').textContent = deckText;
      const teamCounts = ['A', 'B'].map(t => L.players.filter(p => p.role === 'player' && p.team === t).length);
      $('lobbyDeckInfo').textContent = `🃏 بصرة (كوتشينة): ${o.mode === 'ffa' ? '⚔️ كل واحد ضد الكل بنقط فردية' : `👥 فرق 🅰️${teamCounts[0]} ضد 🅱️${teamCounts[1]} — عيّن فريقك من الأزرار جنب اسمك`} · 4 كروت لكل لاعب و4 على الأرض — خد بنفس الرقم أو بمجموعه، الولد يقش، 7 الديناري الكومي، والبصرة بـ10 · ${deckText} · الهدف ${o.targetPoints || 101} نقطة${o.totalRounds ? ` أو ${o.totalRounds} راوندات أيهما أول` : ''} · لاعبين: ${pls} من 12 · اختار دورك وفريقك من الأزرار جنب اسمك`;
    }
    if (L.game === 'shayeb') {
      if (document.activeElement !== $('shayebRoundsInput')) $('shayebRoundsInput').value = L.options.totalRounds || 5;
      const pls = L.players.filter(p => p.role === 'player').length;
      $('lobbyDeckInfo').textContent = `👴 الشايب: الأزواج بتترمي لوحدها، واسحب كارت مقلوب من اللي قبلك — اللي يفضل معاه شايب الكبة يخسر · ${L.options.totalRounds || 5} راوندات · لاعبين: ${pls} (محتاج 3-8) · اختار دورك من الأزرار جنب اسمك`;
    }
    if (L.game === 'ashak') {
      $('ashakModeSelect').value = L.options.mode || 'cards';
      if (document.activeElement !== $('ashakRoundsInput')) $('ashakRoundsInput').value = L.options.totalRounds || 3;
      const pls = L.players.filter(p => p.role === 'player').length;
      $('lobbyDeckInfo').textContent = `🤥 أشك ${L.options.mode === 'domino' ? 'دومينو: الإعلان برقم، ارمي 1-7 بلاطات، والبلاطة صادقة لو الرقم على أي طرف' : 'كروت: الإعلان برقم الكارت (A لحد K)، ارمي 1-4 مقلوبين'} — اللي بعدك يرمي أو يعدّي أو يقول أشك؛ الكداب يشيل الكومة كلها، ولو الكل عدّى بيتصوّت على موت الكومة · ${L.options.totalRounds || 3} راوندات · لاعبين: ${pls} (محتاج 3-8) · اختار دورك من الأزرار جنب اسمك`;
    }
    if (L.game === 'mafia') $('discussSelect').value = String(L.options.discussionSeconds || 60);
    // Seat order = play order. Host can reorder (▲▼), rename bots (✏️),
    // and kick anyone (✕) — bots and humans alike.
    $('playerList').innerHTML = L.players.map((p, i) => `
      <li><span class="dot ${p.connected || p.isBot ? '' : 'off'}"></span>
      <span class="seat-num">${i + 1}</span>
      <span class="p-name">${escapeHtml(p.name)}${p.id === L.hostId ? ' 👑' : ''}${p.id === this.playerId ? ' (you)' : ''}${!p.isBot && !p.connected ? ' 📴' : ''}${L.game === 'guess' ? ' ' + (p.role === 'referee' ? '⚖️ حكم' : p.role === 'spectator' ? '👀 مشاهد' : (p.team === 'B' ? '🅱️' : '🅰️') + ' لاعب') : L.game === 'hotseat' ? ' ' + (p.role === 'referee' ? '⚖️ حكم' : p.role === 'spectator' ? '👀 مشاهد' : '🎤 لاعب') : L.game === 'basra' ? ' ' + (p.role === 'spectator' ? '👀 مشاهد' : L.options.mode === 'ffa' ? '⚔️ فردي' : (p.team === 'B' ? '🅱️ فريق ب' : '🅰️ فريق أ')) : L.game === 'dropcard' || L.game === 'hidden' || L.game === 'insight' || L.game === 'wink' || L.game === 'imposter' || L.game === 'arena' || L.game === 'forbidden' || L.game === 'pretend' || L.game === 'bus' || L.game === 'shayeb' || L.game === 'ashak' ? ' ' + (p.role === 'spectator' ? '👀 مشاهد' : p.role === 'referee' ? '⚖️ حكم' : '🎤 لاعب') : ''}</span>
      ${L.game === 'guess' && p.id === this.playerId ? `<span class="lobby-tools">
        <button class="btn small" onclick="App.setTeam('A')">🅰️ لاعب</button>
        <button class="btn small" onclick="App.setTeam('B')">🅱️ لاعب</button>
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
      ${L.game === 'insight' && p.id === this.playerId ? `<span class="lobby-tools">
        <button class="btn small" onclick="App.setRole('player')">🎤 لاعب</button>
        <button class="btn small" onclick="App.setRole('spectator')">👀 مشاهد</button>
      </span>` : ''}
      ${L.game === 'wink' && p.id === this.playerId ? `<span class="lobby-tools">
        <button class="btn small" onclick="App.setRole('player')">🎤 لاعب</button>
        <button class="btn small" onclick="App.setRole('referee')">⚖️ حكم</button>
        <button class="btn small" onclick="App.setRole('spectator')">👀 مشاهد</button>
      </span>` : ''}
      ${L.game === 'imposter' && p.id === this.playerId ? `<span class="lobby-tools">
        <button class="btn small" onclick="App.setRole('player')">🎤 لاعب</button>
        <button class="btn small" onclick="App.setRole('spectator')">👀 مشاهد</button>
      </span>` : ''}
      ${L.game === 'arena' && p.id === this.playerId ? `<span class="lobby-tools">
        <button class="btn small" onclick="App.setRole('player')">🎤 لاعب</button>
        <button class="btn small" onclick="App.setRole('spectator')">👀 مشاهد</button>
      </span>` : ''}
      ${L.game === 'forbidden' && p.id === this.playerId ? `<span class="lobby-tools">
        <button class="btn small" onclick="App.setRole('player')">🎤 لاعب</button>
        <button class="btn small" onclick="App.setRole('spectator')">👀 مشاهد</button>
      </span>` : ''}
      ${L.game === 'pretend' && p.id === this.playerId ? `<span class="lobby-tools">
        <button class="btn small" onclick="App.setRole('player')">🎤 لاعب</button>
        <button class="btn small" onclick="App.setRole('spectator')">👀 مشاهد</button>
      </span>` : ''}
      ${L.game === 'basra' && p.id === this.playerId ? `<span class="lobby-tools">
        ${L.options.mode === 'ffa'
          ? `<button class="btn small" onclick="App.setRole('player')">⚔️ لاعب فردي</button>`
          : `<button class="btn small" onclick="App.setTeam('A')">🅰️ فريق أ</button>
             <button class="btn small" onclick="App.setTeam('B')">🅱️ فريق ب</button>`}
        <button class="btn small" onclick="App.setRole('spectator')">👀 مشاهد</button>
      </span>` : ''}
      ${(L.game === 'shayeb' || L.game === 'ashak') && p.id === this.playerId ? `<span class="lobby-tools">
        <button class="btn small" onclick="App.setRole('player')">🎤 لاعب</button>
        <button class="btn small" onclick="App.setRole('spectator')">👀 مشاهد</button>
      </span>` : ''}
      ${L.game === 'bus' && p.id === this.playerId ? `<span class="lobby-tools">
        <button class="btn small" onclick="App.setRole('player')">🎤 لاعب</button>
        <button class="btn small" onclick="App.setRole('referee')">⚖️ حكم</button>
        <button class="btn small" onclick="App.setRole('spectator')">👀 مشاهد</button>
      </span>` : ''}
      ${this.isHost ? `<span class="lobby-tools">
        ${(L.game === 'guess' || (L.game === 'basra' && L.options.mode !== 'ffa')) && p.role === 'player' ? `<button class="btn small" title="حطه في فريق أ" onclick="App.setTeam('A','${p.id}')">🅰️</button><button class="btn small" title="حطه في فريق ب" onclick="App.setTeam('B','${p.id}')">🅱️</button>` : ''}
        <button class="btn small" title="قدّم" ${i === 0 ? 'disabled' : ''} onclick="App.moveSeat(${i},-1)">▲</button>
        <button class="btn small" title="أخّر" ${i === L.players.length - 1 ? 'disabled' : ''} onclick="App.moveSeat(${i},1)">▼</button>
        ${p.isBot ? `<button class="btn small" title="غيّر اسم البوت" onclick="App.renameBot('${p.id}')">✏️</button>` : ''}
        ${p.id !== L.hostId ? `<button class="btn small danger" title="شيله من الغرفة" onclick="App.kickPlayer('${p.id}')">✕</button>` : ''}
      </span>` : ''}
      </li>`).join('');
    const n = L.players.length;
    const need = (L.game === 'guess' || L.game === 'hotseat' || L.game === 'dropcard' || L.game === 'hidden' || L.game === 'insight' || L.game === 'wink' || L.game === 'imposter' || L.game === 'arena' || L.game === 'forbidden' || L.game === 'pretend' || L.game === 'bus' || L.game === 'basra' || L.game === 'shayeb' || L.game === 'ashak') ? ''
      : L.game === 'uno' ? (n < 2 ? ` — need ${2 - n} more` : '')
      : L.game === 'domino' ? (n < 2 ? ' — محتاج لاعب كمان (2-4)' : n > 4 ? ' — أقصى عدد 4' : '')
      : (n < 5 ? ` — need ${5 - n} more (٥-١٥ لاعباً)` : '');
    $('startBtn').textContent = `▶ Start Game (${n} players)${need}`;
  },

  // ----- 😈 نظام العقاب: secret submission + reveal overlay -----
  hidePunishment() { const ov = $('punishOverlay'); if (ov) ov.classList.add('hidden'); this._punishSig = null; },
  renderPunishment(st) {
    const ps = st && st.punishment;
    const ov = $('punishOverlay');
    if (!ps || !ps.enabled || (ps.stage !== 'submit' && ps.stage !== 'reveal' && ps.stage !== 'final')) {
      this.hidePunishment();
      return;
    }
    const reveal = ps.stage === 'final' ? ps.finalReveal : ps.reveal;
    const sig = [ps.stage, ps.context, ps.submittedIds.join(','), ps.poolCount,
      reveal ? [reveal.loserId, reveal.loserName, reveal.text, reveal.skipped, reveal.reason].join('|') : ''].join('#');
    if (ps.stage === 'final' && this._punishDismissed === sig) { ov.classList.add('hidden'); return; }
    if (sig === this._punishSig && !ov.classList.contains('hidden')) return;
    const typed = ($('punishInput') || {}).value || '';
    this._punishSig = sig;
    const nameOf = id => ((st.players || []).find(p => p.id === id) || {}).name || 'لاعب';
    let html = '';
    if (ps.stage === 'submit') {
      const me = (this.lobby && this.lobby.players || []).find(p => p.id === this.playerId);
      const iSubmitted = ps.submittedIds.includes(this.playerId);
      const chips = (st.players || []).filter(p => p.role !== 'spectator' && !p.removed).map(p =>
        `<span class="${ps.submittedIds.includes(p.id) ? '' : 'waiting'}">${ps.submittedIds.includes(p.id) ? '✅' : '⏳'} ${escapeHtml(p.name)}</span>`).join('');
      html = `<div class="big-emoji">😈</div>
        <h3>${ps.context === 'pre' ? 'قبل ما نبدأ: ضيف عقاب في السر' : 'راوند جديد جاي: ضيف عقاب جديد في السر'}</h3>
        <p class="hint">العقاب بيتحط في بول سري بيتراكم طول الماتش (${ps.poolCount} عقاب لحد دلوقتي).
        ${ps.timing === 'round' ? 'خسران كل راوند ياخد عقاب عشوائي، والخسران العام في الآخر ياخد عقاب أخير.' : 'الخسران العام بأقل مجموع نقط في الآخر ياخد عقاب عشوائي من البول.'}
        محدش هيعرف مين كتب ايه.</p>
        <div class="punish-submitted">${chips}</div>
        <p class="hint">سلّم ${ps.submittedCount} من ${ps.totalSubmitters}</p>`;
      if (me && me.role === 'spectator') html += '<p class="hint">👀 إنت مشاهد — اللاعبين بس اللي يضيفوا عقابات.</p>';
      else if (iSubmitted) html += '<p>✅ عقابك اتسلّم في السر. مستنيين الباقيين…</p>';
      else html += `<textarea id="punishInput" maxlength="120" placeholder="اكتب عقاب خفيف ومضحك… مثال: يغني قدام الكل 🎤"></textarea>
        <button class="big-btn go-btn" style="margin-top:10px" onclick="App.submitPunishment()">😈 سلّم العقاب في السر</button>`;
      if (this.isHost) html += `<button class="btn danger" style="margin-top:10px" onclick="App.action('forcePunishment')">⏭️ كمّل من غير اللي اتأخر (هوست)</button>`;
    } else if (reveal) {
      const final = ps.stage === 'final';
      if (reveal.skipped) {
        html = `<div class="big-emoji">🤖😈</div>
          <h3>${final ? 'العقاب النهائي' : 'عقاب الراوند'}: مفيش تنفيذ</h3>
          <div class="punish-text">${reveal.reason === 'no-human'
            ? 'مفيش بشر مرشحين للعقاب، فمفيش تنفيذ المرة دي.'
            : `الخسران بوت (${escapeHtml(reveal.loserName || 'بوت')})، والبوت ميتنفذش عليه عقاب — فمفيش تنفيذ في ${final ? 'النهائي' : 'الراوند'} ده.`}</div>
          <p class="hint">مفيش عقاب اتسحب من البول، وفاضل ${reveal.poolLeft} عقاب زي ما هما. البوت يضيف عقاب بس، والتنفيذ على البشر فقط.</p>`;
      } else {
        html = `<div class="big-emoji">${final ? '🏁😈' : '😈'}</div>
          <h3>${final ? 'العقاب النهائي' : 'عقاب الراوند'} على ${escapeHtml(reveal.loserName)}</h3>
          ${reveal.tie ? `<p class="hint">كان في تعادل في الأقل بين البشر: ${reveal.candidateNames.map(escapeHtml).join('، ')} — والاختيار العشوائي وقع على ${escapeHtml(reveal.loserName)}.${reveal.botCandidateNames && reveal.botCandidateNames.length ? ` البوتات المتعادلة (${reveal.botCandidateNames.map(escapeHtml).join('، ')}) بره الاختيار لأن العقاب ميتنفذش على بوت.` : ''}</p>` : ''}
          ${reveal.empty
            ? '<div class="punish-text">البول فاضي — مفيش عقاب المرة دي 😅</div>'
            : `<div class="punish-text">${escapeHtml(reveal.text)}</div>
               <p class="hint">عقاب عشوائي من البول السري — محدش يعرف مين كتبه. فاضل ${reveal.poolLeft} عقاب في البول.</p>`}`;
      }
      if (final) html += `<button class="big-btn go-btn" onclick="App.dismissPunishment()">تمام، شفت العقاب 😈</button>`;
      else if (this.isHost) html += `<button class="big-btn go-btn" onclick="App.action('continuePunishment')">▶ الراوند اللي بعده</button>`;
      else html += '<p class="hint">مستنيين الهوست يبدأ الراوند اللي بعده…</p>';
    }
    $('punishBox').innerHTML = html;
    ov.classList.remove('hidden');
    const input = $('punishInput');
    if (input && typed) input.value = typed;
  },
  submitPunishment() {
    const input = $('punishInput');
    const text = input ? input.value.trim() : '';
    if (!text) { this.toast('اكتب العقاب الأول 😈'); return; }
    this.action('submitPunishment', { text });
  },
  dismissPunishment() {
    this._punishDismissed = this._punishSig;
    this.hidePunishment();
  },

  // ----- ⚡ مود القوى السرية: private panel + secret choice overlay -----
  // Rendered bilingually from the catalog fields the server sends for
  // THIS phone only (data-no-i18n containers). The panel lives at the
  // top of the screen — never next to the UNO draw pile.
  powersLangEn() { return !!(window.I18N && I18N.lang === 'en'); },
  powerName(def) { return this.powersLangEn() ? def.nameEn : def.nameAr; },
  powerDesc(def) { return this.powersLangEn() ? def.descEn : def.descAr; },
  powerLevelLabel(level) {
    const en = this.powersLangEn();
    return level === 'large' ? (en ? 'Large power' : 'قوة كبيرة')
      : level === 'medium' ? (en ? 'Medium power' : 'قوة متوسطة')
      : level === 'small' ? (en ? 'Small power' : 'قوة صغيرة')
      : (en ? 'Secret handicap' : 'إعاقة سرية');
  },
  powerUseLabel(def, priv) {
    const en = this.powersLangEn();
    if (!def) return '';
    if (def.use === 'lap')
      return priv && priv.ready
        ? (en ? 'Once per lap — ready' : 'مرة كل لفة — جاهزة')
        : (en ? `Once per lap — waiting for lap ${(priv ? priv.lap : 1) + 1}` : `مرة كل لفة — مستنية اللفة ${(priv ? priv.lap : 1) + 1}`);
    const left = priv && priv.usesLeft != null ? priv.usesLeft : (def.use === 'round2' ? 2 : 1);
    return en ? `${left} use(s) left this round` : `باقي ${left} استخدام الراوند ده`;
  },
  powerItemLabel(st, item) {
    const en = this.powersLangEn();
    if (item.a != null && item.b != null) return `[${item.a}|${item.b}]`;
    if (item.rank != null) {
      const ranks = en
        ? { 1: 'Ace', 11: 'Jack', 12: 'Queen', 13: 'King' }
        : { 1: 'آص', 11: 'ولد', 12: 'بنت', 13: 'شايب' };
      const suits = { hearts: '♥', diamonds: '♦', clubs: '♣', spades: '♠' };
      return `${ranks[item.rank] || item.rank} ${suits[item.suit] || ''}`;
    }
    const colors = en
      ? { red: 'Red', yellow: 'Yellow', green: 'Green', blue: 'Blue' }
      : { red: 'أحمر', yellow: 'أصفر', green: 'أخضر', blue: 'أزرق' };
    const kinds = en
      ? { skip: 'Skip', reverse: 'Reverse', draw2: '+2', draw4c: '+4', wild: 'Wild', wild4: 'Wild +4', wild6: 'Wild +6', wild10: 'Wild +10', roulette: 'Color Roulette', skipAll: 'Skip Everyone', discardAll: 'Discard All', wildRev4: 'Reverse +4' }
      : { skip: 'تخطي', reverse: 'عكس', draw2: '+2', draw4c: '+4', wild: 'وايلد', wild4: 'وايلد +4', wild6: 'وايلد +6', wild10: 'وايلد +10', roulette: 'روليت ألوان', skipAll: 'تخطي الكل', discardAll: 'ارمي اللون كله', wildRev4: 'عكس +4' };
    const kind = item.kind === 'num' ? String(item.value) : (kinds[item.kind] || item.kind);
    return `${item.color ? (colors[item.color] || item.color) + ' ' : ''}${kind}`;
  },
  onPowerEvents(events) {
    const en = this.powersLangEn();
    for (const e of events || []) {
      if (e.type === 'powerUsed') {
        const players = (this._lastState && this._lastState.players)
          || (this.lobby && this.lobby.players) || [];
        const p = players.find(x => x.id === e.playerId);
        const rawName = p ? p.name : (en ? 'A player' : 'لاعب');
        const name = window.I18N && I18N.isolateName ? I18N.isolateName(rawName) : rawName;
        // The one generic public notice: name only, never the power.
        this.toast(en ? `⚡ ${name} used their power` : `⚡ ${name} استخدم قدرته`);
      } else if (e.type === 'powerResult') {
        this.toast(en ? e.en : e.ar, 4200);
      } else if (e.type === 'powersChoice') {
        this.toast(en ? '⚡ Secret powers were dealt — check your phone' : '⚡ القدرات السرية اتوزعت — بص على تلفونك', 3400);
      }
    }
  },
  choosePower(powerId) { this.action('choosePower', { powerId }); },
  pickPower(itemId) { this.action('pickPower', { itemId }); },
  togglePowers() { this._powersOpen = !this._powersOpen; this._powersSig = null; this.renderPowers(this._lastState); },
  usePowerFromPanel() {
    const extra = {};
    const t = $('powerTargetSelect'); if (t) extra.targetId = t.value;
    const i = $('powerItemSelect'); if (i) extra.itemId = i.value;
    const c = $('powerChoiceInput');
    if (c) extra.choice = c.type === 'number' ? +c.value : c.value;
    this.action('usePower', extra);
  },
  renderPowers(st) {
    const bar = $('powersBar'), ov = $('powersOverlay');
    if (!bar || !ov) return;
    const priv = st && st.powers, pub = st && st.powersPublic;
    if (!st || (!priv && !pub)) {
      bar.classList.add('hidden'); ov.classList.add('hidden'); this._powersSig = null;
      return;
    }
    const en = this.powersLangEn();
    const dir = en ? 'ltr' : 'rtl';
    // --- secret choice / pending pick overlay ---
    if (priv && priv.pendingPick) {
      $('powersBox').innerHTML = `<div dir="${dir}">
        <div class="big-emoji">⚡</div>
        <h3>${en ? 'Pick the card you will keep' : 'اختار الكارت اللي هتحتفظ بيه'}</h3>
        <p class="hint">${en ? 'The other card goes under the draw pile. Only you see these.' : 'الكارت التاني هيروح تحت كومة السحب. إنت بس اللي شايفهم.'}</p>
        ${priv.pendingPick.items.map(it =>
          `<button class="power-option" onclick="App.pickPower('${it.id}')"><b>${escapeHtml(en ? it.labelEn : it.labelAr)}</b></button>`).join('')}
      </div>`;
      ov.classList.remove('hidden'); bar.classList.add('hidden');
      return;
    }
    const choosing = (pub && pub.stage === 'choosing') || (priv && priv.stage === 'choosing');
    if (choosing) {
      let html = `<div dir="${dir}"><div class="big-emoji">⚡</div>`;
      if (priv && priv.options && priv.options.length) {
        html += `<h3>${en ? 'Choose your secret power' : 'اختار قدرتك السرية'}</h3>
          <p class="hint">${this.powerLevelLabel(priv.level)} · ${en
            ? 'Only you see these options. Nobody will know what you picked.'
            : 'إنت بس اللي شايف الخيارات دي، ومحدش هيعرف اخترت ايه.'}</p>`
          + priv.options.map(def =>
            `<button class="power-option" onclick="App.choosePower('${def.id}')">
               <b>⚡ ${escapeHtml(this.powerName(def))}</b> · ${escapeHtml(this.powerUseLabel(def, null))}<br>
               ${escapeHtml(this.powerDesc(def))}</button>`).join('');
      } else if (priv && priv.power) {
        html += `<h3>⚡ ${escapeHtml(this.powerName(priv.power))}</h3>
          <p>${escapeHtml(this.powerDesc(priv.power))}</p>
          <p class="hint">${this.powerLevelLabel(priv.level)} · ${escapeHtml(this.powerUseLabel(priv.power, priv))}<br>
          ${en ? 'Waiting for the others to choose…' : 'مستنيين الباقيين يختاروا…'}</p>`;
      } else if (priv && priv.handicap) {
        html += `<h3>⚡ ${escapeHtml(this.powerName(priv.handicap))}</h3>
          <p>${escapeHtml(this.powerDesc(priv.handicap))}</p>
          <p class="hint">${en ? 'Waiting for the others to choose…' : 'مستنيين الباقيين يختاروا…'}</p>`;
      } else {
        html += `<h3>${en ? 'Secret powers are being chosen' : 'القدرات السرية بتتختار دلوقتي'}</h3>
          <p class="hint">${en ? 'Each player chooses on their own phone. The host screen sees nothing.' : 'كل لاعب يختار من تلفونه، وشاشة الهوست مش شايفة حاجة.'}</p>`;
      }
      if (this.isHost)
        html += `<button class="btn danger" style="margin-top:10px" onclick="App.action('forcePowers')">${en ? '⏭️ Force-complete (host)' : '⏭️ كمّل من غير اللي اتأخر (هوست)'}</button>`;
      html += '</div>';
      $('powersBox').innerHTML = html;
      ov.classList.remove('hidden'); bar.classList.add('hidden');
      return;
    }
    ov.classList.add('hidden');
    // --- private panel during play ---
    const def = priv && (priv.power || priv.handicap);
    if (this._powersDefId !== (def ? def.id : null)) {
      this._powersDefId = def ? def.id : null;
      this._powerSel = {};
      this._powersOpen = true;
    }
    const sig = JSON.stringify([priv, pub, en, this._powersOpen !== false,
      (st.players || []).map(p => [p.id, p.name, p.count, p.removed, p.eliminated, p.role]),
      st.me && st.me.hand ? st.me.hand.map(c => c.id) : [], st.turnId, st.phase]);
    if (sig === this._powersSig && !bar.classList.contains('hidden')) return;
    this._powersSig = sig;
    if (!def) {
      // Mode is on but nothing dealt to me yet (round 1 / tie / spectator).
      bar.innerHTML = `<div dir="${dir}"><button class="powers-head" onclick="App.togglePowers()">
        <span>⚡ ${en ? 'Secret Powers mode is ON' : 'مود القوى السرية شغال'}</span><span>${this._powersOpen === false ? '▸' : '▾'}</span></button>
        ${this._powersOpen === false ? '' : `<div class="powers-body">${en
          ? 'Round 1 is clean. After each round, ranking deals secret powers for the next round only — last place gets a secret handicap. When someone activates a power you only see “⚡ name used their power”.'
          : 'الراوند الأول من غير قوى. بعد كل راوند، الترتيب يوزع قدرات سرية للراوند اللي بعده بس — والأخير ياخد إعاقة سرية. لما حد يفعّل قدرة هتشوف بس «⚡ فلان استخدم قدرته».'}</div>`}
      </div>`;
      bar.classList.remove('hidden');
      return;
    }
    const isHandicap = !priv.power;
    const myTurn = st.turnId === this.playerId;
    const needsTurn = def.kind === 'action' || def.requiresTurn;
    let controls = '';
    if (!isHandicap && def.kind !== 'passive') {
      const sel = this._powerSel || {};
      if (def.params && def.params.target) {
        const targets = (st.players || []).filter(p => p.id !== this.playerId
          && p.role !== 'spectator' && !p.removed && !p.eliminated);
        controls += `<label>${en ? 'Target:' : 'الهدف:'} <select id="powerTargetSelect"
          onchange="App._powerSel.target=this.value">${targets.map(p =>
          `<option value="${p.id}"${sel.target === p.id ? ' selected' : ''}>${escapeHtml(p.name)} (${p.count != null ? p.count : ''})</option>`).join('')}</select></label>`;
      }
      if (def.params && def.params.item) {
        const hand = (st.me && st.me.hand) || [];
        controls += `<label>${en ? 'From your hand:' : 'من إيدك:'} <select id="powerItemSelect"
          onchange="App._powerSel.item=this.value">${hand.map(c =>
          `<option value="${c.id}"${sel.item === c.id ? ' selected' : ''}>${escapeHtml(this.powerItemLabel(st, c))}</option>`).join('')}</select></label>`;
      }
      if (def.params && def.params.choice) {
        const c = def.params.choice;
        const label = en ? c.labelEn : c.labelAr;
        if (c.type === 'number')
          controls += `<label>${escapeHtml(label)}: <input id="powerChoiceInput" type="number"
            min="${c.min}" max="${c.max}" value="${sel.choice != null ? sel.choice : c.default}"
            onchange="App._powerSel.choice=this.value"></label>`;
        else
          controls += `<label>${escapeHtml(label)}: <select id="powerChoiceInput"
            onchange="App._powerSel.choice=this.value">${c.options.map(o =>
            `<option value="${o.value}"${String(sel.choice) === String(o.value) ? ' selected' : ''}>${escapeHtml(en ? o.labelEn : o.labelAr)}</option>`).join('')}</select></label>`;
      }
      const disabled = !priv.ready || (needsTurn && !myTurn);
      controls += `<button class="big-btn go-btn" ${disabled ? 'disabled' : ''}
        onclick="App.usePowerFromPanel()">⚡ ${en ? 'Use power' : 'فعّل القدرة'}</button>`;
      if (needsTurn && !myTurn)
        controls += `<span class="hint">${en ? 'Action powers work on your turn only.' : 'قدرات الأفعال في دورك بس.'}</span>`;
    } else if (!isHandicap && def.kind === 'passive') {
      controls = `<span class="hint">${en
        ? 'Passive — it triggers by itself at the right moment.'
        : 'قدرة سلبية — بتشتغل لوحدها وقت ما تيجي لحظتها.'}</span>`;
    }
    bar.innerHTML = `<div dir="${dir}">
      <button class="powers-head" onclick="App.togglePowers()">
        <span>⚡ ${escapeHtml(this.powerName(def))} · ${this.powerLevelLabel(priv.level)}</span>
        <span>${isHandicap ? '' : escapeHtml(this.powerUseLabel(def, priv))} ${this._powersOpen === false ? '▸' : '▾'}</span>
      </button>
      ${this._powersOpen === false ? '' : `<div class="powers-body">
        <div>${escapeHtml(this.powerDesc(def))}</div>
        <div class="hint">${en ? 'Only you see this. It expires at the end of this round.'
          : 'إنت بس اللي شايف ده، وبيخلص بنهاية الراوند ده.'}</div>
        ${controls ? `<div class="powers-controls">${controls}</div>` : ''}
        ${priv.lastResult ? `<div class="powers-result">${escapeHtml(en ? priv.lastResult.en : priv.lastResult.ar)}</div>` : ''}
      </div>`}
    </div>`;
    bar.classList.remove('hidden');
  },

  setRole(role) { this.send({ type: 'setRole', role }); },
  setTeam(team, playerId) { this.send({ type: 'setTeam', team, playerId: playerId || this.playerId }); },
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

  // Kill feed (زي PUBG/CS:GO): small slanted rectangles stacked at the
  // top side of the screen — never over the cards, never blocking play.
  toast(text, ms = 2400) {
    const feed = $('toast');
    if (!feed) return;
    const item = document.createElement('div');
    item.className = 'kf-item';
    item.textContent = text;
    feed.appendChild(item);
    while (feed.children.length > 4) feed.firstChild.remove();
    const life = Math.min(ms, 3000);
    setTimeout(() => { item.classList.add('kf-out'); setTimeout(() => item.remove(), 260); }, life);
  },
};

function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function showModal(html) { $('modalBox').innerHTML = html; $('modal').classList.remove('hidden'); }
function hideModal() { $('modal').classList.add('hidden'); }

window.addEventListener('DOMContentLoaded', () => App.init());
