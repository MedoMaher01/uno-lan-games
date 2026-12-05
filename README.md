# 🎮 LAN Games — UNO Show 'Em No Mercy + Mafia + سكرو (Screw)

Three multiplayer party games on **one local server**, playable on Android (Chrome)
and iPhone (Safari) with **zero internet** — everyone connects to the same
Wi-Fi or mobile hotspot as the host laptop.

ثلاث ألعاب جماعية على سيرفر محلي واحد — بدون إنترنت نهائياً. كل اللاعبين يتصلون
بنفس شبكة الواي فاي أو الهوت سبوت من هواتفهم (أندرويد وآيفون).

---

## ▶️ How to run / طريقة التشغيل

**الطريقة الأساسية — من غير npm ومن غير تثبيت أي حاجة:**
المشروع نفسه **صفر اعتماديات** (Node.js built-ins بس — مفيش `node_modules`
ولا أي مكتبات خارجية). نزّل السورس زي ما هو ودوس على **`start.bat`** مرتين —
خلاص، السيرفر اشتغل. أو من التيرمينال: `node server/server.js`.
مفيش أي خطوة تثبيت: لا `npm install` ولا غيره.

**Main way — no npm, nothing to install:** the source itself is
**zero-dependency** (Node.js built-ins only — no `node_modules`, no external
packages). Download it as-is and double-click **`start.bat`**, or run
`node server/server.js`. There is no install step at all.

**No Node on the laptop at all?** Use the Portable build instead: it carries
its own Node runtime (`node.exe`) next to the same zero-dependency source —
extract it and double-click **`start.bat`**.

The terminal prints the join address, e.g.:

```
📱  Players join at:  http://192.168.1.5:3000
```

1. Connect the host laptop and **all phones to the same Wi-Fi / hotspot**
   (the host laptop can be the hotspot, or one phone can host the hotspot).
2. Each player opens the printed URL in their phone browser — or scans the
   **QR code** shown on the lobby screen.
3. The host creates a room (UNO, Mafia or Screw), everyone joins with the
   4-letter room code, and the host presses **Start Game**.

Players can lock their phones or switch tabs safely: the game automatically
reconnects and restores each player's exact seat and hand
(a persistent `playerToken` is kept in `sessionStorage`).

**Tests (dev only):** `node --test tests/*.test.js` (59 unit/simulation tests) · **Smoke test:** `node scripts/smoke.js`

---

## 🃏 Game 1 — UNO Show 'Em No Mercy (exact official rules)

- **Exact 168-card deck** — per color: two of every number 0–9 (yes, **two 0s**),
  Skip ×3, Reverse ×3, Draw Two ×3, colored Draw Four ×2, Skip Everyone ×2,
  Discard All ×3; plus Wild Reverse Draw 4 ×8, Wild Color Roulette ×8,
  Wild Draw 6 ×4, Wild Draw 10 ×4.
- **The Mercy Rule:** any player reaching **25+ cards is knocked out instantly**,
  even in the middle of drawing. Their cards are set aside (and reshuffled in
  only if the draw pile runs out). Last player standing wins the round.
- **Mandatory escalating stacking:** a draw penalty can only be answered with a
  draw card of **equal or higher** value (+2 → +2/+4/+6/+10, but +6 → only +6/+10).
  Otherwise you draw the whole accumulated stack and lose your turn.
- **Draw until you can play:** no playable card? Keep drawing one by one until
  you find one — it is played immediately.
- **7–0 swaps:** playing a **0** rotates *everyone's* hand in the play direction;
  playing a **7** forces a hand swap with a player of your choice.
- **Skip Everyone** = play again immediately. **Discard All** sweeps every other
  card of that color out of your hand with it.
- **Wild Reverse Draw 4** reverses direction, picks the color, and drops +4 on
  the next player in the new direction — and in a **2-player game it rebounds
  onto the player who played it**.
- **Wild Color Roulette** cannot be stacked: the next player reveals cards one
  by one until they draw the chosen color (wilds don't count) and keeps them all.
- **UNO! / Catch:** play down to 1 card without calling UNO and any opponent can
  hit **CATCH!** before the next turn begins — you draw 2 penalty cards.
- **Scoring:** numbers = face value, Skip/Reverse/+2 = 20, colored +4 /
  Skip Everyone / Discard All = 30, all Wilds = 50, plus **+250 per Mercy
  knockout**. Modes: **Single Round** or **Match to 1000 points**.
- 2–15 players, optional 🤖 AI bots to fill seats. All logic is validated on the
  server; each phone only ever receives its own cards.
- Mobile UI: live `STACK: +N` warning badge, pulsing red **Mercy danger meter**
  at 20–24 cards, knockout → spectator mode, animations for Roulette / 7-swap /
  0-rotation / Discard All / knockout, and synthesized Web Audio sound effects
  (no audio files) with a mute toggle.

## 🌙 Game 2 — Mafia, Mohamed Adnan style (ستايل محمد عدنان)

Ahmed asked for "the Mafia game the YouTuber **Mohamed Adnan** plays". Research
(his TikTok/YouTube descriptions, e.g. «أقوى لعبة مافيا على اليوتيوب العربي» —
14-player sessions with fellow Arab YouTubers such as أبو فله وأسامة مروة) shows
the classic big-group social-deduction format with a narrator, which is what is
implemented here — **the app itself is the narrator (الراوي)**, so nobody has to
sit out:

- **Roles (secret on each phone):** مافيا **Mafia**, 🎩 **زعيم المافيا Godfather**
  (the Arabic version's twist: the Detective sees him as *innocent*),
  💉 **الدكتور Doctor** (saves one player per night — never the same player two
  nights in a row), 🕵️ **المحقق Detective** (investigates one player per night:
  Mafia or innocent), 🧑‍🌾 **مواطن Citizen**. Mafia teammates know each other.
- **Night:** mafia secretly pick a victim on their phones → doctor picks who to
  protect → detective picks who to investigate (result delivered privately).
- **Dawn:** the app announces who died (and reveals their role) — or that the
  doctor saved the victim.
- **Day:** discussion timer (45–120 s, host-configurable), then everyone votes
  on their phones; the plurality target is eliminated and their role revealed
  (a tie eliminates nobody). Dead players become spectators.
- **Winning:** citizens win when all mafia are eliminated; mafia win when they
  equal/outnumber the town. 5–15 players. Full Arabic UI.

Sources: Mohamed Adnan's Mafia video descriptions (tiktok.com/@mohdadnan23,
«أقوى لعبة مافيا على اليوتيوب العربي! الجزء الثالث — 14 لاعب»), and the classic
Arabic Mafia role set as documented on sahra.games/mafia and the «مافيا - لعبة
الأدوار الجماعية» app (مافيا / دكتور / محقق / مواطن / عرّاب).

---

## 🃏 Game 3 — سكرو (Screw), Yahya Azzam's game

The Egyptian card game from Yahya Azzam's YouTube channel: 4 face-down cards
each, you may **peek at only 2** at the start, and the lowest hand total wins
the round. Full researched rules: `~/workspace/screw-research/RULES-SPEC.md`
(in the research folder, not the app bundle).

- **Peek = see ONCE, then the card flips back.** Every look in the game —
  the initial 2-card peek, 7/8, 9/10, كعب داير, and the King Swap look —
  is delivered as a one-time private event to the looker only. Game state
  never stores who saw what: after the reveal moment the card renders
  face-down again with no marker. Memory is the game.
- **Drawn card faces, no emoji.** Card faces are inline SVG modeled on the
  real cards from the rules video: numbers 1–6 = white card + dark-navy
  circle, commands 7–10 = white card + teal circle, every command/special
  card carries an original pictogram + its Arabic name, the Red Screw is a
  red card with a drawn screw (25), the Green Screw a green «سكرو درايفر»
  card with a drawn screwdriver (0), and the back is dark navy with a
  subtle screw motif. Same art on the player UI, the host screen and the
  in-game guide.
- **2–10 players.** More than 4 players? The deck automatically doubles
  (two decks — «كوتشينتين», the show's own rule), unless the host customised it.
- **Five versions + a Custom mode, picked in the lobby** — each version
  with its own theme, sounds and extra cards:
  - 🃏 **Classic** — the original, with the **exact 57-card deck from the
    rules video** (numbers and 7–10 ×4, خد وهات ×4, كعب داير ×2, البصرة ×2,
    +20 ×4, −1 ×1, Red/Green Screw ×2 — no خد بس / كين سواب / على كيفك);
    a failed Screw call **doubles** your score.
  - 🥷 **Harami (الحرامي)** — the Thief card steals the Screw caller's round
    score, unless the caller guesses who holds it (a guess is mandatory).
    No doubling.
  - 🤝 **Saheb Sahebo (صاحب صاحبه)** — team play (4+ players): **Ping** skips
    one opponent, **Pong** skips two, so your teammate plays. No doubling.
  - 🦣 **Oscar (أوسكار)** — **Boom** 💣 (a mine: everyone else must throw a
    card), **Life Jacket** 🛟 (copies your lowest card — beware the +20!),
    and **Oscar's Scream** (annuls the whole round and re-deals).
  - 🌙 **Mesaharaty (المسحراتي — Ramadan)** — **Mesaharaty** 📣 (drawing it
    calls a forced Screw instantly), **Khashaf** 🥤 (draw 4, keep 1, return
    3), **Madfaa** 💥 (reveals all of a player's cards **publicly — they
    stay face-up to everyone, even after being swapped to another player,
    until the card is discarded**) — and the Thief is in the deck but
    **chained up**: it does nothing in Ramadan.
  - 🎛️ **Custom (التخصيص)** — a standalone sixth mode: the host builds the
    deck from the **full card pool** (every card type from all versions)
    with **completely free counts** (0 to any number). The deck is used
    exactly as built; the start is blocked with a clear message unless it
    holds at least 4×players + 1 cards.
- **Per-version deck tweaks:** in the lobby the host can include/exclude
  **every** card type of a version preset and set its copy count (0–20) —
  version presets are just the starting point.
- **Match target (الفورة):** cumulative rounds until someone's total reaches
  **50 or 100** (host picks; endless also available) — then the **highest**
  total loses the match («المسكرود») and the lowest wins.
- **The three turn options** from the show: draw from the deck (swap it in /
  throw it / activate its command), take the face-up discard, or **بصرة** —
  throw a hand card of the **same type** as the top discard (Red Screw ↔
  Green Screw also match). Commands only fire when drawn from the deck;
  a command held in hand is worth 10. **على كيفك** (the wildcard) can only
  copy a command already played that round, and **كين سواب (شوف وبدل)**
  works exactly like the show: look at one card (once), then the swap is
  **mandatory** — like it and it swaps with one of **your own** cards picked
  blind, or reject it and the **seen card itself** swaps with a card of a
  **third player** (your hand is not involved).
- Animations + WebAudio sound effects per version (card flips, peeks, swaps,
  the dramatic Screw call, the Boom blast) — 100% offline, and every card and
  version is explained in the in-game guide (📖 شرح الكروت).

---

## 📺 شاشة الهوست — Host Screen (with Mafia voice narration)

The laptop that runs the server can also act as the room's **big display** —
like the TV screen in Mohamed Adnan's sessions. It is a **spectator only**:
it never joins as a player and the server only ever sends it **public state**
(no hands, no secret roles — roles appear on it only after a player dies,
exactly what the room already knows).

**How to open it:**

1. Start the server (double-click `start.bat` in the portable build) and create a room from a phone as usual.
2. On the laptop, open **`http://localhost:3000/host`** in Chrome
   (or `http://<LAN-IP>:3000/host` from any other screen on the network).
   There is also a «📺 شاشة الهوست» link on the home screen and in the lobby.
3. Type the 4-letter **room code** and press **«اتصال بالغرفة»**.

**What it shows:**

- **UNO:** the top discard card, big; the most recently played cards; whose
  turn it is; every player's name + remaining card count; the pulsing
  `STACK +N` badge; Mercy-danger highlighting at 20–24 cards; knockout events
  as they happen; and the round/match result with the score table.
- **Mafia:** the current phase (night / dawn / discussion / voting), who is
  alive and who is dead, the dawn announcement, voting results, and the winner.
- **Screw:** the version banner, whose turn it is, each player's card count
  and cumulative score, the top discard (drawn face), any cards made public
  by **المدفع** shown face-up under their owner, a live event feed (Screw
  calls, basras, booms, cannon hits…), the round-end reveal with hands and
  scores, and the match result when the target is reached. Public info
  only — the server never sends the host screen any player's hidden cards.

**🎙️ Mafia voice narration (الراوي الصوتي):** press **«🔊 تفعيل الصوت»** once
(Chrome requires a click before any sound). From then on the host screen
narrates the night like a human game host, in Arabic: night falls
(«الليل جه… كله ينام»), the mafia wakes, the doctor wakes, the detective
wakes, the morning result (who died — or «محصلش حاجة الليلة دي»), the voting
result («القرية قررت إعدام…»), and the winner. A **mute button** appears next
to it. The narration uses the browser's built-in `speechSynthesis` — still
100% offline, no audio files. UNO stays visual-only.

> **Caveat — Arabic voices on Windows:** the narration picks an Arabic voice
> automatically if the system has one. Windows ships Arabic voices only if the
> Arabic language pack is installed (Settings → Time & Language → Language →
> Add **العربية**; e.g. *Microsoft Salma* / *Microsoft Hamed*). Microsoft Edge
> usually has Arabic voices built in. If no Arabic voice exists, the default
> voice reads the Arabic text with `ar-EG` pronunciation hints — understandable
> in a pinch, but installing the language pack (or using Edge) sounds far
> better. The one-time install needs internet; the game itself never does.

---

## 📁 Project layout

```
server/server.js   Zero-dependency HTTP + WebSocket server (Node built-ins), LAN IP detection, rooms, bot driver, phase timers, host-screen watchers
server/ws-mini.js  Minimal RFC 6455 WebSocket implementation on http/net/crypto (replaces the `ws` package)
engine/uno.js      Pure No Mercy rules engine (168 cards, all edge cases) + publicState() for the host screen
engine/mafia.js    Pure Mafia engine (roles, night/day flow, win detection) + publicState() for the host screen
engine/screw.js    Pure Screw engine (5 versions + custom mode, deck-config driven, 2–10 players) + publicState() for the host screen
public/            Mobile-first frontend (vanilla HTML/CSS/JS, SVG cards, Web Audio SFX)
public/host.html   📺 Host display screen (شاشة الهوست) — big spectator view + Arabic voice narrator (js/host.js)
tests/             node:test suites — No Mercy + Mafia + Screw edge cases and full-game simulations
scripts/smoke.js   End-to-end WebSocket smoke test against a real server
```

## 📝 Notes / simplifications vs. the original spec

- The frontend is **vanilla HTML/CSS/JS** (explicitly allowed by the spec)
  instead of React/Vite — fewer moving parts, and plain
  `node server/server.js` runs it with no build step on any laptop.
- The whole server is **zero-dependency**: HTTP static serving, the
  WebSocket protocol (`server/ws-mini.js`, written from RFC 6455) — all on
  Node built-ins. Nothing to install, ever.
- The QR code is generated **in the browser** by the vendored
  `qrcode-generator` library (MIT, © Kazuhiko Arase) in
  `public/js/vendor/` — still 100% offline at runtime; nothing is fetched
  externally.
- If the flipped starting card is Discard All or Skip Everyone, it has no
  first-player effect (there is nothing to discard / nobody to skip yet);
  flipped Skip / Reverse / +2 / +4 do affect the first player as specified.
- When a player's last card is a draw or roulette card, the victim still draws
  before scoring (classic UNO scoring behaviour); a last-card 7 or 0 resolves
  its swap/rotation first, so it does not instantly win.
- Mafia night steps auto-advance after 90 s with a random legal choice for
  anyone who didn't act, and voting auto-resolves after 75 s, so a stalled
  phone never freezes the party.
