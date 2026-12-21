# 🎮 LAN Games — UNO Show 'Em No Mercy + Mafia + Domino + Guessing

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
3. The host creates a room (UNO, Mafia or Domino), everyone joins with the
   4-letter room code, and the host presses **Start Game**.

Players can lock their phones or switch tabs safely: the game automatically
reconnects and restores each player's exact seat and hand
(a persistent `playerToken` is kept in `sessionStorage`).

**Tests (dev only):** `node --test tests/*.test.js` (72 unit/simulation tests) · **Smoke test:** `node scripts/smoke.js`

---

## 🃏 Game 1 — UNO Show 'Em No Mercy (exact official rules)

- **Deck modes (host picks in the lobby)** — Normal (168 cards, knockout at 25), **Double Deck ضعف الورق** (336 cards, knockout at 35), and **Custom مخصص**: the host freely sets how many deck copies and the knockout limit (technical ceilings only: 1000 copies = 168,000 cards, limit up to 100,000).
- **The reel UI (البكرة)** — player chips ride a horizontal reel and whoever's turn it is is **always centered** in the spotlight; the reel slides smoothly around them as the turn moves, next/previous (التالي/السابق) sit softly lit on the sides and swap on Reverse, and knocked-out players disappear from the reel until the round ends. Same reel on the host screen and on phones.
- **Room management** — the host can **kick** anyone **in the lobby only, before the game starts** (mid-game kicks are refused by the server; a kicked token can never rejoin), rename bots, and reorder seats in the lobby (seat order = play order). Everyone has a **Leave Room** button in the topbar, right next to the sound button (never near the draw buttons); if the host leaves, host duty passes to the next human. A disconnected player gets a short grace period to rejoin with their token (15s lobby / 30s in game); after that, lobby players are removed (and never start the game), a mid-UNO seat is taken over by a bot, and a mid-Mafia player is removed as dead.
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
  knockout**. Modes: **Single Round**, **Match to 1000 points**, or **Rounds** (host picks how many rounds; scores accumulate, a knocked-out player sits out that round only and returns next round, highest total wins).
- 2–15 players, optional 🤖 AI bots to fill seats. All logic is validated on the
  server; each phone only ever receives its own cards.
- Mobile UI: live `STACK: +N` warning badge, pulsing red **Mercy danger meter**
  within 5 cards of the knockout limit (20–24 normal, 30–34 double deck), knockout → spectator mode, animations for Roulette / 7-swap /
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

## 🁢 Game 3 — Domino, Egyptian style (دومينو مصري)

Classic double-six dominoes (28 tiles) for **2–4 players**, each on their own
phone with the chain mirrored on the host screen. Maro's house rules:

- **Deal:** 2 players = **7 tiles each** + the rest is the boneyard to draw
  from; 3 players = **9 each** and the blank **[0|0] is removed** from the
  set; 4 players = **7 each**.
- **One chain, two ends:** the first player lays a tile (holder of the
  highest double, e.g. [6|6], starts round 1); after that play continues
  from the **right end and the left end only** — a single line with two
  open ends and **no side branches / spinners, ever**. A tile must match
  the number on the end it is played on.
- **No playable tile?** Draw from the boneyard one tile at a time while it
  has tiles; with nothing to draw (or still nothing to play) the turn
  **passes**. Turn order is one fixed direction (seat order).
- **Round end:** emptying your hand wins the round; if the game **blocks**
  (nobody can play on either end) the **lowest pip total** left in hand
  wins, and an exact tie is a drawn round with no points. The **round
  winner starts the next round** and collects the **pips left in the
  losers' hands** as points.
- **Modes (host picks in the lobby):** **Rounds** (host sets how many
  rounds; scores accumulate, highest total wins) or **Points** (first to
  the host-set points target, default 100). Full Arabic UI; the draw/pass
  button sits alone at the bottom center, Leave stays in the topbar.

---

## 🖼️ Game 4 — Guessing (لعبة التخمين)

Each side holds a **secret picture** the other side must guess with yes/no
questions. **Solo** (1 vs 1) or **team** (team vs team), with exactly one
**referee** and any number of **spectators** — everyone picks their role
(لاعب / حكم / مشاهد) before the game starts.

- **Screens:** a player sees only the picture their opponent must guess
  (so they can answer); referee + spectators see both pictures and the
  full report on their phones; the **host display shows the report only —
  never the pictures or secret names** while a round is live.
- **Questions** are submitted in the app, **confirmed or rejected by the
  referee**, and logged in the report. The same question can never be
  asked twice (exact repeats are auto-rejected, paraphrases are the
  referee's call). The other side answers أيوه/لأ.
- **Guessing:** on your turn you may guess instead of asking. The host sets
  **how many final guesses each side gets per round** (e.g. 3 or 5) before
  the match. The referee judges. Correct ends the round: **100 − 5 per
  question you asked this round** (min 10). Wrong burns one guess and loses
  the turn; if both sides run out, the round ends with no winner.
- **Special cards (once per side per whole match):** 💡 force the opponent
  to give a written hint; 🔥 ask **3 questions in a row**.
- **Pressure timer:** if you stall, the referee starts a **5-second
  timer**; expiry loses your question and the turn passes. The referee can
  **pause and resume** it (e.g. while you are typing the question).
- **Rounds & categories:** host picks the number of rounds (scores
  accumulate, highest total wins) and one of **20 categories** (football,
  games, movies, series, anime, manhwa, songs & singers, politics, history,
  tech, public figures, food, tools, cars, trends, memes, chess, flags,
  historical figures, random) — **100+ per category, 2722 real pictures
  stored locally** in
  `public/guess-data/` — no internet needed at play time.

---

## 🔥 Game 5 — Hot Seat (الكرسي السخن — Who Said It / You're Out)

Every player holds a **secret word** (from the guessing-game bank, host
picks the category). One player sits in the **hot seat** while the
host-set timer runs; the others take turns interrogating them with
yes/no questions to deduce the word. **Lying is forbidden, evasion is
allowed** — the hot seat answers أيوه / لأ / مراوغة 🌀.

- **Roles:** player / spectator, referee **optional** (max one — judges
  guesses so synonyms count; without one the engine checks the name).
- **Screens:** the hot seat, referee and spectators see the word (+
  picture, name underneath); askers never do; the **host display shows
  the report + timer only — never the word** until the seat ends.
- **Guessing:** on your asking turn you may guess instead of asking —
  **one guess per asker per seat**. Correct: the hot seat is **OUT**
  (You're Out!) and you score **+50**. Wrong burns your guess.
- **Surviving:** timer expires with the word hidden = **+100** for the
  hot seat. The seat rotates through the living players; a full
  rotation is one round. **Last player still hidden wins**; if the
  host-chosen rounds finish first, highest score wins.
- Questions are logged in the report and may not repeat within a seat.

---

## 🃏 Game 6 — Drop a Card (نزّل كارت لو عليك — دسوت جانج)

Every player starts with **5 cards** (host can change it). Each round the
turn player calls **«نزّل كارت لو انت…»** + a personal situation — picked
from a ready-made bank of **300+ Egyptian-Arabic prompts** or typed by hand.
Every other player must declare:

- **«أنا»** — it applies to me: drop one card, then tell the story.
- **«مش عليّا»** — locked for the round, cannot be changed afterwards.

After each story the other players **vote**: convincing or not?
**Majority yes → the dropped card comes back. Otherwise (majority no, tie,
or no votes) → the card stays dropped.** Cards are the score: the game
ends when a player runs out of cards (checked after the round resolves, so
a convincing story can still save you), and **whoever is left with the most
cards wins** (tie at the top = draw).

- **Roles:** player / spectator (3+ players).
- **Timers:** optional story and vote timers (host-chosen, 0 = off);
  expiry advances to the vote / resolves with the votes cast. The host can
  pause/resume and force-advance a stuck phase.
- **Screens:** no secrets — phones and the host display all show the same
  report: prompt, declarations, stories, votes, cards left, round history.

---

## 🕵️ Game 7 — لا تنكشف (Don't Get Exposed)

Party game for **3–10 players**. Every round everyone gets the **same
question** except ONE player (المكشوف) who secretly gets a different,
closely-related one (e.g. majority: «مخلل على البيتزا؟», odd one:
«أناناس على البيتزا؟»). Everyone answers in short text; answers are
revealed **together** only after everybody answered. Then discussion and
a vote: who got the different question?

- **Scoring:** if the most-voted player (unique top) IS the odd one, they
  are exposed (انكشف 🚨) and every correct voter scores **+50**. If the
  vote lands on someone else, or ties, the odd one blended in and
  survives for **+100** — correct voters still get +50. The odd one votes
  too (never for themselves). Highest total after the host-chosen rounds
  wins.
- **Question bank:** 200 Arabic question pairs in 10 categories (food,
  daily habits, college/work, entertainment, travel, tech, sports,
  childhood memories, money, friends); the host picks a category or
  random. The odd one rotates every round.
- **Roles/timers:** player / spectator. Optional discussion and vote
  timers (host-chosen, 0 = off); the host can pause/resume and
  force-advance a stuck phase.
- **Screens:** the odd question and its owner are server-secret — never on
  the host display or other phones until the reveal, when both questions
  are shown. Spectators see no question until the reveal.

---

## 📺 شاشة الهوست — Host Screen (with Mafia voice narration)

The laptop that runs the server can also act as the room's **big display** —
like the TV screen in Mohamed Adnan's sessions. It is a **spectator only**:
it never joins as a player and the server only ever sends it **public state**
(no hands, no secret roles — roles appear on it only after a player dies,
exactly what the room already knows).

**How to open it:**

1. Start the server (double-click `start.bat` in the portable build).
2. On the laptop/TV, open **`http://localhost:3000/host`** in Chrome
   (or `http://<LAN-IP>:3000/host` from any other screen on the network).
3. **Create the room right from the display screen**: pick the game and the
   room opens on the big screen with QR + code; players join from phones.
   The display is controller + display only, never a player — it sets
   options, kicks in the lobby, starts the game, advances rounds and
   returns to the lobby. Creating a room from a phone still works as
   before: type the 4-letter **room code** on `/host` and press
   **«اتصال بالغرفة»** to mirror it.

**What it shows:**

- **Join QR code** — big in the middle of the lobby view, then a small
  corner badge during play, so anyone can scan the shared screen and join.
- **UNO:** the top discard card, big; the most recently played cards; whose
  turn it is; every player's name + remaining card count; the pulsing
  `STACK +N` badge; Mercy-danger highlighting at 20–24 cards; knockout events
  as they happen; and the round/match result with the score table.
- **Mafia:** the current phase (night / dawn / discussion / voting), who is
  alive and who is dead, the dawn announcement, voting results, and the winner.
- **Domino:** the whole chain big in the middle with both open ends labelled,
  whose turn it is, every player's tile count + score, the boneyard count,
  and the round/match result table (hands themselves are never shown).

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
engine/domino.js   Pure Egyptian Domino engine (double-six, two open ends, rounds/points modes) + publicState()
public/            Mobile-first frontend (vanilla HTML/CSS/JS, SVG cards, Web Audio SFX)
public/host.html   📺 Host display screen (شاشة الهوست) — big spectator view + Arabic voice narrator (js/host.js)
tests/             node:test suites — No Mercy + Mafia + Domino edge cases and full-game simulations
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
