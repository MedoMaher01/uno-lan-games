'use strict';
/* 📺 شاشة الهوست — Host display screen.
 * A pure spectator: connects with {type:'watch'} and only ever receives
 * PUBLIC state from the server (no hands, no secret roles). Renders a big,
 * distance-readable view of the active room, and — for Mafia — narrates the
 * game aloud in Arabic with speechSynthesis (100% offline, no audio files). */
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- card rendering (same local SVG cards as the player UI) ----------
const COLOR_HEX = { red: '#d32f2f', yellow: '#f9a825', green: '#2e7d32', blue: '#1565c0' };
const COLOR_NAME = { red: 'Red', yellow: 'Yellow', green: 'Green', blue: 'Blue' };
function cardLabel(card) {
  switch (card.kind) {
    case 'num': return { big: String(card.value), small: '' };
    case 'skip': return { big: '⊘', small: 'SKIP' };
    case 'reverse': return { big: '⇄', small: 'REVERSE' };
    case 'draw2': return { big: '+2', small: 'DRAW' };
    case 'draw4c': return { big: '+4', small: 'DRAW' };
    case 'skipAll': return { big: '⊘∀', small: 'SKIP EVERYONE' };
    case 'discardAll': return { big: '🗑', small: 'DISCARD ALL' };
    case 'wildRev4': return { big: '⟲+4', small: 'WILD REVERSE' };
    case 'roulette': return { big: '🎯', small: 'COLOR ROULETTE' };
    case 'wild6': return { big: '+6', small: 'WILD DRAW' };
    case 'wild10': return { big: '+10', small: 'WILD DRAW' };
    default: return { big: '?', small: '' };
  }
}
function cardSVG(card, w = 76) {
  const h = Math.round(w * 1.42);
  const wild = !card.color;
  const bg = wild ? '#212121' : COLOR_HEX[card.color];
  const { big, small } = cardLabel(card);
  const bigSize = Math.round(w * (big.length <= 2 ? 0.45 : big.length <= 3 ? 0.36 : 0.28));
  const wildRing = wild
    ? `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w * 0.34}" ry="${h * 0.3}" fill="none" stroke="#fff" stroke-width="2.5" opacity="0.85" transform="rotate(-20 ${w / 2} ${h / 2})"/>
       <path d="M ${w / 2} ${h * 0.22} A ${w * 0.34} ${h * 0.3} 0 0 1 ${w * 0.78} ${h / 2}" fill="none" stroke="#d32f2f" stroke-width="5"/>
       <path d="M ${w * 0.78} ${h / 2} A ${w * 0.34} ${h * 0.3} 0 0 1 ${w / 2} ${h * 0.78}" fill="none" stroke="#1565c0" stroke-width="5"/>
       <path d="M ${w / 2} ${h * 0.78} A ${w * 0.34} ${h * 0.3} 0 0 1 ${w * 0.22} ${h / 2}" fill="none" stroke="#2e7d32" stroke-width="5"/>
       <path d="M ${w * 0.22} ${h / 2} A ${w * 0.34} ${h * 0.3} 0 0 1 ${w / 2} ${h * 0.22}" fill="none" stroke="#f9a825" stroke-width="5"/>`
    : `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w * 0.33}" ry="${h * 0.31}" fill="rgba(255,255,255,0.22)" transform="rotate(-20 ${w / 2} ${h / 2})"/>`;
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <rect x="1.5" y="1.5" width="${w - 3}" height="${h - 3}" rx="10" fill="${bg}" stroke="#fff" stroke-width="2.5"/>
    ${wildRing}
    <text x="${w / 2}" y="${h / 2 + bigSize * 0.36}" text-anchor="middle" font-size="${bigSize}" font-weight="900" fill="#fff">${big}</text>
    ${small ? `<text x="${w / 2}" y="${h - 8}" text-anchor="middle" font-size="${Math.max(8, w * 0.11)}" font-weight="800" fill="#fff" opacity="0.95">${small}</text>` : ''}
    <text x="7" y="17" font-size="12" font-weight="900" fill="#fff">${big}</text>
  </svg>`;
}

// ---------- Arabic voice narrator (Mafia only) ----------
const Narrator = {
  enabled: false, muted: false, queue: [], speaking: false, voice: null,
  pickVoice() {
    const vs = window.speechSynthesis ? speechSynthesis.getVoices() : [];
    this.voice = vs.find(v => v.lang && v.lang.toLowerCase().startsWith('ar')) || null;
    return this.voice;
  },
  unlock() {
    if (!('speechSynthesis' in window)) { $('connStatus').textContent = 'المتصفح لا يدعم نطق الصوت'; return; }
    this.enabled = true;
    this.pickVoice();
    speechSynthesis.resume();
    $('voiceBtn').textContent = '🔊 الصوت مفعّل';
    $('voiceBtn').classList.add('on');
    $('muteBtn').classList.remove('hidden');
    this.say('الصوت اشتغل. أهلاً بيكم في لعبة المافيا.');
  },
  toggleMute() {
    this.muted = !this.muted;
    $('muteBtn').textContent = this.muted ? '🔊 تشغيل الراوي' : '🔇 كتم الراوي';
    if (this.muted) { this.queue = []; speechSynthesis.cancel(); this.speaking = false; }
  },
  say(text) {
    if (!this.enabled || this.muted || !('speechSynthesis' in window)) return;
    this.queue.push(text);
    this.pump();
  },
  pump() {
    if (this.speaking || !this.queue.length) return;
    const text = this.queue.shift();
    const u = new SpeechSynthesisUtterance(text);
    const v = this.voice || this.pickVoice();
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'ar-EG'; // fallback: default voice reads Arabic text
    u.rate = 0.95; u.pitch = 0.9;
    this.speaking = true;
    u.onend = u.onerror = () => { this.speaking = false; this.pump(); };
    speechSynthesis.speak(u);
  },
};
if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => Narrator.pickVoice();

// ---------- connection ----------
const Host = {
  ws: null, code: null, game: null, names: {}, state: null, feed: [], report: [], joinUrl: null, qrFor: null,
  displayOwner: false, lobby: null,

  init() {
    const fromUrl = new URLSearchParams(location.search).get('room');
    const saved = sessionStorage.getItem('hostRoomCode');
    if (fromUrl) $('codeInput').value = fromUrl.toUpperCase();
    else if (saved) $('codeInput').value = saved;
    $('connectBtn').onclick = () => this.watch();
    $('codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') this.watch(); });
    document.querySelectorAll('[data-create-game]').forEach(b =>
      b.onclick = () => this.createFromDisplay(b.dataset.createGame));
    $('displayStartBtn').onclick = () => this.send({ type: 'displayStart' });
    $('displaySwitchGameBtn').onclick = () => {
      const game = $('displaySwitchGameSelect').value;
      if (game && game !== this.game) this.send({ type: 'displaySwitchGame', game });
    };
    $('displayAddBotBtn').onclick = () => this.send({ type: 'displayAddBot' });
    $('displayNextBtn').onclick = () => this.send({ type: 'displayNextRound' });
    $('displayLobbyBtn').onclick = () => this.send({ type: 'displayBackToLobby' });
    $('displayNewBtn').onclick = () => {
      this.displayOwner = false; this.code = null; this.game = null; this.state = null;
      this.joinUrl = null; this.qrFor = null;
      sessionStorage.removeItem('hostRoomCode');
      $('displayControls').classList.add('hidden');
      this.show('waitingView');
      $('connStatus').textContent = 'متصل بالسيرفر — اختار لعبة وافتح غرفة';
    };
    $('voiceBtn').onclick = () => Narrator.unlock();
    $('muteBtn').onclick = () => Narrator.toggleMute();
    this.connect();
    if ($('codeInput').value.trim().length === 4) setTimeout(() => this.watch(), 400);
  },
  connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    this.ws = new WebSocket(`${proto}://${location.host}/ws`);
    this.ws.onopen = () => {
      $('statusDot').classList.add('ok');
      $('connStatus').textContent = 'متصل بالسيرفر';
      if (this.code) this.sendWatch();
    };
    this.ws.onmessage = ev => this.onMessage(JSON.parse(ev.data));
    this.ws.onclose = () => {
      $('statusDot').classList.remove('ok');
      $('connStatus').textContent = 'انقطع الاتصال — إعادة محاولة…';
      setTimeout(() => this.connect(), 1500);
    };
  },
  send(obj) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(obj)); },
  sendWatch() { this.send({ type: 'watch', code: this.code }); },
  createFromDisplay(game) {
    this.displayOwner = true;
    this.feed = []; this.report = []; this.renderReport();
    this.send({ type: 'displayCreate', game });
  },
  watch() {
    const code = $('codeInput').value.trim().toUpperCase();
    if (code.length !== 4) { $('connStatus').textContent = 'اكتب كود الغرفة (٤ حروف)'; return; }
    this.code = code;
    sessionStorage.setItem('hostRoomCode', code);
    this.feed = []; this.report = []; this.renderReport();
    this.sendWatch();
  },

  onMessage(msg) {
    if (msg.type === 'displayCreated') {
      this.displayOwner = true;
      this.code = msg.code;
      this.game = msg.game;
      sessionStorage.setItem('hostRoomCode', msg.code);
      $('codeInput').value = msg.code;
      $('displayControls').classList.remove('hidden');
      $('displayRoomCode').textContent = '· غرفة ' + msg.code;
    } else if (msg.type === 'watching') {
      this.game = msg.game;
      $('connStatus').textContent = `👀 بتعرض غرفة ${msg.code} — ${msg.game === 'uno' ? 'UNO' : msg.game === 'domino' ? 'الدومينو' : msg.game === 'guess' ? 'التخمين' : msg.game === 'hotseat' ? 'الكرسي السخن' : msg.game === 'dropcard' ? 'نزّل كارت لو عليك' : msg.game === 'hidden' ? 'لا تنكشف' : msg.game === 'insight' ? 'إنسايت' : msg.game === 'wink' ? 'غمزة' : msg.game === 'imposter' ? 'الرسام الدخيل' : msg.game === 'arena' ? 'الكل ضد الكل' : msg.game === 'forbidden' ? 'ممنوع تجاوب متلي' : msg.game === 'pretend' ? 'عامل حالك' : msg.game === 'bus' ? 'أتوبيس كومبليت' : msg.game === 'basra' ? 'بصرة (كوتشينة)' : msg.game === 'shayeb' ? 'الشايب' : msg.game === 'ashak' ? 'أشك' : 'المافيا'}`;
    } else if (msg.type === 'lobby') {
      this.lobby = msg;
      for (const p of msg.players) this.names[p.id] = p.name;
      if (msg.joinUrl) { this.joinUrl = msg.joinUrl; this.renderQr(); }
      if (this.displayOwner) this.renderDisplayControls(msg);
      if (!msg.inGame) this.renderLobby(msg);
    } else if (msg.type === 'events') {
      this.onEvents(msg.events);
    } else if (msg.type === 'state') {
      this.state = msg.state;
      if (this.displayOwner) {
        $('displayStartBtn').classList.toggle('hidden', !(msg.state.game === 'mafia' && msg.state.phase === 'roleReveal'));
        $('displayStartBtn').textContent = '▶️ ابدأ الليل';
        $('displayNextBtn').classList.toggle('hidden', !(msg.state.phase === 'roundOver' || ((msg.state.game === 'dropcard' || msg.state.game === 'hidden' || ['insight','wink','bus','imposter','arena','forbidden','pretend'].includes(msg.state.game)) && msg.state.phase !== 'matchOver' && msg.state.phase !== 'prompt')));
        $('displayNextBtn').textContent = msg.state.game === 'hidden' && msg.state.phase === 'reveal' ? '⏭️ الجولة اللي بعدها' : (msg.state.game === 'dropcard' || msg.state.game === 'hidden' || ['insight','wink','bus','imposter','arena','forbidden','pretend'].includes(msg.state.game)) ? '⏭️ كمّل المرحلة' : '⏭️ الراوند اللي بعده';
        $('displayLobbyBtn').classList.remove('hidden');
        $('displaySwitchBox').classList.toggle('hidden', msg.state.phase !== 'matchOver');
        if (document.activeElement !== $('displaySwitchGameSelect'))
          $('displaySwitchGameSelect').value = msg.state.game;
      }
      for (const p of msg.state.players || []) this.names[p.id] = p.name;
      this.renderHostPunish(msg.state);
      this.renderHostPowers(msg.state);
      if (msg.state.game === 'uno') this.renderUno(msg.state);
      else if (msg.state.game === 'domino') this.renderDomino(msg.state);
      else if (msg.state.game === 'guess') this.renderGuess(msg.state);
      else if (msg.state.game === 'hotseat') this.renderHotseat(msg.state);
      else if (msg.state.game === 'dropcard') this.renderDropcard(msg.state);
      else if (msg.state.game === 'hidden') this.renderHidden(msg.state);
      else if (msg.state.game === 'bus') this.renderBus(msg.state);
      else if (msg.state.game === 'wink') this.renderWink(msg.state);
      else if (msg.state.game === 'insight') this.renderInsight(msg.state);
      else if (msg.state.game === 'imposter') this.renderImposter(msg.state);
      else if (msg.state.game === 'arena') this.renderArena(msg.state);
      else if (msg.state.game === 'forbidden') this.renderForbidden(msg.state);
      else if (msg.state.game === 'pretend') this.renderPretend(msg.state);
      else if (msg.state.game === 'basra') this.renderBasra(msg.state);
      else if (msg.state.game === 'shayeb') this.renderShayeb(msg.state);
      else if (msg.state.game === 'ashak') this.renderAshak(msg.state);
      else this.renderMafia(msg.state);
    } else if (msg.type === 'error') {
      $('connStatus').textContent = '⚠️ ' + msg.message;
    }
  },
  nameOf(id) { return this.names[id] || 'لاعب'; },

  show(view) {
    for (const v of ['waitingView', 'hostLobby', 'hostUno', 'hostMafia', 'hostDomino', 'hostGuess', 'hostHotseat', 'hostDropcard', 'hostHidden', 'hostInsight', 'hostWink', 'hostImposter', 'hostArena', 'hostForbidden', 'hostPretend', 'hostBus', 'hostBasra', 'hostShayeb', 'hostAshak'])
      $(v).classList.toggle('hidden', v !== view);
    // QR corner badge: visible while a game is on the shared screen
    // (the lobby already shows the big QR in the middle).
    $('qrCorner').classList.toggle('hidden', !(this.joinUrl && (view === 'hostUno' || view === 'hostMafia' || view === 'hostDomino' || view === 'hostGuess' || view === 'hostHotseat' || view === 'hostDropcard' || view === 'hostHidden' || view === 'hostInsight' || view === 'hostWink' || view === 'hostImposter' || view === 'hostArena' || view === 'hostForbidden' || view === 'hostPretend' || view === 'hostBus' || view === 'hostBasra' || view === 'hostShayeb' || view === 'hostAshak')));
  },

  /** Join QR on the shared screen — generated locally (vendored lib),
   *  big in the lobby + small corner badge during play. */
  renderQr() {
    if (!this.joinUrl || this.qrFor === this.joinUrl) return;
    try {
      const qr = qrcode(0, 'M');
      qr.addData(this.joinUrl);
      qr.make();
      const svg = qr.createSvgTag({ cellSize: 6, margin: 12, scalable: true });
      $('lobbyQr').innerHTML = svg;
      $('cornerQr').innerHTML = svg;
      $('lobbyJoinUrl').textContent = this.joinUrl;
      $('cornerCode').textContent = '📷 ' + (this.code || '');
      this.qrFor = this.joinUrl;
    } catch { /* QR lib missing — room code text still shows */ }
  },

  /** Options + start controls on the display that created the room. */
  renderDisplayControls(L) {
    $('displayControls').classList.remove('hidden');
    $('displayStartBtn').classList.toggle('hidden', !!L.inGame);
    $('displayAddBotBtn').classList.toggle('hidden',
      !(!L.inGame && ['uno', 'domino', 'basra', 'shayeb', 'ashak'].includes(L.game)));
    $('displayStartBtn').textContent = '▶️ ابدأ اللعبة';
    if (!L.inGame) { $('displayNextBtn').classList.add('hidden'); $('displayLobbyBtn').classList.add('hidden'); }
    $('displaySwitchBox').classList.toggle('hidden', !!L.inGame);
    if (document.activeElement !== $('displaySwitchGameSelect')) $('displaySwitchGameSelect').value = L.game;
    const box = $('displayOptions');
    if (L.inGame) { box.innerHTML = ''; return; }
    const sel = (id, opts, val) => `<select id="${id}" style="font-size:18px;font-weight:800;padding:9px;border-radius:10px">${opts.map(([v, t]) => `<option value="${v}"${String(v) === String(val) ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
    const num = (id, val, min, max) => `<input id="${id}" type="number" value="${val}" min="${min}" max="${max}" style="width:84px;font-size:18px;font-weight:800;padding:9px;border-radius:10px;text-align:center">`;
    const o = L.options || {};
    const punishHtml = ['uno', 'domino', 'basra', 'shayeb', 'ashak'].includes(L.game)
      ? sel('dPunishEnabled', [['0', '😈 من غير عقاب'], ['1', '😈 في نظام عقاب سري']], o.punishmentEnabled ? '1' : '0')
        + sel('dPunishTiming', [['end', '🏁 العقاب بعد كل الراوندات'], ['round', '🔁 عقاب بعد كل راوند']], o.punishmentTiming || 'end')
        + sel('dPowersEnabled', [['0', '⚡ من غير قوى سرية'], ['1', '⚡ مود القوى السرية شغال']], o.powersEnabled ? '1' : '0')
        + '<span style="font-size:16px;opacity:.85">⚠️ القوى السرية محتاجة راوندين على الأقل: الراوند الأول من غير قوى، وبعده الترتيب يوزع قدرات سرية على التلفونات.</span>'
      : '';
    const wirePunish = () => {
      if (!$('dPunishEnabled')) return;
      const sendP = () => this.send({ type: 'displaySetOptions', options: {
        punishmentEnabled: $('dPunishEnabled').value === '1', punishmentTiming: $('dPunishTiming').value,
        powersEnabled: $('dPowersEnabled') && $('dPowersEnabled').value === '1' } });
      $('dPunishEnabled').onchange = sendP; $('dPunishTiming').onchange = sendP;
      if ($('dPowersEnabled')) $('dPowersEnabled').onchange = sendP;
    };
    if (L.game === 'guess') {
      const cats = (L.guessCategories || []).map(c => [c.id, `${c.label} (${c.count})`]);
      box.innerHTML = sel('dGuessMode', [['solo', '👤 فردي'], ['team', '👥 تيم']], o.mode)
        + `<label>راوندات ${num('dGuessRounds', o.totalRounds || 3, 1, 100)}</label>`
        + `<label>🎯 تخمينات ${num('dGuessMax', o.maxGuesses || 3, 1, 20)}</label>`
        + sel('dGuessCat', cats, o.category);
      const sendOpts = () => this.send({ type: 'displaySetOptions', options: {
        mode: $('dGuessMode').value, totalRounds: +$('dGuessRounds').value || 3, maxGuesses: +$('dGuessMax').value || 3, category: $('dGuessCat').value } });
      ['dGuessMode', 'dGuessRounds', 'dGuessMax', 'dGuessCat'].forEach(id => $(id).onchange = sendOpts);
    } else if (L.game === 'hotseat') {
      const cats = (L.guessCategories || []).map(c => [c.id, `${c.label} (${c.count})`]);
      box.innerHTML = `<label>راوندات ${num('dHotRounds', o.totalRounds || 2, 1, 100)}</label>`
        + `<label>⏰ ثواني الكرسي ${num('dHotSeconds', o.seatSeconds || 90, 15, 1800)}</label>`
        + sel('dHotCat', cats, o.category);
      const sendOpts = () => this.send({ type: 'displaySetOptions', options: {
        totalRounds: +$('dHotRounds').value || 2, seatSeconds: +$('dHotSeconds').value || 90, category: $('dHotCat').value } });
      ['dHotRounds', 'dHotSeconds', 'dHotCat'].forEach(id => $(id).onchange = sendOpts);
    } else if (L.game === 'dropcard') {
      box.innerHTML = `<label>🃏 كروت البداية ${num('dDropCards', o.startCards || 5, 1, 50)}</label>`
        + `<label>⏰ تايمر الحكاية (ث، 0=من غير) ${num('dDropStory', o.storySeconds || 0, 0, 1800)}</label>`
        + `<label>🗳️ تايمر التصويت (ث، 0=من غير) ${num('dDropVote', o.voteSeconds || 0, 0, 1800)}</label>`;
      const sendOpts = () => this.send({ type: 'displaySetOptions', options: {
        startCards: +$('dDropCards').value || 5, storySeconds: +$('dDropStory').value || 0, voteSeconds: +$('dDropVote').value || 0 } });
      ['dDropCards', 'dDropStory', 'dDropVote'].forEach(id => $(id).onchange = sendOpts);
    } else if (L.game === 'hidden') {
      const cats = (L.hiddenCategories || []).map(c => [c.id, `${c.label} (${c.count})`]);
      box.innerHTML = `<label>جولات ${num('dHiddenRounds', o.totalRounds || 5, 1, 100)}</label>`
        + sel('dHiddenCat', cats, o.category || 'random')
        + `<label>💬 مناقشة (ث، 0=من غير) ${num('dHiddenDiscuss', o.discussSeconds ?? 60, 0, 1800)}</label>`
        + `<label>🗳️ تصويت (ث، 0=من غير) ${num('dHiddenVote', o.voteSeconds || 0, 0, 1800)}</label>`;
      const sendOpts = () => this.send({ type: 'displaySetOptions', options: {
        totalRounds: +$('dHiddenRounds').value || 5, category: $('dHiddenCat').value,
        discussSeconds: +$('dHiddenDiscuss').value || 0, voteSeconds: +$('dHiddenVote').value || 0 } });
      ['dHiddenRounds', 'dHiddenCat', 'dHiddenDiscuss', 'dHiddenVote'].forEach(id => $(id).onchange = sendOpts);
    } else if (L.game === 'insight') {
      box.innerHTML = sel('dInsightFlow', [['classic', '🎯 كلاسيك'], ['blackout', '🌑 بلاك آوت + عقوبات'], ['battle', '⚔️ باتل']], o.flow || 'classic')
        + sel('dInsightCat', [['normal', '😊 عادي'], ['spicy', '🌶️ سبايسي'], ['deep', '🧠 عميق'], ['crazy', '🤪 مجنون'], ['problems', '🆘 مشاكل']], o.category || 'normal')
        + `<label>جولات ${num('dInsightRounds', o.totalRounds || 5, 1, 100)}</label>`
        + `<label>✍️ إجابة (ث، 0=من غير) ${num('dInsightAnswer', o.answerSeconds || 0, 0, 1800)}</label>`
        + `<label>👀 اختيار (ث، 0=من غير) ${num('dInsightPick', o.pickSeconds || 0, 0, 1800)}</label>`;
      const sendOpts = () => this.send({ type: 'displaySetOptions', options: {
        flow: $('dInsightFlow').value, category: $('dInsightCat').value,
        totalRounds: +$('dInsightRounds').value || 5,
        answerSeconds: +$('dInsightAnswer').value || 0, pickSeconds: +$('dInsightPick').value || 0 } });
      ['dInsightFlow', 'dInsightCat', 'dInsightRounds', 'dInsightAnswer', 'dInsightPick'].forEach(id => $(id).onchange = sendOpts);
    } else if (L.game === 'wink') {
      box.innerHTML = `<label>جولات ${num('dWinkRounds', o.totalRounds || 3, 1, 100)}</label>`
        + `<label>😈 قتلة ${num('dWinkKillers', o.killerCount || 1, 1, 5)}</label>`
        + sel('dWinkDetective', [['0', 'من غير محقق'], ['1', '🕵️ في محقق']], o.detective ? '1' : '0')
        + `<label>⏰ تايمر الجولة (ث، 0=من غير) ${num('dWinkSeconds', o.roundSeconds || 0, 0, 1800)}</label>`;
      const sendOpts = () => this.send({ type: 'displaySetOptions', options: {
        totalRounds: +$('dWinkRounds').value || 3, killerCount: +$('dWinkKillers').value || 1,
        detective: $('dWinkDetective').value === '1', roundSeconds: +$('dWinkSeconds').value || 0 } });
      ['dWinkRounds', 'dWinkKillers', 'dWinkDetective', 'dWinkSeconds'].forEach(id => $(id).onchange = sendOpts);
    } else if (L.game === 'imposter') {
      const cats = (L.imposterCategories || []).map(c => [c.id, `${c.label} (${c.count})`]);
      box.innerHTML = `<label>جولات ${num('dImposterRounds', o.totalRounds || 3, 1, 100)}</label>`
        + sel('dImposterCat', cats, o.category || 'random')
        + `<label>🎨 دور الرسم (ث، 0=من غير) ${num('dImposterDraw', o.drawSeconds ?? 30, 0, 1800)}</label>`
        + `<label>🗳️ تصويت (ث، 0=من غير) ${num('dImposterVote', o.voteSeconds || 0, 0, 1800)}</label>`;
      const sendOpts = () => this.send({ type: 'displaySetOptions', options: {
        totalRounds: +$('dImposterRounds').value || 3, category: $('dImposterCat').value,
        drawSeconds: +$('dImposterDraw').value || 0, voteSeconds: +$('dImposterVote').value || 0 } });
      ['dImposterRounds', 'dImposterCat', 'dImposterDraw', 'dImposterVote'].forEach(id => $(id).onchange = sendOpts);
    } else if (L.game === 'arena') {
      const cats = L.arenaCategories || [];
      const chosen = o.categories || [];
      box.innerHTML = '<span style="font-size:18px;font-weight:800">الفئات (ولا واحدة = الكل):</span>'
        + cats.map(c => `<label style="font-size:17px;font-weight:800"><input type="checkbox" class="d-arena-cat" value="${c.id}"${chosen.includes(c.id) ? ' checked' : ''}> ${c.label} (${c.count})</label>`).join('')
        + `<label>أسئلة ${sel('dArenaRounds', [[10, '10 أسئلة'], [20, '20 سؤالاً'], [30, '30 سؤالاً']], [10, 20, 30].includes(o.totalRounds) ? o.totalRounds : 10)}</label>`
        + `<label>⏰ تايمر السؤال (ث، 0=من غير) ${num('dArenaSeconds', o.answerSeconds ?? 20, 0, 1800)}</label>`;
      const sendOpts = () => this.send({ type: 'displaySetOptions', options: {
        categories: [...box.querySelectorAll('.d-arena-cat:checked')].map(c => c.value),
        totalRounds: +$('dArenaRounds').value || 10,
        answerSeconds: +$('dArenaSeconds').value || 0 } });
      box.querySelectorAll('.d-arena-cat').forEach(c => c.onchange = sendOpts);
      ['dArenaRounds', 'dArenaSeconds'].forEach(id => $(id).onchange = sendOpts);
    } else if (L.game === 'forbidden') {
      box.innerHTML = `<label>تحديات ${num('dForbiddenRounds', o.totalRounds || 10, 1, 100)}</label>`
        + `<label>⏰ تايمر التحدي (ث، 0=من غير) ${num('dForbiddenSeconds', o.answerSeconds ?? 15, 0, 1800)}</label>`
        + `<span style="font-size:17px;font-weight:800">بنك ${L.forbiddenCount || ''} تحدي 🚫</span>`;
      const sendOpts = () => this.send({ type: 'displaySetOptions', options: {
        totalRounds: +$('dForbiddenRounds').value || 10,
        answerSeconds: +$('dForbiddenSeconds').value || 0 } });
      ['dForbiddenRounds', 'dForbiddenSeconds'].forEach(id => $(id).onchange = sendOpts);
    } else if (L.game === 'pretend') {
      const cats = (L.pretendCategories || []).map(c => [c.id, `${c.label} (${c.count})`]);
      box.innerHTML = `<label>جولات ${num('dPretendRounds', o.totalRounds || 5, 1, 100)}</label>`
        + sel('dPretendCat', cats, o.category || 'random')
        + `<label>⏳ عد تنازلي (ث) ${num('dPretendCountdown', o.countdownSeconds ?? 3, 1, 30)}</label>`
        + `<label>🎬 تنفيذ وثبات (ث) ${num('dPretendPerform', o.performSeconds ?? 5, 1, 60)}</label>`
        + `<label>💬 مناقشة (ث، 0=من غير) ${num('dPretendDiscuss', o.discussSeconds ?? 60, 0, 1800)}</label>`
        + `<label>🗳️ تصويت (ث، 0=من غير) ${num('dPretendVote', o.voteSeconds || 0, 0, 1800)}</label>`;
      const sendOpts = () => this.send({ type: 'displaySetOptions', options: {
        totalRounds: +$('dPretendRounds').value || 5, category: $('dPretendCat').value,
        countdownSeconds: +$('dPretendCountdown').value || 3, performSeconds: +$('dPretendPerform').value || 5,
        discussSeconds: +$('dPretendDiscuss').value || 0, voteSeconds: +$('dPretendVote').value || 0 } });
      ['dPretendRounds', 'dPretendCat', 'dPretendCountdown', 'dPretendPerform', 'dPretendDiscuss', 'dPretendVote']
        .forEach(id => $(id).onchange = sendOpts);
    } else if (L.game === 'bus') {
      box.innerHTML = `<label>جولات ${num('dBusRounds', o.totalRounds || 5, 1, 100)}</label>`
        + `<label>⏰ كتابة (ث، 0=من غير) ${num('dBusSeconds', o.writingSeconds ?? 120, 0, 1800)}</label>`
        + sel('dBusLetter', [['random', '🎲 حرف عشوائي'], ...'ابتثجحخدذرزسشصضطظعغفقكلمنهوي'.split('').map(l => [l, 'حرف ' + l])], o.letter || 'random')
        + `<label>⭐ خانة مخصصة <input id="dBusCustom" type="text" maxlength="30" value="${(o.customField || '').replace(/"/g, '&quot;')}" style="font-size:18px;font-weight:800;padding:9px;border-radius:10px"></label>`;
      const sendOpts = () => this.send({ type: 'displaySetOptions', options: {
        totalRounds: +$('dBusRounds').value || 5, writingSeconds: +$('dBusSeconds').value || 0,
        letter: $('dBusLetter').value, customField: $('dBusCustom').value.trim(),
        fields: o.fields || {} } });
      ['dBusRounds', 'dBusSeconds', 'dBusLetter', 'dBusCustom'].forEach(id => $(id).onchange = sendOpts);
    } else if (L.game === 'basra') {
      const pls = L.players.filter(p => p.role === 'player').length;
      const autoDecks = o.autoDecks || Math.max(1, Math.ceil(Math.max(pls, 1) / 4));
      const effectiveDecks = o.effectiveDecks || autoDecks + (o.extraDecks || 0);
      box.innerHTML = sel('dBasraMode', [['teams', '👥 فرق أ ضد ب'], ['ffa', '⚔️ كل واحد ضد الكل']], o.mode || 'teams')
        + `<label>كومات إضافية فوق التلقائي ${num('dBasraExtraDecks', o.extraDecks || 0, 0, 20)}</label>`
        + `<span style="font-size:17px;font-weight:900">الكومات الفعلية ${effectiveDecks} × 52 = ${effectiveDecks * 52} كارت · التلقائي ${autoDecks} للاعبين ${pls} (كومة لكل 4) وممنوع النزول عنه</span>`
        + `<label>هدف النقط ${sel('dBasraTarget', [[51, '51 سريع'], [101, '101 العادي'], [121, '121 طويل']], o.targetPoints || 101)}</label>`
        + `<label>حد راوندات (0=من غير) ${num('dBasraRounds', o.totalRounds || 0, 0, 100)}</label>` + punishHtml;
      const sendBasraOpts = () => this.send({ type: 'displaySetOptions', options: {
        mode: $('dBasraMode').value, extraDecks: Math.max(0, +$('dBasraExtraDecks').value || 0),
        targetPoints: +$('dBasraTarget').value || 101, totalRounds: +$('dBasraRounds').value || 0 } });
      ['dBasraMode', 'dBasraExtraDecks', 'dBasraTarget', 'dBasraRounds'].forEach(id => $(id).onchange = sendBasraOpts); wirePunish();
    } else if (L.game === 'shayeb') {
      box.innerHTML = `<label>راوندات ${num('dShayebRounds', o.totalRounds || 5, 1, 100)}</label>` + punishHtml;
      $('dShayebRounds').onchange = () => this.send({ type: 'displaySetOptions', options: { totalRounds: +$('dShayebRounds').value || 5 } });
      wirePunish();
    } else if (L.game === 'ashak') {
      box.innerHTML = sel('dAshakMode', [['cards', '🃏 أشك كروت'], ['domino', '🁢 أشك دومينو']], o.mode || 'cards')
        + `<label>راوندات ${num('dAshakRounds', o.totalRounds || 3, 1, 100)}</label>` + punishHtml;
      const sendOpts = () => this.send({ type: 'displaySetOptions', options: {
        mode: $('dAshakMode').value, totalRounds: +$('dAshakRounds').value || 3 } });
      ['dAshakMode', 'dAshakRounds'].forEach(id => $(id).onchange = sendOpts); wirePunish();
    } else if (L.game === 'uno') {
      const pls = L.players.filter(p => p.role === 'player').length;
      const autoDecks = o.autoDeckCopies || (pls >= 12 ? 3 : pls >= 7 ? 2 : 1);
      const effectiveDecks = o.effectiveDeckCopies || Math.max(autoDecks, o.deckCopies || 1) + (o.extraDecks || 0);
      const effectiveMercy = o.effectiveMercyLimit || Math.max(o.mercyLimit || 25, autoDecks >= 3 ? 45 : autoDecks === 2 ? 35 : 25);
      const range = autoDecks >= 3 ? '12–15 لاعب' : autoDecks === 2 ? '7–11 لاعب' : '2–6 لاعبين';
      box.innerHTML = sel('dUnoMode', [['single', 'راوند واحد'], ['rounds', '🔁 راوندات'], ['match', '🏆 ماتش 1000']], o.mode)
        + `<label>راوندات ${num('dUnoRounds', o.totalRounds || 3, 1, 100)}</label>`
        + sel('dUnoDeck', [['single', '🃏 عادي — كومة على الأقل/25'], ['double', '🃏🃏 ضعف الورق — كومتين على الأقل/35'], ['custom', '🎛️ مخصص (التلقائي حد أدنى)']], o.deckMode)
        + `<label>كومات إضافية فوق التلقائي ${num('dUnoExtraDecks', o.extraDecks || 0, 0, 20)}</label>`
        + `<span style="font-size:17px;font-weight:900">الكومات الفعلية ${effectiveDecks} = ${effectiveDecks * 168} كارت · الخروج عند ${effectiveMercy} · الحد التلقائي ${autoDecks} لأن اللاعبين ${pls} (${range}) وممنوع النزول عنه</span>`
        + punishHtml;
      const sendOpts = () => this.send({ type: 'displaySetOptions', options: {
        mode: $('dUnoMode').value, totalRounds: +$('dUnoRounds').value || 3, deckMode: $('dUnoDeck').value,
        deckCopies: o.deckCopies || 3, extraDecks: Math.max(0, +$('dUnoExtraDecks').value || 0),
        mercyLimit: o.mercyLimit || 50 } });
      ['dUnoMode', 'dUnoRounds', 'dUnoDeck', 'dUnoExtraDecks'].forEach(id => $(id).onchange = sendOpts); wirePunish();
    } else if (L.game === 'domino') {
      box.innerHTML = sel('dDomMode', [['rounds', '🔁 راوندات'], ['points', '🏆 نقط']], o.mode)
        + `<label>راوندات ${num('dDomRounds', o.totalRounds || 3, 1, 100)}</label>`
        + `<label>هدف النقط ${num('dDomPoints', o.targetPoints || 100, 10, 10000)}</label>`
        + `<label>حد راوندات للنقط (0=من غير) ${num('dDomMaxRounds', o.maxRounds || 0, 0, 100)}</label>` + punishHtml;
      const sendOpts = () => this.send({ type: 'displaySetOptions', options: {
        mode: $('dDomMode').value, totalRounds: +$('dDomRounds').value || 3,
        targetPoints: +$('dDomPoints').value || 100, maxRounds: +$('dDomMaxRounds').value || 0 } });
      ['dDomMode', 'dDomRounds', 'dDomPoints', 'dDomMaxRounds'].forEach(id => $(id).onchange = sendOpts); wirePunish();
    } else {
      box.innerHTML = `<label>وقت النقاش ${sel('dDiscuss', [[30, '30ث'], [60, '60ث'], [90, '90ث'], [120, '120ث']], o.discussionSeconds || 60)}</label>`;
      $('dDiscuss').onchange = e => this.send({ type: 'displaySetOptions', options: { discussionSeconds: +e.target.value } });
    }
  },

  renderLobby(L) {
    this.show('hostLobby');
    $('lobbyCode').textContent = L.code;
    $('lobbyGameName').textContent = L.game === 'uno' ? "🃏 UNO — Show 'Em No Mercy" : L.game === 'domino' ? '🁢 الدومينو المصري (2-4 لاعبين)' : L.game === 'guess' ? '🖼️ لعبة التخمين' : L.game === 'hotseat' ? '🔥 الكرسي السخن — Who Said It' : L.game === 'dropcard' ? '🃏 نزّل كارت لو عليك — دسوت جانج' : L.game === 'hidden' ? '🕵️ لا تنكشف (3-10 لاعبين)' : L.game === 'insight' ? '💡 إنسايت — Insight' : L.game === 'wink' ? '😉 غمزة — القاتل الغمّاز' : L.game === 'imposter' ? '🎨 الرسام الدخيل (4-10 لاعبين)' : L.game === 'arena' ? '⚔️ الكل ضد الكل (2-16 لاعب)' : L.game === 'forbidden' ? '🚫 ممنوع تجاوب متلي (2-16 لاعب)' : L.game === 'pretend' ? '🎭 عامل حالك (4-10 لاعبين)' : L.game === 'bus' ? '🚌 أتوبيس كومبليت — اسم حيوان جماد' : L.game === 'basra' ? '🃏 بصرة (كوتشينة) — 2-12 لاعب · فرق أو كل واحد ضد الكل' : L.game === 'shayeb' ? '👴 الشايب — 3-8 لاعبين' : L.game === 'ashak' ? '🤥 أشك — 3-8 لاعبين' : '🌙 لعبة المافيا';
    $('lobbyPlayers').innerHTML = L.players.map(p => {
      const tag = L.game === 'guess'
        ? (p.role === 'referee' ? ' ⚖️ حكم' : p.role === 'spectator' ? ' 👀 مشاهد' : ` 🎤 فريق ${p.team === 'B' ? '🅱️' : '🅰️'}`)
        : L.game === 'basra'
        ? (p.role === 'spectator' ? ' 👀 مشاهد' : (L.options && L.options.mode === 'ffa') ? ' ⚔️ فردي' : ` 🎤 فريق ${p.team === 'B' ? '🅱️ ب' : '🅰️ أ'}`)
        : L.game === 'hotseat'
        ? (p.role === 'referee' ? ' ⚖️ حكم' : p.role === 'spectator' ? ' 👀 مشاهد' : ' 🎤 لاعب')
        : L.game === 'dropcard' || L.game === 'hidden' || L.game === 'insight' || L.game === 'wink' || L.game === 'imposter' || L.game === 'arena' || L.game === 'forbidden' || L.game === 'pretend' || L.game === 'bus' || L.game === 'shayeb' || L.game === 'ashak'
        ? (p.role === 'spectator' ? ' 👀 مشاهد' : p.role === 'referee' ? ' ⚖️ حكم' : ' 🎤 لاعب')
        : '';
      const kick = this.displayOwner
        ? ` <button class="hbtn secondary" style="font-size:14px;padding:4px 12px" data-kick="${p.id}">✖ طرد</button>` : '';
      const teamBtns = this.displayOwner && p.role === 'player' &&
        (L.game === 'guess' || (L.game === 'basra' && (!L.options || L.options.mode !== 'ffa')))
        ? ` <button class="hbtn secondary" style="font-size:14px;padding:4px 10px" data-set-team="A" data-player="${p.id}" title="حطه في فريق أ">🅰️</button><button class="hbtn secondary" style="font-size:14px;padding:4px 10px" data-set-team="B" data-player="${p.id}" title="حطه في فريق ب">🅱️</button>`
        : '';
      return `<span>${esc(p.name)}${tag}${teamBtns}${kick}</span>`;
    }).join(' • ') || 'لا يوجد لاعبون بعد — اسكان الـ QR وادخل من موبايلك';
    $('lobbyPlayers').querySelectorAll('[data-kick]').forEach(b =>
      b.onclick = () => this.send({ type: 'displayKick', playerId: b.dataset.kick }));
    $('lobbyPlayers').querySelectorAll('[data-set-team]').forEach(b =>
      b.onclick = () => this.send({ type: 'displaySetTeam', playerId: b.dataset.player, team: b.dataset.setTeam }));
  },

  // ---------- events: feed (UNO) + narration (Mafia) ----------
  onEvents(events) {
    for (const e of events || []) {
      if (e.type === 'imposterStroke') this.drawImposterSegment(e.color, e.points);
      if (this.game === 'mafia' || (this.state && this.state.game === 'mafia')) this.narrate(e);
      switch (e.type) {
        case 'gameStart': this.addReport('🎬 اللعبة بدأت'); break;
        case 'play': if (e.card) this.addReport(`🃏 ${this.nameOf(e.playerId)} لعب ${cardLabel(e.card)}${e.chosenColor ? ` واختار اللون ${e.chosenColor}` : ''}`); break;
        case 'drewTurn': this.addReport(`🂠 ${this.nameOf(e.playerId)} سحب ${e.count} ورقة لحد ما لقى لعبة`); break;
        case 'drawStack': this.pushFeed(`🃏 ${this.nameOf(e.playerId)} اضطر يسحب +${e.count}`); break;
        case 'knockout': this.pushFeed(e.beforeCount != null && e.drawnCount
          ? `💀 ${this.nameOf(e.playerId)} مات بـ${e.handCount} ورقة (${e.beforeCount}+${e.drawnCount}) — Mercy Rule!`
          : `💀 ${this.nameOf(e.playerId)} مات بـ${e.handCount} ورقة — Mercy Rule!`); break;
        case 'playerRemoved': this.pushFeed(`🚪 ${this.nameOf(e.playerId)} خرج من اللعبة`); break;
        case 'playerBecameBot': this.pushFeed(`🤖 ${this.nameOf(e.playerId)} فصل — بوت كمّل مكانه`); break;
        case 'roulette': this.pushFeed(`🎯 روليت الألوان على ${this.nameOf(e.targetId)} — سحب ${e.revealed ? e.revealed.length : 0} كارت`); break;
        case 'swap7': this.pushFeed(`7️⃣ ${this.nameOf(e.playerId)} بدّل إيده مع ${this.nameOf(e.targetId)}!`); break;
        case 'rotate0': this.pushFeed('0️⃣ كل الأيادي اتبدلت مع الدوران!'); break;
        case 'discardAll': this.pushFeed(`🗑 ${this.nameOf(e.playerId)} رمى كل كروت نفس اللون (${e.count})`); break;
        case 'unoCatch': this.pushFeed(`🎣 ${this.nameOf(e.catcherId)} مسك ${this.nameOf(e.targetId)} ناسي UNO! +2`); break;
        case 'unoVulnerable': this.pushFeed(`😱 ${this.nameOf(e.playerId)} عنده كارت واحد ونسي يقول UNO!`); break;
        case 'rebound': this.pushFeed('🪃 الـ+4 رجعت على اللي لعبها!'); break;
        case 'reshuffle': this.pushFeed('🔀 كومة السحب اتخلطت من جديد'); break;
        case 'roundEnd': this.pushFeed(`🏆 ${this.nameOf(e.winnerId)} كسب الجولة (+${e.gained} نقطة)`); break;
        case 'matchEnd': this.pushFeed(`👑 ${this.nameOf(e.winnerId)} كسب الماتش كله!`); break;
        case 'tilePlayed': this.pushFeed(`🁢 ${this.nameOf(e.playerId)} لعب [${e.tile.a}|${e.tile.b}]${e.end === 'left' ? ' على الشمال' : e.end === 'right' ? ' على اليمين' : ''}`); break;
        case 'drew': this.pushFeed(`🂠 ${this.nameOf(e.playerId)} سحب ورقة (باقي ${e.boneyardCount} على جنب)`); break;
        case 'passed': this.pushFeed(`⏭️ ${this.nameOf(e.playerId)} عدّى الدور`); break;
        case 'basra': this.pushFeed(`🔥 بصرة! ${this.nameOf(e.playerId)}${e.basraShielded ? '' : ' +10'}`); break;
        case 'powerUsed': this.pushFeed(`⚡ ${this.nameOf(e.playerId)} استخدم قدرته`); break;
        case 'powersChoice': this.addReport('⚡ القدرات السرية اتوزعت — كل لاعب يختار من تلفونه (الشاشة مش شايفة مين خد ايه)'); break;
        case 'throw': this.addReport(`🤥 ${this.nameOf(e.playerId)} رمى ${e.count} مقلوبين${e.claimLabel ? ` واعلن ${e.claimLabel}` : ''} — الكومة بقت ${e.pileCount}`); break;
        case 'passed': if (e.passStreak != null) this.addReport(`⏭️ ${this.nameOf(e.playerId)} عدّى دوره (${e.passStreak} ورا بعض)`); break;
        case 'pileVoteStart': this.pushFeed(`🗳️ الكل عدّى — تصويت على موت الكومة (${e.pileCount})، لازم الكل يوافق`); break;
        case 'pileDied': this.pushFeed(`💀 الكل وافق: الكومة ماتت واتشالت نهائياً (${e.pileCount}) — ${this.nameOf(e.starterId)} يبدأ كومة جديدة`); break;
        case 'pileVoteRejected': this.pushFeed(`❌ حد رفض موت الكومة — ${this.nameOf(e.turnId)} لازم يرمي أو يقول أشك`); break;
        case 'challenge': this.pushFeed(e.honest === false
          ? `🚨 ${this.nameOf(e.playerId)} قال أشك على ${this.nameOf(e.targetId)} وكان كداب فعلاً — ${this.nameOf(e.pileTakerId)} شال الكومة (${e.pileCount})`
          : `😇 ${this.nameOf(e.playerId)} قال أشك على ${this.nameOf(e.targetId)} بس كان صادق — ${this.nameOf(e.pileTakerId)} شال الكومة (${e.pileCount})`); break;
        case 'punishmentSubmit': this.addReport('😈 مرحلة تسليم عقابات سرية — كل لاعب يضيف عقاب من تلفونه'); break;
        case 'punishmentDone': this.addReport('😈 التسليم خلص — اللعب بدأ (المحتوى سري)'); break;
        case 'punishmentReveal': if (e.reveal) this.addReport(e.reveal.skipped
          ? (e.reveal.reason === 'no-human'
            ? '😈 عقاب الراوند: مفيش بشر مرشحين، فمفيش تنفيذ ومفيش سحب من البول'
            : `😈 عقاب الراوند: الخسران بوت (${e.reveal.loserName}) والبوت ميتنفذش عليه عقاب، فمفيش تنفيذ ومفيش سحب من البول`)
          : e.reveal.empty
            ? `😈 عقاب الراوند على ${e.reveal.loserName}: البول فاضي، مفيش تنفيذ`
            : `😈 عقاب الراوند على ${e.reveal.loserName}: ${e.reveal.text}`); break;
      }
    }
  },
  addReport(text) {
    this.report.push(text);
    if (this.report.length > 120) this.report = this.report.slice(-120);
    this.renderReport();
  },
  renderReport() {
    const box = $('hostReport'); if (!box) return;
    box.classList.toggle('hidden', !this.report.length);
    const list = $('hostReportList');
    list.innerHTML = this.report.map(t => `<li>${esc(t)}</li>`).join('');
    list.scrollTop = list.scrollHeight;
  },
  /** 😈 Punishment banner: who submitted / revealed punishment only —
   *  never pool contents, never authors. */
  renderHostPunish(st) {
    const box = $('hostPunish'); if (!box) return;
    const ps = st && st.punishment;
    if (!ps || !ps.enabled || ps.stage === 'playing') { box.classList.add('hidden'); box.innerHTML = ''; return; }
    const nameOf = id => ((st.players || []).find(p => p.id === id) || {}).name || this.nameOf(id);
    let html = '';
    if (ps.stage === 'submit') {
      const done = ps.submittedIds.map(id => `✅ ${esc(nameOf(id))}`).join(' · ');
      const waiting = ps.awaitingIds.map(id => `⏳ ${esc(nameOf(id))}`).join(' · ');
      html = `😈 ${ps.context === 'pre' ? 'كل لاعب يضيف عقاب في السر من تلفونه قبل ما نبدأ' : 'كل لاعب يضيف عقاب جديد في السر'}<br>
        سلّم ${ps.submittedCount} من ${ps.totalSubmitters} · البول فيه ${ps.poolCount} عقاب سري<br>
        ${done}${done && waiting ? '<br>' : ''}${waiting}
        ${this.displayOwner ? '<br><button class="hbtn" id="hostPunishForceBtn">⏭️ كمّل من غير اللي اتأخر</button>' : ''}`;
    } else {
      const r = ps.stage === 'final' ? ps.finalReveal : ps.reveal;
      if (!r) { box.classList.add('hidden'); return; }
      html = (r.skipped
        ? `${ps.stage === 'final' ? '🏁😈 العقاب النهائي' : '😈 عقاب الراوند'}: <b>مفيش تنفيذ</b>
          <div class="punish-big">${r.reason === 'no-human'
            ? 'مفيش بشر مرشحين للعقاب، فمفيش تنفيذ المرة دي.'
            : `الخسران بوت (${esc(r.loserName || 'بوت')})، والبوت ميتنفذش عليه عقاب — فمفيش تنفيذ في ${ps.stage === 'final' ? 'النهائي' : 'الراوند'} ده.`}</div>
          مفيش عقاب اتسحب من البول · فاضل ${r.poolLeft} في البول زي ما هما · البوت يضيف بس والتنفيذ على البشر فقط`
        : `${ps.stage === 'final' ? '🏁😈 العقاب النهائي' : '😈 عقاب الراوند'} على <b>${esc(r.loserName)}</b>
          ${r.tie ? `<br>كان في تعادل في الأقل بين البشر: ${r.candidateNames.map(esc).join('، ')} — والاختيار العشوائي وقع عليه${r.botCandidateNames && r.botCandidateNames.length ? ` · البوتات المتعادلة (${r.botCandidateNames.map(esc).join('، ')}) بره الاختيار` : ''}` : ''}
          <div class="punish-big">${r.empty ? 'البول فاضي — مفيش عقاب 😅' : esc(r.text)}</div>
          ${r.empty ? '' : `عقاب عشوائي من البول السري — محدش يعرف مين كتبه · فاضل ${r.poolLeft} في البول`}`)
        + `${ps.stage === 'reveal' && this.displayOwner ? '<br><button class="hbtn" id="hostPunishContinueBtn">▶ الراوند اللي بعده</button>' : ''}`;
    }
    box.innerHTML = html;
    box.classList.remove('hidden');
    const f = $('hostPunishForceBtn'); if (f) f.onclick = () => this.send({ type: 'displayPunishForce' });
    const c = $('hostPunishContinueBtn'); if (c) c.onclick = () => this.send({ type: 'displayPunishContinue' });
  },
  /** ⚡ Secret powers banner: generic stage only — who got what, the
   *  options, handicaps, targets and results NEVER reach this screen. */
  renderHostPowers(st) {
    const box = $('hostPowers'); if (!box) return;
    const pw = st && st.powers;
    if (!pw || !pw.enabled) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    let html = '';
    if (pw.stage === 'choosing') {
      html = `⚡ القدرات السرية اتوزعت — كل لاعب يختار قدرته من تلفونه في السر`
        + (this.displayOwner ? '<br><button class="hbtn" id="hostPowersForceBtn">⏭️ كمّل من غير اللي اتأخر</button>' : '');
    } else if (pw.active) {
      html = `⚡ مود القوى السرية شغال — اللفة ${pw.lap} · لما حد يفعّل قدرة هيظهر بس «⚡ فلان استخدم قدرته»`;
    } else if (st.phase === 'playing') {
      html = '⚡ مود القوى السرية شغال — الراوند ده من غير قوى، التوزيع بعد الراوند حسب الترتيب';
    } else {
      box.classList.add('hidden'); box.innerHTML = ''; return;
    }
    if (box.innerHTML !== html) box.innerHTML = html;
    box.classList.remove('hidden');
    const f = $('hostPowersForceBtn');
    if (f) f.onclick = () => this.send({ type: 'displayPowersForce' });
  },
  pushFeed(text) {
    this.addReport(text);
    const item = { text, id: Date.now() + Math.random() };
    this.feed.unshift(item);
    this.feed = this.feed.slice(0, 4);
    const render = () => { $('unoFeed').innerHTML = this.feed.map(f => `<li>${esc(f.text)}</li>`).join(''); };
    render();
    setTimeout(() => { this.feed = this.feed.filter(f => f.id !== item.id); render(); }, 3400);
  },
  narrate(e) {
    switch (e.type) {
      case 'gameStart':
        Narrator.say('بدأت لعبة المافيا. كل واحد يبص في موبايله ويعرف دوره بسرية.');
        break;
      case 'nightStart':
        Narrator.say('الليل جه، والمدينة نامت. كله يغمض عينه.');
        Narrator.say('المافيا تصحى، وتختار ضحية الليلة.');
        break;
      case 'phase':
        if (e.phase === 'nightDoctor') Narrator.say('المافيا نامت. الدكتور يصحى، ويختار مين يحميه الليلة.');
        else if (e.phase === 'nightDetective') Narrator.say('الدكتور نام. المحقق يصحى، ويختار مين يحقق معاه.');
        else if (e.phase === 'voting') Narrator.say('جه وقت التصويت. صوتوا على اللي شاكين إنه مافيا.');
        break;
      case 'dawn': {
        const killedId = e.report && e.report.killedId;
        if (killedId) Narrator.say(`الصبح جه. وللأسف، ${this.nameOf(killedId)} اتقتل الليلة.`);
        else Narrator.say('الصبح جه. ومحصلش حاجة الليلة دي، محدش مات.');
        Narrator.say('دلوقتي وقت النقاش. مين المافيا؟');
        break;
      }
      case 'voteResult': {
        const r = e.result || {};
        if (r.eliminatedId) Narrator.say(`القرية قررت إعدام ${this.nameOf(r.eliminatedId)}.`);
        else Narrator.say('التصويت اتعادل. محدش هيخرج النهاردة.');
        break;
      }
      case 'gameOver':
        if (e.winner === 'town') Narrator.say('خلصت اللعبة! المواطنين كسبوا، ونضفوا المدينة من المافيا.');
        else Narrator.say('خلصت اللعبة! المافيا كسبت، وسيطرت على المدينة.');
        break;
    }
  },

  // ---------- UNO rendering ----------
  renderUno(st) {
    this.show('hostUno');
    const turnName = st.turnId ? this.nameOf(st.turnId) : null;
    let banner;
    if (st.phase === 'matchOver') banner = st.mode === 'rounds'
      ? `👑 ${this.nameOf(st.matchWinnerId)} كسب الجيم بعد ${st.totalRounds} راوندات!`
      : `👑 ${this.nameOf(st.matchWinnerId)} كسب الماتش!`;
    else if (st.phase === 'roundOver') banner = `🏆 ${this.nameOf(st.winnerId)} كسب الجولة ${st.round}${st.totalRounds ? '/' + st.totalRounds : ''}!`;
    else banner = `🎯 دور: ${turnName || '—'} &nbsp;·&nbsp; اللون: <span style="color:${COLOR_HEX[st.currentColor]}">● ${COLOR_NAME[st.currentColor]}</span> &nbsp;·&nbsp; جولة ${st.round}${st.totalRounds ? '/' + st.totalRounds : ''}`;
    $('unoBanner').innerHTML = banner;
    $('unoBanner').className = 'big-banner' + (st.phase === 'matchOver' || st.phase === 'roundOver' ? ' win-town' : '');
    $('drawCount').textContent = st.drawPileCount;
    $('dirArrow').textContent = st.direction === 1 ? '➡' : '⬅';
    $('topCard').innerHTML = st.topCard ? cardSVG(st.topCard, 190) : '';
    const sb = $('stackBadge');
    if (st.pendingStack) { sb.classList.remove('hidden'); sb.textContent = `🔥 STACK +${st.pendingStack.total}`; }
    else sb.classList.add('hidden');
    // most recently played cards (excluding the current top card)
    const recent = (st.recentCards || []).slice(0, -1).slice(-4);
    $('recentRow').innerHTML = recent.map((c, i) => `<div class="rc">${cardSVG(c, 58)}<small>${i === recent.length - 1 ? 'الأحدث' : ''}</small></div>`).join('');
    // players — the reel (البكرة): turn player always centered, the reel
    // slides around them; next/previous swap sides on Reverse; knocked-out
    // players disappear until the round ends; removed players never return.
    const mercyLimit = st.mercyLimit || 25;
    const inRound = st.phase === 'playing';
    const visible = st.players.filter(p => !p.removed && (!inRound || !p.eliminated));
    const centerId = inRound ? st.turnId : (st.winnerId || (visible[0] && visible[0].id));
    const reel = Reel.reelSlots(visible.map(p => p.id), centerId, st.direction);
    const slots = reel.slots;
    const nextId = inRound ? reel.nextId : null;
    const prevId = inRound ? reel.prevId : null;
    const box = $('unoPlayers');
    const seen = new Set();
    visible.forEach(p => {
      seen.add(p.id);
      let chip = box.querySelector(`[data-pid="${p.id}"]`);
      if (!chip) {
        chip = document.createElement('div');
        chip.dataset.pid = p.id;
        chip.innerHTML = '<div class="pname"></div><div class="pcount"></div><div class="pbadge"></div><div class="pscore"></div>';
        box.appendChild(chip);
      }
      const { rel, dist } = slots.get(p.id);
      chip.style.setProperty('--rel', rel);
      chip.style.setProperty('--sc', dist === 0 ? 1.16 : dist === 1 ? 1.02 : dist === 2 ? 0.92 : 0.85);
      chip.style.opacity = dist === 0 ? 1 : dist === 1 ? 0.96 : dist === 2 ? 0.68 : dist === 3 ? 0.48 : 0.32;
      chip.style.zIndex = 10 - dist;
      const isTurn = inRound && st.turnId === p.id;
      const isNext = p.id === nextId && !isTurn, isPrev = p.id === prevId && !isTurn;
      const danger = !p.eliminated && p.count >= mercyLimit - 5 && p.count < mercyLimit;
      chip.className = 'p-chip' + (isTurn ? ' spot' : isNext || isPrev ? ' near' : ' far')
        + (p.eliminated ? ' dead' : '') + (danger ? ' danger' : '');
      chip.querySelector('.pname').textContent = p.name + (p.isBot ? ' 🤖' : '');
      chip.querySelector('.pcount').textContent = p.eliminated ? '💀' : '🂠 ' + p.count;
      chip.querySelector('.pbadge').textContent =
        isTurn ? '🎯 الدور' : isNext && isPrev ? 'التالي · السابق' : isNext ? 'التالي ⏭' : isPrev ? 'السابق ⏮' : danger ? '⚠ خطر الرحمة!' : '';
      chip.querySelector('.pscore').textContent = p.totalScore + ' pts';
    });
    box.querySelectorAll('[data-pid]').forEach(el => { if (!seen.has(el.dataset.pid)) el.remove(); });
    // result table
    const res = $('unoResult');
    if ((st.phase === 'roundOver' || st.phase === 'matchOver') && st.lastRoundScores) {
      const s = st.lastRoundScores;
      const rows = st.players.map(p => `<tr><td>${esc(p.name)}</td><td>${s.breakdown[p.id] ?? 0} نقطة متبقية</td><td><b>${p.totalScore}</b> مجموع</td></tr>`).join('');
      res.innerHTML = `<div class="announce" style="margin-top:18px">🏆 ${esc(this.nameOf(st.winnerId))} كسب +${s.gained} نقطة${s.mercyBonus ? ` (منها ${s.mercyBonus} مكافأة خروج بالرحمة)` : ''}</div>
        <table class="score-table">${rows}</table>`;
    } else res.innerHTML = '';
  },

  // ---------- Mafia rendering ----------
  mafiaPhaseTitle(st) {
    switch (st.phase) {
      case 'roleReveal': return '🤫 توزيع الأدوار السرية';
      case 'nightMafia': return `🌙 الليلة ${st.night} — المافيا صاحية`;
      case 'nightDoctor': return `🌙 الليلة ${st.night} — الدكتور صاحي`;
      case 'nightDetective': return `🌙 الليلة ${st.night} — المحقق صاحي`;
      case 'dawn': return '☀️ طلع الصباح';
      case 'discussion': return '🗣️ وقت النقاش — مين المافيا؟';
      case 'voting': return '🗳️ وقت التصويت';
      case 'gameOver': return st.winner === 'town' ? '🎉 فاز المواطنون!' : '😈 فازت المافيا!';
      default: return st.phase;
    }
  },
  renderMafia(st) {
    this.show('hostMafia');
    const banner = $('mafiaBanner');
    banner.textContent = this.mafiaPhaseTitle(st);
    banner.className = 'big-banner' + (st.phase.startsWith('night') || st.phase === 'roleReveal' ? ' night'
      : st.phase === 'gameOver' ? (st.winner === 'town' ? ' win-town' : ' win-mafia') : ' day');
    // announcements
    let ann = '';
    if (st.dawnReport && ['dawn', 'discussion', 'voting'].includes(st.phase)) {
      const killed = st.dawnReport.killedId ? st.players.find(p => p.id === st.dawnReport.killedId) : null;
      ann = killed
        ? `☀️ وُجد <b>${esc(killed.name)}</b> مقتولاً هذا الصباح! كان دوره: <b>${esc(killed.roleAr || '')}</b>`
        : '☀️ ليلة هادئة — لم يمت أحد! الدكتور أنقذ الضحية 🎉';
    }
    if (st.voteResult && (st.phase.startsWith('night') || st.phase === 'gameOver')) {
      const el = st.voteResult.eliminatedId ? st.players.find(p => p.id === st.voteResult.eliminatedId) : null;
      ann = el ? `⚖️ أقصت المدينة <b>${esc(el.name)}</b> بالتصويت. كان دوره: <b>${esc(el.roleAr || '')}</b>`
        : '🤝 تعادل في الأصوات — لم يخرج أحد.';
    }
    if (st.phase === 'gameOver') {
      ann = st.winner === 'town' ? '🎉 فاز المواطنون! تم القضاء على كل المافيا.' : '😈 فازت المافيا وسيطرت على المدينة!';
    }
    $('mafiaAnnounce').innerHTML = ann ? `<div class="announce">${ann}</div>` : '';
    // alive / dead
    const li = p => `<li>${p.alive ? '🧍' : '⚰️'} ${esc(p.name)}${p.roleAr ? ` <span class="role">— ${esc(p.roleAr)}</span>` : ''}</li>`;
    $('mafiaAlive').innerHTML = st.players.filter(p => p.alive).map(li).join('') || '<li>—</li>';
    $('mafiaDead').innerHTML = st.players.filter(p => !p.alive).map(li).join('') || '<li>لا يوجد موتى بعد</li>';
    $('mafiaLogHost').innerHTML = (st.log || []).map(l => `<li>${esc(l)}</li>`).join('');
  },

  // ---------- Domino rendering ----------
  PIPS: { 0: [], 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] },
  domFace(n) {
    const on = new Set(this.PIPS[n]);
    let cells = '';
    for (let i = 0; i < 9; i++) cells += `<span class="pip${on.has(i) ? ' on' : ''}"></span>`;
    return `<span class="dom-face">${cells}</span>`;
  },
  domTile(t) {
    return `<span class="dom-tile${t.a === t.b ? ' dbl' : ''}" title="[${t.a}|${t.b}]">${this.domFace(t.a)}<span class="dom-sep"></span>${this.domFace(t.b)}</span>`;
  },
  renderDomino(st) {
    this.show('hostDomino');
    const modeLabel = st.mode === 'points' ? `🏆 مود النقط — الهدف ${st.targetPoints}` : `🔁 راوند ${st.round}/${st.totalRounds}`;
    let banner;
    if (st.phase === 'matchOver') banner = `👑 ${esc(this.nameOf(st.matchWinnerId))} كسب الجيم كله!`;
    else if (st.phase === 'roundOver') {
      const lr = st.lastRound || {};
      banner = lr.drawn ? '🤝 اللعبة قفلت — تعادل، الراوند من غير فائز'
        : `${lr.blocked ? '🔒 اللعبة قفلت! ' : ''}🏆 ${esc(this.nameOf(st.winnerId))} كسب الراوند +${lr.gained} نقطة`;
    } else banner = `🎯 دور: ${esc(this.nameOf(st.turnId))} &nbsp;·&nbsp; ${modeLabel}`;
    $('dominoBanner').innerHTML = banner;
    $('dominoBanner').className = 'big-banner' + (st.phase !== 'playing' ? ' win-town' : '');
    $('dominoEndsHost').innerHTML = st.chain.length
      ? `<span class="end">⬅ الشمال: <b>${st.leftEnd}</b></span>
         <span class="mid">${modeLabel} · على جنب: ${st.boneyardCount} ورقة</span>
         <span class="end">اليمين: <b>${st.rightEnd}</b> ➡</span>`
      : `<span class="mid" style="margin:0 auto">${modeLabel} · على جنب: ${st.boneyardCount} · ${esc(this.nameOf(st.starterId))} ينزل بأول ورقة</span>`;
    // ONE chain, two open ends — no branches, ever.
    $('dominoChainHost').innerHTML = st.chain.length
      ? st.chain.map(t => this.domTile(t)).join('')
      : '<div style="color:#90a4ae;font-size:24px;font-weight:800;padding:34px">🁢 الطاولة فاضية لسه</div>';
    $('dominoPlayersHost').innerHTML = st.players.map(p => `
      <div class="dom-pchip ${st.turnId === p.id ? 'turn' : ''} ${p.removed ? 'removed' : ''}">
        <div class="pbadge">${st.turnId === p.id ? '🎯 الدور' : ''}</div>
        <div class="pname">${esc(p.name)}${p.removed ? ' 🚪' : ''}</div>
        <div class="pmeta">🁢 ${p.count} ورقة · ${p.totalScore} نقطة${p.roundsWon ? ` · 🏆×${p.roundsWon}` : ''}</div>
      </div>`).join('');
    const res = $('dominoResultHost');
    if ((st.phase === 'roundOver' || st.phase === 'matchOver') && st.lastRound) {
      const lr = st.lastRound;
      const rows = st.players.map(p => `<tr><td>${esc(p.name)}</td><td>${lr.breakdown[p.id] ?? 0} نقطة في إيده</td><td><b>${p.totalScore}</b> مجموع</td></tr>`).join('');
      res.innerHTML = `<table class="score-table">${rows}</table>`;
    } else res.innerHTML = '';
    $('dominoLogHost').innerHTML = (st.log || []).map(l => `<li>${esc(l)}</li>`).join('');
  },

  // ---------- Guessing game: report only, NO pictures on this screen ----------
  renderGuess(st) {
    this.show('hostGuess');
    const A = st.sides.A, B = st.sides.B;
    $('guessBanner').textContent = st.phase === 'matchOver'
      ? (st.matchWinner === 'draw' ? `🤝 تعادل ${A.score}–${B.score}` : `🏆 ${st.sides[st.matchWinner].name} كسب الماتش ${A.score}–${B.score}`)
      : `🖼️ لعبة التخمين — راوند ${st.round}/${st.totalRounds} · ${st.categoryLabel}`;
    $('guessBanner').className = 'big-banner' + (st.phase !== 'playing' ? ' win-town' : '');
    const card = (s, d) => `<div style="flex:1;text-align:center;background:rgba(255,255,255,.06);border:3px solid ${st.asking === s && st.phase === 'playing' ? '#ffb300' : 'rgba(255,255,255,.14)'};border-radius:18px;padding:14px">
      <div style="font-size:26px;font-weight:900">${s === 'A' ? '🅰️' : '🅱️'} ${esc(d.name)}</div>
      <div style="font-size:64px;font-weight:900;line-height:1.1">${d.score}</div>
      <div style="font-size:17px;opacity:.85">أسئلة الراوند: ${d.questions} · 🎯 تخمينات باقية: ${d.guessesLeft}/${st.maxGuesses} · ${d.cards.hint ? '💡' : '🚫💡'} ${d.cards.triple ? '🔥' : '🚫🔥'}</div></div>`;
    $('guessBoardHost').innerHTML = `<div style="display:flex;gap:16px">${card('A', A)}${card('B', B)}</div>`;
    let status = '';
    if (st.phase === 'roundOver' && st.revealed)
      status = `الصورتين كانوا: 🅰️ ${esc(st.revealed.A)} · 🅱️ ${esc(st.revealed.B)}`;
    else if (st.hintDemand) status = `💡 ${esc(st.sides[st.hintDemand].name)} بيدّي تلميح…`;
    else if (st.pending) status = st.pending.kind === 'guess'
      ? `🎯 ${esc(st.sides[st.pending.side].name)} خمّن: «${esc(st.pending.text)}»`
      : `❓ «${esc(st.pending.text)}»`;
    else if (st.phase === 'playing') status = `🎤 دور ${esc(st.sides[st.asking].name)} يسأل${st.timerEndsAt ? ' ⏰' : st.timerPausedMs != null ? ' ⏸️ التايمر واقف' : ''}`;
    $('guessStatusHost').textContent = status;
    const ans = a => a === true ? '✅ أيوه' : a === false ? '❌ لأ' : a === 'rejected' ? '🚫 مرفوض'
      : a === 'guess-wrong' ? '❌ غلط' : a === 'guess-right' ? '🎯 صح' : '⏳';
    $('guessQuestionsHost').innerHTML = st.questionLog.map(q =>
      `<li>${q.side === 'A' ? '🅰️' : '🅱️'} ${esc(q.text)} <b>${ans(q.answer)}</b></li>`).join('');
    $('guessLogHost').innerHTML = (st.log || []).slice().reverse().map(l => `<li>${esc(l)}</li>`).join('');
  },

  // ---------- Hot Seat: report only, NO secret word on this screen ----------
  hotTimerInt: null,
  renderHotseat(st) {
    this.show('hostHotseat');
    const nameOf = id => (st.players.find(p => p.id === id) || {}).name || '';
    $('hotBanner').textContent = st.phase === 'matchOver'
      ? (st.matchWinnerId ? `👑 ${nameOf(st.matchWinnerId)} آخر واحد فضل مخفي — كسب!` : '🤝 تعادل في النقط')
      : `🔥 الكرسي السخن — راوند ${st.round}/${st.totalRounds} · ${st.categoryLabel}`;
    $('hotBanner').className = 'big-banner' + (st.phase !== 'playing' ? ' win-town' : ' day');
    clearInterval(this.hotTimerInt);
    const tEl = $('hotTimerHost');
    if (st.timerEndsAt && st.phase === 'playing') {
      const offset = (st.serverNow || Date.now()) - Date.now();
      const tick = () => {
        const left = Math.max(0, st.timerEndsAt - (Date.now() + offset));
        const sec = Math.ceil(left / 1000);
        tEl.textContent = `⏰ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
        if (left <= 0) clearInterval(this.hotTimerInt);
      };
      tick(); this.hotTimerInt = setInterval(tick, 200);
    } else if (st.timerPausedMs != null && st.phase === 'playing') {
      const sec = Math.ceil(st.timerPausedMs / 1000);
      tEl.textContent = `⏸️ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    } else tEl.textContent = '';
    $('hotBoardHost').innerHTML = '<div style="display:flex;gap:14px;flex-wrap:wrap;justify-content:center">' +
      st.players.map(p => `<div style="flex:1 1 22%;text-align:center;background:rgba(255,255,255,.06);border:3px solid ${p.id === st.hotSeatId && st.phase === 'playing' ? '#ff5252' : 'rgba(255,255,255,.14)'};border-radius:18px;padding:14px;${p.out ? 'opacity:.45' : ''}">
        <div style="font-size:26px;font-weight:900">${p.out ? '💀' : p.id === st.hotSeatId ? '🔥' : p.id === st.askerId ? '🎤' : '🧍'} ${esc(p.name)}</div>
        <div style="font-size:56px;font-weight:900;line-height:1.1">${p.score}</div>
        <div style="font-size:16px;opacity:.85">${p.out ? "بره — You're Out!" : `نجا ×${p.survived} · عرف ×${p.guessedRight}`}</div></div>`).join('') + '</div>';
    let status = '';
    if (st.phase === 'seatOver' && st.revealed)
      status = (st.seatResult.outcome === 'survived' ? `⏰ ${nameOf(st.seatResult.hotSeatId)} نجا!` : `🎯 ${nameOf(st.seatResult.hotSeatId)} اتكشف — You're Out!`)
        + ` الكلمة كانت: «${st.revealed.name}»`;
    else if (st.pending && st.pending.kind === 'guess')
      status = `🎯 ${nameOf(st.pending.byId)} خمّن: «${st.pending.text}»`;
    else if (st.pending)
      status = `❓ ${nameOf(st.pending.byId)}: «${st.pending.text}»`;
    else if (st.phase === 'playing')
      status = `🔥 ${nameOf(st.hotSeatId)} في الكرسي · 🎤 ${nameOf(st.askerId)} يسأل · الكذب ممنوع، المراوغة مسموحة`;
    $('hotStatusHost').textContent = status;
    const ans = a => a === true ? '✅ أيوه' : a === false ? '❌ لأ' : a === 'evade' ? '🌀 مراوغة'
      : a === 'guess-wrong' ? '❌ غلط' : a === 'guess-right' ? '🎯 صح — بره!' : '⏳';
    $('hotQuestionsHost').innerHTML = st.questionLog.map(q =>
      `<li>🎤 ${esc(q.byName)}: ${esc(q.text)} <b>${ans(q.answer)}</b></li>`).join('');
    $('hotLogHost').innerHTML = (st.log || []).slice().reverse().map(l => `<li>${esc(l)}</li>`).join('');
  },

  // ---------- Drop a Card: full report on the big screen (no secrets) ----------
  dropTimerInt: null,
  renderDropcard(st) {
    this.show('hostDropcard');
    const nameOf = id => (st.players.find(p => p.id === id) || {}).name || '';
    $('dropBanner').textContent = st.phase === 'matchOver'
      ? (st.matchWinnerId ? `👑 ${nameOf(st.matchWinnerId)} آخر واحد فضل معاه كروت — كسب!` : '🤝 تعادل على القمة')
      : `🃏 نزّل كارت لو عليك — جولة ${st.round}`;
    $('dropBanner').className = 'big-banner' + (st.phase === 'matchOver' ? ' win-town' : ' day');
    clearInterval(this.dropTimerInt);
    const tEl = $('dropTimerHost');
    if (st.timerEndsAt && (st.phase === 'story' || st.phase === 'vote')) {
      const offset = (st.serverNow || Date.now()) - Date.now();
      const tick = () => {
        const left = Math.max(0, st.timerEndsAt - (Date.now() + offset));
        const sec = Math.ceil(left / 1000);
        tEl.textContent = `⏰ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
        if (left <= 0) clearInterval(this.dropTimerInt);
      };
      tick(); this.dropTimerInt = setInterval(tick, 200);
    } else if (st.timerPausedMs != null) {
      const sec = Math.ceil(st.timerPausedMs / 1000);
      tEl.textContent = `⏸️ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    } else tEl.textContent = '';
    $('dropBoardHost').innerHTML = '<div style="display:flex;gap:14px;flex-wrap:wrap;justify-content:center">' +
      st.players.map(p => `<div style="flex:1 1 22%;text-align:center;background:rgba(255,255,255,.06);border:3px solid ${(p.id === st.turnId && st.phase === 'prompt') || (p.id === st.storytellerId && (st.phase === 'story' || st.phase === 'vote')) ? '#ffb300' : 'rgba(255,255,255,.14)'};border-radius:18px;padding:14px;${p.cards <= 0 ? 'opacity:.45' : ''}">
        <div style="font-size:26px;font-weight:900">${p.id === st.turnId ? '📣' : p.id === st.storytellerId ? '🎤' : '🧍'} ${esc(p.name)}</div>
        <div style="font-size:56px;font-weight:900;line-height:1.1">🃏 ${p.cards}</div>
        <div style="font-size:16px;opacity:.85">حكى ×${p.stories} · مقنع ×${p.convincing}</div></div>`).join('') + '</div>';
    let status = '';
    if (st.phase === 'prompt') status = `📣 دور ${nameOf(st.turnId)} يقول «نزّل كارت لو انت…»`;
    else if (st.phase === 'claim') status = `📣 «نزّل كارت لو انت ${st.prompt || ''}»`;
    else if (st.phase === 'story') status = `🎤 ${nameOf(st.storytellerId)} بيحكي قصته…`;
    else if (st.phase === 'vote') status = `🗳️ قصة ${nameOf(st.storytellerId)} مقنعة ولا لأ؟ (✅ ${st.voteCount.yes} · ❌ ${st.voteCount.no})`;
    $('dropStatusHost').textContent = status;
    const decl = Object.entries(st.declarations || {}).map(([id, d]) =>
      `<li>${d === 'me' ? '🃏' : '🙅'} ${esc(nameOf(id))}: ${d === 'me' ? '«أنا» — نزّل كارت' : '«مش عليّا»'}</li>`);
    const hist = (st.history || []).slice().reverse().map(h =>
      `<li>جولة ${h.round} · 📣 ${esc(h.turnName)}: «${esc(h.prompt || '')}»` +
      (h.results.length
        ? h.results.map(r => `<br>${r.convincing ? '✅' : '❌'} ${esc(r.name)} (${r.yes} أيوه / ${r.no} لأ)`).join('')
        : '<br>😅 محدش قال أنا') + '</li>');
    $('dropReportHost').innerHTML = [...decl, ...hist].join('');
    $('dropLogHost').innerHTML = (st.log || []).slice().reverse().map(l => `<li>${esc(l)}</li>`).join('');
  },
  // ---------- «لا تنكشف»: report only — odd question/owner secret until reveal ----------
  hiddenTimerInt: null,
  renderHidden(st) {
    this.show('hostHidden');
    const nameOf = id => (st.players.find(p => p.id === id) || {}).name || '';
    const revealed = st.phase === 'reveal' || st.phase === 'matchOver';
    $('hiddenBanner').textContent = st.phase === 'matchOver'
      ? (st.matchWinnerId ? `👑 ${nameOf(st.matchWinnerId)} كسب لا تنكشف!` : '🤝 تعادل على القمة')
      : `🕵️ لا تنكشف — جولة ${st.round} من ${st.totalRounds}`;
    $('hiddenBanner').className = 'big-banner' + (st.phase === 'matchOver' ? ' win-town' : ' day');
    clearInterval(this.hiddenTimerInt);
    const tEl = $('hiddenTimerHost');
    if (st.timerEndsAt && (st.phase === 'discuss' || st.phase === 'vote')) {
      const offset = (st.serverNow || Date.now()) - Date.now();
      const tick = () => {
        const left = Math.max(0, st.timerEndsAt - (Date.now() + offset));
        const sec = Math.ceil(left / 1000);
        tEl.textContent = `⏰ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
        if (left <= 0) clearInterval(this.hiddenTimerInt);
      };
      tick(); this.hiddenTimerInt = setInterval(tick, 200);
    } else if (st.timerPausedMs != null) {
      const sec = Math.ceil(st.timerPausedMs / 1000);
      tEl.textContent = `⏸️ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    } else tEl.textContent = '';
    $('hiddenBoardHost').innerHTML = '<div style="display:flex;gap:14px;flex-wrap:wrap;justify-content:center">' +
      st.players.map(p => `<div style="flex:1 1 22%;text-align:center;background:rgba(255,255,255,.06);border:3px solid ${revealed && p.id === st.oddId ? '#ff5252' : 'rgba(255,255,255,.14)'};border-radius:18px;padding:14px">
        <div style="font-size:26px;font-weight:900">${revealed && p.id === st.oddId ? '🕵️' : '🧍'} ${esc(p.name)}${st.phase === 'answer' && st.answeredIds.includes(p.id) ? ' ✅' : ''}${st.phase === 'vote' && st.votedIds.includes(p.id) ? ' 🗳️' : ''}</div>
        <div style="font-size:56px;font-weight:900;line-height:1.1">${p.score}</div>
        <div style="font-size:16px;opacity:.85">انكشف ×${p.caught} · نجا ×${p.survived} · صوّت صح ×${p.correctVotes}</div></div>`).join('') + '</div>';
    let status = '';
    if (st.phase === 'answer') status = `✍️ كل واحد يجاوب على سؤاله (${st.answeredIds.length}/${st.players.length}) — واحد بس جاه سؤال مختلف!`;
    else if (st.phase === 'discuss') status = '💬 الإجابات ظهرت — ناقشوا: مين المكشوف؟';
    else if (st.phase === 'vote') status = `🗳️ صوّتوا على المكشوف (${st.votedIds.length}/${st.players.length})`;
    else if (st.phase === 'reveal' && st.lastResult) status = st.lastResult.caught
      ? `🚨 ${nameOf(st.oddId)} انكشف! سؤاله كان: «${st.oddQuestion}» (الأغلبية: «${st.majorityQuestion}»)`
      : `😎 ${nameOf(st.oddId)} نجا واندمج! سؤاله كان: «${st.oddQuestion}» (الأغلبية: «${st.majorityQuestion}»)`;
    $('hiddenStatusHost').textContent = status;
    const ans = st.phase !== 'answer'
      ? st.players.map(p => `<li>${revealed && p.id === st.oddId ? '🕵️' : '🧍'} <b>${esc(p.name)}</b>: «${esc(st.answers[p.id] ?? '—')}»${revealed && st.votes ? ` · صوّت على ${esc(nameOf(st.votes[p.id]) || '—')}` : ''}</li>`)
      : st.players.map(p => `<li>${st.answeredIds.includes(p.id) ? '✅' : '⏳'} ${esc(p.name)}</li>`);
    const hist = (st.history || []).slice().reverse().map(h =>
      `<li>جولة ${h.round} · ${h.caught ? '🚨 انكشف' : '😎 نجا'} <b>${esc(h.oddName)}</b><br>❓ «${esc(h.majorityQuestion)}» · 🕵️ «${esc(h.oddQuestion)}»</li>`);
    $('hiddenReportHost').innerHTML = [...ans, ...hist].join('');
    $('hiddenLogHost').innerHTML = (st.log || []).slice().reverse().map(l => `<li>${esc(l)}</li>`).join('');
  },
  // ---------- Insight: question + anonymous answers + wheel ----------
  insightTimerInt: null,
  renderInsight(st) {
    this.show('hostInsight');
    const nameOf = id => (st.players.find(p => p.id === id) || {}).name || '';
    const revealed = ['reveal', 'wheel', 'matchOver'].includes(st.phase);
    $('insightBanner').textContent = st.phase === 'matchOver'
      ? (st.matchWinnerId ? `👑 ${nameOf(st.matchWinnerId)} كسب إنسايت!` : '🤝 تعادل على القمة')
      : `💡 إنسايت ${st.flowLabel} — جولة ${st.round} من ${st.totalRounds} · ${st.categoryLabel}`;
    $('insightBanner').className = 'big-banner' + (st.phase === 'matchOver' ? ' win-town' : ' day');
    clearInterval(this.insightTimerInt);
    const tEl = $('insightTimerHost');
    if (st.timerEndsAt && ['answer', 'pick', 'vote'].includes(st.phase)) {
      const offset = (st.serverNow || Date.now()) - Date.now();
      const tick = () => {
        const left = Math.max(0, st.timerEndsAt - (Date.now() + offset));
        const sec = Math.ceil(left / 1000);
        tEl.textContent = `⏰ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
        if (left <= 0) clearInterval(this.insightTimerInt);
      };
      tick(); this.insightTimerInt = setInterval(tick, 200);
    } else if (st.timerPausedMs != null) {
      const sec = Math.ceil(st.timerPausedMs / 1000);
      tEl.textContent = `⏸️ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    } else tEl.textContent = '';
    $('insightBoardHost').innerHTML = '<div style="display:flex;gap:14px;flex-wrap:wrap;justify-content:center">' +
      st.players.map(p => `<div style="flex:1 1 22%;text-align:center;background:rgba(255,255,255,.06);border:3px solid ${p.id === st.subjectId && st.phase !== 'matchOver' ? '#ffb300' : 'rgba(255,255,255,.14)'};border-radius:18px;padding:14px">
        <div style="font-size:26px;font-weight:900">${p.id === st.subjectId && st.flow !== 'battle' ? '🎯' : '🧍'} ${esc(p.name)}${st.phase === 'answer' && st.answeredIds.includes(p.id) ? ' ✅' : ''}${st.phase === 'vote' && st.votedIds.includes(p.id) ? ' 🗳️' : ''}</div>
        <div style="font-size:56px;font-weight:900;line-height:1.1">${p.score}</div>
        <div style="font-size:16px;opacity:.85">🏆 فاز ×${p.wins}${p.punished ? ` · 🎡 اتعاقب ×${p.punished}` : ''}</div></div>`).join('') + '</div>';
    let status = `❓ «${st.question}»`;
    if (st.phase === 'answer') status += ` — ✍️ بيجاوبوا (${st.answeredIds.length}/${st.answererIds.length})`;
    else if (st.phase === 'pick') status += ` — 👀 ${st.subjectName} بيختار أفضل إجابة…`;
    else if (st.phase === 'vote') status += ` — 🗳️ بيصوتوا على أفضل إكمال (${st.votedIds.length}/${st.players.length})`;
    else if (st.phase === 'wheel' && st.wheel) status = `🎡 عجلة العقوبات وقفت على ${nameOf(st.wheel.targetId)}: ${st.wheel.punishment}`;
    else if (st.phase === 'reveal' && st.lastResult) status = st.flow === 'battle'
      ? `🏆 أفضل إكمال من ${(st.lastResult.winners || []).map(nameOf).join(' و') || '—'}`
      : `🏆 ${st.subjectName} اختار إجابة ${nameOf(st.pickedId)}`;
    $('insightStatusHost').textContent = status;
    let lines = [];
    if (revealed) lines = Object.entries(st.answers).map(([id, text]) =>
      `<li>${id === st.pickedId || (st.lastResult && (st.lastResult.winners || []).includes(id)) ? '🏆' : '🧍'} <b>${esc(nameOf(id))}</b>: «${esc(text)}»</li>`);
    else if (st.phase === 'pick' || st.phase === 'vote') lines = st.anonymousAnswers.map(a => `<li>💬 «${esc(a.text)}»</li>`);
    const hist = (st.history || []).slice().reverse().map(h =>
      `<li>جولة ${h.round} · «${esc(h.question)}»` +
      (h.pickedName ? `<br>🏆 اختار إجابة <b>${esc(h.pickedName)}</b>` : '') +
      (h.winners && h.winners.length ? `<br>🏆 الفائز: <b>${h.winners.map(esc).join(' و')}</b>` : '') +
      (h.wheel ? `<br>🎡 العقاب على <b>${esc(h.wheel.targetName)}</b>: ${esc(h.wheel.punishment)}` : '') + '</li>');
    $('insightReportHost').innerHTML = [...lines, ...hist].join('');
    $('insightLogHost').innerHTML = (st.log || []).slice().reverse().map(l => `<li>${esc(l)}</li>`).join('');
  },
  // ---------- «غمزة»: alive/dead + accusations only, roles secret ----------
  winkTimerInt: null,
  renderWink(st) {
    this.show('hostWink');
    const nameOf = id => (st.players.find(p => p.id === id) || {}).name || '';
    const revealed = st.phase === 'reveal' || st.phase === 'matchOver';
    const roleIcon = r => r === 'killer' ? '😈' : r === 'detective' ? '🕵️' : '🧍';
    $('winkBanner').textContent = st.phase === 'matchOver'
      ? (st.matchWinnerId ? `👑 ${nameOf(st.matchWinnerId)} كسب غمزة!` : '🤝 تعادل على القمة')
      : `😉 غمزة — جولة ${st.round} من ${st.totalRounds} · أحياء ${st.aliveCount}`;
    $('winkBanner').className = 'big-banner' + (st.phase === 'matchOver' ? ' win-town' : ' day');
    clearInterval(this.winkTimerInt);
    const tEl = $('winkTimerHost');
    if (st.timerEndsAt && st.phase === 'playing') {
      const offset = (st.serverNow || Date.now()) - Date.now();
      const tick = () => {
        const left = Math.max(0, st.timerEndsAt - (Date.now() + offset));
        const sec = Math.ceil(left / 1000);
        tEl.textContent = `⏰ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
        if (left <= 0) clearInterval(this.winkTimerInt);
      };
      tick(); this.winkTimerInt = setInterval(tick, 200);
    } else if (st.timerPausedMs != null) {
      const sec = Math.ceil(st.timerPausedMs / 1000);
      tEl.textContent = `⏸️ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    } else tEl.textContent = '';
    $('winkBoardHost').innerHTML = '<div style="display:flex;gap:14px;flex-wrap:wrap;justify-content:center">' +
      st.players.map(p => `<div style="flex:1 1 22%;text-align:center;background:rgba(255,255,255,.06);border:3px solid ${p.alive && st.phase === 'playing' ? '#ffb300' : 'rgba(255,255,255,.14)'};border-radius:18px;padding:14px;${p.alive ? '' : 'opacity:.45'}">
        <div style="font-size:26px;font-weight:900">${p.alive ? (revealed ? roleIcon(p.gameRole) : '🧍') : '💀'} ${esc(p.name)}</div>
        <div style="font-size:56px;font-weight:900;line-height:1.1">${p.score}</div>
        <div style="font-size:16px;opacity:.85">${p.alive ? 'حي' : 'ميت'} · 🏆 ×${p.wins} · 🚨 كشف ×${p.catches}</div></div>`).join('') + '</div>';
    let status = '';
    if (st.phase === 'playing') status = '😉 القاتل بيغمز في الحقيقة… راقبوا العيون واتهموا بحذر!';
    else if (st.phase === 'reveal' && st.lastResult) status = st.lastResult.winner === 'innocents'
      ? `🎉 الأبرياء كسبوا! القاتل كان ${st.lastResult.killerIds.map(nameOf).join(' و')}`
      : `😈 القاتل كسب! كان ${st.lastResult.killerIds.map(nameOf).join(' و')}`;
    $('winkStatusHost').textContent = status;
    const acc = st.accusations.map(a =>
      `<li>${a.correct ? '🚨' : '❌'} <b>${esc(a.accuserName)}</b> اتهم <b>${esc(a.targetName)}</b> — ${a.correct ? 'صح!' : 'غلط!'}</li>`);
    const deaths = st.deaths.map(d => `<li>💀 ${esc(d.name)} مات</li>`);
    const hist = (st.history || []).slice().reverse().map(h =>
      `<li>جولة ${h.round} · ${h.winner === 'innocents' ? '🎉 الأبرياء كسبوا' : '😈 القاتل كسب'} · القاتل: <b>${h.killerNames.map(esc).join(' و')}</b></li>`);
    $('winkReportHost').innerHTML = [...acc, ...deaths, ...hist].join('');
    $('winkLogHost').innerHTML = (st.log || []).slice().reverse().map(l => `<li>${esc(l)}</li>`).join('');
  },
  // ---------- «الرسام الدخيل»: category + shared canvas, word secret ----------
  imposterTimerInt: null,
  drawImposterSegment(color, points) {
    const cv = $('imposterCanvasHost');
    if (!cv || !points || !points.length) return;
    const ctx = cv.getContext('2d');
    ctx.strokeStyle = color; ctx.fillStyle = color;
    ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (points.length === 1) {
      ctx.beginPath(); ctx.arc(points[0][0], points[0][1], 3.5, 0, Math.PI * 2); ctx.fill();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
    ctx.stroke();
  },
  renderImposter(st) {
    this.show('hostImposter');
    const nameOf = id => (st.players.find(p => p.id === id) || {}).name || '';
    const revealed = st.phase === 'reveal' || st.phase === 'matchOver';
    $('imposterBanner').textContent = st.phase === 'matchOver'
      ? (st.matchWinnerId ? `👑 ${nameOf(st.matchWinnerId)} كسب الرسام الدخيل!` : '🤝 تعادل على القمة')
      : `🎨 الرسام الدخيل — جولة ${st.round} من ${st.totalRounds} · التصنيف: ${st.roundCategoryLabel}${st.phase === 'draw' ? ` · جولة رسم ${st.cycle} من 2` : ''}`;
    $('imposterBanner').className = 'big-banner' + (st.phase === 'matchOver' ? ' win-town' : ' day');
    clearInterval(this.imposterTimerInt);
    const tEl = $('imposterTimerHost');
    if (st.timerEndsAt && (st.phase === 'draw' || st.phase === 'vote')) {
      const offset = (st.serverNow || Date.now()) - Date.now();
      const tick = () => {
        const left = Math.max(0, st.timerEndsAt - (Date.now() + offset));
        const sec = Math.ceil(left / 1000);
        tEl.textContent = `⏰ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
        if (left <= 0) clearInterval(this.imposterTimerInt);
      };
      tick(); this.imposterTimerInt = setInterval(tick, 200);
    } else if (st.timerPausedMs != null) {
      const sec = Math.ceil(st.timerPausedMs / 1000);
      tEl.textContent = `⏸️ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    } else tEl.textContent = '';
    $('imposterBoardHost').innerHTML = '<div style="display:flex;gap:14px;flex-wrap:wrap;justify-content:center">' +
      st.players.map(p => `<div style="flex:1 1 22%;text-align:center;background:rgba(255,255,255,.06);border:3px solid ${p.id === st.turnId ? p.color : revealed && p.id === st.imposterId ? '#ff5252' : 'rgba(255,255,255,.14)'};border-radius:18px;padding:14px">
        <div style="font-size:26px;font-weight:900"><span style="display:inline-block;width:18px;height:18px;border-radius:50%;background:${p.color};vertical-align:-2px"></span> ${revealed && p.id === st.imposterId ? '🕵️' : '🎨'} ${esc(p.name)}${p.id === st.turnId ? ' ✏️ بيرسم' : ''}${st.phase === 'vote' && st.votedIds.includes(p.id) ? ' 🗳️' : ''}</div>
        <div style="font-size:56px;font-weight:900;line-height:1.1">${p.score}</div>
        <div style="font-size:16px;opacity:.85">انكشف ×${p.caught} · نجا ×${p.survived} · صوّت صح ×${p.correctVotes}</div></div>`).join('') + '</div>';
    let status = '';
    if (st.phase === 'draw') status = `🎨 ${nameOf(st.turnId)} بيرسم بحبر قليل — مين فيهم ميعرفش الكلمة؟`;
    else if (st.phase === 'vote') status = `🗳️ صوّتوا على الرسام الدخيل (${st.votedIds.length}/${st.players.length})`;
    else if (st.phase === 'finalGuess') status = `🚨 ${nameOf(st.imposterId)} اتكشف إنه الدخيل — فرصته الأخيرة يخمن الكلمة 🎯`;
    else if (st.phase === 'reveal' && st.lastResult) status = st.lastResult.caught
      ? (st.lastResult.guessCorrect || st.lastResult.guessAccepted
        ? `🎯 ${nameOf(st.imposterId)} اتكشف بس قال الكلمة «${st.word}» صح وخد +100!`
        : `🚨 ${nameOf(st.imposterId)} اتكشف وخمّن غلط — الكلمة كانت «${st.word}»`)
      : `😎 ${nameOf(st.imposterId)} نجا! كان الدخيل والكلمة «${st.word}» — خد +100`;
    $('imposterStatusHost').textContent = status;
    // Full canvas redraw from state (live segments arrive as events between).
    const cv = $('imposterCanvasHost');
    if (cv) {
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#fffdf5';
      ctx.fillRect(0, 0, cv.width, cv.height);
      for (const seg of st.strokes || []) this.drawImposterSegment(seg.color, seg.points);
    }
    const votes = revealed && st.votes
      ? st.players.filter(p => st.votes[p.id]).map(p =>
        `<li>${st.votes[p.id] === st.imposterId ? '✅' : '❌'} <b>${esc(p.name)}</b> صوّت على <b>${esc(nameOf(st.votes[p.id]))}</b></li>`)
      : [];
    const hist = (st.history || []).slice().reverse().map(h =>
      `<li>جولة ${h.round} · ${h.caught ? '🚨 انكشف' : '😎 نجا'} <b>${esc(h.imposterName)}</b> · الكلمة «${esc(h.word)}» (${esc(h.categoryLabel)})</li>`);
    $('imposterReportHost').innerHTML = [...votes, ...hist].join('');
    $('imposterLogHost').innerHTML = (st.log || []).slice().reverse().map(l => `<li>${esc(l)}</li>`).join('');
  },
  // ---------- «الكل ضد الكل»: question + live ranking, answer secret ----------
  arenaTimerInt: null,
  renderArena(st) {
    this.show('hostArena');
    const nameOf = id => (st.players.find(p => p.id === id) || {}).name || '';
    const revealed = st.phase === 'reveal' || st.phase === 'matchOver';
    const medal = i => ['🥇', '🥈', '🥉'][i] || `${i + 1}.`;
    $('arenaBanner').textContent = st.phase === 'matchOver'
      ? (st.matchWinnerId ? `👑 ${nameOf(st.matchWinnerId)} كسب الكل ضد الكل!` : '🤝 تعادل على القمة')
      : `⚔️ الكل ضد الكل — سؤال ${st.round} من ${st.totalRounds} · ${st.categoryLabel}`;
    $('arenaBanner').className = 'big-banner' + (st.phase === 'matchOver' ? ' win-town' : ' day');
    clearInterval(this.arenaTimerInt);
    const tEl = $('arenaTimerHost');
    if (st.timerEndsAt && st.phase === 'answer') {
      const offset = (st.serverNow || Date.now()) - Date.now();
      const tick = () => {
        const left = Math.max(0, st.timerEndsAt - (Date.now() + offset));
        const sec = Math.ceil(left / 1000);
        tEl.textContent = `⏰ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
        if (left <= 0) clearInterval(this.arenaTimerInt);
      };
      tick(); this.arenaTimerInt = setInterval(tick, 200);
    } else if (st.timerPausedMs != null) {
      const sec = Math.ceil(st.timerPausedMs / 1000);
      tEl.textContent = `⏸️ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    } else tEl.textContent = '';
    $('arenaBoardHost').innerHTML = '<div style="display:flex;gap:14px;flex-wrap:wrap;justify-content:center">' +
      st.players.map((p, i) => `<div style="flex:1 1 18%;text-align:center;background:rgba(255,255,255,.06);border:3px solid ${i === 0 && p.score > 0 ? '#ffd54f' : 'rgba(255,255,255,.14)'};border-radius:18px;padding:14px">
        <div style="font-size:26px;font-weight:900">${medal(i)} ${esc(p.name)}${st.phase === 'answer' && st.answeredIds.includes(p.id) ? ' ✅' : ''}</div>
        <div style="font-size:56px;font-weight:900;line-height:1.1">${p.score}</div>
        <div style="font-size:16px;opacity:.85">✅ صح ×${p.correct} · ⚡ أسرع ×${p.fastest}</div></div>`).join('') + '</div>';
    let status = `❓ «${st.question}»`;
    if (st.phase === 'answer') status += ` — ⚔️ جاوبوا من تلفوناتكم! (${st.answeredIds.length}/${st.players.length})`;
    else if (revealed && st.answer) {
      const first = st.lastResult && st.lastResult.rows.find(r => r.rank === 1);
      status = `✅ الإجابة: «${st.answer}»` + (first ? ` — ⚡ الأسرع: ${first.name} (+1000)` : ' — محدش جاوبها صح 🤷');
    }
    $('arenaStatusHost').textContent = status;
    let lines = [];
    if (revealed && st.lastResult) lines = st.lastResult.rows.map(r =>
      `<li>${r.correct ? (r.rank === 1 ? '⚡' : '✅') : r.text ? '❌' : '🤐'} <b>${esc(r.name)}</b>: «${esc(r.text || '—')}»` +
      (r.correct ? ` — مركز ${r.rank} · <b>+${r.points}</b>` : '') +
      (r.elapsedMs != null ? ` · ⏱️ ${(r.elapsedMs / 1000).toFixed(1)}ث` : '') + '</li>');
    const hist = (st.history || []).slice().reverse().map(h =>
      `<li>سؤال ${h.round} (${esc(h.categoryLabel)}) · «${esc(h.question)}»<br>✅ «${esc(h.answer)}»` +
      (h.firstName ? ` · ⚡ الأسرع: <b>${esc(h.firstName)}</b>` : '') + ` · صح: ${h.correctCount}</li>`);
    $('arenaReportHost').innerHTML = [...lines, ...hist].join('');
    $('arenaLogHost').innerHTML = (st.log || []).slice().reverse().map(l => `<li>${esc(l)}</li>`).join('');
  },
  // ---------- «ممنوع تجاوب متلي»: challenge + forbidden + ranking ----------
  forbiddenTimerInt: null,
  renderForbidden(st) {
    this.show('hostForbidden');
    const nameOf = id => (st.players.find(p => p.id === id) || {}).name || '';
    const revealed = st.phase === 'reveal' || st.phase === 'matchOver';
    const medal = i => ['🥇', '🥈', '🥉'][i] || `${i + 1}.`;
    $('forbiddenBanner').textContent = st.phase === 'matchOver'
      ? (st.matchWinnerId ? `👑 ${nameOf(st.matchWinnerId)} كسب ممنوع تجاوب متلي!` : '🤝 تعادل على القمة')
      : `🚫 ممنوع تجاوب متلي — تحدي ${st.round} من ${st.totalRounds}`;
    $('forbiddenBanner').className = 'big-banner' + (st.phase === 'matchOver' ? ' win-town' : ' day');
    clearInterval(this.forbiddenTimerInt);
    const tEl = $('forbiddenTimerHost');
    if (st.timerEndsAt && st.phase === 'answer') {
      const offset = (st.serverNow || Date.now()) - Date.now();
      const tick = () => {
        const left = Math.max(0, st.timerEndsAt - (Date.now() + offset));
        const sec = Math.ceil(left / 1000);
        tEl.textContent = `⏰ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
        if (left <= 0) clearInterval(this.forbiddenTimerInt);
      };
      tick(); this.forbiddenTimerInt = setInterval(tick, 200);
    } else if (st.timerPausedMs != null) {
      const sec = Math.ceil(st.timerPausedMs / 1000);
      tEl.textContent = `⏸️ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    } else tEl.textContent = '';
    $('forbiddenBoardHost').innerHTML = '<div style="display:flex;gap:14px;flex-wrap:wrap;justify-content:center">' +
      st.players.map((p, i) => `<div style="flex:1 1 18%;text-align:center;background:rgba(255,255,255,.06);border:3px solid ${i === 0 && p.score > 0 ? '#ffd54f' : 'rgba(255,255,255,.14)'};border-radius:18px;padding:14px">
        <div style="font-size:26px;font-weight:900">${medal(i)} ${esc(p.name)}${st.phase === 'answer' && st.answeredIds.includes(p.id) ? ' ✅' : ''}</div>
        <div style="font-size:56px;font-weight:900;line-height:1.1">${p.score}</div>
        <div style="font-size:16px;opacity:.85">🌟 فريدة ×${p.unique} · 👥 مكررة ×${p.duplicates} · 🚫 ممنوعة ×${p.forbiddenHits}</div></div>`).join('') + '</div>';
    let status = `🎯 «${st.prompt}» — 🚫 ممنوع: «${st.forbidden}»`;
    if (st.phase === 'answer') status += ` — جاوبوا من تلفوناتكم! (${st.answeredIds.length}/${st.players.length})`;
    else if (revealed && st.lastResult) {
      const fastest = st.lastResult.rows.find(r => r.fastestUnique);
      const fell = st.lastResult.rows.filter(r => r.status === 'forbidden');
      status += fastest ? ` — ⚡ أسرع فريدة: ${fastest.name} (+${fastest.points})` : ' — مفيش إجابة فريدة 🤷';
      if (fell.length) status += ` · 🚫 وقعوا في الممنوعة: ${fell.map(r => r.name).join('، ')}`;
    }
    $('forbiddenStatusHost').textContent = status;
    let lines = [];
    if (revealed && st.lastResult) lines = st.lastResult.rows.map(r => {
      const verdict = r.unique ? (r.fastestUnique ? '⚡ فريدة وأسرع' : '🌟 فريدة')
        : r.status === 'correct' ? `👥 مكررة مع ${r.duplicateWith.map(esc).join('، ')}`
        : r.status === 'forbidden' ? '🚫 الممنوعة!'
        : r.text ? '❌ غلط' : '🤐 مجاوبش';
      const icon = r.unique ? (r.fastestUnique ? '⚡' : '🌟')
        : r.status === 'correct' ? '👥' : r.status === 'forbidden' ? '🚫' : r.text ? '❌' : '🤐';
      return `<li>${icon} <b>${esc(r.name)}</b>: «${esc(r.text || '—')}» — ${verdict}` +
        (r.points ? ` · <b>+${r.points}</b>` : ' · 0') +
        (r.elapsedMs != null ? ` · ⏱️ ${(r.elapsedMs / 1000).toFixed(1)}ث` : '') + '</li>';
    });
    const hist = (st.history || []).slice().reverse().map(h =>
      `<li>تحدي ${h.round} · «${esc(h.prompt)}» (ممنوع: «${esc(h.forbidden)}») · 🌟 ${h.uniqueCount} · 👥 ${h.duplicateCount} · 🚫 ${h.forbiddenCount}` +
      (h.fastestName ? ` · ⚡ <b>${esc(h.fastestName)}</b>` : '') + '</li>');
    $('forbiddenReportHost').innerHTML = [...lines, ...hist].join('');
    $('forbiddenLogHost').innerHTML = (st.log || []).slice().reverse().map(l => `<li>${esc(l)}</li>`).join('');
  },
  // ---------- «عامل حالك»: giant synced countdown + tally, actor/mission secret ----------
  pretendTimerInt: null,
  renderPretend(st) {
    this.show('hostPretend');
    const nameOf = id => (st.players.find(p => p.id === id) || {}).name || '';
    const revealed = st.phase === 'reveal' || st.phase === 'matchOver';
    $('pretendBanner').textContent = st.phase === 'matchOver'
      ? (st.matchWinnerId ? `👑 ${nameOf(st.matchWinnerId)} كسب عامل حالك!` : '🤝 تعادل على القمة')
      : `🎭 عامل حالك — جولة ${st.round} من ${st.totalRounds} · مهمة ${st.missionNumber} من ${st.maxMissions}`;
    $('pretendBanner').className = 'big-banner' + (st.phase === 'matchOver' ? ' win-town' : ' day');
    clearInterval(this.pretendTimerInt);
    const tEl = $('pretendTimerHost');
    const timed = ['countdown', 'perform', 'discuss', 'vote'].includes(st.phase);
    if (st.timerEndsAt && timed) {
      const offset = (st.serverNow || Date.now()) - Date.now();
      const big = st.phase === 'countdown' || st.phase === 'perform';
      tEl.style.fontSize = big ? '220px' : '64px';
      tEl.style.lineHeight = big ? '1.05' : '';
      const tick = () => {
        const left = Math.max(0, st.timerEndsAt - (Date.now() + offset));
        const sec = Math.ceil(left / 1000);
        tEl.textContent = st.phase === 'countdown' ? String(sec)
          : st.phase === 'perform' ? '🎬'
          : `⏰ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
        if (left <= 0) clearInterval(this.pretendTimerInt);
      };
      tick(); this.pretendTimerInt = setInterval(tick, 100);
    } else if (st.timerPausedMs != null) {
      const sec = Math.ceil(st.timerPausedMs / 1000);
      tEl.style.fontSize = '64px';
      tEl.textContent = `⏸️ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    } else tEl.textContent = '';
    $('pretendBoardHost').innerHTML = '<div style="display:flex;gap:14px;flex-wrap:wrap;justify-content:center">' +
      st.players.map(p => `<div style="flex:1 1 18%;text-align:center;background:rgba(255,255,255,.06);border:3px solid ${revealed && p.id === st.actorId ? '#ff5252' : 'rgba(255,255,255,.14)'};border-radius:18px;padding:14px">
        <div style="font-size:26px;font-weight:900">${revealed && p.id === st.actorId ? '🎭' : '🧍'} ${esc(p.name)}${st.phase === 'card' && st.readyIds.includes(p.id) ? ' ✅' : ''}${st.phase === 'vote' && st.votedIds.includes(p.id) ? ' 🗳️' : ''}</div>
        <div style="font-size:56px;font-weight:900;line-height:1.1">${p.score}</div>
        <div style="font-size:16px;opacity:.85">انكشف ×${p.caught} · نجا ×${p.survived} · صوّت صح ×${p.correctVotes}</div></div>`).join('') + '</div>';
    let status = '';
    if (st.phase === 'card') status = `🃏 كل واحد يبص على بطاقته السرية ويدوس جاهز (${st.readyIds.length}/${st.players.length}) — واحد فيهم ممثل ميعرفش المهمة!`;
    else if (st.phase === 'countdown') status = '⏳ استعدوا… نفّذوا كلهم في نفس اللحظة عند الصفر!';
    else if (st.phase === 'perform') status = '🎬 نفّذوا دلوقتي! اثبتوا وبصوا على بعض 👀 — مين بيقلد؟';
    else if (st.phase === 'discuss') status = `👀 المهمة كانت: «${st.mission}» — ناقشوا: مين الممثل؟`;
    else if (st.phase === 'vote') status = `🗳️ صوّتوا على الممثل من تلفوناتكم (${st.votedIds.length}/${st.players.length})`;
    else if (st.phase === 'missed' && st.lastVote) status = st.lastVote.accusedId
      ? `❌ غلط! ${nameOf(st.lastVote.accusedId)} مش الممثل — مهمة جديدة بنفس الممثل`
      : '🤝 تعادل في التصويت — مهمة جديدة بنفس الممثل';
    else if (revealed && st.lastResult) status = st.lastResult.caught
      ? `🚨 ${nameOf(st.actorId)} انكشف! كان الممثل واتكشف في المهمة ${st.lastResult.missionsPlayed}`
      : `🎭 ${nameOf(st.actorId)} كان الممثل ونجا من الـ4 مهمات (+200)`;
    $('pretendStatusHost').textContent = status;
    let lines = [];
    if (st.lastVote && !revealed) {
      lines = st.players.map(p =>
        `<li>${p.id === st.lastVote.accusedId ? '❌' : '🧍'} <b>${esc(p.name)}</b> — ${st.lastVote.counts[p.id] || 0} صوت في المهمة ${st.lastVote.missionNumber}</li>`);
    } else if (revealed && st.lastResult) {
      lines = st.players.map(p =>
        `<li>${p.id === st.actorId ? '🎭' : '🧍'} <b>${esc(p.name)}</b>${st.lastResult.correctVoters.includes(p.id) ? ' · صوّت صح +50 ✅' : ''}</li>`);
    } else {
      lines = st.players.map(p =>
        `<li>${st.phase === 'card' ? (st.readyIds.includes(p.id) ? '✅ جاهز' : '⏳ لسه') : st.phase === 'vote' ? (st.votedIds.includes(p.id) ? '🗳️ صوّت' : '⏳ لسه') : '🧍'} ${esc(p.name)}</li>`);
    }
    const hist = (st.history || []).slice().reverse().map(h =>
      `<li>جولة ${h.round} · ${h.caught ? '🚨 انكشف' : '🎭 نجا'} <b>${esc(h.actorName)}</b> (${h.missionsPlayed} مهمات)<br>🃏 ${h.missions.map(m => `«${esc(m)}»`).join(' · ')}</li>`);
    $('pretendReportHost').innerHTML = [...lines, ...hist].join('');
    $('pretendLogHost').innerHTML = (st.log || []).slice().reverse().map(l => `<li>${esc(l)}</li>`).join('');
  },
  // ---------- «أتوبيس كومبليت»: letter + fields + table ----------
  busTimerInt: null,
  renderBus(st) {
    this.show('hostBus');
    const nameOf = id => (st.players.find(p => p.id === id) || {}).name || '';
    $('busBanner').textContent = st.phase === 'matchOver'
      ? (st.matchWinnerId ? `👑 ${nameOf(st.matchWinnerId)} كسب أتوبيس كومبليت!` : '🤝 تعادل على القمة')
      : `🚌 أتوبيس كومبليت — جولة ${st.round} من ${st.totalRounds} · الحرف «${st.letter}»`;
    $('busBanner').className = 'big-banner' + (st.phase === 'matchOver' ? ' win-town' : ' day');
    clearInterval(this.busTimerInt);
    const tEl = $('busTimerHost');
    if (st.timerEndsAt && st.phase === 'writing') {
      const offset = (st.serverNow || Date.now()) - Date.now();
      const tick = () => {
        const left = Math.max(0, st.timerEndsAt - (Date.now() + offset));
        const sec = Math.ceil(left / 1000);
        tEl.textContent = `⏰ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
        if (left <= 0) clearInterval(this.busTimerInt);
      };
      tick(); this.busTimerInt = setInterval(tick, 200);
    } else if (st.timerPausedMs != null) {
      const sec = Math.ceil(st.timerPausedMs / 1000);
      tEl.textContent = `⏸️ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    } else tEl.textContent = '';
    $('busBoardHost').innerHTML = '<div style="display:flex;gap:14px;flex-wrap:wrap;justify-content:center">' +
      st.players.map(p => `<div style="flex:1 1 22%;text-align:center;background:rgba(255,255,255,.06);border:3px solid ${p.id === st.stopperId && st.phase !== 'writing' ? '#ffb300' : 'rgba(255,255,255,.14)'};border-radius:18px;padding:14px">
        <div style="font-size:26px;font-weight:900">🧍 ${esc(p.name)}${st.phase === 'writing' && st.submittedIds.includes(p.id) ? ' ✍️' : ''}${p.id === st.stopperId && st.phase !== 'writing' ? ' 🚌' : ''}</div>
        <div style="font-size:56px;font-weight:900;line-height:1.1">${p.score}</div>
        <div style="font-size:16px;opacity:.85">🏆 جولات ×${p.roundWins} · 🚌 وقّف ×${p.stops}</div></div>`).join('') + '</div>';
    let status = '';
    if (st.phase === 'writing') status = `✍️ الحرف «${st.letter}» — ${st.fields.map(f => f.label).join(' · ')}`;
    else if (st.phase === 'review') status = '👀 مراجعة واعتراضات — أغلبية الاعتراضات ترفض الإجابة';
    else if (st.phase === 'reveal') status = '🏁 النقط اتحسبت — فريدة 10، مكررة 5، غلط 0';
    $('busStatusHost').textContent = status;
    let lines = [];
    if (['review', 'reveal', 'matchOver'].includes(st.phase) && Object.keys(st.answers).length) {
      lines = ['<li style="list-style:none;overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:19px;text-align:center"><tr><th style="border:1px solid rgba(255,255,255,.25);padding:8px">اللاعب</th>' +
        st.fields.map(f => `<th style="border:1px solid rgba(255,255,255,.25);padding:8px">${esc(f.label)}</th>`).join('') +
        (st.breakdown ? '<th style="border:1px solid rgba(255,255,255,.25);padding:8px">الجولة</th>' : '') + '</tr>' +
        st.players.map(p => '<tr><td style="border:1px solid rgba(255,255,255,.25);padding:8px"><b>' + esc(p.name) + '</b>' + (p.id === st.stopperId ? ' 🚌' : '') + '</td>' +
          st.fields.map(f => {
            const text = (st.answers[p.id] || {})[f.id] || '';
            const valid = st.validity[p.id] && st.validity[p.id][f.id];
            const pts = st.breakdown && st.breakdown[p.id] ? st.breakdown[p.id][f.id] : null;
            return `<td style="border:1px solid rgba(255,255,255,.25);padding:8px">${valid ? '✅' : '❌'} ${esc(text || '—')}${pts != null ? ` <b>(${pts})</b>` : ''}</td>`;
          }).join('') +
          (st.breakdown && st.breakdown[p.id] ? `<td style="border:1px solid rgba(255,255,255,.25);padding:8px"><b>${st.breakdown[p.id].total}</b></td>` : '') +
          '</tr>').join('') + '</table></li>'];
    }
    const hist = (st.history || []).slice().reverse().map(h =>
      `<li>جولة ${h.round} · حرف «${esc(h.letter)}»${h.stopperName ? ` · وقّفها ${esc(h.stopperName)} 🚌` : ''}<br>${h.totals.map(t => `${esc(t.name)}: ${t.total}`).join(' · ')}</li>`);
    $('busReportHost').innerHTML = [...lines, ...hist].join('');
    $('busLogHost').innerHTML = (st.log || []).slice().reverse().map(l => `<li>${esc(l)}</li>`).join('');
  },
  // ---------- Egyptian card games (public state only) ----------
  egCard(c) {
    const SUITS = { hearts: ['♥', 1], diamonds: ['♦', 1], clubs: ['♣', 0], spades: ['♠', 0] };
    const [sym, red] = SUITS[c.suit];
    const r = c.rank === 1 ? 'A' : c.rank === 11 ? 'J' : c.rank === 12 ? 'Q' : c.rank === 13 ? 'K' : c.rank;
    const name = c.rank === 11 ? 'ولد' : c.rank === 12 ? 'بنت' : c.rank === 13 ? 'شايب' : sym;
    return `<span class="eg-card${red ? ' red' : ''}"><span class="eg-corner">${r}<br>${sym}</span><span class="eg-center">${name}</span><span class="eg-corner flip">${r}<br>${sym}</span></span>`;
  },
  egPlayers(st, metaFn) {
    return `<div class="eg-players">${st.players.filter(p => p.role === 'player').map(p =>
      `<div class="eg-player ${st.turnId === p.id ? 'turn' : ''}">${st.turnId === p.id ? '🎯 ' : ''}${esc(p.name)}${p.isBot ? ' 🤖' : ''}<small>${metaFn(p)}</small></div>`).join('')}</div>`;
  },
  renderBasra(st) {
    this.show('hostBasra');
    $('basraBanner').textContent = `🃏 بصرة (كوتشينة) · ${st.mode === 'ffa' ? '⚔️ كل واحد ضد الكل' : '👥 فرق'} · راوند ${st.round} · الهدف ${st.targetPoints}`;
    $('basraBoardHost').innerHTML = this.egPlayers(st, p =>
      `${st.mode === 'ffa' ? '⚔️ فردي · ' : (p.team === 0 || p.team === 'A' ? '🅰️ فريق أ · ' : '🅱️ فريق ب · ')}🂠 ${p.count} · خد ${p.captured} · 🔥×${p.basras} · ${p.totalScore} نقطة`);
    $('basraTableHost').innerHTML = `<div class="eg-table"><div class="eg-table-head">الأرض · باقي في الكومة ${st.deckCount} من ${st.totalCards || ((st.deckCopies || 1) * 52)} (${st.deckCopies || 1} كومة)</div>
      <div class="eg-row">${st.table.length ? st.table.map(c => this.egCard(c)).join('') : 'الأرض فاضية — بصرة جاية؟ 🔥'}</div></div>`;
    $('basraStatusHost').textContent = st.phase === 'playing'
      ? `🎯 دور ${this.nameOf(st.turnId)}`
      : st.phase === 'roundOver' ? '🏁 خلص الراوند — النقط على الموبايلات'
      : st.matchWinnerTeam == null && !st.matchWinnerId ? '🤝 تعادل — محدش كسب الجيم!'
      : st.mode === 'ffa' ? `👑 ${this.nameOf(st.matchWinnerId || st.matchWinnerTeam)} كسب الجيم!`
      : `👑 فريق ${String(st.matchWinnerTeam) === '0' || st.matchWinnerTeam === 'A' ? '🅰️ أ' : '🅱️ ب'} كسب الجيم!`;
    $('basraLogHost').innerHTML = (st.log || []).map(l => `<li>${esc(l)}</li>`).join('');
  },
  renderShayeb(st) {
    this.show('hostShayeb');
    $('shayebBanner').textContent = `👴 الشايب · راوند ${st.round}/${st.totalRounds}`;
    $('shayebBoardHost').innerHTML = this.egPlayers(st, p =>
      p.finishedPlace ? `✅ مركز ${p.finishedPlace} · ${p.totalScore} نقطة` : `🂠 ${p.count} كارت · أزواج ${p.pairs} · ${p.totalScore} نقطة`);
    $('shayebStatusHost').textContent = st.phase === 'playing'
      ? `🎯 ${this.nameOf(st.turnId)} بيسحب من ${this.nameOf(st.drawFromId)}…`
      : st.phase === 'roundOver' ? `👴 ${this.nameOf(st.loserId)} فضل معاه الشايب!`
      : `👑 ${this.nameOf(st.matchWinnerId)} كسب الجيم!`;
    $('shayebLogHost').innerHTML = (st.log || []).map(l => `<li>${esc(l)}</li>`).join('');
  },
  renderAshak(st) {
    this.show('hostAshak');
    $('ashakBanner').textContent = `${st.mode === 'domino' ? '🁢 أشك دومينو' : '🃏 أشك كروت'} · راوند ${st.round}/${st.totalRounds}`;
    $('ashakBoardHost').innerHTML = this.egPlayers(st, p =>
      `${st.mode === 'domino' ? '🁢' : '🂠'} ${p.count} · 🏆×${p.roundsWon} · ${p.totalScore} نقطة`);
    $('ashakPileHost').innerHTML = `<div class="eg-table"><div class="eg-table-head">
      ${st.claim != null ? `الإعلان: ${esc(st.claimLabel)} · الكومة فيها ${st.pileCount}` : 'كومة جديدة'}</div>
      <div class="eg-row">${Array.from({ length: Math.min(st.pileCount, 12) }, () =>
        '<span class="eg-card eg-back"><span class="eg-center">🂠</span></span>').join('') || 'لسه مفيش رميات'}</div></div>`;
    $('ashakStatusHost').textContent = st.vote
      ? `🗳️ الكل عدّى — تصويت على موت الكومة: ${st.vote.yesCount} موافق من ${st.vote.votedCount} صوّتوا (لازم الكل يوافق من ${st.vote.total})`
      : st.phase === 'playing'
      ? (st.pendingWinId ? `⚠️ ${this.nameOf(st.pendingWinId)} خلّص ورقه — أشك ولا تصديق؟` : `🎯 دور ${this.nameOf(st.turnId)}… صادق ولا كداب؟ 🤥`)
      : st.phase === 'roundOver' ? `🏆 ${this.nameOf(st.winnerId)} كسب الراوند +100`
      : `👑 ${this.nameOf(st.matchWinnerId)} كسب الجيم!`;
    $('ashakLogHost').innerHTML = (st.log || []).map(l => `<li>${esc(l)}</li>`).join('');
  },

};

window.addEventListener('DOMContentLoaded', () => Host.init());
