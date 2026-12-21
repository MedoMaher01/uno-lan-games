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
  ws: null, code: null, game: null, names: {}, state: null, feed: [], joinUrl: null, qrFor: null,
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
    this.feed = [];
    this.send({ type: 'displayCreate', game });
  },
  watch() {
    const code = $('codeInput').value.trim().toUpperCase();
    if (code.length !== 4) { $('connStatus').textContent = 'اكتب كود الغرفة (٤ حروف)'; return; }
    this.code = code;
    sessionStorage.setItem('hostRoomCode', code);
    this.feed = [];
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
      $('connStatus').textContent = `👀 بتعرض غرفة ${msg.code} — ${msg.game === 'uno' ? 'UNO' : msg.game === 'domino' ? 'الدومينو' : msg.game === 'guess' ? 'التخمين' : msg.game === 'hotseat' ? 'الكرسي السخن' : msg.game === 'dropcard' ? 'نزّل كارت لو عليك' : msg.game === 'hidden' ? 'لا تنكشف' : 'المافيا'}`;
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
        $('displayNextBtn').classList.toggle('hidden', !(msg.state.phase === 'roundOver' || ((msg.state.game === 'dropcard' || msg.state.game === 'hidden') && msg.state.phase !== 'matchOver' && msg.state.phase !== 'prompt')));
        $('displayNextBtn').textContent = msg.state.game === 'hidden' && msg.state.phase === 'reveal' ? '⏭️ الجولة اللي بعدها' : (msg.state.game === 'dropcard' || msg.state.game === 'hidden') ? '⏭️ كمّل المرحلة' : '⏭️ الراوند اللي بعده';
        $('displayLobbyBtn').classList.remove('hidden');
      }
      for (const p of msg.state.players || []) this.names[p.id] = p.name;
      if (msg.state.game === 'uno') this.renderUno(msg.state);
      else if (msg.state.game === 'domino') this.renderDomino(msg.state);
      else if (msg.state.game === 'guess') this.renderGuess(msg.state);
      else if (msg.state.game === 'hotseat') this.renderHotseat(msg.state);
      else if (msg.state.game === 'dropcard') this.renderDropcard(msg.state);
      else if (msg.state.game === 'hidden') this.renderHidden(msg.state);
      else this.renderMafia(msg.state);
    } else if (msg.type === 'error') {
      $('connStatus').textContent = '⚠️ ' + msg.message;
    }
  },
  nameOf(id) { return this.names[id] || 'لاعب'; },

  show(view) {
    for (const v of ['waitingView', 'hostLobby', 'hostUno', 'hostMafia', 'hostDomino', 'hostGuess', 'hostHotseat', 'hostDropcard', 'hostHidden'])
      $(v).classList.toggle('hidden', v !== view);
    // QR corner badge: visible while a game is on the shared screen
    // (the lobby already shows the big QR in the middle).
    $('qrCorner').classList.toggle('hidden', !(this.joinUrl && (view === 'hostUno' || view === 'hostMafia' || view === 'hostDomino' || view === 'hostGuess' || view === 'hostHotseat' || view === 'hostDropcard' || view === 'hostHidden')));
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
    $('displayStartBtn').textContent = '▶️ ابدأ اللعبة';
    if (!L.inGame) { $('displayNextBtn').classList.add('hidden'); $('displayLobbyBtn').classList.add('hidden'); }
    const box = $('displayOptions');
    if (L.inGame) { box.innerHTML = ''; return; }
    const sel = (id, opts, val) => `<select id="${id}" style="font-size:18px;font-weight:800;padding:9px;border-radius:10px">${opts.map(([v, t]) => `<option value="${v}"${String(v) === String(val) ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
    const num = (id, val, min, max) => `<input id="${id}" type="number" value="${val}" min="${min}" max="${max}" style="width:84px;font-size:18px;font-weight:800;padding:9px;border-radius:10px;text-align:center">`;
    const o = L.options || {};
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
    } else if (L.game === 'uno') {
      box.innerHTML = sel('dUnoMode', [['single', 'راوند واحد'], ['rounds', '🔁 راوندات'], ['match', '🏆 ماتش 1000']], o.mode)
        + `<label>راوندات ${num('dUnoRounds', o.totalRounds || 3, 1, 100)}</label>`
        + sel('dUnoDeck', [['single', '🃏 عادي 168/25'], ['double', '🃏🃏 ضعف الورق 336/35'], ['custom', '🎛️ مخصص']], o.deckMode);
      const sendOpts = () => this.send({ type: 'displaySetOptions', options: {
        mode: $('dUnoMode').value, totalRounds: +$('dUnoRounds').value || 3, deckMode: $('dUnoDeck').value,
        deckCopies: o.deckCopies || 3, mercyLimit: o.mercyLimit || 50 } });
      ['dUnoMode', 'dUnoRounds', 'dUnoDeck'].forEach(id => $(id).onchange = sendOpts);
    } else if (L.game === 'domino') {
      box.innerHTML = sel('dDomMode', [['rounds', '🔁 راوندات'], ['points', '🏆 نقط']], o.mode)
        + `<label>راوندات ${num('dDomRounds', o.totalRounds || 3, 1, 100)}</label>`
        + `<label>هدف النقط ${num('dDomPoints', o.targetPoints || 100, 10, 10000)}</label>`;
      const sendOpts = () => this.send({ type: 'displaySetOptions', options: {
        mode: $('dDomMode').value, totalRounds: +$('dDomRounds').value || 3, targetPoints: +$('dDomPoints').value || 100 } });
      ['dDomMode', 'dDomRounds', 'dDomPoints'].forEach(id => $(id).onchange = sendOpts);
    } else {
      box.innerHTML = `<label>وقت النقاش ${sel('dDiscuss', [[30, '30ث'], [60, '60ث'], [90, '90ث'], [120, '120ث']], o.discussionSeconds || 60)}</label>`;
      $('dDiscuss').onchange = e => this.send({ type: 'displaySetOptions', options: { discussionSeconds: +e.target.value } });
    }
  },

  renderLobby(L) {
    this.show('hostLobby');
    $('lobbyCode').textContent = L.code;
    $('lobbyGameName').textContent = L.game === 'uno' ? "🃏 UNO — Show 'Em No Mercy" : L.game === 'domino' ? '🁢 الدومينو المصري (2-4 لاعبين)' : L.game === 'guess' ? '🖼️ لعبة التخمين' : L.game === 'hotseat' ? '🔥 الكرسي السخن — Who Said It' : L.game === 'dropcard' ? '🃏 نزّل كارت لو عليك — دسوت جانج' : L.game === 'hidden' ? '🕵️ لا تنكشف (3-10 لاعبين)' : '🌙 لعبة المافيا';
    $('lobbyPlayers').innerHTML = L.players.map(p => {
      const tag = L.game === 'guess'
        ? (p.role === 'referee' ? ' ⚖️ حكم' : p.role === 'spectator' ? ' 👀 مشاهد' : ` 🎤 فريق ${p.team === 'B' ? '🅱️' : '🅰️'}`)
        : L.game === 'hotseat'
        ? (p.role === 'referee' ? ' ⚖️ حكم' : p.role === 'spectator' ? ' 👀 مشاهد' : ' 🎤 لاعب')
        : L.game === 'dropcard' || L.game === 'hidden'
        ? (p.role === 'spectator' ? ' 👀 مشاهد' : ' 🎤 لاعب')
        : '';
      const kick = this.displayOwner
        ? ` <button class="hbtn secondary" style="font-size:14px;padding:4px 12px" data-kick="${p.id}">✖ طرد</button>` : '';
      return `<span>${esc(p.name)}${tag}${kick}</span>`;
    }).join(' • ') || 'لا يوجد لاعبون بعد — اسكان الـ QR وادخل من موبايلك';
    $('lobbyPlayers').querySelectorAll('[data-kick]').forEach(b =>
      b.onclick = () => this.send({ type: 'displayKick', playerId: b.dataset.kick }));
  },

  // ---------- events: feed (UNO) + narration (Mafia) ----------
  onEvents(events) {
    for (const e of events || []) {
      if (this.game === 'mafia' || (this.state && this.state.game === 'mafia')) this.narrate(e);
      switch (e.type) {
        case 'knockout': this.pushFeed(`💀 ${this.nameOf(e.playerId)} خرج بقاعدة الرحمة!`); break;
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
      }
    }
  },
  pushFeed(text) {
    this.feed.unshift(text);
    this.feed = this.feed.slice(0, 5);
    $('unoFeed').innerHTML = this.feed.map(f => `<li>${esc(f)}</li>`).join('');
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
};

window.addEventListener('DOMContentLoaded', () => Host.init());
