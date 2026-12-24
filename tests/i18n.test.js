'use strict';
/* Node tests for public/js/i18n.js — no browser: the file is loaded in a
 * vm with tiny DOM/localStorage/MutationObserver stubs. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'i18n.js'), 'utf8');
const FSI = '\u2068';
const PDI = '\u2069';
const strip = (s) => String(s).replace(/[\u2068\u2069]/g, '');

/* ---------- tiny fake DOM ---------- */
function textNode(value) {
  return { nodeType: 3, nodeValue: value, parentNode: null, childNodes: [] };
}
function element(tag, children = [], attrs = {}) {
  const el = {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    childNodes: [],
    parentNode: null,
    attributes: { ...attrs },
    style: {},
    id: attrs.id || '',
    _text: '',
    _listeners: {},
    appendChild(child) {
      child.parentNode = el;
      el.childNodes.push(child);
      return child;
    },
    setAttribute(name, value) {
      el.attributes[name] = String(value);
      if (name === 'id') el.id = String(value);
    },
    getAttribute(name) {
      return Object.prototype.hasOwnProperty.call(el.attributes, name)
        ? el.attributes[name] : null;
    },
    addEventListener(type, fn) { (el._listeners[type] ||= []).push(fn); },
    click() { (el._listeners.click || []).forEach((fn) => fn()); },
  };
  Object.defineProperty(el, 'textContent', {
    get() {
      if (el.childNodes.length) {
        return el.childNodes.map((c) => (c.nodeType === 3 ? c.nodeValue : c.textContent)).join('');
      }
      return el._text;
    },
    set(v) { el._text = String(v); el.childNodes = []; },
  });
  children.forEach((c) => el.appendChild(typeof c === 'string' ? textNode(c) : c));
  return el;
}
function findById(node, id) {
  if (!node || node.nodeType !== 1) return null;
  if (node.id === id) return node;
  for (const c of node.childNodes) {
    const hit = findById(c, id);
    if (hit) return hit;
  }
  return null;
}

function loadI18N({ stored = null, withHeader = true, bodyChildren = [] } = {}) {
  const storage = new Map(stored ? [['lanGamesLang', stored]] : []);
  const events = [];
  const observers = [];
  const header = withHeader ? element('header', [], { id: 'topbar' }) : null;
  const body = element('body', [...(header ? [header] : []), ...bodyChildren]);
  const documentElement = element('html', [body]);
  const document = {
    readyState: 'complete',
    documentElement,
    body,
    createElement: (tag) => element(tag),
    getElementById: (id) => findById(documentElement, id),
    querySelector: (sel) => (sel === '#topbar' || sel === 'header' ? header : null),
    addEventListener: () => {},
  };
  class FakeMutationObserver {
    constructor(cb) { this.cb = cb; observers.push(this); }
    observe() {}
    disconnect() {}
  }
  class FakeCustomEvent {
    constructor(type, opts) { this.type = type; this.detail = opts && opts.detail; }
  }
  const sandbox = {
    console,
    document,
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
    },
    MutationObserver: FakeMutationObserver,
    CustomEvent: FakeCustomEvent,
    dispatchEvent: (e) => { events.push(e); return true; },
    addEventListener: () => {},
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(SRC, sandbox, { filename: 'i18n.js' });
  return { I18N: sandbox.I18N, sandbox, document, documentElement, body, header, storage, events, observers };
}

/* ---------- pure translation ---------- */

test('translateText: exact UI phrases', () => {
  const { I18N } = loadI18N();
  assert.equal(I18N.translateText('العبوا مع بعض.'), 'Play together.');
  assert.equal(I18N.translateText('⚙️ إعدادات اللعبة'), '⚙️ Game settings');
  assert.equal(I18N.translateText('👥 اللاعبين في الغرفة'), '👥 Players in the room');
  assert.equal(I18N.translateText('↩️ ارجع للوبي'), '↩️ Back to lobby');
  assert.equal(I18N.translateText('🎨 الرسام الدخيل'), '🎨 The Imposter Artist');
  assert.equal(I18N.translateText('تايمر التصويت (ثواني، 0 = من غير):'),
    'Voting timer (seconds, 0 = off):');
  assert.equal(I18N.translateText('عدد الراوندات:'), 'Number of rounds:');
  assert.equal(I18N.translateText('  دورك  '), '  Your turn  ');
});

test('translateText: templates with Arabic/English names and numbers', () => {
  const { I18N } = loadI18N();
  const cases = [
    ['⏳ دور أحمد…', '⏳ أحمد’s turn…'],
    ['⏳ دور Ahmed…', '⏳ Ahmed’s turn…'],
    ['👑 سارة كسبت الجيم!', '👑 سارة won the game!'],
    ['👑 Ahmed كسب الجيم!', '👑 Ahmed won the game!'],
    ['🏆 محمد كسب الراوند +100', '🏆 محمد won the round +100!'],
    ['🃏 خالد سحب +4', '🃏 خالد drew +4'],
    ['💀 عمر مات', '💀 عمر died'],
    ['🚪 ليلى خرجت من اللعبة', '🚪 ليلى left the game'],
    ['🤖 يوسف فصل — بوت كمّل مكانه', '🤖 يوسف disconnected — a bot took their place'],
    ['راوند 2/5 · الهدف 101 نقطة', 'Round 2/5 · target 101 points'],
    ['جولة 3 من 5 · أحياء: 4', 'Round 3 of 5 · alive: 4'],
    ['3 لـ8 لاعبين', '3–8 players'],
    ['5 نقطة', '5 points'],
    ['🎮 17 لعبة', '🎮 17 games'],
    ['🗳️ صوّتت على سارة — مستنيين باقي الأصوات…',
      '🗳️ You voted for سارة — waiting for the other votes…'],
    ['مستنيين الهوست يبدأ الراوند اللي بعده…',
      'Waiting for the host to start the next round…'],
    ['العقاب وقع على مريم!', 'The punishment landed on مريم!'],
    ['تشيل أحمد من الغرفة؟', 'Remove أحمد from the room?'],
    ['الفريق أ يكسب', 'Team A wins'],
    ['⏰ تايمر السؤال (ث، 0=من غير) 30', '⏰ question timer (s, 0=off) 30'],
    ['🚌 أتوبيس كومبليت — جولة 2 من 5 · الحرف «ب»',
      '🚌 Bus Complete — round 2 of 5 · the letter «ب»'],
  ];
  for (const [ar, en] of cases) {
    assert.equal(strip(I18N.translateText(ar)), en, ar);
  }
  // Names inside templates are bidi-isolated.
  assert.ok(I18N.translateText('⏳ دور أحمد…').includes(FSI + 'أحمد' + PDI));
  assert.ok(I18N.translateText('👑 Ahmed كسب الجيم!').includes(FSI + 'Ahmed' + PDI));
});

test('translateText: quoted answers/words and player names are not translated', () => {
  const { I18N } = loadI18N();
  assert.equal(
    strip(I18N.translateText('✅ جاوبت: «بيتزا بالأناناس» — مستنيين الباقيين…')),
    '✅ You answered: «بيتزا بالأناناس» — waiting for the others…');
  assert.equal(
    strip(I18N.translateText('🎯 ليلى خمّن: «القاهرة» — الحكم بيحكم…')),
    '🎯 ليلى guessed: «القاهرة» — the referee is deciding…');
  // A player literally named like a UI word stays verbatim when protected.
  assert.equal(strip(I18N.translateText('نقطة كسب الجيم!', ['نقطة'])),
    'نقطة won the game!');
  assert.equal(strip(I18N.translateText('نقطة', ['نقطة'])), 'نقطة');
  assert.equal(strip(I18N.translateText('⏳ دور حكم…', ['حكم'])), '⏳ حكم’s turn…');
  // Unknown Arabic (a bare name) passes through untouched.
  assert.equal(I18N.translateText('أحمد'), 'أحمد');
  // Bus letter options are single Arabic letters — never translated.
  assert.equal(I18N.translateText('و'), 'و');
  assert.equal(I18N.translateText('ث'), 'ث');
});

test('isolateNames: wraps names, never touches HTML tags/attributes', () => {
  const { I18N } = loadI18N();
  assert.equal(I18N.isolateNames('Ahmed كسب', ['Ahmed']), FSI + 'Ahmed' + PDI + ' كسب');
  assert.equal(
    I18N.isolateNames('<b title="Ahmed">Ahmed</b> و Sara', ['Ahmed', 'Sara']),
    '<b title="Ahmed">' + FSI + 'Ahmed' + PDI + '</b> و ' + FSI + 'Sara' + PDI);
  // Longest name first, no double isolation.
  const once = I18N.isolateNames('أحمد ماهر كسب', ['أحمد', 'أحمد ماهر']);
  assert.equal(once, FSI + 'أحمد ماهر' + PDI + ' كسب');
  assert.equal(I18N.isolateNames(once, ['أحمد ماهر']), once);
  assert.equal(I18N.isolateNames('نص عادي', []), 'نص عادي');
  assert.equal(I18N.isolateName('سارة'), FSI + 'سارة' + PDI);
});

/* ---------- language state / persistence / direction ---------- */

test('defaults to Arabic, rtl, button in topbar labelled English', () => {
  const { I18N, document, documentElement, header } = loadI18N();
  assert.equal(I18N.lang, 'ar');
  assert.equal(documentElement.lang, 'ar');
  assert.equal(documentElement.dir, 'rtl');
  const btn = document.getElementById('lanGamesLangBtn');
  assert.ok(btn, 'toggle button injected');
  assert.equal(btn.parentNode, header);
  assert.equal(btn.textContent, '🌐 English');
  assert.equal(I18N.t('دورك'), 'دورك'); // t() is identity in Arabic
});

test('setLang persists, flips dir, fires callback + event, toggle returns', () => {
  const { I18N, document, documentElement, storage, events } = loadI18N();
  const seen = [];
  const off = I18N.onChange((l) => seen.push(l));
  assert.equal(I18N.setLang('en'), 'en');
  assert.equal(I18N.lang, 'en');
  assert.equal(storage.get('lanGamesLang'), 'en');
  assert.equal(documentElement.lang, 'en');
  assert.equal(documentElement.dir, 'ltr');
  assert.equal(document.getElementById('lanGamesLangBtn').textContent, '🌐 عربي');
  assert.deepEqual(seen, ['en']);
  assert.ok(events.some((e) => e.type === 'lanGamesLangChange' && e.detail.lang === 'en'));
  assert.equal(I18N.t('دورك'), 'Your turn');
  assert.equal(I18N.setLang('fr'), 'en'); // invalid ignored
  off();
  assert.equal(I18N.toggle(), 'ar');
  assert.equal(storage.get('lanGamesLang'), 'ar');
  assert.equal(documentElement.dir, 'rtl');
  assert.deepEqual(seen, ['en']); // unsubscribed
  // Button click toggles too.
  document.getElementById('lanGamesLangBtn').click();
  assert.equal(I18N.lang, 'en');
});

test('stored English is applied on load', () => {
  const label = element('h2', ['👥 اللاعبين في الغرفة']);
  const { I18N, documentElement } = loadI18N({ stored: 'en', bodyChildren: [label] });
  assert.equal(I18N.lang, 'en');
  assert.equal(documentElement.dir, 'ltr');
  assert.equal(label.textContent, '👥 Players in the room');
});

test('floating button fallback: top corner, never bottom', () => {
  const { document, body } = loadI18N({ withHeader: false });
  const btn = document.getElementById('lanGamesLangBtn');
  assert.ok(btn);
  assert.equal(btn.parentNode, body);
  assert.equal(btn.style.position, 'fixed');
  assert.equal(btn.style.top, '10px');
  assert.equal(btn.style.bottom, undefined);
});

/* ---------- DOM translation & exact restore ---------- */

test('translateNode: text + attrs translated, data-no-i18n and input values untouched, Arabic restored exactly', () => {
  const title = element('h1', ['العبوا مع بعض.']);
  const nameInput = element('input', [], { placeholder: 'مثال: أحمد', title: 'اسمك' });
  nameInput.value = 'أحمد ماهر';
  const secret = element('div', ['الكلمة السرية: تفاحة'], { 'data-no-i18n': '' });
  const playerName = element('span', ['نقطة'], { 'data-player-name': '' });
  const status = element('p', ['⏳ دور أحمد…'], { 'aria-label': 'دور أحمد' });
  const { I18N } = loadI18N({ bodyChildren: [title, nameInput, secret, playerName, status] });

  I18N.setLang('en');
  assert.equal(title.textContent, 'Play together.');
  assert.equal(nameInput.getAttribute('placeholder'), 'e.g. Ahmed');
  assert.equal(nameInput.getAttribute('title'), 'Your name');
  assert.equal(nameInput.value, 'أحمد ماهر'); // values never touched
  assert.equal(secret.textContent, 'الكلمة السرية: تفاحة'); // question/word bank
  assert.equal(playerName.textContent, 'نقطة');
  assert.equal(strip(status.textContent), '⏳ أحمد’s turn…');
  assert.equal(strip(status.getAttribute('aria-label')), 'أحمد’s turn');

  I18N.setLang('ar');
  assert.equal(title.textContent, 'العبوا مع بعض.');
  assert.equal(nameInput.getAttribute('placeholder'), 'مثال: أحمد');
  assert.equal(nameInput.getAttribute('title'), 'اسمك');
  assert.equal(status.textContent, '⏳ دور أحمد…');
  assert.equal(status.getAttribute('aria-label'), 'دور أحمد');
});

test('dynamic content: observer translates added/changed nodes; restore uses the newest original', () => {
  const status = element('p', ['دورك']);
  const { I18N, body, observers } = loadI18N({ bodyChildren: [status] });
  I18N.setLang('en');
  assert.equal(status.textContent, 'Your turn');
  assert.equal(observers.length, 1);
  const notify = (muts) => observers[0].cb(muts);

  // App appends a fresh Arabic node while in English.
  const toast = element('div', ['👑 سارة كسبت الجيم!']);
  body.appendChild(toast);
  notify([{ type: 'childList', addedNodes: [toast] }]);
  assert.equal(strip(toast.textContent), '👑 سارة won the game!');

  // App rewrites an existing text node with new Arabic while in English.
  const node = status.childNodes[0];
  node.nodeValue = '💀 عمر مات';
  notify([{ type: 'characterData', target: node }]);
  assert.equal(strip(node.nodeValue), '💀 عمر died');

  // Our own write echoing back through the observer is ignored.
  notify([{ type: 'characterData', target: node }]);
  assert.equal(strip(node.nodeValue), '💀 عمر died');

  // Switching back restores the newest Arabic, not the stale first one.
  I18N.setLang('ar');
  assert.equal(node.nodeValue, '💀 عمر مات');
  assert.equal(toast.textContent, '👑 سارة كسبت الجيم!');
});

test('language can be switched back and forth repeatedly', () => {
  const label = element('p', ['👥 اللاعبين في الغرفة'], { title: 'اسمك' });
  const { I18N } = loadI18N({ bodyChildren: [label] });
  for (let i = 0; i < 3; i++) {
    I18N.setLang('en');
    assert.equal(label.textContent, '👥 Players in the room');
    assert.equal(label.getAttribute('title'), 'Your name');
    I18N.setLang('ar');
    assert.equal(label.textContent, '👥 اللاعبين في الغرفة');
    assert.equal(label.getAttribute('title'), 'اسمك');
  }
});

test('addTranslations extends the dictionary live', () => {
  const label = element('p', ['عبارة جديدة تماماً']);
  const { I18N } = loadI18N({ bodyChildren: [label] });
  I18N.setLang('en');
  I18N.addTranslations({ 'عبارة جديدة تماماً': 'A brand new phrase' });
  assert.equal(label.textContent, 'A brand new phrase');
  I18N.setLang('ar');
  assert.equal(label.textContent, 'عبارة جديدة تماماً');
});
