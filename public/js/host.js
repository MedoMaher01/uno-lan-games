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
  ws: null, code: null, game: null, names: {}, state: null, feed: [],

  init() {
    const fromUrl = new URLSearchParams(location.search).get('room');
    const saved = sessionStorage.getItem('hostRoomCode');
    if (fromUrl) $('codeInput').value = fromUrl.toUpperCase();
    else if (saved) $('codeInput').value = saved;
    $('connectBtn').onclick = () => this.watch();
    $('codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') this.watch(); });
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
  watch() {
    const code = $('codeInput').value.trim().toUpperCase();
    if (code.length !== 4) { $('connStatus').textContent = 'اكتب كود الغرفة (٤ حروف)'; return; }
    this.code = code;
    sessionStorage.setItem('hostRoomCode', code);
    this.feed = [];
    this.sendWatch();
  },

  onMessage(msg) {
    if (msg.type === 'watching') {
      this.game = msg.game;
      $('connStatus').textContent = `👀 بتعرض غرفة ${msg.code} — ${msg.game === 'uno' ? 'UNO' : msg.game === 'screw' ? 'سكرو' : 'المافيا'}`;
    } else if (msg.type === 'lobby') {
      for (const p of msg.players) this.names[p.id] = p.name;
      if (!msg.inGame) this.renderLobby(msg);
    } else if (msg.type === 'events') {
      this.onEvents(msg.events);
    } else if (msg.type === 'state') {
      this.state = msg.state;
      for (const p of msg.state.players || []) this.names[p.id] = p.name;
      if (msg.state.game === 'uno') this.renderUno(msg.state);
      else if (msg.state.game === 'screw') this.renderScrew(msg.state);
      else this.renderMafia(msg.state);
    } else if (msg.type === 'error') {
      $('connStatus').textContent = '⚠️ ' + msg.message;
    }
  },
  nameOf(id) { return this.names[id] || 'لاعب'; },

  show(view) {
    for (const v of ['waitingView', 'hostLobby', 'hostUno', 'hostMafia', 'hostScrew'])
      $(v).classList.toggle('hidden', v !== view);
  },

  renderLobby(L) {
    this.show('hostLobby');
    $('lobbyCode').textContent = L.code;
    $('lobbyGameName').textContent = L.game === 'uno' ? "🃏 UNO — Show 'Em No Mercy" : L.game === 'screw' ? '🎴 لعبة سكرو' : '🌙 لعبة المافيا';
    $('lobbyPlayers').innerHTML = L.players.map(p => esc(p.name)).join(' • ') || 'لا يوجد لاعبون بعد';
  },

  // ---------- events: feed (UNO) + narration (Mafia) ----------
  onEvents(events) {
    for (const e of events || []) {
      if (this.game === 'mafia' || (this.state && this.state.game === 'mafia')) this.narrate(e);
      switch (e.type) {
        case 'knockout': this.pushFeed(`💀 ${this.nameOf(e.playerId)} خرج بقاعدة الرحمة (25 كارت)!`); break;
        case 'roulette': this.pushFeed(`🎯 روليت الألوان على ${this.nameOf(e.targetId)} — سحب ${e.revealed ? e.revealed.length : 0} كارت`); break;
        case 'swap7': this.pushFeed(`7️⃣ ${this.nameOf(e.playerId)} بدّل إيده مع ${this.nameOf(e.targetId)}!`); break;
        case 'rotate0': this.pushFeed('0️⃣ كل الأيادي اتبدلت مع الدوران!'); break;
        case 'discardAll': this.pushFeed(`🗑 ${this.nameOf(e.playerId)} رمى كل كروت نفس اللون (${e.count})`); break;
        case 'unoCatch': this.pushFeed(`🎣 ${this.nameOf(e.catcherId)} مسك ${this.nameOf(e.targetId)} ناسي UNO! +2`); break;
        case 'unoVulnerable': this.pushFeed(`😱 ${this.nameOf(e.playerId)} عنده كارت واحد ونسي يقول UNO!`); break;
        case 'rebound': this.pushFeed('🪃 الـ+4 رجعت على اللي لعبها!'); break;
        case 'reshuffle': this.pushFeed('🔀 كومة السحب اتخلطت من جديد'); break;
        case 'roundEnd':
          if (this.game === 'screw' || (this.state && this.state.game === 'screw')) {
            const names = (e.winners || []).map(id => this.nameOf(id)).join(' و');
            this.pushScrewFeed(`🏆 كسب الجولة: ${names}${e.doubled ? ' — وسكور السكرو اتدبل!' : ''}${e.thief && e.thief.stolen ? ' — والحرامي سرق السكور! 🥷' : ''}`);
          } else this.pushFeed(`🏆 ${this.nameOf(e.winnerId)} كسب الجولة (+${e.gained} نقطة)`);
          break;
        case 'matchEnd':
          if (this.game === 'screw' || (this.state && this.state.game === 'screw')) {
            this.pushScrewFeed(`💀 خلص الماتش! المسكرود: ${(e.loserIds || []).map(id => this.nameOf(id)).join(' و')}`);
          } else this.pushFeed(`👑 ${this.nameOf(e.winnerId)} كسب الماتش كله!`);
          break;
        // --- Screw feed ---
        case 'screwCall': this.pushScrewFeed(`📢 ${this.nameOf(e.playerId)} قال سكرووو!${e.forced ? ' (إجباري)' : ''}`); break;
        case 'madfaa': this.pushScrewFeed(`💥 ${this.nameOf(e.playerId)} ضرب المدفع على ${this.nameOf(e.targetId)} — ورقه بقى مكشوف!`); break;
        case 'basra': this.pushScrewFeed(`✨ ${this.nameOf(e.playerId)} بصّر!`); break;
        case 'boom': this.pushScrewFeed('💣 البوم فرقعت — الكل بيبصّر كارت!'); break;
        case 'oscarScream': this.pushScrewFeed(`🦣 ${this.nameOf(e.playerId)} صرخ صرخة أوسكار — الجولة اتعادت!`); break;
        case 'blindSwap': this.pushScrewFeed(`🔀 ${this.nameOf(e.playerId)} بدّل عمياني مع ${this.nameOf(e.targetId)}`); break;
        case 'give': this.pushScrewFeed(`🎁 ${this.nameOf(e.playerId)} ادّى كارت لـ${this.nameOf(e.targetId)}`); break;
        case 'skip': this.pushScrewFeed(`🏓 ${this.nameOf(e.playerId)} اتفوّت دوره!`); break;
      }
    }
  },
  pushFeed(text) {
    this.feed.unshift(text);
    this.feed = this.feed.slice(0, 5);
    $('unoFeed').innerHTML = this.feed.map(f => `<li>${esc(f)}</li>`).join('');
  },
  pushScrewFeed(text) {
    this.feed.unshift(text);
    this.feed = this.feed.slice(0, 5);
    const el = $('screwFeed');
    if (el) el.innerHTML = this.feed.map(f => `<li>${esc(f)}</li>`).join('');
  },

  // ---------- Screw rendering (public info only) ----------
  renderScrew(st) {
    this.show('hostScrew');
    const VN = { classic: '🃏 سكرو كلاسيك', harami: '🥷 سكرو الحرامي', saheb: '🤝 صاحب صاحبه', oscar: '🦣 سكرو أوسكار', mesaharaty: '🌙 سكرو المسحراتي' };
    const TL = { num1: '١', num2: '٢', num3: '٣', num4: '٤', num5: '٥', num6: '٦', cmd7: '٧ 👁️', cmd8: '٨ 👁️', cmd9: '٩ 👀', cmd10: '١٠ 👀', cmdSwap: 'خد وهات 🔀', cmdGive: 'خد بس 🎁', cmdPeekAll: 'كعب داير 🔄', cmdBasra: 'بصرة ✨', cmdKingSwap: 'كين سواب 👑', cmdWild: 'على كيفك 🎲', plus20: '+٢٠ 🔥', minus1: '−١ 💚', screwRed: 'سكرو 🔴', screwGreen: 'سكرو 🟢', thief: 'الحرامي 🥷', ping: 'بينج 🏓', pong: 'بونج 🏓', boom: 'البوم 💣', lifeJacket: 'لايف جاكت 🛟', oscarScream: 'صرخة أوسكار 🦣', mesaharaty: 'المسحراتي 📣', khashaf: 'الخشاف 🥤', madfaa: 'المدفع 💥' };
    let banner;
    if (st.matchOver) banner = `💀 خلص الماتش! المسكرود: ${(st.matchOver.loserIds || []).map(id => esc(this.nameOf(id))).join(' و')} — وكسبان الماتش: ${(st.matchOver.winnerIds || []).map(id => esc(this.nameOf(id))).join(' و')} 🏆`;
    else if (st.phase === 'roundOver' && st.lastRound) banner = `🏆 كسب الجولة ${st.lastRound.round}: ${(st.lastRound.winners || []).map(id => esc(this.nameOf(id))).join(' و')}`;
    else if (st.phase === 'peek') banner = `${VN[st.version] || 'سكرو'} — 👀 الكل بيبص في كارتين`;
    else banner = `${VN[st.version] || 'سكرو'} — 🎯 دور: ${st.turnId ? esc(this.nameOf(st.turnId)) : '—'}${st.screwCallerId ? ` · 📢 ${esc(this.nameOf(st.screwCallerId))} قال سكرو!` : ''}`;
    $('screwBanner').textContent = banner;
    $('screwDrawCount').textContent = st.drawPileCount;
    $('screwRound').textContent = st.round;
    $('screwTopHost').innerHTML = st.topDiscard
      ? `<div style="display:inline-block;background:#37474f;border:2.5px solid #fff;border-radius:12px;padding:16px 20px;font-size:24px;font-weight:900;color:#fff">${TL[st.topDiscard.type] || st.topDiscard.type}</div>`
      : '<div style="color:#90a4ae;font-weight:800">فاضي</div>';
    $('screwPlayers').innerHTML = st.players.map(p => `
      <div class="p-chip ${st.turnId === p.id && st.phase === 'playing' ? 'turn' : ''}">
        <div class="pname">${esc(p.name)}${p.team !== null && p.team !== undefined ? ` · فريق ${p.team + 1}` : ''}</div>
        <div class="pcount">🂠 ${p.count}</div>
        ${st.phase === 'roundOver' && p.roundTotal !== undefined ? `<div style="font-weight:800">مجموعه: ${p.roundTotal}</div>` : ''}
        <div class="pscore">${p.totalScore} نقطة كلية</div>
      </div>`).join('');
    const res = $('screwResult');
    if (st.phase === 'roundOver' && st.lastRound) {
      const lr = st.lastRound;
      const rows = st.players.map(p => `<tr><td>${esc(p.name)}</td><td>${(p.hand || []).map(c => TL[c.type] || c.type).join(' · ')}</td><td>${lr.roundScores[p.id] ?? 0} نقطة الجولة</td><td><b>${p.totalScore}</b> مجموع</td></tr>`).join('');
      res.innerHTML = `<table class="score-table">${rows}</table>${lr.doubled ? '<div class="announce">✖️ سكور اللي قال سكرو اتضرب في اتنين!</div>' : ''}${lr.thief && lr.thief.stolen ? '<div class="announce">🥷 الحرامي سرق سكور اللي قال سكرو!</div>' : ''}${st.matchOver ? '<div class="announce">💀 الماتش خلص — المسكرود هو صاحب أعلى مجموع!</div>' : ''}`;
    } else res.innerHTML = '';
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
    if (st.phase === 'matchOver') banner = `👑 ${this.nameOf(st.matchWinnerId)} كسب الماتش!`;
    else if (st.phase === 'roundOver') banner = `🏆 ${this.nameOf(st.winnerId)} كسب الجولة ${st.round}!`;
    else banner = `🎯 دور: ${turnName || '—'} &nbsp;·&nbsp; اللون: <span style="color:${COLOR_HEX[st.currentColor]}">● ${COLOR_NAME[st.currentColor]}</span> &nbsp;·&nbsp; جولة ${st.round}`;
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
    // players
    $('unoPlayers').innerHTML = st.players.map(p => {
      const danger = !p.eliminated && p.count >= 20 && p.count <= 24;
      return `<div class="p-chip ${st.turnId === p.id && st.phase === 'playing' ? 'turn' : ''} ${p.eliminated ? 'dead' : ''} ${danger ? 'danger' : ''}">
        <div class="pname">${esc(p.name)}${p.isBot ? ' 🤖' : ''}</div>
        <div class="pcount">${p.eliminated ? '💀' : '🂠 ' + p.count}</div>
        ${danger ? '<div style="color:#ff8a80;font-weight:900">⚠ خطر الرحمة!</div>' : ''}
        <div class="pscore">${p.totalScore} pts</div></div>`;
    }).join('');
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
};

window.addEventListener('DOMContentLoaded', () => Host.init());
