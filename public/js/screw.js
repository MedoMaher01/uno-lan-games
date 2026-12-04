'use strict';
/* 🃏 سكرو — Screw (Yahya Azzam). Client UI + lobby (version picker & deck customiser).
 * Cards are local DOM/SVG-free divs; all sounds come from sound.js (Web Audio). */

// ---- card catalogue (mirror of engine/screw.js) ----
const SCREW_TYPES = {
  num1: { ar: '١', label: 'واحد', bg: 'linear-gradient(135deg,#2e7d32,#66bb6a)', val: 1 },
  num2: { ar: '٢', label: 'اتنين', bg: 'linear-gradient(135deg,#43a047,#81c784)', val: 2 },
  num3: { ar: '٣', label: 'تلاتة', bg: 'linear-gradient(135deg,#1565c0,#42a5f5)', val: 3 },
  num4: { ar: '٤', label: 'أربعة', bg: 'linear-gradient(135deg,#6a1b9a,#ab47bc)', val: 4 },
  num5: { ar: '٥', label: 'خمسة', bg: 'linear-gradient(135deg,#ef6c00,#ffa726)', val: 5 },
  num6: { ar: '٦', label: 'ستة', bg: 'linear-gradient(135deg,#c62828,#ef5350)', val: 6 },
  cmd7: { ar: '٧', label: 'شوف كارتك', icon: '👁️', bg: 'linear-gradient(135deg,#37474f,#607d8b)', val: 10 },
  cmd8: { ar: '٨', label: 'شوف كارتك', icon: '👁️', bg: 'linear-gradient(135deg,#37474f,#607d8b)', val: 10 },
  cmd9: { ar: '٩', label: 'شوف كارت غيرك', icon: '👀', bg: 'linear-gradient(135deg,#37474f,#78909c)', val: 10 },
  cmd10: { ar: '١٠', label: 'شوف كارت غيرك', icon: '👀', bg: 'linear-gradient(135deg,#37474f,#78909c)', val: 10 },
  cmdSwap: { ar: 'خد وهات', label: 'بدّل عمياني', icon: '🔀', bg: 'linear-gradient(135deg,#4e342e,#8d6e63)', val: 10 },
  cmdGive: { ar: 'خد بس', label: 'ادّي كارت لحد', icon: '🎁', bg: 'linear-gradient(135deg,#00695c,#26a69a)', val: 10 },
  cmdPeekAll: { ar: 'كعب داير', label: 'شوف عند الكل', icon: '🔄', bg: 'linear-gradient(135deg,#283593,#5c6bc0)', val: 10 },
  cmdBasra: { ar: 'بصرة', label: 'ارمي أي كارت', icon: '✨', bg: 'linear-gradient(135deg,#f9a825,#ffd54f)', val: 10 },
  cmdKingSwap: { ar: 'كين سواب', label: 'شوف وبدّل', icon: '👑', bg: 'linear-gradient(135deg,#6a1b9a,#8e24aa)', val: 10 },
  cmdWild: { ar: 'على كيفك', label: 'أي أمر يعجبك', icon: '🎲', bg: 'linear-gradient(135deg,#212121,#616161)', val: 10 },
  plus20: { ar: '+٢٠', label: 'زائد عشرين', icon: '🔥', bg: 'linear-gradient(135deg,#b71c1c,#e53935)', val: 20 },
  minus1: { ar: '−١', label: 'سالب واحد', icon: '💚', bg: 'linear-gradient(135deg,#00695c,#00acc1)', val: -1 },
  screwRed: { ar: 'سكرو', label: 'أحمر — ٢٥', icon: '🔴', bg: 'linear-gradient(135deg,#d50000,#ff1744)', val: 25 },
  screwGreen: { ar: 'سكرو', label: 'أخضر — صفر', icon: '🟢', bg: 'linear-gradient(135deg,#1b5e20,#00c853)', val: 0 },
  thief: { ar: 'الحرامي', label: 'يسرق سكور السكرو', icon: '🥷', bg: 'linear-gradient(135deg,#12001f,#4a148c)', val: 10 },
  ping: { ar: 'بينج', label: 'فوّت دور خصم', icon: '🏓', bg: 'linear-gradient(135deg,#e65100,#fb8c00)', val: 10 },
  pong: { ar: 'بونج', label: 'فوّت دور خصمين', icon: '🏓', bg: 'linear-gradient(135deg,#0d47a1,#1e88e5)', val: 10 },
  boom: { ar: 'البوم', label: 'لغم — الكل يبصّر', icon: '💣', bg: 'linear-gradient(135deg,#000,#b71c1c)', val: 10 },
  lifeJacket: { ar: 'لايف جاكت', label: 'ينسخ أقل كارت عندك', icon: '🛟', bg: 'linear-gradient(135deg,#01579b,#29b6f6)', val: 0 },
  oscarScream: { ar: 'صرخة أوسكار', label: 'نعيد الجولة من الأول', icon: '🦣', bg: 'linear-gradient(135deg,#8d6e00,#ffc107)', val: 10 },
  mesaharaty: { ar: 'المسحراتي', label: 'سكرو إجباري فوراً', icon: '📣', bg: 'linear-gradient(135deg,#1a237e,#3949ab)', val: 10 },
  khashaf: { ar: 'الخشاف', label: 'اسحب ٤ واختار ١', icon: '🥤', bg: 'linear-gradient(135deg,#4e2600,#ef6c00)', val: 10 },
  madfaa: { ar: 'المدفع', label: 'يكشف كل ورق لاعب', icon: '💥', bg: 'linear-gradient(135deg,#3e2723,#6d4c41)', val: 10 },
};
const SCREW_TYPE_ORDER = ['num1', 'num2', 'num3', 'num4', 'num5', 'num6', 'cmd7', 'cmd8', 'cmd9', 'cmd10', 'cmdSwap', 'cmdGive', 'cmdPeekAll', 'cmdBasra', 'cmdKingSwap', 'cmdWild', 'plus20', 'minus1', 'screwRed', 'screwGreen', 'thief', 'ping', 'pong', 'boom', 'lifeJacket', 'oscarScream', 'mesaharaty', 'khashaf', 'madfaa'];
const SCREW_BASE_DECK = { num1: 4, num2: 4, num3: 4, num4: 4, num5: 4, num6: 4, cmd7: 2, cmd8: 2, cmd9: 2, cmd10: 2, cmdSwap: 3, cmdGive: 1, cmdPeekAll: 2, cmdBasra: 3, cmdKingSwap: 1, cmdWild: 1, plus20: 3, minus1: 2, screwRed: 1, screwGreen: 1 };
const SCREW_VERSIONS = {
  classic: { ar: 'سكرو كلاسيك', icon: '🃏', desc: 'النسخة الأصلية — والساكرو الغلط سكوره بيتدبل!', deck: { ...SCREW_BASE_DECK } },
  harami: { ar: 'الحرامي', icon: '🥷', desc: 'فيه كارت حرامي بيسرق سكور اللي يقول سكرو — إلا لو خمّنه!', deck: { ...SCREW_BASE_DECK, thief: 2 } },
  saheb: { ar: 'صاحب صاحبه', icon: '🤝', desc: 'فرق! بينج وبونج بيفوّتوا أدوار الخصوم عشان صاحبك يلعب. (٤ لاعبين+)', deck: { ...SCREW_BASE_DECK, ping: 2, pong: 2 } },
  oscar: { ar: 'أوسكار', icon: '🦣', desc: 'البوم 💣 واللايف جاكت 🛟 وصرخة أوسكار اللي بتعيد الجولة!', deck: { ...SCREW_BASE_DECK, boom: 2, lifeJacket: 2, oscarScream: 1 } },
  mesaharaty: { ar: 'المسحراتي — رمضان', icon: '🌙', desc: 'كروت رمضان: المسحراتي 📣 (سكرو إجباري) والخشاف 🥤 والمدفع 💥 — والحرامي متسلسل ما بيعملش حاجة!', deck: { ...SCREW_BASE_DECK, thief: 1, mesaharaty: 1, khashaf: 2, madfaa: 2 } },
};
const SCREW_COMMANDS = [
  ['peekOwn', '👁️ شوف كارت من كروتي'], ['peekOther', '👀 شوف كارت عند لاعب'],
  ['swap', '🔀 خد وهات (تبديل عمياني)'], ['give', '🎁 خد بس (ادّي كارت)'],
  ['peekAll', '🔄 كعب داير'], ['basra', '✨ بصرة (ارمي أي كارت)'], ['kingSwap', '👑 كين سواب'],
];

function screwFace(card, w = 64) {
  const t = SCREW_TYPES[card.type] || {};
  const h = Math.round(w * 1.42);
  const valTxt = card.type === 'lifeJacket' ? `=${card.value}` : (t.val !== undefined && !String(t.ar).match(/^[١٢٣٤٥٦٧٨٩٠]+$/) ? '' : '');
  return `<div class="sc-card" style="width:${w}px;height:${h}px;background:${t.bg}">
    <div class="sc-big">${t.icon || t.ar}</div>
    <div class="sc-lbl">${t.label || ''}</div>
    ${card.type.startsWith('num') ? `<div class="sc-corner">${t.ar}</div>` : ''}
  </div>`;
}
function screwBack(w = 64) {
  const h = Math.round(w * 1.42);
  return `<div class="sc-card sc-back" style="width:${w}px;height:${h}px"><div class="sc-big">🃏</div><div class="sc-lbl">سكرو</div></div>`;
}
function screwCardEl(card, w = 64) { return card && card.known ? screwFace(card, w) : screwBack(w); }

// ==================================================================== lobby
const ScrewLobby = {
  version: 'classic', cfg: null, dirty: false, target: 100,

  preset(version) { return { ...(SCREW_VERSIONS[version] || SCREW_VERSIONS.classic).deck }; },
  total() { return Object.values(this.cfg || {}).reduce((a, b) => a + (b || 0), 0); },

  render(L) {
    const box = $('screwOptions');
    if (L.options.matchTarget !== undefined && !this._targetTouched) this.target = L.options.matchTarget;
    if (!App.isHost) {
      const v = SCREW_VERSIONS[L.options.version || 'classic'];
      const t = L.options.matchTarget;
      box.innerHTML = `<p class="hint">النسخة: <b>${v.icon} ${v.ar}</b> — ${v.desc}<br>🏁 فورة الماتش: <b>${t ? t + ' نقطة' : 'من غير نهاية'}</b> · تخصيص الكروت عند المضيف 👑</p>`;
      return;
    }
    if (this.version !== (L.options.version || 'classic') || !this.cfg) {
      this.version = L.options.version || 'classic';
      this.cfg = L.options.deckConfig ? { ...L.options.deckConfig } : this.preset(this.version);
      this.dirty = !!L.options.deckConfig;
    }
    const cards = Object.entries(SCREW_VERSIONS).map(([id, v]) => `
      <button class="ver-card ${id === this.version ? 'sel' : ''}" onclick="ScrewLobby.pickVersion('${id}')">
        <div class="ver-icon">${v.icon}</div><div class="ver-name">${v.ar}</div><div class="ver-desc">${v.desc}</div>
      </button>`).join('');
    const rows = SCREW_TYPE_ORDER.map(t => {
      const info = SCREW_TYPES[t];
      const n = this.cfg[t] || 0;
      const inVersion = (SCREW_VERSIONS[this.version].deck[t] || 0) > 0;
      return `<div class="deck-row ${n ? '' : 'off'} ${inVersion ? '' : 'extra'}">
        <span class="deck-ic">${info.icon || info.ar}</span>
        <span class="deck-name">${info.ar} <small>${info.label}</small></span>
        <button class="stepper" onclick="ScrewLobby.bump('${t}',-1)">−</button>
        <span class="deck-count">${n}</span>
        <button class="stepper" onclick="ScrewLobby.bump('${t}',1)">+</button>
      </div>`;
    }).join('');
    const targetBtns = [50, 100, 0].map(t => `<button class="ver-card ${this.target === t ? 'sel' : ''}" style="padding:8px" onclick="ScrewLobby.pickTarget(${t})"><div class="ver-name">${t === 0 ? 'من غير نهاية' : t + ' نقطة'}</div></button>`).join('');
    box.innerHTML = `
      <div class="ver-grid">${cards}</div>
      <p class="hint" style="margin:10px 0 4px">🏁 فورة الماتش — اللي يوصّل مجموع نقاطه للفورة بيخسر الماتش (هو المسكرود):</p>
      <div class="ver-grid" style="grid-template-columns:repeat(3,1fr)">${targetBtns}</div>
      <details class="custom-box" ${this._open ? 'open' : ''} ontoggle="ScrewLobby._open=this.open">
        <summary>🎛️ تخصيص الكروت — أي كارت يدخل أو يخرج وعدد نسخه (المجموع: ${this.total()} كارت)</summary>
        <div class="deck-rows">${rows}</div>
        <button class="btn small" onclick="ScrewLobby.reset()">↩️ رجوع لنسخة «${SCREW_VERSIONS[this.version].ar}» الأصلية</button>
      </details>`;
  },
  pickVersion(v) {
    this.version = v;
    this.cfg = this.preset(v);
    this.dirty = false; // untouched preset -> the engine applies it (and doubles it for 5+ players)
    this.push();
  },
  pickTarget(t) { this.target = t; this._targetTouched = true; this.push(); },
  bump(t, d) {
    this.cfg = this.cfg || this.preset(this.version);
    this.cfg[t] = Math.max(0, Math.min(20, (this.cfg[t] || 0) + d));
    this.dirty = true;
    this.push();
  },
  reset() { this.cfg = this.preset(this.version); this.dirty = false; this.push(); },
  push() {
    // deckConfig is only sent after the host actually customised; otherwise
    // null so the server/engine use the version preset as-is.
    const options = { version: this.version, deckConfig: this.dirty ? { ...this.cfg } : null, matchTarget: this.target };
    App.send({ type: 'setOptions', options });
    if (App.lobby) { App.lobby.options = { ...App.lobby.options, ...options }; this.render(App.lobby); }
  },
};

// ==================================================================== game UI
const ScrewUI = {
  state: null, mode: null, pick: {}, knownIds: new Set(),

  onEvents(events) {
    for (const e of events || []) {
      switch (e.type) {
        case 'draw': if (e.playerId === App.playerId) SoundFX.flip(); break;
        case 'swapIn': case 'takeDiscard': SoundFX.play(); break;
        case 'basra': case 'basraCmd': SoundFX.uno(); break;
        case 'blindSwap': case 'give': case 'kingSwap': SoundFX.swap(); break;
        case 'peekInfo': if (e.playerId === App.playerId) SoundFX.peekSnd(); break;
        case 'screwCall': SoundFX.screw(); this.flashScrew(e); break;
        case 'boom': SoundFX.boom(); document.getElementById('screen-screw').classList.add('shake'); setTimeout(() => document.getElementById('screen-screw').classList.remove('shake'), 600); break;
        case 'oscarScream': SoundFX.screw(); App.toast('🦣 صرخة أوسكار! الجولة اتعادت من الأول', 3600); break;
        case 'command': if (e.cmd === 'mesaharaty') { SoundFX.screw(); App.toast('🌙 المسحراتي! سكرو إجباري!', 3000); } break;
        case 'khashafPick': SoundFX.flip(); break;
        case 'madfaa': SoundFX.boom(); App.toast('💥 المدفع ضرب! ورق لاعب بقى مكشوف للكل', 3000); break;
        case 'matchEnd': SoundFX.win(); break;
        case 'roundEnd': (e.thief && e.thief.stolen) ? SoundFX.steal() : SoundFX.win(); break;
        case 'skip': App.toast('🏓 اتفوّت دور لاعب!', 1500); break;
      }
    }
  },
  flashScrew(e) {
    const f = $('screwFlash');
    const name = (this.state?.players.find(p => p.id === e.playerId) || {}).name || '';
    f.innerHTML = `📢 ${escapeHtml(name)}<br>قال سكرووو!`;
    f.classList.remove('hidden', 'anim'); void f.offsetWidth; f.classList.add('anim');
    setTimeout(() => f.classList.add('hidden'), 1700);
  },
  nameOf(id) { const p = (this.state?.players || []).find(p => p.id === id); return p ? p.name : 'لاعب'; },

  // ---------- interaction state machine ----------
  setMode(mode, pick = {}) { this.mode = mode; this.pick = pick; this.render(); },
  myTurnNow(st) { return st.phase === 'playing' && st.turnId === App.playerId && !st.drawn && !st.awaiting && !st.awaitingBoom; },

  tapOwn(i) {
    const st = this.state; if (!st) return;
    if (st.phase === 'peek') { App.action('peek', { cardIndex: i }); return; }
    if (st.awaitingBoom && st.boomTurnId === App.playerId) { App.action('boomDiscard', { cardIndex: i }); return; }
    if (st.drawn && st.drawn.playerId === undefined && st.drawn.type) { /* handled below via drawn check */ }
    if (this.mode === 'swapIn') { App.action('swapDrawn', { cardIndex: i }); this.mode = null; return; }
    if (this.mode === 'take') { App.action('takeDiscard', { cardIndex: i }); this.mode = null; return; }
    if (this.mode === 'basraTry') { App.action('basra', { cardIndex: i }); this.mode = null; return; }
    if (st.awaiting && st.awaiting.playerId === App.playerId) return this.tapOwnCommand(i);
  },
  tapOwnCommand(i) {
    const aw = this.state.awaiting;
    const cmd = this.pick.as || aw.cmd;
    const send = payload => { App.action('command', { payload }); this.mode = null; this.pick = {}; };
    switch (cmd) {
      case 'peekOwn': return send({ ...this.pick, ownIndex: i });
      case 'basra': return send({ ...this.pick, ownIndex: i });
      case 'swap': case 'give':
        this.pick.ownIndex = i; this.render(); return;
      case 'peekAll':
        if (this.pick.mode === 'self') {
          const arr = this.pick.ownIndices || [];
          if (!arr.includes(i)) arr.push(i);
          this.pick.ownIndices = arr;
          if (arr.length >= 2) return send({ ...this.pick });
          this.render(); return;
        }
        return;
      case 'kingSwap':
        if (aw.step === 'decide') {
          this.pick.ownIndex = i;
          if (this.pick.decision === 'keep') return send({ ...this.pick, decision: 'keep' });
          this.render(); return;
        }
        return;
    }
  },
  tapOpp(playerId, idx) {
    const st = this.state; if (!st || !st.awaiting || st.awaiting.playerId !== App.playerId) return;
    const aw = st.awaiting;
    const cmd = this.pick.as || aw.cmd;
    const send = payload => { App.action('command', { payload }); this.mode = null; this.pick = {}; };
    switch (cmd) {
      case 'madfaa': return send({ targetId: playerId, targetIndex: 0 });
      case 'peekOther': return send({ ...this.pick, targetId: playerId, targetIndex: idx });
      case 'swap':
        if (this.pick.ownIndex === undefined) { App.toast('اختار كارتك الأول'); return; }
        return send({ ...this.pick, targetId: playerId, targetIndex: idx });
      case 'give':
        if (this.pick.ownIndex === undefined) { App.toast('اختار الكارت اللي هتديه الأول'); return; }
        return send({ ...this.pick, targetId: playerId, targetIndex: 0 });
      case 'peekAll':
        if (this.pick.mode === 'others') {
          const picks = this.pick.picks || {};
          picks[playerId] = idx; this.pick.picks = picks;
          const others = st.players.filter(p => p.id !== App.playerId);
          if (Object.keys(picks).length >= others.length) return send({ ...this.pick });
          this.render(); return;
        }
        return;
      case 'kingSwap':
        if (aw.step === 'choose') return send({ targetId: playerId, targetIndex: idx });
        if (aw.step === 'decide' && this.pick.decision === 'reject') {
          if (this.pick.ownIndex === undefined) { App.toast('اختار كارتك اللي هتبدّل بيه الأول'); return; }
          return send({ ...this.pick, decision: 'reject', targetId: playerId, targetIndex: idx });
        }
        return;
    }
  },

  // ---------- rendering ----------
  onState(st) {
    // remember which of my cards I know, for flip animations
    const prevKnown = this.knownIds;
    this.knownIds = new Set();
    if (st.me) for (const c of st.me.hand) if (c.known) this.knownIds.add(c.id);
    this._newlyKnown = new Set([...this.knownIds].filter(id => !prevKnown.has(id)));
    this.state = st;
    const scr = $('screen-screw');
    scr.dataset.version = st.version;
    this.render();
  },

  hint(st) {
    const me = st.me;
    if (st.phase === 'peek') return `👀 بص في كارتين من كروتك (بصيت في ${me ? me.peekedCount : 0} من ٢) — دوس على الكارت عشان تشوفه`;
    if (st.phase === 'roundOver') return '🏁 خلصت الجولة!';
    if (st.awaitingBoom) return st.boomTurnId === App.playerId ? '💣 البوم فرقعت! اختار كارت من كروتك ترميه' : `💣 البوم فرقعت! ${escapeHtml(this.nameOf(st.boomTurnId))} بيرمي كارت…`;
    if (st.drawn && st.drawn.type) return '🎴 سحبت كارت — بدّله بكارت من كروتك، ارميه، أو فعّل أمره';
    if (st.awaiting) {
      if (st.awaiting.playerId !== App.playerId) return `⚡ ${escapeHtml(this.nameOf(st.awaiting.playerId))} بينفّذ أمر…`;
      const cmd = this.pick.as || st.awaiting.cmd;
      switch (cmd) {
        case 'wild': return '🎲 على كيفك! اختار أمر من اللي اتلعبوا في الجولة دي:';
        case 'khashaf': return '🥤 الخشاف! اختار الكارت اللي هتاخده من الأربعة:';
        case 'madfaa': return '💥 المدفع: اختار اللاعب اللي هتكشف كل ورقه (دوس على أي كارت عنده)';
        case 'peekOwn': return '👁️ اختار كارت من كروتك تشوفه';
        case 'peekOther': return '👀 اختار كارت عند أي لاعب تشوفه';
        case 'swap': return this.pick.ownIndex === undefined ? '🔀 خد وهات: اختار كارتك الأول' : '🔀 دلوقتي اختار كارت اللاعب اللي هتبدّل معاه';
        case 'give': return this.pick.ownIndex === undefined ? '🎁 خد بس: اختار الكارت اللي هتديه' : '🎁 اختار اللاعب اللي هياخد الكارت';
        case 'peekAll': return this.pick.mode === 'self' ? '🔄 كعب داير: اختار كارتين من كروتك' : '🔄 كعب داير: اختار كارت عند كل لاعب';
        case 'basra': return '✨ بصرة: اختار أي كارت من كروتك ترميه';
        case 'kingSwap': return st.awaiting.step === 'choose' ? '👑 كين سواب: اختار كارت عند لاعب تشوفه' : '👑 شفت الكارت — يعجبك وتبدّل، ولا ترفض وتبدّل عمياني مع حد تاني؟';
        default: return '⚡ نفّذ الأمر';
      }
    }
    if (this.mode === 'swapIn') return 'اختار الكارت اللي هيتبدّل بالمسحوب';
    if (this.mode === 'take') return 'اختار الكارت اللي هيتبدّل باللي على الأرض';
    if (this.mode === 'basraTry') return '✨ اختار كارت قيمته قد اللي على الأرض';
    if (st.turnId === App.playerId) return '👉 دورك! اسحب، خد المكشوف، بصّر، أو قول سكرو';
    return `⏳ دور ${escapeHtml(this.nameOf(st.turnId))}…`;
  },

  render() {
    const st = this.state; if (!st) return;
    const me = st.me;
    $('screwVersionTitle').innerHTML = `${SCREW_VERSIONS[st.version].icon} ${SCREW_VERSIONS[st.version].ar} — جولة ${st.round}`;
    $('screwStatus').innerHTML = this.hint(st) + (st.screwCallerId ? `<br>📢 <b>${escapeHtml(this.nameOf(st.screwCallerId))}</b> قال سكرو — آخر لفة!` : '');

    // opponents (compact rows, scales to 10 players)
    $('screwOpponents').innerHTML = st.players.filter(p => p.id !== App.playerId).map(p => `
      <div class="sc-opp ${st.turnId === p.id ? 'turn' : ''}">
        <div class="sc-opp-head"><span>${escapeHtml(p.name)}${p.team !== null && p.team !== undefined ? ` <span class="team-badge t${p.team}">${p.team === (me ? me.team : -1) ? 'فريقك' : 'خصم'}</span>` : ''}</span><span class="sc-score">${p.totalScore} نقطة</span></div>
        <div class="sc-mini-row">${p.cards.map((c, i) => `<div class="sc-mini ${this._oppTappable(st, p) ? 'tappable' : ''}" onclick="ScrewUI.tapOpp('${p.id}',${i})">${screwCardEl(c, 34)}</div>`).join('')}</div>
      </div>`).join('');

    // table: draw pile + top discard
    $('screwDrawCount').textContent = st.drawPileCount;
    $('screwTop').innerHTML = st.topDiscard ? screwFace(st.topDiscard, 74) : '<div class="sc-empty">فاضي</div>';

    // my drawn card
    const dz = $('screwDrawnZone');
    if (st.drawn && st.drawn.type) {
      dz.classList.remove('hidden');
      $('screwDrawnCard').innerHTML = screwFace(st.drawn, 84);
    } else dz.classList.add('hidden');

    // actions
    $('screwActions').innerHTML = this.actionsHtml(st);

    // my hand
    const hand = $('screwHand');
    hand.innerHTML = '';
    if (me) for (let i = 0; i < me.hand.length; i++) {
      const c = me.hand[i];
      const div = document.createElement('div');
      div.className = 'sc-mycard' + (c.known && this._newlyKnown && this._newlyKnown.has(c.id) ? ' flip' : '');
      div.innerHTML = screwCardEl(c, 76);
      div.onclick = () => this.tapOwn(i);
      hand.appendChild(div);
    }
    // my score line
    $('screwMyScore').innerHTML = me ? `نقاطي الكلية: <b>${me.totalScore}</b> · كروتي: ${me.hand.length}` : '';
    this.renderOverlay(st);
  },

  _oppTappable(st, p) {
    if (!st.awaiting || st.awaiting.playerId !== App.playerId) return false;
    const cmd = this.pick.as || st.awaiting.cmd;
    return ['peekOther', 'swap', 'give', 'peekAll', 'kingSwap', 'madfaa'].includes(cmd);
  },

  actionsHtml(st) {
    const btns = [];
    const B = (label, fn, cls = 'btn') => `<button class="${cls}" onclick="${fn}">${label}</button>`;
    if (st.phase === 'roundOver') return '';
    if (st.awaitingBoom) return st.boomTurnId === App.playerId ? '<p class="hint">💣 اختار كارت من كروتك تحت ترميه</p>' : '';
    if (st.drawn && st.drawn.type) {
      btns.push(B('🔀 بدّل بكارت من كروتي', `ScrewUI.setMode('swapIn')`));
      btns.push(B('🗑️ ارمي المسحوب', `App.action('discardDrawn')`));
      const wildStuck = st.drawn.cmd === 'wild' && !(st.playedCommands || []).some(c => SCREW_COMMANDS.some(([x]) => x === c));
      if (st.drawn.kind === 'cmd' && !wildStuck) btns.push(B('⚡ فعّل الأمر!', `App.action('activate')`, 'btn screw-go'));
      if (st.drawn.type === 'oscarScream') btns.push(B('🦣 فعّل صرخة أوسكار!', `App.action('activate')`, 'btn screw-go'));
      if (wildStuck) btns.push('<p class="hint">🎲 على كيفك لسه مفيش أمر اتلعب في الجولة دي يقلّده — بدّله أو ارميه</p>');
      return btns.join('');
    }
    if (st.awaiting && st.awaiting.playerId === App.playerId) {
      const aw = st.awaiting;
      if (aw.cmd === 'khashaf' && aw.options) {
        return '<div class="khashaf-row">' + aw.options.map((c, i) => `<button class="kh-btn" onclick="ScrewUI.pickKhashaf(${i})">${screwFace(c, 62)}</button>`).join('') + '</div>';
      }
      if (aw.cmd === 'wild' && !this.pick.as) {
        const played = st.playedCommands || [];
        return SCREW_COMMANDS.filter(([c]) => played.includes(c)).map(([c, l]) => B(l, `ScrewUI.pickWild('${c}')`)).join('');
      }
      if ((this.pick.as || aw.cmd) === 'peekAll' && !this.pick.mode) {
        return B('🔄 شوف كارت عند كل لاعب', `ScrewUI.pickPeekAll('others')`) + B('👁️ شوف كارتين من كروتي', `ScrewUI.pickPeekAll('self')`);
      }
      if (aw.cmd === 'kingSwap' && aw.step === 'decide') {
        const sc = aw.seenCard;
        const seen = sc ? screwFace(sc, 54) : '';
        return `<div class="seen-box">الكارت اللي شفته عند ${escapeHtml(this.nameOf(sc ? sc.ownerId : ''))}: ${seen}</div>` +
          B('😍 يعجبني — بدّل بيه', `ScrewUI.pickKing('keep')`, 'btn screw-go') +
          B('🙈 مش عاجبني — بدّل عمياني مع حد تاني', `ScrewUI.pickKing('reject')`);
      }
      return '<p class="hint">👆 اختار من الكروت</p>';
    }
    if (this.myTurnNow(st)) {
      btns.push(B('🎴 اسحب من الكومة', `App.action('drawDeck')`, 'btn screw-go'));
      if (st.topDiscard) btns.push(B('⬆️ خد اللي على الأرض', `ScrewUI.setMode('take')`));
      if (st.topDiscard) btns.push(B('✨ بصرة', `ScrewUI.setMode('basraTry')`));
      if (st.version === 'oscar' && st.me && st.me.hand.some(c => c.known && c.type === 'oscarScream')) btns.push(B('🦣 صرخة أوسكار!', `App.action('playOscar')`, 'btn danger'));
      btns.push(B('📢 سكرووو!', `ScrewUI.askScrew()`, 'btn danger'));
      return btns.join('');
    }
    return '';
  },

  pickKhashaf(i) { App.action('command', { payload: { pickIndex: i } }); },
  pickWild(as) { this.pick = { as }; this.render(); },
  pickPeekAll(mode) { this.pick = { ...this.pick, mode, picks: {}, ownIndices: [] }; this.render(); },
  pickKing(decision) { this.pick = { ...this.pick, decision }; this.render(); App.toast(decision === 'keep' ? 'اختار كارتك اللي هتبدّل بيه' : 'اختار كارتك، وبعدين كارت عند لاعب تاني'); },

  askScrew() {
    const st = this.state;
    if (st.version !== 'harami') { App.action('callScrew'); return; }
    // Harami: the caller MUST guess who holds the Thief (a correct guess cancels the steal)
    showModal(`<h3>📢 هتقول سكرو!</h3><p>لازم تخمّن: مين معاه كارت الحرامي 🥷؟ لو خمّنت صح، السرقة بتتلغي. ولو الحرامي لسه في الكومة أصلاً، انت في الأمان.</p>
      <div class="target-list">
        ${st.players.filter(p => p.id !== App.playerId).map(p => `<button onclick="hideModal();App.action('callScrew',{guessId:'${p.id}'})">🥷 ${escapeHtml(p.name)}</button>`).join('')}
      </div>`);
  },

  renderOverlay(st) {
    const ov = $('screwOverlay');
    if (st.phase !== 'roundOver' || !st.lastRound) { ov.classList.add('hidden'); return; }
    const lr = st.lastRound;
    if (st.matchOver) {
      const mo = st.matchOver;
      ov.innerHTML = `<div class="panel">
        <div class="big-emoji">💀</div>
        <h2>خلص الماتش! (الفورة ${mo.target})</h2>
        <p>🏆 كسبان الماتش: <b>${mo.winnerIds.map(id => escapeHtml(this.nameOf(id))).join(' و')}</b> — أقل مجموع نقاط</p>
        <p>💀 المسكرود: <b>${mo.loserIds.map(id => escapeHtml(this.nameOf(id))).join(' و')}</b> — أكتر واحد جمع نقط!</p>
        <table class="score-table"><tr><td>اللاعب</td><td>المجموع الكلي</td></tr>${st.players.map(p => `<tr><td>${escapeHtml(p.name)}</td><td>${p.totalScore}</td></tr>`).join('')}</table>
        ${App.isHost ? `<button class="btn danger" onclick="App.send({type:'backToLobby'})">رجوع للّوبي</button>` : '<p class="hint">الماتش خلص 🎉</p>'}
      </div>`;
      ov.classList.remove('hidden');
      return;
    }
    const rows = st.players.map(p => {
      const hand = (lr.hands.find(h => h.playerId === p.id) || {}).cards || [];
      return `<tr><td>${escapeHtml(p.name)}${lr.winners.includes(p.id) ? ' 🏆' : ''}${lr.callerId === p.id ? ' 📢' : ''}</td>
        <td>${hand.map(t => SCREW_TYPES[t] ? (SCREW_TYPES[t].icon || SCREW_TYPES[t].ar) : t).join(' ')}</td>
        <td>${lr.totals[p.id]}</td><td><b>+${lr.roundScores[p.id]}</b></td><td>${p.totalScore}</td></tr>`;
    }).join('');
    ov.innerHTML = `<div class="panel">
      <div class="big-emoji">🏆</div>
      <h2>كسب الجولة: ${lr.winners.map(id => escapeHtml(this.nameOf(id))).join(' و')}</h2>
      ${lr.doubled ? '<p>✖️ سكور اللي قال سكرو اتضرب في اتنين!</p>' : ''}
      ${lr.thief && lr.thief.stolen ? '<p>🥷 الحرامي سرق سكور اللي قال سكرو!</p>' : ''}
      ${lr.thief && lr.thief.guessedRight ? '<p>🎯 التخمين كان صح — السرقة اتلغت!</p>' : ''}
      <table class="score-table"><tr><td>اللاعب</td><td>الكروت</td><td>مجموعه</td><td>نقط الجولة</td><td>الكلّي</td></tr>${rows}</table>
      ${App.isHost ? `<button class="btn" onclick="App.action('nextRound')">▶ الجولة الجاية</button>
      <button class="btn danger" onclick="App.send({type:'backToLobby'})">رجوع للّوبي</button>` : '<p class="hint">في انتظار المضيف…</p>'}
    </div>`;
    ov.classList.remove('hidden');
  },
};
