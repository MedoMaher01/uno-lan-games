# 🎮 LAN Games — 17 party games on one local server

Seventeen multiplayer party games on **one local server**, playable on Android (Chrome)
and iPhone (Safari) with **zero internet** — everyone connects to the same
Wi-Fi or mobile hotspot as the host laptop.

17 لعبة جماعية على سيرفر محلي واحد — بدون إنترنت نهائياً. كل اللاعبين يتصلون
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
3. The host creates a room (any of the 17 games), everyone joins with the
   4-letter room code, and the host presses **Start Game**.

Players can lock their phones or switch tabs safely: the game automatically
reconnects and restores each player's exact seat and hand
(a persistent `playerToken` is kept in `sessionStorage`).

**Tests (dev only):** `node --test tests/*.test.js` (328 unit/simulation tests) · **Smoke test:** `node scripts/smoke.js`

---

## 🌐 Room controls — language, teams, hand order, switching games

- **Arabic/English per device:** the language toggle switches only that
  device's UI between Arabic and English (RTL/LTR), is saved in
  `localStorage`, and never affects another player or the host display.
  Home, lobby, every game UI, host screen, notifications, event report,
  error messages and the guide follow the recipient device's language.
  Player names stay exactly as written and are bidi-isolated; Arabic
  content banks (questions/prompts/words) remain Arabic content while the
  surrounding UI and notifications translate.
- **Teams are chosen inside the lobby:** before entering a room you only
  pick a role (player/referee/spectator, per game). Team A/B assignment
  happens in the lobby for team games; you can change your own team and
  the host (phone or display) can assign everyone's, bots included.
- **Manual hand ordering:** in UNO, Basra, Domino, Shayeb and Ashak the
  topbar **«ترتيب الإيد»** button (between sound and Leave Room — never
  near the UNO draw pile) opens edit mode: drag cards/tiles by touch or
  mouse, or use the arrows on each card. Tapping in edit mode never plays
  the card. The order is saved locally per player/game and survives
  draws, plays and reconnects; new cards append at the end and played
  cards disappear.
- **Switch game inside the room:** the host (phone or display screen) can
  switch games from the lobby without leaving or creating a new room —
  same code, same players. Roles/teams/options reset to the new game's
  defaults and are adjusted in the lobby. Bots stay only where supported
  and within the cap (excess bots are removed); if the humans exceed the
  new game's cap the switch is blocked with a clear message. No switching
  during play — lobby only, or after the match ends and you return to the
  lobby.

## 🃏 Game 1 — UNO Show 'Em No Mercy (exact official rules)

- **Dynamic decks (automatic floor + optional host increase)** — deck count scales with player count and can never go below the automatic floor: **2–6 players = 1 deck (168 cards), Mercy limit 25; 7–11 = 2 decks (336), limit 35; 12–15 = 3 decks (504), limit 45**. The host may add extra decks above the floor; the existing **Double Deck ضعف الورق** and **Custom مخصص** modes merge in as requests above the floor and can never drop below it (custom copies/limit are minimums against the floor; technical ceilings only: 1000 copies = 168,000 cards, limit up to 100,000). The lobby shows the host the effective deck count and why the automatic floor is what it is.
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
  the host-set points target, default 100 — with an optional host-set
  **round cap**: target or cap, whichever comes first). **Bots** play
  legal moves (heaviest playable tile, draw, pass) and finish matches;
  they can be added from the host phone or the display screen. Full
  Arabic UI; the draw/pass button sits alone at the bottom center,
  Leave stays in the topbar.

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

## 💡 Game 8 — إنسايت (Insight)

Party game for **3–10 players**, everything in Egyptian Arabic, three
host-chosen flows:

- **🎯 Classic (كلاسيك):** a chosen player is the subject; everyone answers
  a question about them («إيه فيلم فلان المفضل؟»), the subject secretly
  writes their own true answer, then picks the best/most convincing
  anonymous answer — its author scores **+100** (**+50 bonus** if it
  matches the subject's own answer).
- **🌑 Blackout (بلاك آوت):** everyone answers except one player, who
  picks the best answer (+100 to its author); then the **punishment
  wheel (عجلة العقوبات 🎡)** lands a playful punishment on a random
  answerer (not the winner) to perform in real life.
- **⚔️ Battle (باتل):** complete funny sentences, then vote for the best
  completion (no self-vote); top answer **+100**, tie +50 each.
- **Question modes** (classic/blackout): عادي / سبايسي (clean secrets &
  funny stories) / عميق / مجنون / مشاكل — 32 Arabic questions each
  (160 total), 40 battle sentences, 24 punishments.
- **Roles/timers:** player / spectator; optional answer and pick/vote
  timers; host can pause/resume and force-advance. Answers are anonymous
  while picking/voting; authors revealed after.

---

## 😉 Game 9 — غمزة (Wink Murder)

Party game for **5–15 players** (+ optional referee ⚖️ / spectators),
everyone on their own phone. Secret roles: host-chosen number of
**winking killers (القاتل الغمّاز)**, innocents, and an optional
**detective (المحقق)** who may secretly check one player per round.

- The killer winks at a victim **in real life**; the victim waits a few
  seconds, dies theatrically, and announces their own death in the app
  (or the host/referee announces it).
- **Accusations** from phones resolve immediately: accuse a killer and
  they are out (accuser **+50**); accuse an innocent and the **accuser**
  is out.
- Killers win when alive innocents <= alive killers, or the optional
  round timer expires (they survived); innocents win when every killer
  is out. Alive innocents **+100** on a win; alive killers **+100**
  (dead killers +50). Rounds + ranking, roles reshuffle each round.
- **Screens:** roles are server-secret — the host display shows
  alive/dead, accusations and timer only, never the killer until reveal.

---

## 🎨 Game 10 — الرسام الدخيل (Fake Artist)

Party game for **4–10 players** (+ spectators), everyone on their own
phone, following the hazerfazer.com/party rules. A secret word reaches
every player **except one imposter (الدخيل)** who sees «؟» instead — the
category is public, the word is not.

- **Drawing:** players take turns on **one shared canvas**, each in their
  own colour, drawing from their phone only on their turn; segments stream
  live to every phone and the host screen. Each turn has **very little
  ink** (a server-enforced maximum total line length — the segment is
  truncated at the limit and the turn ends). **Two drawing cycles**, then
  voting.
- **Voting & scoring:** everyone votes on the imposter (no self-vote).
  Correct voters **+50**. Caught imposter gets one last guess at the word
  (**+100** if right; the host can accept a near miss). Uncaught imposter
  survives for **+100**. Rounds + ranking, imposter reshuffles each round.
- **Word bank:** 192 drawable Arabic words in 8 categories (animals, food,
  places, objects, jobs/characters, nature, sport/play, transport/tech),
  written for this game — the source site's words live on its server
  behind paid/protected data, not in its public pages.
- **Screens:** the word and the imposter are server-secret — the host
  display shows the category, the live canvas and scores only, never the
  word until the reveal.

---

## 🚌 Game 11 — أتوبيس كومبليت (اسم حيوان جماد)

The classic Egyptian word game for **2–12 players** (+ optional referee
⚖️ / spectators), everyone on their own phone. A letter (random, or
host-chosen for the first round; different every round) and fields to
fill: اسم ولد، اسم بنت، حيوان، نبات، جماد، بلد/مدينة، أكلة، مهنة — the
host can toggle fields and add one custom field.

- First to finish presses **«أتوبيس كومبليت 🚌»** and stops the round for
  everyone (or the host timer ends it). Stopping with a missing/invalid
  field costs **5 points per such field**.
- **Scoring:** valid + unique **10**, valid but duplicated **5**,
  empty / wrong starting letter / rejected **0** (leading «ال» ignored;
  إ/أ/آ count as ا).
- **Review:** players object to doubtful answers (majority of the others
  objecting = rejected); the host / optional referee can judge any
  answer, final. Cumulative points + ranking across rounds.
- **Screens:** host display shows the letter, fields, timer, answer
  table and points.

---

## ⚔️ Game 12 — الكل ضد الكل (All vs All)

Speed trivia race for **2–16 players** (+ spectators), everyone on their
own phone, following the hazerfazer.com rules. The host picks one or more
categories, how many questions (**10 / 20 / 30**) and a per-question timer.
The **same question appears on every phone at the same moment** (and on the
host display); each player writes one short answer.

- **Scoring (speed):** correct answers are ranked by submission time.
  `points = max(100, 1000 − 75×(rank−1) − 5×floor(seconds after the first
  correct answer))` — the first correct answer always scores exactly
  **+1000**, later ones less by both rank and delay, any correct answer at
  least **+100**. Wrong/missing = 0. Rounds = number of questions.
- **Loose Arabic matching:** diacritics stripped, إ/أ/آ→ا, ة→ه, ى→ي,
  leading «ال» ignored per word, Arabic-Indic digits (٧) and Arabic number
  words (سبعة) match digits, and every question carries accepted synonyms.
  The host can accept a near miss after the reveal; round points are then
  recomputed by submission order.
- **Reveal & ranking:** when everyone answered or the timer expires, the
  answer is revealed with each player's answer, rank, time and points,
  plus the live overall ranking on phones and the host display.
- **Question bank:** 260 Arabic general-knowledge questions in 10
  categories (general, sports, geography, science, history, religion,
  movies, anime, video games, Egypt), written for this game — the source
  site's ~35k questions live on its server behind paid/protected data, not
  in its public pages.
- **Screens:** the answer is server-secret until the reveal — the host
  display shows the question, who answered, the timer and the live ranking.

---

## 🚫 Game 13 — ممنوع تجاوب متلي (Don't Answer Like Me)

Fast challenges for **2–16 players** (+ spectators), everyone on their own
phone. The host picks how many challenges and a fast per-challenge timer
(default 15s). The **same challenge appears on every phone at the same
moment** (and on the host display): a prompt/category plus one common
answer that is **forbidden** (e.g. «مشروب ساخن» — ممنوع «شاي كرك»). Each
player writes one different correct answer from the same category, locked.

- **Scoring (chosen here):** unique correct **+100**; the fastest unique
  correct gets a **+50 speed bonus** on top (+150 total); correct but
  duplicated with someone else **+25 each** (partial credit — thinking
  like someone else hurts but doesn't erase a right answer); the
  forbidden answer, a wrong answer or silence = 0. Rounds are host-chosen.
- **Loose Arabic matching:** diacritics stripped, إ/أ/آ→ا, ة→ه, ى→ي,
  leading «ال» ignored per word, spacing ignored, and every accepted /
  forbidden entry carries synonyms — duplicates are grouped by the
  canonical accepted entry, so بطاطس and بطاطا collide. The host can
  accept a near miss after the reveal (points, duplicate groups and the
  bonus are recomputed); the forbidden answer itself can never be accepted.
- **Reveal & ranking:** when everyone answered or the timer expires, all
  answers are revealed with verdicts — unique, who duplicated whom, who
  fell into the forbidden answer — plus the live overall ranking.
- **Challenge bank:** 164 Arabic challenges, each with a prompt, at least
  one forbidden answer and 10+ accepted answers (1,966 accepted entries),
  written for this game — the source videos' data is not available from
  any public source; nothing is scraped.
- **Screens:** the accepted list and submitted answers are server-secret
  until the reveal — the host display shows the challenge, the forbidden
  answer, who answered, the timer and the live ranking, and can create
  the room itself (QR for phones).

---

## 🎭 Game 14 — عامل حالك (Act Like You Know)

Face-to-face mimicry for **4–10 players** (+ spectators), from
hazerfazer.com/party. Every round one player is secretly **الممثل (the
actor)**: everyone else's phone shows the same secret mission card (a face /
fingers / gesture / number / pose to do instantly, in real life), while the
actor's card only says «إنت الممثل» — they do **not** know the mission and
must copy the others. When everyone tapped «جاهز» a **synced countdown**
runs on every phone and the host display; at zero everyone performs at the
same moment and holds the pose. Only after the performance is the mission
revealed to everyone. Discussion, then a vote on who the actor is:

- **Caught:** the unique top vote is the actor — round over. **Wrong
  accusation or tie:** a new mission with the **same actor**, up to **4
  missions** per round; surviving all 4 wins the actor the round.
- **Scoring (chosen here):** every player who voted for the actor in any of
  the round's votes scores **+50**, awarded once when the round ends so the
  score board never leaks who voted right mid-round; the actor surviving
  all 4 missions scores **+200**; a caught actor scores nothing. Rounds
  repeat with a new actor (never twice in a row when possible).
- **Answer types:** the host picks 😀 faces / ☝️ fingers / 🙌 gestures /
  🔢 numbers / 🧍 body poses or 🎲 random, plus rounds, countdown length,
  perform-hold seconds and discuss/vote timers.
- **Mission bank:** 150 Arabic missions (5 types × 30), each performable
  instantly, seated, in front of the group, with a specific side/number/
  detail the actor can get wrong while copying — written for this game;
  the source site's mission data is paid/server-side and was **not**
  scraped.
- **Screens:** the mission and the actor are server-secret — the host
  display shows the giant synced countdown, who is ready/voted, the vote
  tally between missions (never who voted for whom) and the scores, and
  can create the room itself (QR for phones).

---

## 🃏 Game 15 — بصرة (كوتشينة) Basra

The classic Egyptian «الكوتشينة» capture game for **2–12 players**
+ spectators + bots, in two lobby modes: **teams** (Team A vs Team B,
balanced as far as possible, play order alternates between the teams,
teams assigned in the lobby) or **free-for-all** (individual points).
Decks are dynamic: **one 52-card deck per 4 players automatically**
(1–4 players = 1 deck, 5–8 = 2, 9–12 = 3; crossing 4 players doubles
the decks with no host action) and the total can **never go below the
automatic floor** — the host may only add extra decks above it (extra
can be reduced back to zero). Four cards each, four face-up on the
الأرض, redeal 4 each until the shoe ends; the opening table never
holds a ولد or the كومي. The final partial deal is fair and documented:
when fewer than 4 cards per player remain, they are dealt one by one
in play order starting after the dealer until the shoe is empty, and
empty hands are skipped until every hand is empty. Bots play in both
modes and at large counts; round cap/target and the punishment system
work in both modes. A number card captures every same-rank table card
plus disjoint groups summing to its rank (Ace = 1; بنت/شايب capture
only their own rank and never enter sums). **الولد يقش** — a Jack
takes the whole table but never scores a بصرة; **7 الديناري
(الكومي)** takes the whole table and is a بصرة only when the table
is all number cards summing to ≤10. Emptying the table with one
non-Jack card is **بصرة +10**; leftovers go to the last capturer.
Scoring: card majority (more than half of **all** round cards, across
every deck) = 30 (an exact half split scores nobody), and
Ace/Jack/2♣/10♦ points count **per copy** in each deck: each Ace/Jack 1,
each 2♣ = 2, each 10♦ = 3, each بصرة +10; match to a host-chosen target
(default 101) with an optional host-set **round cap** — target or cap,
whichever first; an exact tie at the cap is a shared win. Rules follow the common Egyptian set (playqahwa.com,
cotshena.com). Capture previews glow on your phone; the host display
shows the public table, never hands.

---

## 👴 Game 16 — الشايب Shayeb

Egyptian Old Maid for **3–8 players** + spectators + bots: the three
other kings are removed, only **شايب الكبة (K♥)** stays in a 49-card
deck dealt out completely. Same-rank pairs are thrown face-up
automatically after the deal and every draw. On your turn you draw
one face-down card from the fanned hand of the player before you
(their hand is shuffled first); empty hands leave safely in finishing
order, and the last player holding one card holds الشايب and loses
the round. Points by finishing place (4 players: 300/150/75, loser
25 — the Jawaker scale, generalised); match over host-chosen rounds
(default 5).

---

## 🤥 Game 17 — أشك Ashak (cards + domino)

The Egyptian bluffing game for **3–8 players** + spectators + bots,
in two modes the host picks: **أشك كروت** (52 cards dealt out, the
claim is a **rank** A, 2–10, J, Q, K — suits/colours play no part; a
throw is honest only when every card is the claimed rank) and **أشك
دومينو** (28 double-six tiles dealt out, the claim is a number 0–6
and a tile is honest when either end shows it). The pile starter
throws face-down and announces the claim (cards 1–4, domino **1–7**
tiles); everyone after throws on the same claim, honestly or lying.
Instead of throwing, the next player may shout **«أشك!»** and flip
the last throw: a liar takes the whole pile and the challenger
starts a new pile; an honest thrower watches the challenger take it
and starts the new pile. A player may also **pass («عدّي دوري»)**
while the pile is non-empty (the pile starter must throw); if
everyone passes in a row since the last throw, a **unanimous vote**
decides whether the whole pile dies and is removed for good — if
anyone rejects, the pile stays and the player to move must throw or
challenge (no passing again until someone throws). Bots pass and
vote too. Emptying your hand only wins once the next player lets it
pass or challenges and finds you honest. Round winner +100, match
over host-chosen rounds (default 3). The domino mode applies the
same bluff to tiles (no published ruleset was found; the
number-claim/either-end rule is the natural analogue and is labelled
as such in the guide).

---

## 😈 Optional punishment system (table games)

UNO, Domino, Basra, Shayeb and Ashak have an **optional punishment
system** (lobby toggle, off by default) with a host-chosen timing:
**after every round** or **after all rounds**. Before the game every
human secretly adds a punishment from their phone, and after every
intermediate round everyone adds another — the pool accumulates all
match (bots add from a preset list of light punishments). The host
display only ever shows **who submitted and the count** — never the
contents or who wrote what, not even after a draw. Timing *after
every round*: the round loser (lowest round score / the game's
loser) draws a random punishment after each intermediate round, and
the drawn punishment leaves the pool. Timing *after all rounds*: no
intermediate execution, additions only. In the final round either
way, the overall loser with the **lowest total** draws one random
punishment from everything accumulated (this replaces any last-round
punishment — never two). **Bots add preset punishments but are never
executed on:** if a bot ties for lowest with humans, the random pick is
among the tied humans only (the tie and the tied bots are announced);
if a bot is the sole lowest — or every candidate is a bot — there is
**no execution that round/final**, a clear «loser is a bot» message is
shown, and nothing is drawn from the pool; with no human candidates
there is no execution either. An empty pool also skips execution with
a clear message; the host can force-continue if someone delays
submitting. Rounds are host-configurable in every table game (for
points-based Basra/Domino the rounds are a maximum cap — target or
cap, whichever first). Bots can be added in every table game from
the host phone **or from the display screen** while in the lobby,
and the host screen keeps a persistent **events report** at the
bottom (who drew, who died — UNO Mercy deaths state the total, e.g.
«مات بـ34 ورقة (24+10)», Roulette, 7/0 swaps, catches, leaves/bot
conversions). Ordinary coloured **+4** cards never offer a colour
choice; only wilds do (Wild Reverse +4, +6, +10, Color Roulette).

---

## ⚡ Secret Powers mode (optional — table games)

UNO, Domino, Basra, Shayeb and Ashak (cards + domino) have an
**optional Secret Powers mode** (lobby toggle on the host phone or the
display screen, off by default). Everyone sees in the lobby that the
mode is on — that is the group's consent — but each player's power or
handicap is secret on their own phone; the host display only ever
shows the generic stage. **It needs at least two rounds:** round 1 is
always clean (no powers, no handicaps). After each intermediate round
the ranking deals for the next round only — 1st secretly picks a
**large** power from 3 options, 2nd a **medium** from 2, middle ranks
get a random **small** power, and last place gets no power but a
**secret one-round handicap**. Ties share a level; if everyone ties,
nothing is dealt; Basra teams rank by team (members share the
level/handicap). Ranking per game: UNO winner then fewest points left
(eliminated last), Domino winner then fewest pips left, Basra highest
round score (team/FFA), Shayeb finishing order with the loser last,
Ashak winner then fewest items left.

The catalog is data-driven (`engine/powers.js`): **15 powers per table
game, 75 total** (5 large / 5 medium / 5 small each), mixing secret
information, actions and passive shields, every one really implemented
and exercised by tests — e.g. UNO wild-sense / peek-the-pile / stack
shield, Domino close-an-end / double hunter, Basra glimpse / capture
bonus / basra shield, Shayeb shayeb-sense / peek-a-position with a
locked fan / extra draw, Ashak truth-sense / challenge shield / free
pass. Handicaps: UNO +3 starting cards, Domino no doubles in the
first lap, Basra a 3-card first deal, Shayeb first pair held until
after the first turn, Ashak no challenging in the first lap. Balance:
large = once per round, medium = twice per round or once per lap,
small = once per lap (a lap = every active player has had a turn);
information powers work any time, actions only on the owner's turn,
passive shields trigger by themselves. Activation shows exactly one
generic notice — **«⚡ فلان استخدم قدرته» / “⚡ name used their
power”** — on phones, the host display and the event report, with no
power name, target or result; the private result reaches the owner
only. Powers/handicaps expire at round end, never accumulate, a new
match starts clean, and nothing is dealt after the final round. Bots
choose and use powers with simple safe rules and take handicaps
normally. With the punishment system enabled the between-round order
is fixed: punishment submission/reveal first, then the secret power
choice, then the next round; play is blocked server-side during
choice phases, and the host can force-complete a delayed choice.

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
