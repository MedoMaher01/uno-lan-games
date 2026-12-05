'use strict';
/* 🃏 سكرو — Screw (Yahya Azzam). Client UI + lobby (version picker & deck customiser).
 * Card faces are drawn inline SVG modeled on the real cards (no emoji);
 * all sounds come from sound.js (Web Audio). */

// ---- card catalogue (mirror of engine/screw.js) ----
// Faces are DRAWN (inline SVG, see screwFace below) — modeled on the real
// cards from the rules video: numbers 1-6 = white card + dark-navy circle,
// commands 7-10 = white card + TEAL circle, specials = pictogram + name.
// No emoji anywhere on a card face.
const SCREW_TYPES = {
  num1: { ar: '١', label: 'واحد', num: '1', val: 1 },
  num2: { ar: '٢', label: 'اتنين', num: '2', val: 2 },
  num3: { ar: '٣', label: 'تلاتة', num: '3', val: 3 },
  num4: { ar: '٤', label: 'أربعة', num: '4', val: 4 },
  num5: { ar: '٥', label: 'خمسة', num: '5', val: 5 },
  num6: { ar: '٦', label: 'ستة', num: '6', val: 6 },
  cmd7: { ar: '٧', label: 'شوف كارتك', num: '7', val: 10 },
  cmd8: { ar: '٨', label: 'شوف كارتك', num: '8', val: 10 },
  cmd9: { ar: '٩', label: 'شوف كارت غيرك', num: '9', val: 10 },
  cmd10: { ar: '١٠', label: 'شوف كارت غيرك', num: '10', val: 10 },
  cmdSwap: { ar: 'خد وهات', label: 'بدّل عمياني', val: 10 },
  cmdGive: { ar: 'خد بس', label: 'ادّي كارت لحد', val: 10 },
  cmdPeekAll: { ar: 'كعب داير', label: 'شوف عند الكل', val: 10 },
  cmdBasra: { ar: 'بصرة', label: 'ارمي أي كارت', val: 10 },
  cmdKingSwap: { ar: 'كين سواب', label: 'شوف وبدّل', val: 10 },
  cmdWild: { ar: 'على كيفك', label: 'أي أمر يعجبك', val: 10 },
  plus20: { ar: '+٢٠', label: 'زائد عشرين', val: 20 },
  minus1: { ar: '−١', label: 'سالب واحد', val: -1 },
  screwRed: { ar: 'سكرو', label: 'أحمر — ٢٥', val: 25 },
  screwGreen: { ar: 'سكرو درايفر', label: 'أخضر — صفر', val: 0 },
  thief: { ar: 'الحرامي', label: 'يسرق سكور السكرو', val: 10 },
  ping: { ar: 'بينج', label: 'فوّت دور خصم', val: 10 },
  pong: { ar: 'بونج', label: 'فوّت دور خصمين', val: 10 },
  boom: { ar: 'البوم', label: 'لغم — الكل يبصّر', val: 10 },
  lifeJacket: { ar: 'لايف جاكت', label: 'ينسخ أقل كارت عندك', val: 0 },
  oscarScream: { ar: 'صرخة أوسكار', label: 'نعيد الجولة من الأول', val: 10 },
  mesaharaty: { ar: 'المسحراتي', label: 'سكرو إجباري فوراً', val: 10 },
  khashaf: { ar: 'الخشاف', label: 'اسحب ٤ واختار ١', val: 10 },
  madfaa: { ar: 'المدفع', label: 'يكشف كل ورق لاعب', val: 10 },
};
const SCREW_TYPE_ORDER = ['num1', 'num2', 'num3', 'num4', 'num5', 'num6', 'cmd7', 'cmd8', 'cmd9', 'cmd10', 'cmdSwap', 'cmdGive', 'cmdPeekAll', 'cmdBasra', 'cmdKingSwap', 'cmdWild', 'plus20', 'minus1', 'screwRed', 'screwGreen', 'thief', 'ping', 'pong', 'boom', 'lifeJacket', 'oscarScream', 'mesaharaty', 'khashaf', 'madfaa'];
// Classic preset = the EXACT deck from the rules video (mirror of CLASSIC_DECK).
const SCREW_CLASSIC_DECK = { num1: 4, num2: 4, num3: 4, num4: 4, num5: 4, num6: 4, cmd7: 4, cmd8: 4, cmd9: 4, cmd10: 4, cmdSwap: 4, cmdPeekAll: 2, cmdBasra: 2, plus20: 4, minus1: 1, screwRed: 2, screwGreen: 2 };
const SCREW_BASE_DECK = { num1: 4, num2: 4, num3: 4, num4: 4, num5: 4, num6: 4, cmd7: 2, cmd8: 2, cmd9: 2, cmd10: 2, cmdSwap: 3, cmdGive: 1, cmdPeekAll: 2, cmdBasra: 3, cmdKingSwap: 1, cmdWild: 1, plus20: 3, minus1: 2, screwRed: 1, screwGreen: 1 };
const SCREW_VERSIONS = {
  classic: { ar: 'سكرو كلاسيك', icon: '🃏', desc: 'النسخة الأصلية زي فيديو الشرح بالظبط — والساكرو الغلط سكوره بيتدبل!', deck: { ...SCREW_CLASSIC_DECK } },
  harami: { ar: 'الحرامي', icon: '🥷', desc: 'فيه كارت حرامي بيسرق سكور اللي يقول سكرو — إلا لو خمّنه!', deck: { ...SCREW_BASE_DECK, thief: 2 } },
  saheb: { ar: 'صاحب صاحبه', icon: '🤝', desc: 'فرق! بينج وبونج بيفوّتوا أدوار الخصوم عشان صاحبك يلعب. (٤ لاعبين+)', deck: { ...SCREW_BASE_DECK, ping: 2, pong: 2 } },
  oscar: { ar: 'أوسكار', icon: '🦣', desc: 'البوم 💣 واللايف جاكت 🛟 وصرخة أوسكار اللي بتعيد الجولة!', deck: { ...SCREW_BASE_DECK, boom: 2, lifeJacket: 2, oscarScream: 1 } },
  mesaharaty: { ar: 'المسحراتي — رمضان', icon: '🌙', desc: 'كروت رمضان: المسحراتي 📣 (سكرو إجباري) والخشاف 🥤 والمدفع 💥 — والحرامي متسلسل ما بيعملش حاجة!', deck: { ...SCREW_BASE_DECK, thief: 1, mesaharaty: 1, khashaf: 2, madfaa: 2 } },
  custom: { ar: 'التخصيص', icon: '🎛️', desc: 'نسخة لوحدها: ابنِ الكوتشينة بنفسك من كل كروت النسخ — عدد حر تماماً لكل نوع (من صفر لأي عدد)!', deck: {} },
};
const SCREW_COMMANDS = [
  ['peekOwn', '👁️ شوف كارت من كروتي'], ['peekOther', '👀 شوف كارت عند لاعب'],
  ['swap', '🔀 خد وهات (تبديل عمياني)'], ['give', '🎁 خد بس (ادّي كارت)'],
  ['peekAll', '🔄 كعب داير'], ['basra', '✨ بصرة (ارمي أي كارت)'], ['kingSwap', '👑 كين سواب'],
];

// ====================================================================
// Drawn card faces — inline SVG, modeled on the real cards in the rules
// video (frames-sheet.png). NO emoji on any face, no external images.
// Canvas: viewBox 0 0 64 92. Numbers 1-6: white card, dark-navy circle,
// bold numeral + corner indices. Commands 7-10: white card, TEAL circle.
// Every command/special card: an original pictogram + its Arabic name.
// ====================================================================
const SC_INK = '#232a4d', SC_TEAL = '#0e9590', SC_RED = '#d21f3c', SC_GREEN = '#1da851';
const scTxt = (x, y, s, size, fill, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" font-weight="800" text-anchor="middle" fill="${fill}" ${extra}>${s}</text>`;
const scCorners = (s, fill, size = 11) => scTxt(9, 15, s, size, fill) + `<text x="55" y="85" font-size="${size}" font-weight="800" text-anchor="middle" fill="${fill}" transform="rotate(180 55 81)">${s}</text>`;

// Pictograms, drawn around centre (32,37), stroke colour c.
const SC_ART = {
  eye: c => `<path d="M14 37 Q32 19 50 37 Q32 55 14 37 Z"/><circle cx="32" cy="37" r="6.5" fill="${c}" stroke="none"/><circle cx="34.2" cy="34.3" r="2" fill="#fff" stroke="none"/>`,
  eyeArrow: c => `<path d="M17 31 Q32 17 47 31 Q32 45 17 31 Z"/><circle cx="32" cy="31" r="5.5" fill="${c}" stroke="none"/><path d="M20 57 H42 M35 50 L43 57 L35 64"/>`,
  swap: c => `<path d="M17 30 A17 14 0 0 1 46 26"/><path d="M38 18 L47 25 L38 31"/><path d="M47 48 A17 14 0 0 1 18 52"/><path d="M26 60 L17 53 L26 47"/>`,
  give: c => `<rect x="14" y="17" width="21" height="29" rx="3"/><path d="M37 38 L49 50 M41 50 L50 50.5 L49.5 41.5"/>`,
  peekAll: c => `<path d="M32 15 A22 22 0 0 1 52 29"/><path d="M44 19 L53 28 L42 31"/><path d="M32 59 A22 22 0 0 1 12 45"/><path d="M20 55 L11 46 L22 43"/><circle cx="32" cy="37" r="3.5" fill="${c}" stroke="none"/>`,
  basra: c => `<g transform="rotate(-13 28 32)"><rect x="17" y="17" width="22" height="30" rx="3"/></g><path d="M50 24 V42 M43 35 L50 44 L57 35"/><path d="M13 59 H51" stroke-dasharray="4 4"/>`,
  king: c => `<circle cx="28" cy="29" r="11.5"/><path d="M36.5 37.5 L48 49"/><path d="M15 59 H33 M27 53 L34 59 L27 65"/><path d="M49 71 H31 M37 65 L30 71 L37 77"/>`,
  wild: c => `<path d="M32 13 L38.5 29.5 L55 37 L38.5 44.5 L32 61 L25.5 44.5 L9 37 L25.5 29.5 Z" fill="${c}" stroke="none"/>`,
  thief: c => `<path d="M12 29 Q32 20 52 29 L52 41 Q32 34 12 41 Z" fill="${c}" stroke="none"/><circle cx="24" cy="32.5" r="3.4" fill="#fff" stroke="none"/><circle cx="40" cy="32.5" r="3.4" fill="#fff" stroke="none"/>`,
  ping: c => `<path d="M13 37 H40 M32 27 L42 37 L32 47"/><path d="M51 23 V51"/>`,
  pong: c => `<path d="M11 28 H37 M29 19 L39 28 L29 37"/><path d="M53 47 H27 M35 38 L25 47 L35 56"/><path d="M58 22 V52" stroke-width="2.6"/>`,
  boom: c => `<circle cx="28" cy="43" r="13.5" fill="${c}" stroke="none"/><path d="M36 32 Q44 19 53 22"/><path d="M53 13 V20 M48.5 16.5 H57.5 M50 14 L56 20"/>`,
  lifeJacket: () => `<circle cx="32" cy="37" r="16" fill="none" stroke="#ffffff" stroke-width="9.5"/><circle cx="32" cy="37" r="16" fill="none" stroke="#f4511e" stroke-width="9.5" stroke-dasharray="12.57 12.57"/><circle cx="32" cy="37" r="3" fill="${SC_INK}" stroke="none"/>`,
  oscarScream: c => `<path d="M15 29 L43 18 V56 L15 45 Z" fill="${c}" stroke="none"/><rect x="18" y="44" width="6.5" height="11" rx="2" fill="${c}" stroke="none"/><path d="M49 27 Q55 37 49 47"/><path d="M54 21 Q63 37 54 53"/>`,
  mesaharaty: c => `<circle cx="32" cy="10" r="3"/><path d="M24.5 14.5 H39.5"/><path d="M24 19 H40 L42 24 V43 L40 48 H24 L22 43 V24 Z"/><path d="M26.5 24 V43 M37.5 24 V43" stroke-width="1.8"/><path d="M32 26.5 L36.5 33.5 L32 42 L27.5 33.5 Z" fill="#ffb300" stroke="none"/><path d="M24 52.5 H40"/>`,
  khashaf: c => `<g transform="rotate(-18 32 50)"><rect x="22" y="15" width="20" height="31" rx="3"/></g><g transform="rotate(18 32 50)"><rect x="22" y="15" width="20" height="31" rx="3"/></g><rect x="22" y="13" width="20" height="33" rx="3" fill="#fff"/>`,
  madfaa: c => `<g transform="rotate(-16 28 37)"><rect x="11" y="31" width="33" height="12" rx="5"/></g><circle cx="25" cy="51" r="9"/><circle cx="25" cy="51" r="3" fill="${c}" stroke="none"/><circle cx="44" cy="55" r="5"/><path d="M10 63 H54"/>`,
  screwPic: c => `<rect x="23" y="11" width="18" height="8" rx="2.5" fill="${c}" stroke="none"/><path d="M27 19 H37 L35 45 L32 55 L29 45 Z"/><path d="M28.3 26 L35.7 23 M28.3 33 L35.7 30 M29 40 L35 37" stroke-width="2.2"/>`,
  driverPic: c => `<g transform="rotate(45 32 37)"><rect x="25" y="9" width="14" height="22" rx="6" fill="${c}" stroke="none"/><rect x="29.8" y="31" width="4.4" height="15"/><path d="M28 46 H36 L33.5 57 H30.5 Z"/></g>`,
};
const scArtFor = type => ({
  cmdSwap: 'swap', cmdGive: 'give', cmdPeekAll: 'peekAll', cmdBasra: 'basra',
  cmdKingSwap: 'king', cmdWild: 'wild', thief: 'thief', ping: 'ping', pong: 'pong',
  boom: 'boom', lifeJacket: 'lifeJacket', oscarScream: 'oscarScream',
  mesaharaty: 'mesaharaty', khashaf: 'khashaf', madfaa: 'madfaa',
}[type]);

function screwFace(card, w = 64) {
  const t = SCREW_TYPES[card.type] || SCREW_TYPES.num1;
  const h = Math.round(w * 1.42);
  let bg = '#ffffff', border = SC_INK, inner = '';
  const gOpen = `<g fill="none" stroke="${SC_INK}" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round">`;
  if (card.type.startsWith('num')) {
    inner = `<circle cx="32" cy="41" r="18.5" fill="${SC_INK}"/>` + scTxt(32, 42, t.num, 29, '#fff') + scCorners(t.num, SC_INK);
  } else if (['cmd7', 'cmd8', 'cmd9', 'cmd10'].includes(card.type)) {
    const mini = (card.type === 'cmd7' || card.type === 'cmd8') ? 'eye' : 'eyeArrow';
    inner = `<circle cx="32" cy="36" r="17" fill="${SC_TEAL}"/>` + scTxt(32, 37, t.num, 24, '#fff') + scCorners(t.num, SC_TEAL)
      + `<g transform="translate(32 73) scale(0.52) translate(-32 -37)" fill="none" stroke="${SC_INK}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round">${SC_ART[mini](SC_INK)}</g>`;
  } else if (card.type === 'plus20') {
    inner = `<path d="M32 14 L37.5 23 L48 18.5 L45.5 29 L55 33 L47 40 L53 49 L42.5 47.5 L40 58 L33 50.5 L24.5 57 L24.5 46 L13.5 47.5 L19 39 L10.5 32.5 L19.5 29 L18.5 18.5 L28 23.5 Z" fill="${SC_RED}"/>`
      + scTxt(32, 41.5, '+20', 14.5, '#fff') + scCorners('20', SC_RED);
  } else if (card.type === 'minus1') {
    bg = SC_GREEN; border = '#14703a';
    inner = scTxt(32, 44, '−1', 32, '#fff') + scCorners('−1', '#fff', 10);
  } else if (card.type === 'screwRed') {
    bg = SC_RED; border = '#8f1226';
    inner = `<g transform="translate(0 -3)" fill="none" stroke="#fff" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round">${SC_ART.screwPic('#fff')}</g>`
      + scTxt(32, 80, 'سكرو', 12.5, '#fff', 'textLength="40" lengthAdjust="spacingAndGlyphs"') + scCorners('25', '#fff', 10.5);
  } else if (card.type === 'screwGreen') {
    bg = SC_GREEN; border = '#14703a';
    inner = `<g transform="translate(0 -4)" fill="none" stroke="#fff" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round">${SC_ART.driverPic('#fff')}</g>`
      + scTxt(32, 81, 'سكرو درايفر', 10.5, '#fff', 'textLength="54" lengthAdjust="spacingAndGlyphs"') + scCorners('0', '#fff', 10.5);
  } else {
    const art = scArtFor(card.type);
    inner = (art ? gOpen + SC_ART[art](SC_INK) + '</g>' : '')
      + scTxt(32, 79, t.ar, 11.5, SC_INK, 'textLength="54" lengthAdjust="spacingAndGlyphs"')
      + (card.type === 'lifeJacket' && card.value !== undefined ? scTxt(32, 89.5, '=' + card.value, 8.5, SC_INK) : '');
  }
  return `<div class="sc-card" style="width:${w}px;height:${h}px"><svg viewBox="0 0 64 92" width="${w}" height="${h}" aria-label="${t.ar}"><rect x="1.6" y="1.6" width="60.8" height="88.8" rx="8" fill="${bg}" stroke="${border}" stroke-width="2.6"/>${inner}</svg></div>`;
}
function screwBack(w = 64) {
  const h = Math.round(w * 1.42);
  return `<div class="sc-card sc-back" style="width:${w}px;height:${h}px"><svg viewBox="0 0 64 92" width="${w}" height="${h}" aria-label="سكرو"><rect x="1.6" y="1.6" width="60.8" height="88.8" rx="8" fill="#1d2447" stroke="#39406e" stroke-width="2.6"/><rect x="7" y="7" width="50" height="78" rx="6" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="1.6"/><g transform="translate(32 44) scale(0.85) translate(-32 -37)" fill="none" stroke="rgba(255,255,255,.38)" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">${SC_ART.screwPic('rgba(255,255,255,.38)')}</g>${scTxt(32, 79, 'سكرو', 10, 'rgba(255,255,255,.55)', 'textLength="30" lengthAdjust="spacingAndGlyphs"')}</svg></div>`;
}
/**
 * Render a state card entry. Face-up ONLY when the state itself says the
 * card is known (مدفع-public / round over) or when a one-time transient
 * reveal (peek-once event) is active for it right now. Otherwise the back.
 */
function screwCardEl(card, w = 64, revealMap) {
  if (card && card.known) return screwFace(card, w);
  if (card && revealMap && revealMap.has(card.id)) { const r = revealMap.get(card.id); return screwFace({ type: r.type, value: r.value }, w); }
  return screwBack(w);
}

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
    if (this.version === 'custom') this.dirty = true; // custom ALWAYS sends its deck map — it has no preset
    const cards = Object.entries(SCREW_VERSIONS).map(([id, v]) => `
      <button class="ver-card ${id === this.version ? 'sel' : ''}" onclick="ScrewLobby.pickVersion('${id}')">
        <div class="ver-icon">${v.icon}</div><div class="ver-name">${v.ar}</div><div class="ver-desc">${v.desc}</div>
      </button>`).join('');
    const rows = SCREW_TYPE_ORDER.map(t => {
      const info = SCREW_TYPES[t];
      const n = this.cfg[t] || 0;
      const inVersion = this.version === 'custom' || (SCREW_VERSIONS[this.version].deck[t] || 0) > 0;
      return `<div class="deck-row ${n ? '' : 'off'} ${inVersion ? '' : 'extra'}">
        <span class="deck-ic">${screwFace({ type: t }, 24)}</span>
        <span class="deck-name">${info.ar} <small>${info.label}</small></span>
        <button class="stepper" onclick="ScrewLobby.bump('${t}',-1)">−</button>
        <span class="deck-count">${n}</span>
        <button class="stepper" onclick="ScrewLobby.bump('${t}',1)">+</button>
      </div>`;
    }).join('');
    const targetBtns = [50, 100, 0].map(t => `<button class="ver-card ${this.target === t ? 'sel' : ''}" style="padding:8px" onclick="ScrewLobby.pickTarget(${t})"><div class="ver-name">${t === 0 ? 'من غير نهاية' : t + ' نقطة'}</div></button>`).join('');
    const nPlayers = (L.players || []).length;
    const customHint = this.version === 'custom'
      ? `<p class="hint">🎛️ وضع التخصيص: الكوتشينة بتتبني من الصفر من كل الكروت — المجموع دلوقتي <b>${this.total()}</b> كارت، ومحتاج على الأقل <b>${nPlayers * 4 + 1}</b> كارت عشان ${nPlayers} لاعبين (٤ لكل لاعب + كارت للأرض)، وإلا البداية هتترفض برسالة واضحة.</p>`
      : '';
    box.innerHTML = `
      <div class="ver-grid">${cards}</div>
      <p class="hint" style="margin:10px 0 4px">🏁 فورة الماتش — اللي يوصّل مجموع نقاطه للفورة بيخسر الماتش (هو المسكرود):</p>
      <div class="ver-grid" style="grid-template-columns:repeat(3,1fr)">${targetBtns}</div>
      ${customHint}
      <details class="custom-box" ${this._open || this.version === 'custom' ? 'open' : ''} ontoggle="ScrewLobby._open=this.open">
        <summary>🎛️ تخصيص الكروت — أي كارت يدخل أو يخرج وعدد نسخه (المجموع: ${this.total()} كارت)</summary>
        <div class="deck-rows">${rows}</div>
        <button class="btn small" onclick="ScrewLobby.reset()">↩️ رجوع لنسخة «${SCREW_VERSIONS[this.version].ar}» الأصلية</button>
      </details>`;
  },
  pickVersion(v) {
    this.version = v;
    this.cfg = this.preset(v);
    // Untouched preset -> the engine applies it (and doubles it for 5+
    // players). Custom has NO preset: it starts from an empty map and its
    // config is always sent.
    this.dirty = v === 'custom';
    if (v === 'custom') this._open = true;
    this.push();
  },
  pickTarget(t) { this.target = t; this._targetTouched = true; this.push(); },
  bump(t, d) {
    this.cfg = this.cfg || this.preset(this.version);
    const cap = this.version === 'custom' ? 99 : 20; // custom counts are completely free
    this.cfg[t] = Math.max(0, Math.min(cap, (this.cfg[t] || 0) + d));
    this.dirty = true;
    this.push();
  },
  reset() { this.cfg = this.preset(this.version); this.dirty = this.version === 'custom'; this.push(); },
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
  state: null, mode: null, pick: {},
  // Peek-once reveals: cardId -> { type, value, batch }. A look shows the
  // card ONCE (batch 'peek' = initial peek, cleared when play starts;
  // 'cmd' = 7/8/9/10/كعب داير, auto-cleared after ~2.8s; 'king' = the King
  // Swap look, held only while the mandatory swap decision is pending).
  // Nothing here is persistent knowledge — memory is the game.
  transient: new Map(), kingSeen: null, _lastLook: null, _cmdTimer: null, _newlyRevealed: new Set(),

  onEvents(events) {
    for (const e of events || []) {
      switch (e.type) {
        case 'draw': if (e.playerId === App.playerId) SoundFX.flip(); break;
        case 'swapIn': case 'takeDiscard': SoundFX.play(); break;
        case 'basra': case 'basraCmd': SoundFX.uno(); break;
        case 'blindSwap': case 'give': case 'kingSwap': SoundFX.swap(); break;
        case 'peekReveal': // initial peek — private event, only ever sent to the peeker
          this.transient.set(e.cardId, { type: e.cardType, value: e.value, batch: 'peek' });
          SoundFX.peekSnd();
          break;
        case 'peekInfo': // 7/8, 9/10, كعب داير, King Swap look — one-time, private to the looker
          if (e.playerId === App.playerId && Array.isArray(e.looks)) {
            SoundFX.peekSnd();
            const effCmd = this.pick.as || (this.state && this.state.awaiting && this.state.awaiting.cmd);
            const batch = effCmd === 'kingSwap' ? 'king' : 'cmd';
            for (const l of e.looks) this.transient.set(l.cardId, { type: l.cardType, value: l.value, batch });
            if (e.looks.length) this._lastLook = e.looks[0];
            if (batch === 'cmd') {
              clearTimeout(this._cmdTimer);
              this._cmdTimer = setTimeout(() => {
                for (const [id, r] of this.transient) if (r.batch === 'cmd') this.transient.delete(id);
                this.render();
              }, 2800);
            }
          }
          break;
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
          // (a) keep: the seen card swaps with MY card — picked blind (this tap).
          if (this.pick.decision === 'keep') return send({ decision: 'keep', ownIndex: i });
          if (this.pick.decision === 'reject') {
            // 2-player fallback only: no third player exists, so the seen
            // card swaps with my own blind card. With 3+ players my own
            // cards are NOT part of a reject — a third player must be tapped.
            if (this.state.players.length === 2) return send({ decision: 'reject', ownIndex: i });
            App.toast('الرفض بيبدّل الكارت اللي شفته مع لاعب تالت — دوس على كارت عند لاعب تالت');
            return;
          }
          App.toast('اختار الأول: عجبك ولا معجبكش — التبديل إجباري');
          return;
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
          // (b) reject: the SEEN card swaps with a card of a THIRD player —
          // not me, and not the seen card's owner. My hand is not involved.
          if (this.kingSeen && playerId === this.kingSeen.ownerId) { App.toast('ده صاحب الكارت اللي شفته — لازم تبدّله مع لاعب تالت'); return; }
          return send({ decision: 'reject', targetId: playerId, targetIndex: idx });
        }
        if (aw.step === 'decide') { App.toast('اختار الأول: عجبك ولا معجبكش'); return; }
        return;
    }
  },

  // ---------- rendering ----------
  onState(st) {
    // Peek-once lifecycle: reveals never survive their moment.
    const prevRevealed = new Set(this.transient.keys());
    if (st.phase !== 'peek') for (const [id, r] of this.transient) if (r.batch === 'peek') this.transient.delete(id);
    const kingDecide = st.awaiting && st.awaiting.playerId === App.playerId
      && (this.pick.as || st.awaiting.cmd) === 'kingSwap' && st.awaiting.step === 'decide';
    if (kingDecide) {
      if (this._lastLook) { this.kingSeen = this._lastLook; this._lastLook = null; }
    } else {
      for (const [id, r] of this.transient) if (r.batch === 'king') this.transient.delete(id);
      if (!st.awaiting || st.awaiting.cmd !== 'kingSwap') this.kingSeen = null;
    }
    if (st.phase === 'roundOver') { this.transient.clear(); this.kingSeen = null; this._lastLook = null; }
    this._newlyRevealed = new Set([...this.transient.keys()].filter(id => !prevRevealed.has(id)));
    this.state = st;
    const scr = $('screen-screw');
    scr.dataset.version = st.version;
    this.render();
  },

  hint(st) {
    const me = st.me;
    if (st.phase === 'peek') return `👀 بص في كارتين من كروتك (بصيت في ${me ? me.peekedCount : 0} من ٢) — دوس على الكارت عشان تشوفه، وهيتقلب تاني على طول: احفظه في دماغك!`;
    if (st.phase === 'roundOver') return '🏁 خلصت الجولة!';
    if (st.awaitingBoom) return st.boomTurnId === App.playerId ? '💣 البوم فرقعت! اختار كارت من كروتك ترميه' : `💣 البوم فرقعت! ${escapeHtml(this.nameOf(st.boomTurnId))} بيرمي كارت…`;
    if (st.drawn && st.drawn.type) return '🎴 سحبت كارت — بدّله بكارت من كروتك، ارميه، أو فعّل أمره';
    if (st.awaiting) {
      if (st.awaiting.playerId !== App.playerId) return `⚡ ${escapeHtml(this.nameOf(st.awaiting.playerId))} بينفّذ أمر…`;
      const cmd = this.pick.as || st.awaiting.cmd;
      switch (cmd) {
        case 'wild': return '🎲 على كيفك! اختار أمر من اللي اتلعبوا في الجولة دي:';
        case 'khashaf': return '🥤 الخشاف! اختار الكارت اللي هتاخده من الأربعة:';
        case 'madfaa': return '💥 المدفع: اختار اللاعب اللي هتكشف كل ورقه — وهيفضل مكشوف للكل حتى لو اتبدّل لحد تاني، لحد ما يترمي على الأرض';
        case 'peekOwn': return '👁️ اختار كارت من كروتك تشوفه';
        case 'peekOther': return '👀 اختار كارت عند أي لاعب تشوفه';
        case 'swap': return this.pick.ownIndex === undefined ? '🔀 خد وهات: اختار كارتك الأول' : '🔀 دلوقتي اختار كارت اللاعب اللي هتبدّل معاه';
        case 'give': return this.pick.ownIndex === undefined ? '🎁 خد بس: اختار الكارت اللي هتديه' : '🎁 اختار اللاعب اللي هياخد الكارت';
        case 'peekAll': return this.pick.mode === 'self' ? '🔄 كعب داير: اختار كارتين من كروتك' : '🔄 كعب داير: اختار كارت عند كل لاعب';
        case 'basra': return '✨ بصرة: اختار أي كارت من كروتك ترميه';
        case 'kingSwap': return st.awaiting.step === 'choose' ? '👑 كين سواب: اختار كارت عند لاعب تشوفه (مرة واحدة بس)' : '👑 شفت الكارت — عجبك؟ خده وبدّله بكارت من كروتك من غير ما تشوفه. معجبكش؟ الكارت نفسه هيتبدّل مع لاعب تالت. التبديل إجباري!';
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
        <div class="sc-mini-row">${p.cards.map((c, i) => `<div class="sc-mini ${this._oppTappable(st, p) ? 'tappable' : ''}" onclick="ScrewUI.tapOpp('${p.id}',${i})">${screwCardEl(c, 34, this.transient)}</div>`).join('')}</div>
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
      div.className = 'sc-mycard' + (this._newlyRevealed.has(c.id) ? ' flip' : '');
      div.innerHTML = screwCardEl(c, 76, this.transient);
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
        const sc = this.kingSeen; // from the one-time peekInfo event — state never carries it
        const seen = sc ? screwFace({ type: sc.cardType, value: sc.value }, 54) : '';
        return `<div class="seen-box">الكارت اللي شفته عند ${escapeHtml(this.nameOf(sc ? sc.ownerId : ''))}: ${seen}</div>` +
          B('😍 عجبني — آخده وأبدّل بكارت من كروتي', `ScrewUI.pickKing('keep')`, 'btn screw-go') +
          B('🙈 معجبنيش — يتبدّل مع لاعب تالت', `ScrewUI.pickKing('reject')`);
      }
      return '<p class="hint">👆 اختار من الكروت</p>';
    }
    if (this.myTurnNow(st)) {
      btns.push(B('🎴 اسحب من الكومة', `App.action('drawDeck')`, 'btn screw-go'));
      if (st.topDiscard) btns.push(B('⬆️ خد اللي على الأرض', `ScrewUI.setMode('take')`));
      if (st.topDiscard) btns.push(B('✨ بصرة', `ScrewUI.setMode('basraTry')`));
      // Peek-once means your own hand is never "known" in state — the button
      // is always offered in Oscar and the engine validates that you hold it.
      if (st.version === 'oscar') btns.push(B('🦣 صرخة أوسكار!', `App.action('playOscar')`, 'btn danger'));
      btns.push(B('📢 سكرووو!', `ScrewUI.askScrew()`, 'btn danger'));
      return btns.join('');
    }
    return '';
  },

  pickKhashaf(i) { App.action('command', { payload: { pickIndex: i } }); },
  pickWild(as) { this.pick = { as }; this.render(); },
  pickPeekAll(mode) { this.pick = { ...this.pick, mode, picks: {}, ownIndices: [] }; this.render(); },
  pickKing(decision) {
    this.pick = { ...this.pick, decision }; this.render();
    if (decision === 'keep') App.toast('اختار كارت من كروتك تبدّل بيه — من غير ما تشوفه!');
    else if (this.state && this.state.players.length === 2) App.toast('مفيش لاعب تالت — اختار كارت من كروتك يتبدّل باللي شفته');
    else App.toast('اختار كارت عند لاعب تالت — الكارت اللي شفته هيروح له وكارته يروح لصاحب الكارت');
  },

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
        <td><span style="display:inline-flex;gap:3px;flex-wrap:wrap">${hand.map(t => screwFace({ type: t }, 30)).join('')}</span></td>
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
