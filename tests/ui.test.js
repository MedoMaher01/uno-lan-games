'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('home: 17 game cards, header count dynamic from rendered cards', () => {
  const html = read('public/index.html');
  const cards = (html.match(/class="[^"]*game-card/g) || []).length;
  assert.equal(cards, 17, 'exactly 17 game cards rendered');
  assert.ok(html.includes('id="gamesCountChip"'));
  assert.ok(html.includes('17 لعبة'), 'static fallback already correct');
  assert.ok(!html.includes('14 لعبة'), 'stale 14 count gone');
  const app = read('public/js/app.js');
  assert.ok(app.includes("querySelectorAll('.game-card').length"), 'count derived from cards, cannot go stale');
  assert.ok(app.includes('gamesCountChip'));
});

test('home: new game buttons have real readable gradients (no empty rule)', () => {
  const css = read('public/css/style.css');
  for (const cls of ['basra-btn', 'shayeb-btn', 'ashak-btn']) {
    const m = css.match(new RegExp('\\.' + cls + ' \\{([^}]*)\\}'));
    assert.ok(m && /linear-gradient\(135deg, #[0-9a-f]{6}, #[0-9a-f]{6}\)/.test(m[1]),
      cls + ' has a dark gradient for white text: ' + (m && m[1]));
  }
  assert.ok(!/\.basra-btn, \.shayeb-btn, \.ashak-btn \{ \}/.test(css), 'old empty rule gone');
});

test('uno phone UI: colour picker for wilds only, not ordinary +4', () => {
  const uno = read('public/js/uno.js');
  const picker = uno.match(/if \(\[([^\]]+)\]\.includes\(card\.kind\)\) \{\s*\n\s*this\.pickColor/);
  assert.ok(picker, 'colour picker branch found');
  assert.ok(!picker[1].includes('draw4c'), 'ordinary +4 does not open colour picker');
  for (const wild of ['wildRev4', 'roulette', 'wild6', 'wild10'])
    assert.ok(picker[1].includes(wild), wild + ' still chooses colour');
  assert.ok(uno.includes('مات بـ${e.handCount} ورقة (${e.beforeCount}+${e.drawnCount})'),
    'knockout toast shows total as before+drawn');
});

test('host screen: persistent bottom report + add-bot + punishment banner', () => {
  const html = read('public/host.html');
  assert.ok(html.includes('id="hostReport"'), 'events report section exists');
  assert.ok(html.includes('id="hostReportList"'));
  assert.ok(html.includes('id="displayAddBotBtn"'), 'host display can add bots in lobby');
  assert.ok(html.includes('id="hostPunish"'));
  const host = read('public/js/host.js');
  assert.ok(host.includes('addReport'), 'report is fed from events');
  assert.ok(host.includes('مات بـ${e.handCount} ورقة (${e.beforeCount}+${e.drawnCount})'),
    'host report writes death total 24+10 style');
  assert.ok(host.includes("type: 'displayAddBot'"));
  assert.ok(host.includes('renderHostPunish'));
});

test('ashak phone UI: rank claims, pass button, pile-death vote', () => {
  const eg = read('public/js/egyptian.js');
  assert.ok(eg.includes('[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]'), 'rank claim buttons A..K');
  assert.ok(!eg.includes('نوع الإعلان'), 'suit claim wording gone');
  assert.ok(eg.includes("App.action('pass')"), 'pass button wired');
  assert.ok(eg.includes("App.action('votePile',{approve:true})"), 'vote approve wired');
  assert.ok(eg.includes("App.action('votePile',{approve:false})"), 'vote reject wired');
  assert.ok(eg.includes('عدّي دوري'));
});

test('lobby: punishment toggle/timing + domino bot + round caps present', () => {
  const html = read('public/index.html');
  for (const id of ['punishmentOptions', 'punishmentEnabledSelect', 'punishmentTimingSelect',
    'dominoMaxRoundsInput', 'basraRoundsInput', 'punishOverlay'])
    assert.ok(html.includes(`id="${id}"`), id + ' present');
  const dominoOpts = html.slice(html.indexOf('id="dominoOptions"'), html.indexOf('id="basraOptions"'));
  assert.ok(dominoOpts.includes('add-bot-btn'), 'domino lobby has add-bot button');
});

test('server: table-game bots + display bots + punishment orchestration wired', () => {
  const srv = read('server/server.js');
  assert.ok(srv.includes("case 'displayAddBot'"));
  assert.ok(srv.includes('TABLE_GAMES.includes(room.game)'), 'addBot allowed for every table game incl domino');
  assert.ok(srv.includes('submitPunishment') && srv.includes('forcePunishment') && srv.includes('continuePunishment'));
  assert.ok(srv.includes('beginBetweenPunishment'));
  assert.ok(srv.includes("case 'pass'") && srv.includes("case 'votePile'"));
});

test('⚡ secret powers: lobby toggle + two-round warning + notice for everyone', () => {
  const html = read('public/index.html');
  for (const id of ['powersOptions', 'powersEnabledSelect', 'powersLobbyNotice',
    'powersBar', 'powersOverlay', 'powersBox'])
    assert.ok(html.includes(`id="${id}"`), id + ' exists');
  assert.ok(html.includes('مود القوى السرية'), 'toggle named in the lobby');
  assert.ok(html.includes('محتاج راوندين على الأقل'), 'two-round warning shown');
  const app = read('public/js/app.js');
  assert.ok(app.includes('powersEnabled'), 'phone sends the toggle');
  assert.ok(app.includes('renderPowers'), 'private panel rendered');
  assert.ok(app.includes('choosePower') && app.includes('usePower') && app.includes('pickPower'));
  assert.ok(app.includes('forcePowers'), 'host can force-complete the choice');
  // Red line: the powers panel is at the top, never beside the draw pile.
  assert.ok(html.indexOf('id="powersBar"') < html.indexOf('id="screen-uno"'),
    'powers panel sits above the game screens, away from the draw pile');
  assert.ok(!html.includes('id="drawPile"') || html.indexOf('powersBar') < html.indexOf('drawPile'));
});

test('⚡ secret powers: host display toggle + generic banner/report only', () => {
  const html = read('public/host.html');
  assert.ok(html.includes('id="hostPowers"'), 'generic powers banner exists');
  const host = read('public/js/host.js');
  assert.ok(host.includes('dPowersEnabled'), 'display lobby toggle');
  assert.ok(host.includes('محتاجة راوندين على الأقل'), 'display two-round warning');
  assert.ok(host.includes('renderHostPowers'));
  assert.ok(host.includes('displayPowersForce'), 'display host can force-complete');
  assert.ok(host.includes('استخدم قدرته'), 'generic activation notice in feed/report');
  const i18n = read('public/js/i18n.js');
  assert.ok(i18n.includes('used their power'), 'generic notice translates');
  assert.ok(i18n.includes('Secret Powers mode'), 'lobby toggle translates');
  const server = read('server/server.js');
  assert.ok(server.includes('PowersSystem') && server.includes('powersPrivate')
    && server.includes('powersPublic'), 'server keeps private/public powers apart');
});
