/* LAN Games — per-device Arabic/English UI language.
 *
 * Load BEFORE app.js / host.js (end of <body> is fine):
 *   <script src="/js/i18n.js"></script>
 *
 * It is fully self-contained: it injects its own 🌐 toggle button into
 * #topbar / .host-top / <header> (or a small floating top-corner button
 * when the page has no header — never at the bottom, so it can never sit
 * next to the UNO draw pile), persists the choice per device in
 * localStorage["lanGamesLang"] (default Arabic), flips <html lang/dir>,
 * and translates the DOM live via MutationObserver.
 *
 * Content that must NEVER be translated (question banks, secret words,
 * player answers, player names) should be marked by the integrating code
 * with data-no-i18n on the element or any ancestor, e.g.
 *   <div class="question" data-no-i18n>…</div>
 * Quoted «…» segments are also left untouched unless they are a known UI
 * phrase, and input/textarea values are never touched.
 *
 * API: window.I18N = { lang, setLang, toggle, t, translateText,
 *        translateNode, isolateNames, isolateName, onChange,
 *        addTranslations, dict }
 * Changing language fires window event "lanGamesLangChange"
 * (detail: {lang}) and any onChange callbacks.
 */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'lanGamesLang';
  var FSI = '\u2068'; // FIRST STRONG ISOLATE
  var PDI = '\u2069'; // POP DIRECTIONAL ISOLATE
  var ARABIC_RE = /[\u0600-\u06FF]/;

  /* ------------------------------------------------------------------ *
   * Dictionary: exact Arabic UI phrase -> English.
   * Also reused (longest-first, whole-word) for phrase substitution
   * inside longer sentences, so short entries double as vocabulary.
   * ------------------------------------------------------------------ */
  var DICT = {
    /* ---- home / hero ---- */
    'العبوا مع بعض.': 'Play together.',
    'من غير نت خالص.': 'No internet at all.',
    'نفس الواي فاي أو الهوت سبوت': 'Same Wi-Fi or hotspot',
    'كل واحد من موبايله': 'Everyone on their own phone',
    'اسمك': 'Your name',
    'مثال: أحمد': 'e.g. Ahmed',
    'عندك كود غرفة؟ ادخل على طول': 'Got a room code? Jump right in',
    'دخول ⬅': 'Join ⬅',
    'أو اعمل غرفة جديدة واختار لعبة 👇': 'Or create a new room and pick a game 👇',
    'في ألعاب الجمعات إنت:': 'In party games you are:',
    '🎤 لاعب': '🎤 Player',
    '⚖️ حكم': '⚖️ Referee',
    '👀 مشاهد': '👀 Spectator',
    'فريقك:': 'Your team:',
    '🅰️ الفريق أ': '🅰️ Team A',
    '🅱️ الفريق ب': '🅱️ Team B',
    'الفريق أ': 'Team A',
    'الفريق ب': 'Team B',
    'لازم الكل يكون متصل بـ': 'Everyone must be connected to the',
    'بتاع جهاز الهوست.': 'of the host device.',
    '📺 شاشة الهوست': '📺 Host screen',
    'شاشة عرض كبيرة للتلفزيون/اللابتوب': 'Big display screen for TV/laptop',
    '📖 شرح الألعاب': '📖 How to play',
    'قواعد كل لعبة وكروت UNO': 'Rules for every game and the UNO cards',
    '⬅ رجوع للعبة': '⬅ Back to the game',
    'Leave Room — اخرج من الغرفة': 'Leave Room',
    'تخرج من الغرفة؟ / Leave this room?': 'Leave this room?',
    'Enter your name first / اكتب اسمك أولاً': 'Enter your name first',
    'اكتب اسمك أولاً': 'Enter your name first',
    '17 لعبة جماعية على الشبكة المحلية: UNO ومافيا ودومينو وتخمين وغيرها — بدون إنترنت.':
      '17 party games on your local network: UNO, Mafia, Dominoes, guessing and more — no internet.',
    'LAN Games — 17 لعبة جماعية على نفس الواي فاي، بدون نت':
      'LAN Games — 17 party games on the same Wi-Fi, no internet',
    '🎮 17 لعبة': '🎮 17 games',

    /* ---- categories & game cards ---- */
    '🏆 كلاسيكيات الطاولة': '🏆 Table classics',
    'الألعاب المعروفة اللي الكل بيحبها': 'The well-known games everyone loves',
    '🕵️ تخمين وخداع': '🕵️ Guessing & bluffing',
    'واحد مخبي حاجة والباقي يكشفه': 'One person hides something, the rest expose them',
    '⚡ أسئلة وسرعة': '⚡ Questions & speed',
    'فكّر بسرعة وجاوب قبل غيرك': 'Think fast and answer before everyone else',
    '💬 جمعات وحكايات': '💬 Gatherings & stories',
    'ضحك وأسئلة عن صحابك': 'Laughs and questions about your friends',
    '168 كارت، تكديس وخروج عند 25 كارت': '168 cards, stacking, out at 25 cards',
    'مافيا': 'Mafia',
    '🌙 مافيا': '🌙 Mafia',
    '🌙 لعبة المافيا': '🌙 Mafia',
    'ستايل محمد عدنان — راوي آلي وأدوار سرية': 'Mohamed Adnan style — auto narrator and secret roles',
    'دومينو مصري': 'Egyptian Dominoes',
    '🁢 الدومينو المصري': '🁢 Egyptian Dominoes',
    '🁢 دومينو': '🁢 Dominoes',
    'سلسلة واحدة بطرفين — راوندات أو نقط': 'One chain with two ends — rounds or points',
    'بصرة (كوتشينة)': 'Basra (cards)',
    '🃏 بصرة (كوتشينة)': '🃏 Basra (cards)',
    '🔥 بصرة': '🔥 Basra!',
    '🔥 بصرة! +10': '🔥 Basra! +10',
    'بصرة +10': 'Basra +10',
    'الكوتشينة المصرية — الولد يقش، الكومي، والبصرة بـ10': 'Egyptian cards — the Jack sweeps, the Komi, Basra is worth 10',
    'الشايب': 'The Jack (Old Maid)',
    '👴 الشايب': '👴 The Jack (Old Maid)',
    'ارمي الأزواج واسحب من اللي قبلك — اللي يفضل معاه الشايب يخسر': 'Drop pairs and draw from the player before you — whoever is left with the Jack loses',
    'أشك': 'Ashak (I Doubt It)',
    '🤥 أشك': '🤥 Ashak (I Doubt It)',
    '🤥 أشك (كروت ودومينو)': '🤥 Ashak (cards & dominoes)',
    'أشك كروت': 'Ashak cards',
    'أشك دومينو': 'Ashak dominoes',
    '🃏 أشك كروت — الإعلان برقم الكارت': '🃏 Ashak cards — declare by card rank',
    '🁢 أشك دومino — الإعلان بالرقم': '🁢 Ashak dominoes — declare by number',
    '🁢 أشك دومينو — الإعلان بالرقم': '🁢 Ashak dominoes — declare by number',
    'ارمي مقلوب وقول الرقم — صادق ولا كداب؟ كروت أو دومينو': 'Play face-down and call the number — honest or lying? Cards or dominoes',
    'لعبة التخمين': 'The Guessing Game',
    '🖼️ لعبة التخمين': '🖼️ The Guessing Game',
    '🖼️ تخمين': '🖼️ Guessing',
    'خمّن الصورة بأسئلة أيوه/لأ — فردي أو تيم مع حكم': 'Guess the picture with yes/no questions — solo or teams with a referee',
    'الكرسي السخن': 'Hot Seat',
    '🔥 الكرسي السخن': '🔥 Hot Seat',
    'لا تنكشف': "Don't Get Caught",
    '🕵️ لا تنكشف': "🕵️ Don't Get Caught",
    'الكل يجيه نفس السؤال ما عدا واحد — اكشفوه من إجابته': 'Everyone gets the same question except one — expose them from their answer',
    'غمزة': 'Wink',
    '😉 غمزة': '😉 Wink',
    '😉 غمزة — القاتل الغمّاز': '😉 Wink — the winking killer',
    'القاتل الغمّاز': 'The winking killer',
    'قاتل غمّاز سري يغمز في الحقيقة — اتهموا بحذر': 'A secret killer winks in real life — accuse carefully',
    'الرسام الدخيل': 'The Imposter Artist',
    '🎨 الرسام الدخيل': '🎨 The Imposter Artist',
    'الكل يعرف الكلمة إلا رسام واحد — ارسموا بحبر قليل': 'Everyone knows the word except one artist — draw with little ink',
    'عامل حالك': 'Act Natural (Pretend)',
    '🎭 عامل حالك': '🎭 Act Natural (Pretend)',
    'مهمة سرية للكل ما عدا الممثل اللي بيقلد — اكشفوه': 'A secret mission for everyone except the actor copying them — expose them',
    'أتوبيس كومبليت': 'Bus Complete (Categories)',
    '🚌 أتوبيس كومبليت': '🚌 Bus Complete',
    '🚌 أتوبيس كومبليت — اسم حيوان جماد': '🚌 Bus Complete — name, animal, object…',
    'اسم حيوان جماد — حرف وخانات، أول واحد يخلص يوقف الجولة': 'Name-animal-object — a letter and fields; first to finish stops the round',
    'الكل ضد الكل': 'Everyone vs Everyone',
    '⚔️ الكل ضد الكل': '⚔️ Everyone vs Everyone',
    'نفس السؤال للكل في نفس اللحظة — أول إجابة صح +1000': 'Same question for everyone at the same moment — first correct answer +1000',
    'ممنوع تجاوب متلي': "Don't Answer Like Me",
    '🚫 ممنوع تجاوب متلي': "🚫 Don't Answer Like Me",
    'إجابة ممنوعة — الفريدة +100 والمكررة +25': 'One forbidden answer — unique +100, duplicate +25',
    'نزّل كارت لو عليك': 'Drop a Card If It’s You',
    '🃏 نزّل كارت لو عليك': '🃏 Drop a Card If It’s You',
    '🃏 نزّل كارت لو عليك — دسوت جانج': '🃏 Drop a Card If It’s You — Dasoot Gang',
    'موقف شخصي — اللي عليه ينزّل كارت ويحكي قصته': 'A personal situation — if it’s you, drop a card and tell your story',
    'إنسايت — Insight': 'Insight',
    '💡 إنسايت — Insight': '💡 Insight',
    '💡 إنسايت': '💡 Insight',
    'كلاسيك / بلاك آوت بعجلة عقوبات / باتل': 'Classic / Blackout with a punishment wheel / Battle',

    /* ---- lobby / generic ---- */
    '👥 اللاعبين في الغرفة': '👥 Players in the room',
    '⚙️ إعدادات اللعبة': '⚙️ Game settings',
    '(الهوست بس)': '(host only)',
    'الهوست بس': 'host only',
    '▶️ ابدأ اللعبة': '▶️ Start game',
    '+ ضيف بوت 🤖': '+ Add bot 🤖',
    '🤖 ضيف بوت': '🤖 Add bot',
    'اسم البوت الجديد:': 'New bot name:',
    '↩️ ارجع للوبي': '↩️ Back to lobby',
    '↩️ رجوع للوبي': '↩️ Back to lobby',
    '⏸️ وقّف التايمر': '⏸️ Pause timer',
    '▶️ كمّل التايمر': '▶️ Resume timer',
    '⏸️ التايمر واقف': '⏸️ Timer paused',
    '⏭️ كمّل المرحلة (هوست)': '⏭️ Skip this phase (host)',
    '⏭️ كمّل المرحلة': '⏭️ Skip this phase',
    '⏭️ الراوند اللي بعده': '⏭️ Next round',
    '▶ الراوند اللي بعده': '▶ Next round',
    '▶ الكرسي اللي بعده': '▶ Next chair',
    '⏭️ إنهاء الجولة (هوست)': '⏭️ End the round (host)',
    '⏭️ اكشف الإجابات (هوست)': '⏭️ Reveal answers (host)',
    '⏭️ اكشف الإجابة (هوست)': '⏭️ Reveal the answer (host)',
    '⏭️ كمّل من غير اللي اتأخر': '⏭️ Continue without whoever is late',
    '⏭️ كمّل من غير اللي اتأخر (هوست)': '⏭️ Continue without whoever is late (host)',
    '⏭️ عدّي الدور': '⏭️ Pass turn',
    'عدّي الدور': 'Pass turn',
    '✅ احسبها صح (هوست)': '✅ Mark it correct (host)',
    'تكمّل المرحلة دي يدوياً؟': 'Skip this phase manually?',
    '🏁 اللعبة خلصت!': '🏁 Game over!',
    '👑 خلص الجيم!': '👑 Game over!',
    '🤝 تعادل على القمة في النقط': '🤝 Tie at the top on points',
    '🤝 تعادل على القمة في عدد الكروت': '🤝 Tie at the top on card count',
    '🤝 الماتش خلص تعادل!': '🤝 The match ended in a tie!',
    '🤝 الماتش خلص تعادل في النقط': '🤝 The match ended tied on points',
    '🤝 تعادل في نهاية الراوندات — محدش كسب الجيم!': '🤝 Tie at the end of the rounds — nobody won the game!',
    '🤝 تعادل في الأصوات — لم يخرج أحد.': '🤝 Tie in the votes — nobody is out.',
    '📋 التقرير': '📋 Report',
    '📋 الأصوات والتقرير': '📋 Votes & report',
    '📋 الإجابات والترتيب': '📋 Answers & ranking',
    '📋 الإجابات والتقرير': '📋 Answers & report',
    '📋 تقرير الأسئلة': '📋 Questions report',
    '📋 تقرير الاستجواب': '📋 Interrogation report',
    '📋 تقرير الجولات والتصويت': '📋 Rounds & voting report',
    '📜 تقرير الأحداث': '📜 Events report',
    '📜 أحداث المدينة': '📜 City events',
    'الغرفة اتقفلت': 'The room was closed',
    'الهوست شالك من الغرفة 🚫': 'The host removed you from the room 🚫',
    'خرجت من الغرفة 🚪': 'You left the room 🚪',
    'غير متصل': 'Disconnected',
    'متصل': 'Connected',
    'بانتظار المضيف…': 'Waiting for the host…',
    '⏳ في انتظار أن يبدأ المضيف اللعبة…': '⏳ Waiting for the host to start the game…',
    '⏳ مستنيين الهوست يبدأ اللعبة…': '⏳ Waiting for the host to start the game…',
    'مستنيين الهوست يبدأ الراوند اللي بعده…': 'Waiting for the host to start the next round…',
    'في انتظار الهوست يبدأ الكرسي اللي بعده…': 'Waiting for the host to start the next chair…',
    'في انتظار الحكم يبدأ الراوند اللي بعده…': 'Waiting for the referee to start the next round…',
    '(إنت)': '(you)',
    'إنت': 'You',
    'أنا': 'Me',
    'لاعب': 'player',
    'مشاهد': 'spectator',
    'حكم': 'referee',
    'هوست': 'host',
    'الهوست': 'the host',
    'بوت': 'bot',
    'غرفة': 'Room',
    'إلغاء': 'Cancel',
    'تمام': 'OK',
    'أيوه': 'Yes',
    'لأ': 'No',
    '✅ أيوه': '✅ Yes',
    '❌ لأ': '❌ No',
    '✅ صح': '✅ Correct',
    '🎯 صح': '🎯 Correct',
    '🎯 صح!': '🎯 Correct!',
    '❌ غلط': '❌ Wrong',
    '⚖️ صح': '⚖️ Correct',
    '⚖️ غلط': '⚖️ Wrong',
    'نقطة': 'point',
    'نقط': 'points',
    'النقط:': 'Points:',
    'المجموع': 'Total',
    'راوند': 'round',
    'جولة': 'round',
    'الجولات:': 'Rounds:',
    'الراوندات:': 'Rounds:',
    'عدد الراوندات:': 'Number of rounds:',
    'عدد الجولات:': 'Number of rounds:',
    'عدد الأسئلة:': 'Number of questions:',
    'عدد التحديات:': 'Number of challenges:',
    'هدف النقط:': 'Points target:',
    'هدف النقط للجيم:': 'Game points target:',
    'المود:': 'Mode:',
    'الإعداد:': 'Setup:',
    'النسخة:': 'Version:',
    'بالراوندات': 'By rounds',
    'بالنقط': 'By points',
    '🔁 بالراوندات': '🔁 By rounds',
    '🏆 بالنقط — أول واحد يوصل للهدف': '🏆 By points — first to reach the target',
    '🔁 Rounds — عدد راوندات محدد': '🔁 Rounds — fixed number of rounds',
    'عشوائي': 'Random',
    '🎲 عشوائي': '🎲 Random',
    'كل الفئات': 'All categories',
    'الفئات (اختار واحدة أو أكتر — ولا واحدة = كل الفئات):': 'Categories (pick one or more — none = all categories):',
    'الفئات (ولا واحدة = الكل):': 'Categories (none = all):',
    'تصنيف الأسئلة:': 'Question category:',
    'تصنيف الكلمات:': 'Word category:',
    'تصنيف التخمين:': 'Guessing category:',
    'تايمر التصويت (ثواني، 0 = من غير):': 'Voting timer (seconds, 0 = off):',
    'تايمر المناقشة (ثواني، 0 = من غير):': 'Discussion timer (seconds, 0 = off):',
    'تايمر الإجابة (ثواني، 0 = من غير):': 'Answer timer (seconds, 0 = off):',
    'تايمر الاختيار/التصويت (ثواني، 0 = من غير):': 'Pick/vote timer (seconds, 0 = off):',
    'تايمر الحكاية (ثواني، 0 = من غير):': 'Story timer (seconds, 0 = off):',
    'تايمر دور الرسم (ثواني، 0 = من غير):': 'Drawing-turn timer (seconds, 0 = off):',
    'تايمر كل تحدي (ثواني، 0 = من غير):': 'Timer per challenge (seconds, 0 = off):',
    'تايمر كل سؤال (ثواني، 0 = من غير):': 'Timer per question (seconds, 0 = off):',
    'تايمر الجولة (ثواني، 0 = من غير — لو خلص القاتل نجا):': 'Round timer (seconds, 0 = off — if it runs out the killer survives):',
    'تايمر الكتابة (ثواني، 0 = من غير — بس «أتوبيس كومبليت» يوقفها):': 'Writing timer (seconds, 0 = off — only “Bus Complete” stops it):',
    'تايمر الكرسي (ثواني):': 'Chair timer (seconds):',
    'العد التنازلي (ثواني):': 'Countdown (seconds):',
    'وقت التنفيذ والثبات (ثواني):': 'Act-and-hold time (seconds):',
    'وقت النقاش (ثواني):': 'Discussion time (seconds):',
    'حد أقصى للراوندات': 'Max rounds',
    'حد أقصى للراوندات (0 = من غير حد — الهدف أو الحد أيهما أول):': 'Max rounds (0 = no limit — target or limit, whichever first):',
    'حد أقصى للراوندات (0 = من غير حد — هدف النقط أو الحد أيهما أول):': 'Max rounds (0 = no limit — points target or limit, whichever first):',
    'آخر راوند أياً كان التوقيت:': 'Last round regardless of timing:',
    'عدد التخمينات لكل طرف في الراوند:': 'Guesses per side per round:',
    'عدد القتلة الغمّازين:': 'Number of winking killers:',
    'محقق اختياري 🕵️ (يفحص لاعب واحد في السر كل جولة):': 'Optional detective 🕵️ (secretly checks one player each round):',
    'من غير محقق': 'No detective',
    '🕵️ في محقق': '🕵️ With a detective',
    'في محقق': 'With a detective',
    'نوع الإجابة:': 'Answer type:',
    'مود الأسئلة (كلاسيك/بلاك آوت):': 'Question mode (Classic/Blackout):',
    'حرف أول جولة (الباقي عشوائي من غير تكرار):': 'First-round letter (the rest random, no repeats):',
    'الخانات المفعّلة:': 'Enabled fields:',
    'خانة مخصصة إضافية (اختياري):': 'Extra custom field (optional):',
    '⭐ خانة مخصصة': '⭐ Custom field',
    'مثلاً: أغنية / فيلم / ماركة': 'e.g. song / film / brand',
    'كروت البداية لكل لاعب:': 'Starting cards per player:',
    'الخسارة عند:': 'You lose at:',
    'نسخ الكومة:': 'Deck copies:',
    'عادي — 168 كارت، خروج عند 25': 'Normal — 168 cards, out at 25',
    '🃏 المود العادي: 168 كارت — الخروج عند 25 كارت': '🃏 Normal mode: 168 cards — out at 25 cards',
    '🃏🃏 ضعف الورق — 336 كارت، خروج عند 35': '🃏🃏 Double deck — 336 cards, out at 35',
    '🃏🃏 مود ضعف الورق: 336 كارت — الخسارة عند 35 كارت': '🃏🃏 Double-deck mode: 336 cards — you lose at 35 cards',
    '🎛️ مخصص — حدد بنفسك': '🎛️ Custom — set it yourself',
    /* ---- ⚡ secret powers mode ---- */
    '⚡ مود القوى السرية (اختياري — ألعاب الطاولة):': '⚡ Secret Powers mode (optional — table games):',
    'من غير قوى سرية': 'No secret powers',
    '⚡ شغّال — قدرات سرية حسب ترتيب كل راوند': '⚡ On — secret powers by each round’s ranking',
    '⚡ من غير قوى سرية': '⚡ No secret powers',
    '⚡ مود القوى السرية شغال': '⚡ Secret Powers mode is on',
    '⚠️ المود ده محتاج راوندين على الأقل عشان يشتغل فعلياً: الراوند الأول من غير قوى، وبعده الترتيب يوزع قدرات سرية (الأول يختار قوة كبيرة، والأخير ياخد إعاقة سرية) للراوند اللي بعده بس. الكل يعرف إن المود شغال من اللوبي، لكن محدش يعرف قدرة أو إعاقة غيره.':
      '⚠️ This mode needs at least two rounds to actually work: round 1 has no powers, then the ranking deals secret powers (1st picks a large power, last gets a secret handicap) for the next round only. Everyone knows the mode is on from the lobby, but nobody knows anyone else’s power or handicap.',
    '⚡ مود القوى السرية شغال في الغرفة دي — الراوند الأول من غير قوى، وبعده كل واحد ياخد قدرة أو إعاقة سرية على تلفونه حسب ترتيبه. محتاج راوندين على الأقل عشان يبان تأثيره.':
      '⚡ Secret Powers mode is ON in this room — round 1 has no powers, then everyone gets a secret power or handicap on their own phone by ranking. It needs at least two rounds to matter.',
    '⚠️ القوى السرية محتاجة راوندين على الأقل: الراوند الأول من غير قوى، وبعده الترتيب يوزع قدرات سرية على التلفونات.':
      '⚠️ Secret powers need at least two rounds: round 1 has no powers, then ranking deals secret powers to the phones.',
    '⚡ القدرات السرية اتوزعت — كل لاعب يختار قدرته من تلفونه في السر':
      '⚡ Secret powers were dealt — each player picks their power secretly on their phone',
    '⚡ القدرات السرية اتوزعت — كل لاعب يختار من تلفونه (الشاشة مش شايفة مين خد ايه)':
      '⚡ Secret powers were dealt — each player picks on their phone (this screen never sees who got what)',
    '⚡ مود القوى السرية شغال — الراوند ده من غير قوى، التوزيع بعد الراوند حسب الترتيب':
      '⚡ Secret Powers mode is on — this round has no powers; they are dealt after the round by ranking',
    'استخدم قدرته': 'used their power',
    'القدرات السرية': 'Secret powers',
    'القوى السرية': 'Secret Powers',
    '😈 نظام العقاب (اختياري — ألعاب الطاولة)': '😈 Punishment system (optional — table games)',
    '😈 نظام العقاب (اختياري — ألعاب الطاولة):': '😈 Punishment system (optional — table games):',
    'من غير عقاب': 'No punishment',
    'قبل الجيم وبعد كل راوند وسيط كل لاعب يضيف عقاب في السر من تلفونه، والبول بيتراكم. العقاب المسحوب بيظهر للكل مع اسم الخسران، من غير اسم اللي كتبه.':
      'Before the game and after each intermediate round, every player secretly adds a punishment from their phone and the pool builds up. The drawn punishment is shown to everyone with the loser’s name, never the author’s.',
    'توقيت التنفيذ:': 'When punishments are carried out:',
    '🔁 بعد كل راوند — خسران الراوند، والنهائي للخسران العام': '🔁 After each round — the round loser, and a final one for the overall loser',
    '🏁 بعد كل الراوندات — الخسران العام بأقل مجموع': '🏁 After all rounds — the overall loser with the lowest total',
    'في عقاب — كل واحد يضيف عقاب في السر': 'Punishment time — everyone secretly adds a punishment',
    'كل لاعب يضيف عقاب في السر من تلفونه قبل ما نبدأ': 'Every player secretly adds a punishment from their phone before we start',
    'كل لاعب يضيف عقاب جديد في السر': 'Every player secretly adds a new punishment',
    'اكتب العقاب الأول 😈': 'Write the first punishment 😈',
    '😈 سلّم العقاب في السر': '😈 Submit punishment secretly',
    '✅ عقابك اتسلّم في السر. مستنيين الباقيين…': '✅ Your punishment was submitted secretly. Waiting for the others…',
    'عقاب عشوائي من البول السري — محدش يعرف مين كتبه': 'A random punishment from the secret pool — nobody knows who wrote it',
    'نفّذ العقاب في الحقيقة قدام القعدة 😈': 'Carry out the punishment in real life in front of everyone 😈',
    'تمام، شفت العقاب 😈': 'OK, I saw the punishment 😈',
    'البول فاضي — مفيش عقاب 😅': 'The pool is empty — no punishment 😅',
    'البول فاضي — مفيش عقاب المرة دي 😅': 'The pool is empty — no punishment this time 😅',
    '🎡 عجلة العقوبات لفت!': '🎡 The punishment wheel spun!',
    '🎡 عجلة العقوبات حسمت — نفّذوا العقاب!': '🎡 The punishment wheel has decided — carry out the punishment!',
    'عجلة العقوبات 🎡': 'Punishment wheel 🎡',
    '😈 عقاب الراوند': '😈 Round punishment',
    '🏁😈 العقاب النهائي': '🏁😈 Final punishment',

    /* ---- generic in-game status ---- */
    'دورك': 'Your turn',
    '🎯 دورك — اختار ورقة تنفع على طرف من الطرفين': '🎯 Your turn — pick a tile that fits either end',
    '🎯 دورك — مفيش ورقة تنفع، اسحب من اللي على جنب': '🎯 Your turn — no tile fits, draw from the boneyard',
    '🎯 دورك — مفيش ورقة تنفع ومفيش سحب، عدّي الدور': '🎯 Your turn — no tile fits and nothing to draw, pass',
    'مفيش ورقة تنفع؟': 'No tile fits?',
    '🂠 اسحب ورقة': '🂠 Draw a tile',
    'إيدك فاضية': 'Your hand is empty',
    'إيدك فاضية 🎉': 'Your hand is empty 🎉',
    'التصويت جارٍ…': 'Voting in progress…',
    '🗳️ وقت التصويت': '🗳️ Voting time',
    '🗳️ ابدأ التصويت الآن': '🗳️ Start voting now',
    '🗳️ صوّتت — مستنيين باقي الأصوات…': '🗳️ You voted — waiting for the other votes…',
    '🗳️ صوّتوا على أفضل إكمال!': '🗳️ Vote for the best completion!',
    '✔ صوّت': '✔ Vote',
    '🔫 صوّت': '🔫 Vote',
    '🤐 امتناع عن التصويت': '🤐 Abstain',
    '🤐 مجاوبش': '🤐 Didn’t answer',
    'صوّت على': 'Vote for',
    'الإجابة:': 'Answer:',
    '✅ اتكشفت الإجابة — شوف الترتيب!': '✅ Answer revealed — check the ranking!',
    '🏁 خلصت الأسئلة!': '🏁 Questions finished!',
    '🏁 خلصت التحديات!': '🏁 Challenges finished!',
    '🏁 النقط اتحسبت!': '🏁 Points counted!',
    '🏁 خلص الراوند — شوف النقط تحت': '🏁 Round over — see the points below',
    '🏁 الراوند خلص من غير فائز': '🏁 The round ended with no winner',
    '🏁 إنهاء الراوند': '🏁 End round',
    '🏆 الفائز:': '🏆 Winner:',
    '👑 الفائز بالجيم اتحدد من المجموع فوق': '👑 The game winner is decided by the totals above',
    'لسه أول جولة بتبدأ!': 'The first round is just starting!',
    'لسه أول سؤال بيبدأ!': 'The first question is just starting!',
    'لسه أول تحدي بيبدأ!': 'The first challenge is just starting!',
    'لسه مفيش جولات — أول موقف جاي!': 'No rounds yet — first situation coming up!',
    'لسه مفيش أسئلة': 'No questions yet',
    'لسه مفيش أسئلة — الاستجواب يبدأ!': 'No questions yet — let the interrogation begin!',
    '🤷 الجولة من غير فائز': '🤷 Round with no winner',
    '🤷 محدش جاوبها صح المرة دي': '🤷 Nobody got it right this time',
    '🤷 مفيش إجابة فريدة المرة دي': '🤷 No unique answer this time',
    'من غير فائز': 'No winner',
    '👀 إنت مشاهد — الإجابات والاختيار قدامك!': '👀 You’re spectating — the answers and the pick are in front of you!',
    '👀 إنت مشاهد — الإجابات والتصويت قدامك، والسؤال المختلف هيتكشف في الآخر!': '👀 You’re spectating — answers and voting are in front of you; the odd question is revealed at the end!',
    '👀 إنت مشاهد — التحدي والترتيب قدامك!': '👀 You’re spectating — the challenge and ranking are in front of you!',
    '👀 إنت مشاهد — التقرير والتصويت قدامك، استمتع بالقصص!': '👀 You’re spectating — the report and voting are in front of you, enjoy the stories!',
    '👀 إنت مشاهد — الجدول هيظهر في المراجعة!': '👀 You’re spectating — the table appears at review!',
    '👀 إنت مشاهد — السؤال والترتيب قدامك!': '👀 You’re spectating — the question and ranking are in front of you!',
    '👀 إنت مشاهد — الصور والتقرير قدامك، استمتع!': '👀 You’re spectating — the pictures and report are in front of you, enjoy!',
    '👀 إنت مشاهد — الكلمة والتقرير قدامك، استمتع بالاستجواب!': '👀 You’re spectating — the word and report are in front of you, enjoy the interrogation!',
    '👀 إنت مشاهد — اللاعبين بس اللي يضيفوا عقابات.': '👀 You’re spectating — only players add punishments.',
    '👀 إنت مشاهد — راقب الغمزات، والأدوار هتتكشف في آخر الجولة!': '👀 You’re spectating — watch for winks; roles are revealed at the end of the round!',
    '⚖️ إنت الحكم — راقب الغمزات واعلن موت اللي نسي يعلن': '⚖️ You’re the referee — watch the winks and announce deaths for whoever forgets',
    '⚖️ إعلان موت (هوست/حكم) للي نسي يعلن:': '⚖️ Announce a death (host/referee) for whoever forgot:',

    /* ---- UNO / table games ---- */
    'كومة السحب': 'Draw pile',
    'الكارت اللي على الطاولة': 'Card on the table',
    'اتجاه اللعب': 'Play direction',
    'اللون الحالي': 'Current color',
    'اختار اللون': 'Choose a color',
    'واختار اللون': 'and choose a color',
    'اسحب 2 — Draw Two': 'Draw Two',
    'اسحب 4 الملون — Draw Four': 'Colored Draw Four',
    'تخطي — Skip': 'Skip',
    'تخطي الجميع — Skip Everyone': 'Skip Everyone',
    'عكس الاتجاه — Reverse': 'Reverse',
    'الوايلد العكسي +4 — Wild Reverse Draw 4': 'Wild Reverse Draw 4',
    'روليت الألوان — Wild Color Roulette': 'Wild Color Roulette',
    'وايلد اسحب 6 — Wild Draw Six': 'Wild Draw Six',
    'وايلد اسحب 10 — Wild Draw Ten': 'Wild Draw Ten',
    'تخلّص من الكل — Discard All': 'Discard All',
    'الأرض': 'The table',
    'الأرض · الكومة': 'Table · pile',
    'على جنب': 'in the boneyard',
    'الطاولة فاضية': 'The table is empty',
    '🁢 الطاولة فاضية لسه': '🁢 The table is still empty',
    '🁢 لسه مفيش ورق على الطاولة': '🁢 No tiles on the table yet',
    'اليمين:': 'Right:',
    'الشمال:': 'Left:',
    'على اليمين': 'on the right',
    'على الشمال': 'on the left',
    'يمين وشمال': 'right and left',
    'تلعب على أنهي طرف؟': 'Play on which end?',
    'اختار رقم الإعلان': 'Choose the declared number',
    'اختار رقم الكارت اللي هتعلن بيه': 'Choose the card rank you will declare',
    'واعلن': 'and declare',
    'أشك!': 'I doubt it!',
    '🚩 اعترض': '🚩 Object',
    'صدّقته': 'I believe them',
    'الكومة': 'the pile',
    'كومة جديدة': 'a new pile',
    'مفيش كومة — اللي يبدأ يعلن ويرمي': 'No pile — whoever starts declares and plays',
    '✅ الكومة تموت': '✅ The pile dies',
    '❌ لأ، الكومة تفضل': '❌ No, the pile stays',
    '🗳️ الكل عدّى! صوّتوا: الكومة تموت وتتشال نهائياً؟ لازم الكل يوافق': '🗳️ Everyone passed! Vote: should the pile die and be removed for good? Everyone must agree',
    '😇 كان صادق! اللي شك شال الكومة': '😇 They were honest! The doubter takes the pile',
    '😇 طلع صادق واللي شك شال الكومة': '😇 They turned out honest and the doubter took the pile',
    '🚨 طلع كداب وشال الكومة': '🚨 They were lying and took the pile',
    '🚨 كداب فعلاً! شال الكومة': '🚨 Really lying! They took the pile',
    '❌ حد رفض موت الكومة — اللي عليه الدور لازم يرمي أو يقول أشك (مفيش تعدية تاني)': '❌ Someone refused to kill the pile — the player to move must play or call Ashak (no more passing)',
    '👴 الشايب: الأزواج بتترمي لوحدها، واسحب كارت مقلوب من اللي قبلك — اللي يفضل معاه شايب الكبة يخسر': '👴 The Jack: pairs drop automatically; draw a face-down card from the player before you — whoever is left with the Jack of Hearts loses',
    'شايب الكبة': 'Jack of Hearts',
    'شايب الكبة بس اللي في الكومة.': 'Only the Jack of Hearts is in the deck.',
    '2 لاعبين فردي، 4 شراكة (1+3 ضد 2+4).': '2 players solo, 4 in partnership (1+3 vs 2+4).',
    'الولد يقش': 'The Jack sweeps',
    'الولد': 'Jack',
    'البنت': 'Queen',
    'الشايب (الملك)': 'King',
    'آص': 'Ace',
    'بنت': 'Queen',
    'شايب': 'King',
    'هارت': 'Hearts',
    'ديناري': 'Diamonds',
    'تريفل': 'Clubs',
    'بستوني': 'Spades',
    '7 الديناري (الكومي)': '7 of Diamonds (the Komi)',
    'كارت': 'card',
    'كروت': 'cards',
    'ورقة': 'tile',
    'ورقات': 'cards',
    'الورق': 'the cards',
    'الأزواج:': 'Pairs:',
    'الأكل:': 'Capturing:',
    'البصرة:': 'Basra:',
    'البداية:': 'Start:',
    'التوزيع:': 'Dealing:',
    'الرمي:': 'Playing:',
    'السحب:': 'Drawing:',
    'الفوز:': 'Winning:',
    'الفوز والنقط:': 'Winning & points:',
    'الراوندات والفوز:': 'Rounds & winning:',
    'الخسارة والنقط:': 'Losing & points:',
    'النقاط:': 'Points:',
    'النقط بالسرعة:': 'Speed points:',

    /* ---- Mafia ---- */
    '🌙 أدوار المافيا': '🌙 Mafia roles',
    '🤫 الأدوار السرية': '🤫 Secret roles',
    'اضغط هنا لرؤية دورك — تأكد أن لا أحد ينظر إلى هاتفك!': 'Tap here to see your role — make sure nobody is looking at your phone!',
    '👆 اضغط للإخفاء': '👆 Tap to hide',
    'دورك السري': 'Your secret role',
    '🙈 دورك سري': '🙈 Your role is secret',
    '😈 مافيا — Mafia': '😈 Mafia',
    '👑 زعيم المافيا — Godfather': '👑 Godfather',
    '🔍 المحقق — Detective': '🔍 Detective',
    '💉 الدكتور — Doctor': '💉 Doctor',
    '🧑 مواطن — Citizen': '🧑 Citizen',
    'المحقق': 'the detective',
    'المحقق:': 'Detective:',
    'بريء': 'Innocent',
    'بريء ✅': 'Innocent ✅',
    '«بريء»': '“Innocent”',
    'مافيا ولا بريء': 'Mafia or innocent',
    'هو القاتل 😈': 'is the killer 😈',
    '🌙 ابدأ الليلة الأولى': '🌙 Start the first night',
    '☀️ طلع الصباح': '☀️ Morning has come',
    '☀️ ليلة هادئة — لم يمت أحد! الدكتور أنقذ الضحية 🎉': '☀️ A quiet night — nobody died! The doctor saved the victim 🎉',
    'لا يوجد موتى بعد': 'No deaths yet',
    '🧍 الأحياء': '🧍 Alive',
    '⚰️ الموتى': '⚰️ Dead',
    'اختر ضحية الليلة': 'Choose tonight’s victim',
    'اختر من تحقق معه الليلة': 'Choose who to investigate tonight',
    'اختر من تحميه الليلة': 'Choose who to protect tonight',
    '🤫 ليس دورك الآن… أغمض عينيك وانتظر دورك.': '🤫 Not your turn now… close your eyes and wait.',
    '🗣️ وقت النقاش — تكلموا واتهموا!': '🗣️ Discussion time — talk and accuse!',
    'ناقشوا بصوت عالٍ: من المافيا؟': 'Discuss out loud: who is Mafia?',
    'صوّت لإقصاء من تظنه مافيا (أو امتنع):': 'Vote to eliminate who you think is Mafia (or abstain):',
    'تفوز المافيا': 'Mafia wins',
    'يفوز المواطنون': 'Citizens win',
    '😈 فازت المافيا!': '😈 Mafia wins!',
    '🎉 فاز المواطنون!': '🎉 Citizens win!',
    'الأدوار:': 'Roles:',
    'الأدوار والتايمر:': 'Roles & timer:',
    'الشاشات:': 'Screens:',
    'المناقشة والتصويت:': 'Discussion & voting:',
    'التصويت:': 'Voting:',
    'السرية:': 'Secrecy:',
    'القرار:': 'The decision:',

    /* ---- Guessing / Hot Seat ---- */
    '🎤 فردي — 2 ضد بعض': '🎤 Solo — 2 against each other',
    '👥 تيم — فريق ضد فريق': '👥 Teams — team vs team',
    '🎯 تخمينات:': '🎯 Guesses:',
    '🎯 تخميناتك خلصت في الراوند ده — اسأل بس': '🎯 Your guesses are used up this round — just ask questions',
    '🎯 تخمينك اتحرق في الكرسي ده — اسأل بس': '🎯 Your guess burned on this chair — just ask questions',
    '🎯 خمّن': '🎯 Guess',
    '❓ اسأل': '❓ Ask',
    '🌀 مراوغة': '🌀 Dodge',
    '🌀 مراوغة!': '🌀 Dodge!',
    'أيوه / لأ / مراوغة 🌀': 'Yes / No / Dodge 🌀',
    'الكذب ممنوع، المراوغة مسموحة': 'Lying is forbidden, dodging is allowed',
    '🚫 الحكم رفض السؤال (مكرر؟) — اسأل غيره': '🚫 The referee rejected the question (duplicate?) — ask another',
    '🚫 ارفض (مكرر)': '🚫 Reject (duplicate)',
    '✅ أكّد السؤال': '✅ Confirm question',
    '⏰ شغّل تايمر الـ5 ثواني': '⏰ Start the 5-second timer',
    'تايمر 5 ثواني': '5-second timer',
    'تايمر الضغط:': 'Pressure timer:',
    '⏰ الوقت خلص — السؤال راح!': '⏰ Time’s up — the question is gone!',
    '⏰ نجا — الكلمة فضلت مخفية': '⏰ Survived — the word stayed hidden',
    '⏰ نجا! الكلمة فضلت مخفية': '⏰ Survived! The word stayed hidden',
    '🎯 اتكشف — You\'re Out!': '🎯 Exposed — You’re Out!',
    'بره — You\'re Out!': 'Out — You’re Out!',
    '💀 إنت بره — تتفرج على الباقيين بيقعوا واحد واحد': '💀 You’re out — watch the rest fall one by one',
    '❌ تخمين غلط — اتحرق تخمينك في الكرسي ده': '❌ Wrong guess — your guess burned on this chair',
    '❌ تخمين غلط!': '❌ Wrong guess!',
    '🏁 إنهاء الكرسي': '🏁 End the chair',
    '🔥 3 أسئلة ورا بعض': '🔥 3 questions in a row',
    '🔥 كارت الـ3 أسئلة اتلعب!': '🔥 The 3-questions card was played!',
    '💡 كارت التلميح اتلعب!': '💡 The hint card was played!',
    '💡 ابعت التلميح': '💡 Send the hint',
    'إجبار تلميح': 'Force a hint',
    'الأسئلة:': 'Questions:',
    'التخمين:': 'Guessing:',
    'الكرسي:': 'The chair:',
    'الاستجواب:': 'Interrogation:',
    'الدور السري:': 'Secret role:',
    'الكلمة السرية:': 'The secret word:',
    '🎨 الكلمة السرية:': '🎨 The secret word:',
    'الكلمات:': 'Words:',
    'آخر كلمة كانت:': 'The last word was:',

    /* ---- Don't Get Caught / Wink / Imposter / Pretend ---- */
    'واحد بس فينا جاه سؤال مختلف… يمكن يكون إنت! جاوب بصدق واندمج 😎': 'Only one of us got a different question… it might be you! Answer honestly and blend in 😎',
    '❓ سؤالك:': '❓ Your question:',
    '❓ سؤال الأغلبية:': '❓ The majority question:',
    '🕵️ سؤال المكشوف': '🕵️ The exposed one’s question',
    '✍️ جاوب': '✍️ Answer',
    '⚡ جاوب': '⚡ Answer',
    'إجابتك مش هتظهر لحد لحد ما الكل يجاوب 🔒': 'Your answer won’t show to anyone until everyone answers 🔒',
    'إجابتك هتظهر من غير اسمك 🔒': 'Your answer will show without your name 🔒',
    '👀 الإجابات ظهرت — مين المكشوف؟': '👀 Answers are out — who is the exposed one?',
    '💬 ناقشوا الإجابات: مين اللي جاه سؤال مختلف؟': '💬 Discuss the answers: who got a different question?',
    '💬 بص على الإجابات تحت وناقشوا بصوت عالي — مين إجابته مش راكبة على سؤال الأغلبية؟': '💬 Look at the answers below and discuss out loud — whose answer doesn’t fit the majority question?',
    'مين اللي جاه السؤال المختلف؟ صوتك نهائي 🔒': 'Who got the different question? Your vote is final 🔒',
    'ناقشوا الإجابات وبعدين كل واحد يصوت على اللي شاكك إنه المكشوف (مينفعش تصوت على نفسك، وصوتك نهائي). المكشوف نفسه بيصوت عشان يندمج.':
      'Discuss the answers, then everyone votes for who they suspect is the exposed one (you can’t vote for yourself, and your vote is final). The exposed one votes too, to blend in.',
    '😎 نجا واندمج!': '😎 Survived and blended in!',
    '🚨 انكشف!': '🚨 Exposed!',
    'انكشف 🚨': 'Exposed 🚨',
    'النجاة:': 'Survival:',
    'الكشف والترتيب:': 'Reveal & ranking:',
    '💀 حد مات! الغمزة وصلته…': '💀 Someone died! The wink reached them…',
    '💀 وصلتني الغمزة — أنا مت': '💀 The wink reached me — I’m dead',
    '💀 إنت ميت في الجولة دي — اتفرج وسكوتك ذهب 🤐': '💀 You’re dead this round — watch, and silence is golden 🤐',
    'لسه محدش مات… راقبوا العيون 😉': 'Nobody has died yet… watch the eyes 😉',
    '🚨 اتكشف القاتل!': '🚨 The killer was exposed!',
    '❌ اتهام غلط — صاحب الاتهام طلع!': '❌ Wrong accusation — the accuser is out!',
    'اتهام صح يطلّع القاتل': 'A correct accusation eliminates the killer',
    'اتهام غلط يطلّع صاحب الاتهام': 'A wrong accusation eliminates the accuser',
    'اتهم القاتل — بس خلي بالك: اتهام صح يطلّع القاتل، اتهام غلط يطلّعك إنت!': 'Accuse the killer — but careful: a correct accusation eliminates the killer, a wrong one eliminates you!',
    'اتهم': 'Accuse',
    'القاتل يغمز بعينه': 'The killer winks',
    'الغمزة:': 'The wink:',
    'الاتهام:': 'Accusation:',
    '🕵️ الفحص: ده القاتل! 😈': '🕵️ Check: this is the killer! 😈',
    '🕵️ الفحص: بريء ✅': '🕵️ Check: innocent ✅',
    '🕵️ فحص المحقق السري (مرة واحدة):': '🕵️ Detective’s secret check (once):',
    'راقب العيون، وتقدر تفحص لاعب واحد في السر مرة واحدة في الجولة.': 'Watch the eyes; you can secretly check one player once per round.',
    'راقب مين بيغمز لمين… ولو وصلتك الغمزة استنى ثواني وموت مسرحياً واعلن موتك من تلفونك 💀': 'Watch who winks at whom… and if the wink reaches you, wait a few seconds, die dramatically, and announce your death from your phone 💀',
    'اغمز بعينك في الحقيقة لضحية من غير ما حد يلاحظ — هي هتستنى ثواني وتموت مسرحياً وتعلن موتها من تلفونها.': 'Wink in real life at a victim without anyone noticing — they wait a few seconds, die dramatically, and announce their death from their phone.',
    '🎉 الأبرياء كسبوا!': '🎉 The innocents won!',
    '😈 القاتل كسب!': '😈 The killer won!',
    'حبر قليل': 'little ink',
    '✅ خلصت رسم — الدور اللي بعده': '✅ Done drawing — next turn',
    'الرسام الدخيل واحد': 'one imposter artist',
    'رسام دخيل واحد': 'one imposter artist',
    'الرسم:': 'Drawing:',
    'الخدعة:': 'The bluff:',
    'إنت الممثل!': 'You’re the actor!',
    'الممثل': 'the actor',
    '🎭 الممثل كان:': '🎭 The actor was:',
    'متعرفش المهمة — عند العد التنازلي بص على الباقيين وقلّدهم بسرعة من غير ما تبان متأخر 😎': 'You don’t know the mission — at the countdown, watch the others and copy them fast without looking late 😎',
    'متقولهاش لحد! نفّذها عند الصفر واثبت عليها — واحد فينا ممثل بيقلدنا 🎭': 'Don’t tell anyone! Do it at zero and hold it — one of us is an actor copying us 🎭',
    '🃏 مهمتك السرية:': '🃏 Your secret mission:',
    '🃏 المهمة اللي بعدها': '🃏 Next mission',
    '✅ شفت بطاقتي — جاهز': '✅ I saw my card — ready',
    '👀 المهمة كانت:': '👀 The mission was:',
    'مين كان بيقلد ومتأخر سنة؟ 🎭': 'Who was copying and a beat late? 🎭',
    'الجولات والأدوار:': 'Rounds & turns:',

    /* ---- Bus / Arena / Forbidden ---- */
    '👦 اسم ولد': '👦 Boy’s name',
    '👧 اسم بنت': '👧 Girl’s name',
    '🦁 حيوان': '🦁 Animal',
    '🌿 نبات': '🌿 Plant',
    '🪑 جماد': '🪑 Object',
    'جماد': 'Object',
    '🌍 بلد/مدينة': '🌍 Country/city',
    '🍔 أكلة': '🍔 Food',
    '💼 مهنة': '💼 Profession',
    'الخانات:': 'Fields:',
    '✍️ املا الخانات بسرعة — أول واحد يخلص يدوس أتوبيس كومبليت ويوقف الجولة على الكل!': '✍️ Fill the fields fast — first to finish hits Bus Complete and stops the round for everyone!',
    '🚌 أتوبيس كومبليت!': '🚌 Bus Complete!',
    '🚌 أتوبيس كومبليت! الجولة وقفت على الكل': '🚌 Bus Complete! The round stopped for everyone',
    'توقف الجولة على الكل؟ 🚌': 'Stop the round for everyone? 🚌',
    '💾 احفظ إجاباتي': '💾 Save my answers',
    '🏁 النقط اتحسبت — فريدة 10، مكررة 5، غلط 0': '🏁 Points counted — unique 10, duplicate 5, wrong 0',
    '👀 وقت المراجعة والاعتراضات': '👀 Review & objections time',
    '👀 راجعوا الإجابات — اعترض على المشكوك فيه (أغلبية الاعتراضات ترفض الإجابة)، والهوست/الحكم يحسم': '👀 Review the answers — object to anything doubtful (a majority of objections rejects the answer); the host/referee decides',
    '🚩 اعتراض': '🚩 Objection',
    'الاعتراض والحكم:': 'Objections & refereeing:',
    'إجابة واحدة بس ومقفولة 🔒 — السرعة بتفرق!': 'One answer only, locked 🔒 — speed matters!',
    'إجابة واحدة بس ومقفولة 🔒 — فكّر في إجابة محدش هيقولها!': 'One answer only, locked 🔒 — think of an answer nobody else will say!',
    'جاوب إجابة صحيحة من التصنيف — بس مختلفة عن الممنوعة وعن إجابات غيرك!': 'Give a correct answer from the category — but different from the forbidden one and from everyone else’s!',
    '🚫 الممنوعة!': '🚫 The forbidden one!',
    'ممنوعة': 'forbidden',
    '🌟 فريدة': '🌟 Unique',
    'إجابة صح فريدة': 'unique correct answer',
    'أول إجابة صح': 'first correct answer',
    '⚡ فريدة وأسرع': '⚡ Unique and fastest',
    '👥 مكررة مع': '👥 Duplicate with',
    '، مكررة مع غيرك': ', duplicate with someone else',

    /* ---- Drop a Card / Insight ---- */
    '📣 قولها': '📣 Say it',
    '🃏 أنا — نزّل كارت': '🃏 That’s me — drop a card',
    '🙅 مش عليّا': '🙅 Not me',
    'مش عليّا': 'Not me',
    'عليك انت': 'it’s on you',
    'قرارك نهائي في الجولة دي — «مش عليّا» مينفعش تتغير بعدين 🔒': 'Your decision is final this round — “Not me” can’t be changed later 🔒',
    '😅 محدش قال أنا': '😅 Nobody said “that’s me”',
    '🎤 خلّصت حكايتي': '🎤 I finished my story',
    'احكي قصتك بصوتك للكل، وبعدين اضغط «خلّصت» (تقدر تكتب ملخص صغير اختياري):': 'Tell your story out loud to everyone, then press “Done” (you can write a short optional summary):',
    '✅ مقنعة — يرجع له الكارت': '✅ Convincing — they get the card back',
    '❌ مش مقنعة': '❌ Not convincing',
    '✅ القصة مقنعة — الكارت رجع!': '✅ The story was convincing — the card came back!',
    '❌ مش مقنعة — الكارت فضل مرمي': '❌ Not convincing — the card stayed dropped',
    'الأغلبية أيوه = الكارت يرجع لصاحب القصة': 'Majority yes = the card returns to the storyteller',
    'الموقف:': 'The situation:',
    'الحكاية والتصويت:': 'Story & voting:',
    'اختار موقف من دول أو اكتب موقفك بنفسك:': 'Pick one of these situations or write your own:',
    '🎯 كلاسيك — المختار يختار أفضل إجابة عنه': '🎯 Classic — the chosen one picks the best answer about them',
    '🎯 كلاسيك:': '🎯 Classic:',
    '🌑 بلاك آوت — الكل يجاوب ما عدا واحد + عجلة عقوبات': '🌑 Blackout — everyone answers except one + punishment wheel',
    '🌑 بلاك آوت:': '🌑 Blackout:',
    '⚔️ باتل — إكمال جمل مضحكة والتصويت على الأفضل': '⚔️ Battle — complete funny sentences and vote for the best',
    '⚔️ باتل:': '⚔️ Battle:',
    'المودات:': 'Modes:',
    'مودات الأسئلة': 'Question modes',
    '😊 عادي': '😊 Normal',
    '🌶️ سبايسي — أسرار وحكايات مضحكة': '🌶️ Spicy — secrets and funny stories',
    '🧠 عميق — فلسفي': '🧠 Deep — philosophical',
    '🤪 مجنون / تراش': '🤪 Crazy / trash',
    '🆘 مشاكل': '🆘 Problems',
    '🌑 إنت مش بتجاوب الجولة دي — استنى الإجابات واختار الأفضل': '🌑 You don’t answer this round — wait for the answers and pick the best',
    'اختار أفضل/أقنع إجابة — صاحبها هياخد +100 🏆': 'Pick the best/most convincing answer — its author gets +100 🏆',
    'أفضل/أقنع إجابة': 'best/most convincing answer',
    '👀 اختار أفضل/أقنع إجابة — الأسماء مخفية!': '👀 Pick the best/most convincing answer — names are hidden!',
    '👀 الإجابات وصلت — المختار يختار الأفضل!': '👀 Answers are in — the chosen one picks the best!',
    '🏆 اختار إجابة': '🏆 Pick an answer',
    'صوّت على أفضل إكمال — مينفعش تصوت على إجابتك 🔒': 'Vote for the best completion — you can’t vote for your own 🔒',
    '🎡 العقاب على': '🎡 The punishment goes to',

    /* ---- categories (server labels) ---- */
    'معلومات عامة': 'General knowledge',
    'رياضة': 'Sports',
    'جغرافيا': 'Geography',
    'علوم': 'Science',
    'تاريخ': 'History',
    'دين': 'Religion',
    'أفلام وسينما': 'Films & cinema',
    'أفلام': 'Films',
    'أنمي': 'Anime',
    'ألعاب إلكترونية': 'Video games',
    'ألعاب': 'Games',
    'مصر': 'Egypt',
    'كورة': 'Football',
    'ميمز': 'Memes',
    'أغاني ومغنيين': 'Songs & singers',
    'أغاني': 'Songs',
    'أعلام': 'Flags',
    'حيوانات': 'Animals',
    'أكل': 'Food',
    'أماكن': 'Places',
    'أدوات': 'Tools',
    'مهن وشخصيات': 'Professions & characters',
    'طبيعة': 'Nature',
    'رياضة ولعب': 'Sports & play',
    'مواصلات وتقنية': 'Transport & tech',
    'عادات': 'Habits',
    'كلية': 'College',
    'ترفيه': 'Entertainment',
    'سفر': 'Travel',
    'تكنولوجيا': 'Technology',
    'ذكريات': 'Memories',
    'فلوس': 'Money',
    'صحاب': 'Friends',
    'سيارات': 'Cars',
    'شطرنج': 'Chess',
    'شخصيات': 'Characters',
    'سياسة': 'Politics',
    'مانهوا': 'Manhwa',
    'مسلسلات': 'Series',

    /* ---- host screen ---- */
    '📺 شاشة الهوست — LAN Games Host Screen': '📺 Host Screen — LAN Games',
    'LAN Games — Host Screen (عرض فقط، ليست لاعباً)': 'LAN Games — Host Screen (display only, not a player)',
    'عرض فقط، ليست لاعباً': 'display only, not a player',
    'اتصال بالغرفة': 'Connect to room',
    '🔊 تفعيل الصوت': '🔊 Enable sound',
    '🔇 كتم الراوي': '🔇 Mute narrator',
    '🎬 افتح الغرفة من الشاشة دي على طول': '🎬 Open the room right from this screen',
    'اختار اللعبة والغرفة هتتفتح هنا كشاشة عرض بس (مش لاعب) —': 'Pick a game and the room opens here as a display screen only (not a player) —',
    'اللاعبين يدخلوا من موبايلاتهم بالـ QR أو الكود، وانت تتحكم في البداية من هنا.': 'Players join from their phones with the QR or code, and you control the start from here.',
    'أو اكتب كود غرفة اتعملت من موبايل واضغط «اتصال بالغرفة» فوق لعرضها هنا.': 'Or type a room code created from a phone and press “Connect to room” above to display it here.',
    '🎬 تحكم شاشة العرض': '🎬 Display screen controls',
    '🎬 تنفيذ وثبات': '🎬 Act & hold',
    '🆕 غرفة جديدة': '🆕 New room',
    '📷 اسكان الـ QR وادخل على طول': '📷 Scan the QR and jump right in',
    '📺 افتح شاشة الهوست على اللابتوب': '📺 Open the host screen on the laptop',
    'شاشة العرض:': 'Display screen:',
    'شاشة الهوست الكبيرة تعرض التقرير بس من غير صور ولا أسماء': 'The big host screen shows only the report, no pictures or names',
    'شاشة الهوست الكبيرة تعرض التقرير والتايمر بس': 'The big host screen shows only the report and timer',
    'المهمة والممثل سر على الشاشة الكبيرة لحد ما يتنفذ/ينكشف — الشاشة تعرض العد التنازلي العملاق وحصيلة الأصوات بس، وتقدر تفتح الغرفة منها.':
      'The mission and actor stay secret on the big screen until performed/exposed — the screen shows only the giant countdown and vote tally, and you can open the room from it.',
    'الكلمة والدخيل سر على الشاشة الكبيرة لحد الكشف، وتقدر تفتح الغرفة منها.': 'The word and imposter stay secret on the big screen until the reveal, and you can open the room from it.',
    'تقدر تفتح الغرفة': 'You can open the room',
    'من شاشة اللاب/التلفزيون نفسها': 'from the laptop/TV screen itself',

    /* ---- guide headings & terms ---- */
    '📖 شرح الكروت': '📖 Card guide',
    '📖 شرح الألعاب — UNO + مافيا + دومينو + تخمين + كرسي سخن': '📖 How to play — UNO + Mafia + Dominoes + Guessing + Hot Seat',
    '⚡ قواعد سريعة': '⚡ Quick rules',
    '🔢 كروت الأرقام (0 – 9)': '🔢 Number cards (0 – 9)',
    'كروت الأرقام (0 – 9)': 'Number cards (0 – 9)',
    'الأرقام العادية': 'Normal numbers',
    'كل رقم موجود مرتين في كل لون': 'Each number appears twice in every color',
    '7️⃣ رقم 7 — التبديل:': '7️⃣ Number 7 — Swap:',
    '0️⃣ رقم 0 — التدوير:': '0️⃣ Number 0 — Rotate:',
    '⚡ كروت الأكشن الملونة': '⚡ Colored action cards',
    'الكروت الخاصة:': 'Special cards:',
    '🌈 الكروت البرية (Wild)': '🌈 Wild cards',
    'الكروت البرية': 'Wild cards',
    'التجميع (Stacking):': 'Stacking:',
    'قاعدة الرحمة (Mercy Rule) 💀:': 'Mercy Rule 💀:',
    'الفرصة الأخيرة:': 'Last chance:',
    '×3 بكل لون': '×3 in each color',
    '×2 بكل لون': '×2 in each color',
    '×8 في اللعبة': '×8 in the game',
    '×4 في اللعبة': '×4 in the game',
    '• 20 نقطة': '• 20 points',
    '• 30 نقطة': '• 30 points',
    '• 50 نقطة': '• 50 points',
    '20 نقطة': '20 points',
    '30 نقطة': '30 points',
    '50 نقطة': '50 points',
    '100 نقطة': '100 points',
    '+250 نقطة': '+250 points',
    '+50 بونص': '+50 bonus',
    '7 ورقات': '7 cards',
    '9 ورقات': '9 cards',
    '5 كروت': '5 cards',
    '168 كارت': '168 cards',
    '25 كارت أو أكتر': '25 cards or more',
    'الورق:': 'The cards:',
    'اللعب على الطرفين بس:': 'Play on the two ends only:',
    'نهاية الراوند:': 'End of the round:',
    '🁢 الدومينو المصري — قواعد اللعب': '🁢 Egyptian Dominoes — rules',
    '🖼️ لعبة التخمين — قواعد اللعب': '🖼️ The Guessing Game — rules',
    '🔥 الكرسي السخن — Who Said It / You\'re Out': '🔥 Hot Seat — Who Said It / You’re Out',
    'أونو! (UNO):': 'UNO!:',
    'أتوبيس كومبليت 🚌:': 'Bus Complete 🚌:',
    'أشك!:': 'Ashak!:',
    'الكوتشينة المصرية الأصلية من': 'The original Egyptian card game for',
    'لعبة جمعات من': 'A party game for',
    'لعبة رسم وخداع من': 'A drawing-and-bluffing game for',
    'لعبة تقليد وجهاً لوجه من': 'A face-to-face mimicry game for',
    'لعبة الكدب المصرية من': 'The Egyptian lying game for',
    'تحديات سريعة من': 'Fast challenges for',
    'سباق معلومات عامة من': 'A general-knowledge race for',
    'بثلاثة مودات يختارها الهوست، وكل الأسئلة بالعربي المصري عن صحابك نفسهم.': 'With three modes the host picks; all questions are in Egyptian Arabic about your friends themselves.',
    'الهوست بيختار قبل البداية —': 'The host chooses before the start —',
    'الهوست يحدد': 'The host sets',
    'الهوست يختار': 'The host picks',
    'الهوست يقدر': 'The host can',
    'أعلى مجموع في الآخر يكسب.': 'Highest total at the end wins.',
    'أعلى نقط في الآخر يكسب': 'Highest points at the end wins',
    'آخر واحد يفضل مخفي يكسب الماتش': 'The last one still hidden wins the match',
    'نفس السؤال ميتسألش مرتين': 'The same question can’t be asked twice',
    'الكل يوافق': 'everyone agrees',
    'فوراً': 'immediately',
    'دايماً': 'always',
    'مبيتغيرش': 'can’t be changed',
    'قفلت': 'closed',
    'اللعبة قفلت!': 'The game is closed!',
    '🔒 اللعبة قفلت!': '🔒 The game is closed!',
    '🤝 اللعبة قفلت وتعادل في أقل نقط — الراوند من غير فائز': '🤝 The game closed tied on lowest points — round with no winner',

    /* ---- vocabulary (phrase substitution inside longer sentences) ---- */
    'اللاعبين': 'the players',
    'اللاعب': 'the player',
    'لاعبين': 'players',
    'اللعبة': 'the game',
    'لعبة': 'game',
    'الألعاب': 'the games',
    'الجيم': 'the game',
    'الماتش': 'the match',
    'الراوند': 'the round',
    'راوندات': 'rounds',
    'الجولة': 'the round',
    'جولات': 'rounds',
    'دوره': 'their turn',
    'الدور': 'the turn',
    'دور': 'turn',
    'يكسب': 'wins',
    'كسب': 'won',
    'كسبوا': 'won',
    'يخسر': 'loses',
    'خسر': 'lost',
    'الخسران': 'the loser',
    'الفائز': 'the winner',
    'فائز': 'winner',
    'مستنيين': 'waiting for',
    'مستني': 'waiting',
    'انتظر': 'wait',
    'اسحب': 'draw',
    'يسحب': 'draws',
    'سحب': 'drew',
    'ارمي': 'play',
    'يرمي': 'plays',
    'رمية': 'play',
    'نزّل': 'drop',
    'ينزّل': 'drops',
    'مات': 'died',
    'يموت': 'dies',
    'الموتى': 'the dead',
    'الأحياء': 'the alive',
    'أحياء': 'alive',
    'خرج': 'left',
    'يخرج': 'leaves',
    'طلع': 'is out',
    'انكشف': 'was exposed',
    'ينكشف': 'gets exposed',
    'نجا': 'survived',
    'ينجو': 'survives',
    'صوّت': 'vote',
    'صوّتوا': 'vote',
    'صوّتت': 'you voted',
    'صوتوا': 'voted',
    'الأصوات': 'the votes',
    'تصويت': 'voting',
    'التصويت': 'the voting',
    'جاوب': 'answer',
    'جاوبوا': 'answer',
    'جاوبت': 'you answered',
    'الإجابة': 'the answer',
    'إجابة': 'answer',
    'الإجابات': 'the answers',
    'إجابات': 'answers',
    'السؤال': 'the question',
    'سؤال': 'question',
    'الأسئلة': 'the questions',
    'أسئلة': 'questions',
    'الكلمة': 'the word',
    'كلمة': 'word',
    'الكلمات': 'the words',
    'التحدي': 'the challenge',
    'تحدي': 'challenge',
    'التحديات': 'the challenges',
    'تحديات': 'challenges',
    'المهمة': 'the mission',
    'مهمة': 'mission',
    'المهمات': 'the missions',
    'مهمات': 'missions',
    'العقاب': 'the punishment',
    'عقاب': 'punishment',
    'عقابات': 'punishments',
    'الفريق': 'the team',
    'فريق': 'team',
    'الحكم': 'the referee',
    'المشاهدين': 'the spectators',
    'مشاهدين': 'spectators',
    'القاتل': 'the killer',
    'قاتل': 'killer',
    'القتلة': 'the killers',
    'الأبرياء': 'the innocents',
    'المافيا': 'the Mafia',
    'المواطنين': 'the citizens',
    'الدكتور': 'the doctor',
    'الضحية': 'the victim',
    'الليلة': 'the night',
    'ليلة': 'night',
    'الصباح': 'the morning',
    'التايمر': 'the timer',
    'تايمر': 'timer',
    'ثواني': 'seconds',
    'ثانية': 'second',
    'الوقت': 'the time',
    'خلص': 'finished',
    'خلصت': 'finished',
    'يخلص': 'finishes',
    'يبدأ': 'starts',
    'بدأ': 'started',
    'البداية': 'the start',
    'النهاية': 'the end',
    'الأخير': 'the last',
    'آخر': 'last',
    'أول': 'first',
    'اللي بعده': 'the next one',
    'اللي قبله': 'the one before them',
    'اللي بعدك': 'the player after you',
    'اللي قبلك': 'the player before you',
    'الباقيين': 'the others',
    'الباقي': 'the rest',
    'الكل': 'everyone',
    'كل واحد': 'everyone',
    'كل لاعب': 'each player',
    'محدش': 'nobody',
    'حد': 'someone',
    'إيده': 'their hand',
    'إيدك': 'your hand',
    'إيدين': 'hands',
    'الطاولة': 'the table',
    'كومة': 'pile',
    'الكروت': 'the cards',
    'ورق': 'cards',
    'اللون': 'the color',
    'لون': 'color',
    'الرقم': 'the number',
    'رقم': 'number',
    'نفس': 'same',
    'أعلى': 'highest',
    'أقل': 'lowest',
    'أكتر': 'more',
    'مجموع': 'total',
    'الهدف': 'the target',
    'هدف': 'target',
    'الترتيب': 'the ranking',
    'مركز': 'place',
    'الأسرع': 'the fastest',
    'أسرع': 'fastest',
    'فريدة': 'unique',
    'مكررة': 'duplicate',
    'صح': 'correct',
    'غلط': 'wrong',
    'جاهز': 'ready',
    'جاهزين': 'ready',
    'سراً': 'secretly',
    'سرية': 'secret',
    'سري': 'secret',
    'السرية': 'the secret',
    'مخفية': 'hidden',
    'مخفي': 'hidden',
    'يكشف': 'exposes',
    'اكشفوه': 'expose them',
    'خمّن': 'guess',
    'يخمّن': 'guesses',
    'التخمين': 'the guessing',
    'تخمين': 'guess',
    'تخمينات': 'guesses',
    'ارسم': 'draw',
    'يرسم': 'draws',
    'الرسم': 'the drawing',
    'الحبر': 'the ink',
    'الدخيل': 'the imposter',
    'يمثل': 'acts',
    'يقلد': 'copies',
    'المختار': 'the chosen one',
    'المكشوف': 'the exposed one',
    'القصة': 'the story',
    'قصته': 'their story',
    'حكاية': 'story',
    'الموقف': 'the situation',
    'موقف': 'situation',
    'الكارت': 'the card',
    'الخانات': 'the fields',
    'خانة': 'field',
    'الحرف': 'the letter',
    'حرف': 'letter',
    'التصنيف': 'the category',
    'تصنيف': 'category',
    'الفئات': 'the categories',
    'الصورة': 'the picture',
    'صور': 'pictures',
    'الاسم': 'the name',
    'اسم': 'name',
    'الأسماء': 'the names',
    'الغرفة': 'the room',
    'الكود': 'the code',
    'الشاشة': 'the screen',
    'شاشة': 'screen',
    'الموبايل': 'the phone',
    'موبايله': 'their phone',
    'تلفونه': 'their phone',
    'التلفونات': 'the phones',
    'في الحقيقة': 'in real life',
    'من غير': 'without',
    'عشان': 'so that',
    'لما': 'when',
    'لو': 'if',
    'بعد': 'after',
    'قبل': 'before',
    'عند': 'at',
    'مع': 'with',
    'على': 'on',
    'إلى': 'to',
    'من': 'from',
    'في': 'in',
    'أو': 'or',
    'بس': 'only',
    'كمان': 'also',
    'لسه': 'still',
    'دلوقتي': 'now',
    'هنا': 'here',
    'هناك': 'there',
    'ده': 'this',
    'دي': 'this',
    'اللي': 'who',
    'كل': 'each',
    'أي': 'any',
    'غير': 'other than',
    'بين': 'between',
    'ضد': 'against',
    'عشان كده': 'that’s why',
    'لازم': 'must',
    'تقدر': 'you can',
    'يقدر': 'can',
    'ممكن': 'can',
    'مينفعش': 'can’t',
    'هياخد': 'will get',
    'ياخد': 'gets',
    'خد': 'got',
    'خدوا': 'got',
    'يدّي': 'gives',
    'بونص': 'bonus',
    'مكافأة': 'bonus',
    'تعادل': 'tie',
    'النهائي': 'the final',
    'العام': 'overall',
    'الأقل': 'the lowest',
    'الأعلى': 'the highest',
    'بأعلى': 'with the highest',
    'بأقل': 'with the lowest',
    'عدد': 'number of',
    'العدد': 'the number',
    'أقصى': 'maximum',
    'حد أقصى': 'maximum',
    'الافتراضي': 'the default',
    'اختياري': 'optional',
    'مخصص': 'custom',
    'عادي': 'normal',
    'جديد': 'new',
    'الجديد': 'the new',
    'رجوع': 'back',
    'ارجع': 'go back',
    'ابدأ': 'start',
    'كمّل': 'continue',
    'وقّف': 'pause',
    'شغّل': 'start',
    'اكتب': 'write',
    'اختار': 'choose',
    'اختر': 'choose',
    'اضغط': 'press',
    'دوس': 'press',
    'يدوس': 'presses',
    'بص': 'look',
    'شوف': 'see',
    'اعلن': 'announce',
    'يعلن': 'announces',
    'الإعلان': 'the declaration',
    'إعلان': 'declaration',
    'يعلن بيه': 'declares with it',
    'صادق': 'honest',
    'كداب': 'lying',
    'الكداب': 'the liar',
    'شك': 'doubted',
    'يشك': 'doubts',
    'صدّق': 'believe',
    'الأزواج': 'the pairs',
    'زوج': 'pair',
    'مقلوب': 'face-down',
    'مقلوبين': 'face-down',
    'مكشوفين': 'face-up',
    'البلانكة': 'the blank (0/0)',
    'الطرفين': 'the two ends',
    'طرف': 'end',
    'السلسلة': 'the chain',
    'الولد يقش الأرض': 'the Jack sweeps the table',
    'يقش': 'sweeps',
    'الكومي': 'the Komi',
    'بصرات': 'Basras',
    'قتلة': 'killers',
    'موافق': 'agree',
    'رفض': 'refused',
    'يرفض': 'rejects',
    'اعترض': 'object',
    'اعتراض': 'objection',
    'الاعتراضات': 'the objections',
    'أغلبية': 'majority',
    'الأغلبية': 'the majority',
    'المختلف': 'the different one',
    'مختلف': 'different',
    'قريب منه': 'close to it',
    'اندمج': 'blended in',
    'يندمج': 'blends in',
    'أفضل': 'best',
    'أقنع': 'most convincing',
    'مقنعة': 'convincing',
    'مقنع': 'convincing',
    'حكى': 'told a story',
    'يحكي': 'tells',
    'بيحكي': 'is telling',
    'بيسحب': 'is drawing',
    'بيرسم': 'is drawing',
    'بيختار': 'is choosing',
    'بيقول': 'says',
    'يقول': 'says',
    'قال': 'said',
    'بيجاوب': 'answers',
    'يجاوب': 'answers',
    'يسأل': 'asks',
    'سأل': 'asked',
    'بيسألوا': 'ask',
    'ناقشوا': 'discuss',
    'المناقشة': 'the discussion',
    'نقاش': 'discussion',
    'اتهموا': 'accuse',
    'اتهام': 'accusation',
    'بحذر': 'carefully',
    'راقب': 'watch',
    'راقبوا': 'watch',
    'العيون': 'the eyes',
    'يغمز': 'winks',
    'بيغمز': 'winks',
    'الغمزات': 'the winks',
    'مسرحياً': 'dramatically',
    'ثواني وتموت': 'seconds and die',
    'الفحص': 'the check',
    'يفحص': 'checks',
    'افحص': 'check',
    'التحقيق': 'the investigation',
    'يحقق': 'investigates',
    'يحمي': 'protects',
    'أنقذ': 'saved',
    'يقتل': 'kills',
    'القتل': 'the killing',
    'الموت': 'death',
    'موت': 'death',
    'بره': 'out',
    'جوه': 'in',
    'فوق': 'above',
    'تحت': 'below',
    'جنب': 'next to',
    'قدام': 'in front of',
    'ورا': 'behind',
    'بعده': 'after it',
    'قبله': 'before it',
    'نفسه': 'itself',
    'نفسك': 'yourself',
    'غيرك': 'someone else',
    'غيرهم': 'others',
    'واحد': 'one',
    'اتنين': 'two',
    'تلاتة': 'three',
    'أربعة': 'four',
    'خمسة': 'five',
    'ستة': 'six',
    'سبعة': 'seven',
    'تمانية': 'eight',
    'تسعة': 'nine',
    'عشرة': 'ten',
    'مرة': 'time',
    'مرتين': 'twice',
    'أبداً': 'never',
    'فقط': 'only',
    'حتى': 'even',
    'لكن': 'but',
    'غير كده': 'otherwise',
    'مثلاً': 'for example',
    'مثال': 'example',
    'يعني': 'means',
    'أو التايمر': 'or the timer'  };


  /* Extra vocabulary / exact phrases (merged before PHRASES is built). */
  Object.assign(DICT, {
    'مستنيين الهوست يبدأ اللعبة…': 'Waiting for the host to start the game…',
    'اللاعب اللي بعدك': 'the player after you',
    'اللاعب اللي قبلك': 'the player before you',
    'تايمر السؤال': 'question timer',
    'تايمر التصويت': 'voting timer',
    'تايمر المناقشة': 'discussion timer',
    'تايمر الإجابة': 'answer timer',
    'تايمر الحكاية': 'story timer',
    'تايمر الجولة': 'round timer',
    'تايمر التحدي': 'challenge timer',
    'تايمر الكتابة': 'writing timer',
    'تايمر الكرسي': 'chair timer',
    'تايمر دور الرسم': 'drawing-turn timer',
    'تايمر الاختيار/التصويت': 'pick/vote timer',
    'تايمر كل سؤال': 'timer per question',
    'تايمر كل تحدي': 'timer per challenge',
    'بيفوّت': 'skips', 'يفوّت': 'skips', 'ولو': 'and if', 'انتوا': 'you are',
    'لاعبَين': 'two players', 'بيرجع': 'returns', 'يرجع': 'returns',
    'لك': 'to you', 'ليك': 'for you', 'تاني': 'again',
    'هيكسب': 'will win', 'بيكسب': 'wins', 'بيخسر': 'loses', 'هيخسر': 'will lose',
    'بيبدأ': 'starts', 'بيخلص': 'finishes', 'بياخد': 'takes', 'بيحط': 'puts',
    'يعرف': 'knows', 'ميعرفش': 'doesn’t know', 'عارف': 'knows',
    'شايف': 'sees', 'يشوف': 'sees', 'يبص': 'looks', 'بيبص': 'looks',
    'بيكتب': 'writes', 'يكتب': 'writes', 'ينفذ': 'carries out', 'نفّذ': 'carry out',
    'بيظهر': 'appears', 'يظهر': 'appears', 'يفضل': 'remains', 'فضل': 'remained',
    'يبقى': 'becomes', 'بيبقى': 'becomes', 'يكون': 'is', 'تكون': 'is',
    'كان': 'was', 'كانت': 'was', 'عايز': 'want', 'مش': 'not', 'مفيش': 'there is no',
    'فيه': 'there is', 'عليها': 'on it', 'عليه': 'on them', 'عليك': 'on you',
    'عنها': 'about it', 'عنه': 'about them', 'منها': 'from it', 'منه': 'from them',
    'بيها': 'with it', 'بيه': 'with it', 'فيها': 'in it', 'ليها': 'for it',
    'ليه': 'for them', 'معاه': 'with them', 'معاك': 'with you', 'معاهم': 'with them',
    'عندك': 'you have', 'عنده': 'they have', 'عندهم': 'they have',
    'قبل ما': 'before', 'بعد ما': 'after', 'أول ما': 'as soon as',
    'لحد ما': 'until', 'لحد': 'until', 'حتى لو': 'even if', 'بدل ما': 'instead of',
    'من غير ما': 'without', 'أي حد': 'anyone', 'أي واحد': 'anyone',
    'ولا واحد': 'not one', 'حاجة': 'thing', 'الحاجة': 'the thing',
    'كده': 'like that', 'زي': 'like', 'هياخدوا': 'will get', 'ياخدوا': 'get',
    'بيعمل': 'does', 'يعمل': 'does', 'بيقدر': 'can', 'بيفضل': 'keeps',
    'بيكمل': 'continues', 'يكمل': 'continues', 'بيعدي': 'passes', 'يعدي': 'passes',
    'عدّى': 'passed', 'بيوقف': 'stops', 'يوقف': 'stops', 'وقف': 'stopped',
    'بيشيل': 'takes', 'يشيل': 'takes', 'شال': 'took', 'بيسيب': 'leaves',
    'يسيب': 'leaves', 'بيحكي': 'tells', 'بيسمع': 'hears', 'يسمع': 'hears',
    'بيتكلم': 'talks', 'يتكلم': 'talks', 'بيضحك': 'laughs',
    'السر': 'the secret', 'في السر': 'secretly', 'علناً': 'publicly',
    'بصوت عالي': 'out loud', 'بصوت عالٍ': 'out loud',
    'واحدة': 'one', 'واحد بس': 'only one', 'بس واحد': 'only one',
    'الوحيد': 'the only one', 'الأخيرة': 'the last', 'الأولى': 'the first',
    'الجاي': 'next', 'اللي جاي': 'the next', 'اللي فات': 'the previous',
    'دلوقتي بس': 'only now', 'على طول': 'right away', 'فوراً': 'immediately'
  });


  Object.assign(DICT, {
    'النقط': 'the points', 'بلاطة': 'tile', 'بلاطات': 'tiles', 'العكسي': 'reverse',
    'روليت': 'roulette', 'الألوان': 'the colors', 'ألوان': 'colors',
    'يوصل': 'reaches', 'الخصم': 'the opponent', 'خصمك': 'your opponent',
    'مجبر': 'forced', 'تلميح': 'hint', 'مكتوب': 'written', 'الأول': 'the first',
    'طول': 'length', 'خط': 'line', 'لوحده': 'on its own', 'وتقدر': 'and you can',
    'تخلّص': 'finish', 'بدري': 'early', 'تخدعهم': 'fool them', 'دماغه': 'their mind',
    'بنقطها': 'by its points', 'وهكذا': 'and so on', 'وتتضاف': 'and is added',
    'لمجموعه': 'to their total', 'قيمة': 'value', 'قيمتها': 'its value',
    'زيها': 'like it', 'وبتختار': 'and you choose', 'الجديد': 'the new',
    'اللعب': 'play', 'هيكمّل': 'will continue', 'وممنوع': 'and forbidden',
    'واختار': 'and choose', 'فريقك': 'your team', 'وخانات': 'and fields',
    'تتملى': 'be filled', 'بكلمات': 'with words', 'تبدأ': 'starts',
    'بنفس': 'with the same', 'والطرف': 'and the side', 'التاني': 'the other',
    'بتتسجل': 'are recorded', 'التقرير': 'the report', 'وبوتات': 'and bots',
    'الشوايب': 'the kings', 'كلهم': 'all of them', 'ما عدا': 'except',
    'كله': 'all of it', 'حدده': 'set it', 'لهدف': 'to the target',
    'القرار': 'the decision', 'بقرار': 'by decision of', 'قرأ': 'read',
    'يلعب': 'plays', 'بيلعب': 'plays', 'تلعب': 'you play', 'العب': 'play',
    'بينزل': 'drops', 'بيرمي': 'plays', 'يبدّل': 'swaps', 'تبديل': 'swap',
    'تدوير': 'rotate', 'يمرّر': 'passes', 'بيمرّر': 'passes', 'يتخطى': 'skips',
    'تخطي': 'skip', 'عكس': 'reverse', 'اتجاه': 'direction', 'يطابق': 'matches',
    'طابق': 'matched', 'رمز': 'symbol', 'الرمز': 'the symbol', 'برية': 'wild',
    'البرية': 'the wild', 'ملون': 'colored', 'الملون': 'the colored',
    'أحمر': 'red', 'أزرق': 'blue', 'أخضر': 'green', 'أصفر': 'yellow',
    'أسود': 'black', 'أبيض': 'white', 'مجموعها': 'their sum', 'يساوي': 'equals',
    'أكبر': 'bigger', 'أصغر': 'smaller', 'غيره': 'someone else',
    'الفاضل': 'remaining', 'فاضل': 'left', 'فاضلة': 'remaining',
    'يتبقى': 'remains', 'يفضى': 'empties', 'تفضى': 'empties', 'مليان': 'full',
    'فاضي': 'empty', 'مكشوف': 'face-up', 'بيكشف': 'exposes', 'مستخبي': 'hidden',
    'مخبي': 'hiding', 'يخبي': 'hides', 'أسرار': 'secrets', 'يفضح': 'exposes',
    'يعرفوا': 'know', 'عارفين': 'know', 'شايفين': 'see', 'بيتنفذ': 'is carried out',
    'اتنفذ': 'was carried out', 'تنفيذ': 'execution', 'التنفيذ': 'the execution',
    'يثبت': 'holds still', 'اثبت': 'hold still', 'ثبات': 'hold',
    'العد التنازلي': 'the countdown', 'عد تنازلي': 'countdown', 'الصفر': 'zero',
    'عند الصفر': 'at zero', 'لحظة': 'moment', 'اللحظة': 'the moment',
    'نفس اللحظة': 'the same moment', 'بسرعة': 'quickly', 'ببطء': 'slowly',
    'بهدوء': 'calmly', 'عالي': 'loud', 'سكوت': 'silence', 'تتفرج': 'watch',
    'اتفرج': 'watch', 'يستمتع': 'enjoys', 'استمتع': 'enjoy', 'ضحك': 'laughter',
    'مضحك': 'funny', 'مضحكة': 'funny', 'حكايات': 'stories',
    'فلسفي': 'philosophical', 'مجنون': 'crazy', 'مشاكل': 'problems',
    'عميق': 'deep', 'خانات': 'fields', 'الحروف': 'the letters',
    'بيتوزع': 'is dealt', 'يتوزع': 'is dealt', 'وزّع': 'deal', 'توزيع': 'dealing',
    'بيتخلط': 'is shuffled', 'اخلط': 'shuffle', 'خلط': 'shuffle',
    'بيتحسب': 'is counted', 'تتحسب': 'is counted', 'احسب': 'count',
    'حساب': 'counting', 'بيتجمع': 'accumulates', 'تتجمع': 'accumulate',
    'بيتراكم': 'builds up', 'يتراكم': 'builds up', 'تراكم': 'build-up',
    'بيتشال': 'is removed', 'تتشال': 'is removed', 'شيل': 'remove',
    'بيتفتح': 'opens', 'يتفتح': 'opens', 'افتح': 'open', 'اقفل': 'close',
    'بيتقفل': 'closes', 'اتقفل': 'closed', 'مفتوح': 'open', 'مقفول': 'closed',
    'مقفولة': 'locked', 'نهائي': 'final', 'نهائية': 'final', 'نهائياً': 'for good',
    'اختيارياً': 'optionally', 'إجباري': 'mandatory', 'مسموح': 'allowed',
    'ممنوع': 'forbidden', 'الممنوع': 'the forbidden', 'حرام': 'forbidden',
    'حلال': 'allowed', 'صحيحة': 'correct', 'صحيح': 'correct',
    'خاطئة': 'wrong', 'مكرر': 'duplicate', 'مكررة': 'duplicate',
    'فريد': 'unique', 'فريدة': 'unique', 'شائع': 'common', 'شائعة': 'common',
    'نادر': 'rare', 'مشهور': 'famous', 'معروف': 'known', 'المعروف': 'the known',
    'غريب': 'strange', 'عجيب': 'odd', 'طبيعي': 'normal', 'الطبيعي': 'the normal',
    'خاص': 'special', 'الخاص': 'the special', 'خاصة': 'special',
    'عام': 'general', 'العامة': 'general', 'شخصي': 'personal',
    'شخصية': 'character', 'شخصيات': 'characters', 'حقيقي': 'real',
    'حقيقية': 'real', 'في الحقيقة': 'in real life', 'تمثيل': 'acting',
    'يمثّل': 'acts', 'قلّد': 'copy', 'تقليد': 'mimicry', 'بيقلد': 'copies',
    'متأخر': 'late', 'اتأخر': 'was late', 'اللي اتأخر': 'whoever is late',
    'مستعجل': 'in a hurry', 'استعجل': 'hurry', 'على مهلك': 'take your time',
    'خلي بالك': 'be careful', 'انتبه': 'pay attention', 'ركّز': 'focus',
    'فكّر': 'think', 'بيفكر': 'thinks', 'يفكر': 'thinks', 'خمّنوا': 'guess',
    'استنتج': 'deduce', 'يستنتج': 'deduces', 'شاكك': 'suspecting',
    'شكك': 'your doubt', 'متأكد': 'sure', 'أكيد': 'surely', 'يمكن': 'maybe',
    'غالباً': 'probably', 'أحياناً': 'sometimes', 'ساعات': 'sometimes',
    'دايماً': 'always', 'أبداً': 'never', 'نادراً': 'rarely', 'كتير': 'a lot',
    'قليل': 'little', 'قليلة': 'little', 'شوية': 'a bit', 'حبة': 'a bit',
    'جداً': 'very', 'أوي': 'very', 'خالص': 'at all', 'تماماً': 'completely',
    'تقريباً': 'almost', 'بالظبط': 'exactly', 'حوالي': 'about'
  });


  /* New public features: lobby teams, switch game, dynamic decks,
   * manual hand order, Basra modes, bot-punishment rule. */
  Object.assign(DICT, {
    'الفريق بيتحدد من جوه الروم في اللوبي، مش قبل الدخول.': 'Your team is chosen inside the room lobby, not before entering.',
    '🔀 بدّل اللعبة من غير ما تخرج من الروم:': '🔀 Switch game without leaving the room:',
    '🔀 بدّل اللعبة من نفس الروم:': '🔀 Switch game in the same room:',
    'بدّل اللعبة': 'Switch game',
    'نفس كود الروم ونفس اللاعبين. الأدوار والفرق والإعدادات هتتصفر لافتراضي اللعبة الجديدة وتتظبط من اللوبي. التبديل في اللوبي بس.':
      'Same room code and same players. Roles, teams and settings reset to the new game defaults and are adjusted in the lobby. Switching is lobby-only.',
    'نفس الكود واللاعبين — في اللوبي بس، والإعدادات/الأدوار/الفرق تتصفر للعبة الجديدة.':
      'Same code and players — lobby only; settings, roles and teams reset for the new game.',
    'عادي — كومة واحدة على الأقل، خروج عند 25 على الأقل': 'Normal — at least 1 deck, knockout at 25 or more',
    '🃏🃏 ضعف الورق — كومتين على الأقل، خروج عند 35 على الأقل': '🃏🃏 Double deck — at least 2 decks, knockout at 35 or more',
    'نسخ مطلوبة (التلقائي حد أدنى):': 'Requested copies (automatic floor is the minimum):',
    'كومات إضافية فوق التلقائي:': 'Extra decks above the automatic floor:',
    'كومات إضافية فوق التلقائي': 'Extra decks above the automatic floor',
    'التلقائي حسب عدد اللاعبين: 2–6 كومة وحد رحمة 25، 7–11 كومتين وحد 35، 12–15 ثلاث كومات وحد 45. الزيادة فوقه بس، ومفيش نزول عنه.':
      'Automatic by player count: 2–6 = 1 deck, Mercy limit 25; 7–11 = 2 decks, limit 35; 12–15 = 3 decks, limit 45. You can only add above it, never go below.',
    '👥 فرق — فريق أ ضد فريق ب': '👥 Teams — Team A vs Team B',
    '👥 فرق أ ضد ب': '👥 Teams A vs B',
    '⚔️ كل واحد ضد الكل — نقط فردية': '⚔️ Free-for-all — individual points',
    '⚔️ كل واحد ضد الكل': '⚔️ Free-for-all',
    'كل واحد ضد الكل': 'free-for-all',
    'لحد 12 لاعب. الكومات التلقائية: 1–4 لاعبين كومة، 5–8 كومتين، 9–12 ثلاث كومات، وممنوع النزول عنها. في وضع الفرق عيّن 🅰️/🅱️ من قائمة اللاعبين في اللوبي.':
      'Up to 12 players. Automatic decks: 1–4 players = 1 deck, 5–8 = 2, 9–12 = 3, and you can never go below that. In teams mode assign 🅰️/🅱️ from the lobby player list.',
    'فرق أو كل واحد ضد الكل — الولد يقش، الكومي، والبصرة بـ10': 'Teams or free-for-all — Jack sweeps, Koomi, Basra +10',
    'الكومات الفعلية': 'Effective decks',
    'الحد التلقائي': 'automatic floor',
    'التلقائي': 'automatic',
    'إضافية من الهوست': 'extra from the host',
    'إضافية': 'extra',
    'ممنوع النزول عنه': 'cannot go below it',
    'ممنوع النزول عنها': 'cannot go below it',
    'لأن عدد اللاعبين': 'because there are',
    'لأن اللاعبين': 'because there are',
    'كومة لكل 4': 'one deck per 4 players',
    'الخروج عند': 'knockout at',
    'كومات': 'decks',
    'كومة': 'deck',
    'لاعب فردي': 'solo player',
    'فردي': 'solo',
    'فريق أ': 'Team A',
    'فريق ب': 'Team B',
    'حطه في فريق أ': 'Put them on Team A',
    'حطه في فريق ب': 'Put them on Team B',
    'باقي في الكومة': 'left in the shoe',
    'ترتيب الإيد': 'Order hand',
    'خلص الترتيب': 'Done ordering',
    'رتّب إيدك يدوياً': 'Reorder your hand',
    'قدّم الكارت': 'Move card earlier',
    'أخّر الكارت': 'Move card later',
    'مفيش تنفيذ': 'No execution',
    'الخسران بوت': 'The loser is a bot',
    'والبوت ميتنفذش عليه عقاب': 'and a punishment is never executed on a bot',
    'البوت ميتنفذش عليه عقاب': 'a punishment is never executed on a bot',
    'فمفيش تنفيذ في الراوند ده': 'so there is no execution this round',
    'فمفيش تنفيذ في النهائي ده': 'so there is no execution in this final',
    'مفيش بشر مرشحين للعقاب، فمفيش تنفيذ المرة دي.': 'There are no human candidates for the punishment, so there is no execution this time.',
    'مفيش عقاب اتسحب من البول': 'No punishment was drawn from the pool',
    'عقاب زي ما هما': 'punishments remain as they were',
    'البوت يضيف عقاب بس، والتنفيذ على البشر فقط': 'Bots only add punishments; execution is for humans only',
    'البوت يضيف بس والتنفيذ على البشر فقط': 'Bots only add; execution is for humans only',
    'كان في تعادل في الأقل بين البشر': 'There was a tie for lowest among the humans',
    'البوتات المتعادلة': 'The tied bots',
    'بره الاختيار لأن العقاب ميتنفذش على بوت': 'are out of the pick because a punishment is never executed on a bot',
    'بره الاختيار': 'are out of the pick',
    'عقاب الراوند: مفيش بشر مرشحين، فمفيش تنفيذ ومفيش سحب من البول':
      'Round punishment: no human candidates, so no execution and nothing drawn from the pool',
    'ومفيش سحب من البول': 'and nothing drawn from the pool',
    'لعبة غير معروفة': 'Unknown game',
    'تبديل اللعبة من اللوبي بس — خلصوا الماتش وارجعوا للوبي الأول':
      'Game switching is lobby-only — finish the match and return to the lobby first',
    'مينفعش تبدل للعبة دي': 'You cannot switch to this game',
    'أقصى عدد لاعبين': 'maximum players',
    'بشر في الغرفة — قللوا العدد الأول': 'humans in the room — reduce the count first',
    'وانتوا': 'and you have',
    'تحديد الفريق من اللوبي بس': 'Teams are assigned in the lobby only',
    'اللعبة دي مفيهاش فرق': 'This game has no teams',
    'تقدر تغير فريقك انت بس — الهوست يقدر يغير فرق الكل':
      'You can only change your own team — the host can change everyone’s team',
    'الهوست بس يقدر يبدل اللعبة من جوه الروم': 'Only the host can switch the game inside the room',
    'وضع الفرق في البصرة محتاج لاعب واحد على الأقل في كل فريق — ظبط الفرق من اللوبي':
      'Basra teams mode needs at least one player on each team — fix the teams in the lobby',
    'شرح الألعاب': 'Game guide',
    'شرح كروت UNO': 'UNO cards guide',
    '🌐 اللغة لكل جهاز:': '🌐 Language per device:',
    '🔀 تبديل اللعبة من جوه الروم:': '🔀 Switch game inside the room:',
    '👥 الفريق من اللوبي:': '👥 Team from the lobby:',
    '↕️ ترتيب الإيد يدوياً:': '↕️ Manual hand ordering:',
    'زرار تبديل اللغة بيبدل واجهة جهازك بس بين العربي والإنجليزي وبيتحفظ محلياً على نفس الجهاز، وبيبدل اتجاه الصفحة RTL/LTR. تغييرك للغة ميأثرش على أي لاعب تاني ولا على شاشة الهوست، وكل جهاز يقدر يختار لغته لوحده. أسماء اللاعبين بتفضل زي ما اتكتبت بالظبط. بنوك المحتوى العربي (الأسئلة والمواقف والكلمات) بتفضل محتوى عربي، لكن الواجهة والإشعارات وتقرير الأحداث ورسائل الخطأ حوالينها بتترجم.':
      'The language toggle switches only your device between Arabic and English, is saved locally on that device, and flips the page direction RTL/LTR. It never affects another player or the host display; every device chooses its own language. Player names stay exactly as written. Arabic content banks (questions, prompts and words) remain Arabic content, while the surrounding UI, notifications, event report and error messages translate.',
    'الهوست من تلفونه أو من شاشة العرض يقدر يبدل اللعبة وهو في اللوبي من غير ما يخرج أو يعمل روم جديدة — نفس الكود ونفس اللاعبين. الأدوار والفرق والإعدادات بتتصفر لافتراضي اللعبة الجديدة وبعدين تتظبط من اللوبي. البوتات بتفضل بس لو اللعبة الجديدة بتدعمها وفي حدود عددها، والزائد بيتمسح. لو البشر أكتر من حد اللعبة الجديدة التبديل بيتمنع برسالة واضحة. مفيش تبديل أثناء اللعب؛ بس في اللوبي أو بعد نهاية الماتش والرجوع للوبي.':
      'The host, from their phone or the display screen, can switch games in the lobby without leaving or creating a new room — same code, same players. Roles, teams and settings reset to the new game defaults and are then adjusted in the lobby. Bots stay only if the new game supports them and within its cap; excess bots are removed. If the humans exceed the new game cap, switching is blocked with a clear message. No switching during play — lobby only, or after the match ends and you return to the lobby.',
    'قبل دخول الروم بتختار دورك بس (لاعب/حكم/مشاهد حسب اللعبة). الفريق 🅰️/🅱️ بيتحدد من جوه الروم في اللوبي في الألعاب اللي فيها فرق، وانت تقدر تغير فريقك والهوست يقدر يعيّن فرق الكل (بما فيهم البوتات) من تلفونه أو شاشة العرض.':
      'Before entering a room you only pick your role (player/referee/spectator, per game). Team 🅰️/🅱️ is assigned inside the lobby in team games; you can change your own team and the host can assign everyone’s teams (bots included) from their phone or the display screen.',
    'في أونو وبصرة/كوتشينة ودومينو والشايب وأشك، زرار «ترتيب الإيد» فوق جنب زرار الصوت وزرار مغادرة الغرفة. دوسه وحرّك الكروت/البلاطات بالسحب باللمس أو الماوس، أو بالأسهم اللي بتظهر على كل كارت. وانت في وضع الترتيب التاپ على الكارت ميلعبوش. الترتيب بيتحفظ محلياً لكل لاعب/لعبة على جهازك وبيصمد مع السحب واللعب وإعادة الاتصال؛ الكارت الجديد بييجي في الآخر واللي اتلعب بيختفي.':
      'In UNO, Basra, Domino, Shayeb and Ashak, the “Order hand” button at the top sits beside the sound and Leave Room buttons. Tap it and move cards/tiles by touch or mouse drag, or with the arrows on each card. Tapping a card in edit mode never plays it. The order is saved locally per player/game on your device and survives draws, plays and reconnects; new cards append at the end and played cards disappear.',
    'الكومات الديناميكية:': 'Dynamic decks:',
    'عدد كومات أونو بيزيد تلقائياً مع عدد اللاعبين وممنوع ينزل عن الحد التلقائي:':
      'UNO deck count rises automatically with player count and can never go below the automatic floor:',
    '2–6 لاعبين = كومة 168 كارت وحد رحمة 25': '2–6 players = 1 deck of 168 cards, Mercy limit 25',
    '7–11 = كومتين 336 وحد 35': '7–11 = 2 decks, 336 cards, limit 35',
    '12–15 = ثلاث كومات 504 وحد 45': '12–15 = 3 decks, 504 cards, limit 45',
    'الهوست يقدر يزود كومات إضافية فوق التلقائي، وأوضاع ضعف الورق/المخصص بتشتغل كطلب زيادة فوق الحد ومتنزلش عنه أبداً. اللوبي بيبين للهوست عدد الكومات الفعلي وسبب الحد التلقائي.':
      'The host may add extra decks above the floor; double-deck/custom modes act as requests above the floor and never drop below it. The lobby shows the host the effective deck count and why the floor is what it is.',
    'الكوتشينة المصرية من': 'The Egyptian card game for',
    '2 لـ12 لاعب': '2–12 players',
    'بوضعين من اللوبي:': 'in two lobby modes:',
    'فريق أ ضد فريق ب، متوازنين قدر الإمكان وترتيب اللعب بيبدّل بين الفريقين':
      'Team A vs Team B, balanced as far as possible, play order alternates between the teams',
    'بنقط فردية. الفريق بيتعيّن من اللوبي، والبوتات شغالة في الوضعين وبعدد كبير.':
      'with individual points. Teams are assigned in the lobby, and bots work in both modes and at large counts.',
    'كومة 52 لكل 4 لاعبين تلقائياً ومن غير تدخل:': 'One 52-card deck per 4 players automatically, with no host action:',
    '1–4 لاعبين كومة، 5–8 كومتين، 9–12 ثلاث كومات': '1–4 players = 1 deck, 5–8 = 2 decks, 9–12 = 3 decks',
    'أول ما العدد يعدي 4 الكومات بتتضاعف لوحدها. الهوست يقدر يزود كومات إضافية فوق الحد التلقائي وينقص الإضافي لحد صفر، بس المجموع':
      'As soon as the count passes 4 the decks double by themselves. The host may add extra decks above the automatic floor and reduce the extra back to zero, but the total',
    'مينزلش عن التلقائي أبداً': 'never goes below the automatic floor',
    'التوزيع:': 'Dealing:',
    '4 كروت لكل لاعب و4 مكشوفين على الأرض، والأرض الافتتاحية مفيهاش ولد ولا 7 ديناري. لما الأيادي تفضى يتوزع 4 تانيين. آخر توزيع لو الكومة مكفتش 4 لكل واحد، الباقي بيتوزع كارت كارت بالترتيب بدءاً من اللي بعد الموزع لحد ما يخلص، واللي إيده فضيت بيعدي دوره لحد ما كل الأيادي تفضى وينتهي الراوند بعدل.':
      'Four cards to each player and four face-up on the table; the opening table never has a Jack or the 7 of Diamonds. When hands empty, four more are dealt. In the final partial deal, if the shoe cannot give everyone four, the remainder is dealt one by one in order starting after the dealer until it runs out, and empty hands are skipped until every hand is empty and the round ends fairly.',
    'الأغلبية يعني أكتر من نص إجمالي كروت الراوند كلها (مع تعدد الكومات النص بيتحسب من المجموع الكلي)':
      'Majority means more than half of all round cards (with multiple decks, half is counted from the grand total)',
    'والتعادل في النص بالظبط محدش ياخدها. نقط الآص والولد و2 التريفل و10 الديناري بتتحسب':
      'and an exact half split scores nobody. Ace, Jack, 2 of Clubs and 10 of Diamonds points count',
    'لكل نسخة': 'per copy',
    'في كل كومة: كل آص 1، كل ولد 1، كل 2 تريفل 2، كل 10 ديناري 3، وكل بصرة':
      'in each deck: each Ace 1, each Jack 1, each 2 of Clubs 2, each 10 of Diamonds 3, and each Basra',
    'في وضع الفرق النقط للفريق، وفي كل واحد ضد الكل النقط فردية.':
      'In teams mode points go to the team; in free-for-all points are individual.',
    'نظام العقاب الاختياري شغال في الوضعين.': 'The optional punishment system works in both modes.',
    'البوتات والعقاب:': 'Bots and punishment:',
    'البوت يضيف عقاب من القائمة الجاهزة لكن': 'A bot adds a punishment from the preset list, but',
    'العقاب ميتنفذش عليه أبداً': 'a punishment is never executed on it',
    'لو البوت متعادل في الأقل مع بشر، الاختيار العشوائي من البشر المتعادلين بس ويتعلن التعادل والبوتات اللي كانت متعادلة. لو البوت هو الخسران الأقل لوحده (أو كل المرشحين بوتات)':
      'If a bot ties for lowest with humans, the random pick is among the tied humans only and the tie and tied bots are announced. If the bot is the sole lowest loser (or every candidate is a bot)',
    'مفيش تنفيذ في الراوند/النهائي ده': 'there is no execution that round/final',
    'وبتظهر رسالة واضحة إن الخسران بوت، ومفيش عقاب بيتسحب من البول. ولو مفيش بشر مرشحين أصلاً مفيش تنفيذ.':
      'and a clear message says the loser is a bot, with nothing drawn from the pool. If there are no human candidates at all, there is no execution.'
  });


  Object.assign(DICT, {
    'ممنوع النزول عن التلقائي': 'cannot go below the automatic floor',
    'النزول عن': 'going below',
    'وفاضل': 'and there remain',
    'في الإيد': 'in hand',
    'خد': 'captured',
    'عيّن فريقك من الأزرار جنب اسمك': 'assign your team with the buttons beside your name',
    'فرق': 'teams',
    'على الأرض': 'on the table',
    'لكل لاعب': 'per player',
    'خد بنفس الرقم أو بمجموعه': 'capture by matching rank or by a sum',
    'الولد يقش': 'the Jack sweeps',
    '7 الديناري الكومي': 'the 7 of Diamonds is Koomi',
    'والبصرة بـ10': 'and Basra is +10',
    'البصرة بـ10': 'Basra +10',
    'أيهما أول': 'whichever comes first',
    'اختار دورك وفريقك من الأزرار جنب اسمك': 'choose your role and team with the buttons beside your name',
    'بنقط فردية': 'with individual points',
    'عقاب الراوند': 'Round punishment',
    'عقاب النهائي': 'Final punishment',
    'فريق 🅰️ أ': 'Team 🅰️ A',
    'فريق 🅱️ ب': 'Team 🅱️ B',
    '🅰️ أ': '🅰️ A',
    '🅱️ ب': '🅱️ B',
    'كسب الجيم': 'won the game',
    'كسب الجيم كله': 'won the whole game'
  });


  Object.assign(DICT, {
    'استجواب': 'interrogation',
    'آخر واحد مخفي': 'the last one still hidden',
    'عدد الراوندات (كل راوند = الكل يقعد في الكرسي):': 'Number of rounds (each round = everyone sits in the chair):',
    'الراوندات': 'rounds',
    'يقعد': 'sits',
    'الكرسي': 'the chair'
  });


  Object.assign(DICT, {
    "Who Said It / You're Out — استجواب، آخر واحد مخفي يكسب": "Who Said It / You're Out — interrogation, the last one still hidden wins",
    'سؤالاً': 'questions',
    'عدد الجولات (ممثل جديد كل جولة):': 'Number of rounds (a new actor each round):',
    'الجولات': 'rounds',
    'ممثل': 'actor',
    'سريع': 'fast',
    'العادي': 'normal',
    'طويل': 'long',
    'البوت يضيف عقاب جاهز لكن العقاب ميتنفذش عليه أبداً؛ لو البوت الخسران لوحده مفيش تنفيذ في الراوند/النهائي ده.':
      'A bot adds a preset punishment but a punishment is never executed on it; if the bot is the sole loser there is no execution that round/final.',
    'البوت يضيف': 'The bot adds',
    'عقاب جاهز': 'a preset punishment',
    'لو البوت الخسران لوحده': 'if the bot is the sole loser'
  });

  /* ---------------- pure helpers ---------------- */

  function escapeRegExp(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // Wrap a name/value so bidi reordering can't scramble it inside a
  // sentence of the other direction. Already-isolated text is left alone.
  function isolateName(name) {
    var s = String(name == null ? '' : name);
    if (!s || s.indexOf(FSI) !== -1) return s;
    return FSI + s + PDI;
  }

  // Isolate every occurrence of each name in `text`. HTML tags (and thus
  // attribute values inside them) are never touched.
  function isolateNames(text, names) {
    var s = String(text == null ? '' : text);
    if (!names || !names.length) return s;
    var list = names.filter(function (n) { return n != null && String(n).length; })
      .map(String)
      .sort(function (a, b) { return b.length - a.length; });
    if (!list.length) return s;
    return s.split(/(<[^>]*>)/g).map(function (part) {
      if (!part || part.charAt(0) === '<') return part;
      list.forEach(function (name) {
        part = part.replace(new RegExp(escapeRegExp(name), 'g'), function (m, offset, whole) {
          if (whole.charAt(offset - 1) === FSI) return m;
          return FSI + m + PDI;
        });
      });
      return part;
    }).join('');
  }

  function westernDigits(s) {
    return s.replace(/[\u0660-\u0669]/g, function (d) {
      return String(d.charCodeAt(0) - 0x0660);
    }).replace(/[\u06F0-\u06F9]/g, function (d) {
      return String(d.charCodeAt(0) - 0x06F0);
    });
  }

  // A captured slot is usually a player name: keep it verbatim, isolated.
  // If it is a known UI term (team, game name, category…) translate it.
  var activeNames = null;
  function slot(s) {
    var v = String(s == null ? '' : s).trim();
    if (!v) return v;
    if (activeNames && activeNames.indexOf(v) !== -1) return isolateName(v);
    if (Object.prototype.hasOwnProperty.call(DICT, v)) return DICT[v];
    if (/^[\d\s.,\/+\-–—:%×()]+$/.test(v)) return westernDigits(v);
    var pre = v.match(/^([^\p{L}\d]+)(.+)$/u);
    if (pre && /\p{L}/u.test(pre[2])) return pre[1] + isolateName(pre[2].trim());
    return isolateName(v);
  }

  function quoted(s) { return '«' + isolateName(String(s).trim()) + '»'; }

  var NUM = '([\\d\\u0660-\\u0669]+)';
  var ANY = '(.+?)';

  /* Dynamic sentence templates seen across the games. Anchored, ordered:
   * specific first, generic verb patterns last. Captures are names,
   * numbers or quoted content (answers/words/questions stay verbatim). */
  var PATTERNS = [
    /* ⚡ secret powers: the one generic public notice (name isolated) */
    [/^⚡ (.+?) استخدم قدرته$/, function (m) { return '⚡ ' + slot(m[1]) + ' used their power'; }],
    [/^⚡ مود القوى السرية شغال — اللفة (\d+) · لما حد يفعّل قدرة هيظهر بس «⚡ فلان استخدم قدرته»$/,
      function (m) { return '⚡ Secret Powers mode is on — lap ' + m[1] + ' · activations only ever show “⚡ name used their power”'; }],
    /* turns */
    [/^⏳ دور (.+?)…$/, function (m) { return '⏳ ' + slot(m[1]) + '’s turn…'; }],
    [/^🎤 دور (.+?) يسأل(.*)$/, function (m) { return '🎤 ' + slot(m[1]) + '’s turn to ask' + translateText(m[2]); }],
    [/^🔥 (.+?) في الكرسي · 🎤 دور (.+?) يسأل$/, function (m) { return '🔥 ' + slot(m[1]) + ' is in the chair · 🎤 ' + slot(m[2]) + '’s turn to ask'; }],
    [/^🔥 (.+?) في الكرسي · 🎤 (.+?) يسأل · الكذب ممنوع، المراوغة مسموحة$/, function (m) { return '🔥 ' + slot(m[1]) + ' is in the chair · 🎤 ' + slot(m[2]) + ' asks · lying is forbidden, dodging is allowed'; }],
    [/^📣 دور (.+?) يقول «نزّل كارت لو انت…»$/, function (m) { return '📣 ' + slot(m[1]) + '’s turn to say “Drop a card if it’s you…”'; }],
    [/^دورك — (.+)$/, function (m) { return 'Your turn — ' + translateText(m[1]); }],
    [/^دورك (.+)$/, function (m) { return 'Your turn ' + translateText(m[1]); }],
    [/^🎯 دورك — (.+)$/, function (m) { return '🎯 Your turn — ' + translateText(m[1]); }],
    [/^دور (.+)$/, function (m) { return slot(m[1]) + '’s turn'; }],

    /* wins / losses */
    [/^👑 فريق (🅰️ أ|🅱️ ب) كسب الجيم(?: بـ(\d+) نقطة)?!$/,
      function (m) { return '👑 Team ' + (m[1].indexOf('🅰️') !== -1 ? '🅰️ A' : '🅱️ B') + ' won the game' + (m[2] ? ' with ' + m[2] + ' points' : '') + '!'; }],
    [/^👑 خلصت الراوندات \((\d+)\) وفريق (🅰️ أ|🅱️ ب) كسب الجيم بـ(\d+) نقطة!$/,
      function (m) { return '👑 Rounds finished (' + m[1] + ') and Team ' + (m[2].indexOf('🅰️') !== -1 ? '🅰️ A' : '🅱️ B') + ' won the game with ' + m[3] + ' points!'; }],
    [/^👑 (.+?) آخر واحد فضل معاه كروت — كسب(?: اللعبة)?!$/, function (m) { return '👑 ' + slot(m[1]) + ' is the last one holding cards — wins!'; }],
    [/^👑 (.+?) آخر واحد فضل مخفي — كسب الماتش!$/, function (m) { return '👑 ' + slot(m[1]) + ' is the last one still hidden — wins the match!'; }],
    [/^👴 (.+?) فضل معاه الشايب(?: وخسر الراوند)?!$/, function (m) { return '👴 ' + slot(m[1]) + ' was left with the Jack and loses the round!'; }],
    [/^🏆 (.+?) كسب الراوند \+(\d+) نقطة — وهو اللي هيبدأ الراوند الجاي$/, function (m) { return '🏆 ' + slot(m[1]) + ' won the round +' + m[2] + ' points — and starts the next round'; }],
    [/^🏆 (.+?) كسب الماتش ([\d]+[–-][\d]+)$/, function (m) { return '🏆 ' + slot(m[1]) + ' won the match ' + m[2]; }],
    [/^🏆 (.+?) اختار إجابة (.+?) \(\+(\d+)(.*)\)$/, function (m) { return '🏆 ' + slot(m[1]) + ' picked ' + slot(m[2]) + '’s answer (+' + m[3] + translateText(m[4]) + ')'; }],
    [/^🏆 أفضل إكمال من (.+?) \(\+(\d+)\)$/, function (m) { return '🏆 Best completion by ' + slot(m[1]) + ' (+' + m[2] + ')'; }],
    [/^(.+?) كسبت (.+?)!$/, function (m) { return slot(m[1]) + ' won ' + slot(m[2]) + '!'; }],
    [/^(.+?) كسبت!$/, function (m) { return slot(m[1]) + ' won!'; }],
    [/^(.+?) خسرت(?: الراوند)?!$/, function (m) { return slot(m[1]) + ' lost!'; }],
    [/^(.+?) ماتت$/, function (m) { return slot(m[1]) + ' died'; }],
    [/^(.+?) خرجت من (?:اللعبة|الغرفة)$/, function (m) { return slot(m[1]) + ' left the game'; }],
    [/^(.+?) كسب الراوند(?: \+(\d+))?!?$/, function (m) { return slot(m[1]) + ' won the round' + (m[2] ? ' +' + m[2] : '') + '!'; }],
    [/^(.+?) كسب (.+?)!$/, function (m) { return slot(m[1]) + ' won ' + slot(m[2]) + '!'; }],
    [/^(.+?) كسب!$/, function (m) { return slot(m[1]) + ' won!'; }],
    [/^(.+?) يكسب$/, function (m) { return slot(m[1]) + ' wins'; }],
    [/^(.+?) خسر(?: الراوند)?!$/, function (m) { return slot(m[1]) + ' lost!'; }],

    /* death / leaving / exposure / survival */
    [/^💀 (.+?) مات(.*)$/, function (m) { return '💀 ' + slot(m[1]) + ' died' + translateText(m[2]); }],
    [/^(.+?) مات$/, function (m) { return slot(m[1]) + ' died'; }],
    [/^🚪 (.+?) خرج من اللعبة$/, function (m) { return '🚪 ' + slot(m[1]) + ' left the game'; }],
    [/^(.+?) خرج من (?:اللعبة|الغرفة)$/, function (m) { return slot(m[1]) + ' left the game'; }],
    [/^🤖 (.+?) فصل — بوت كمّل مكانه$/, function (m) { return '🤖 ' + slot(m[1]) + ' disconnected — a bot took their place'; }],
    [/^🎯 (.+?) اتكشف — You're Out!$/, function (m) { return '🎯 ' + slot(m[1]) + ' was exposed — You’re Out!'; }],
    [/^🚨 (.+?) انكشف! اللي صوتوا عليه صح خدوا \+(\d+)$/, function (m) { return '🚨 ' + slot(m[1]) + ' was exposed! Those who voted correctly got +' + m[2]; }],
    [/^🚨 (.+?) انكشف! سؤاله كان: «(.+?)» \(الأغلبية: «(.+?)»\)$/, function (m) { return '🚨 ' + slot(m[1]) + ' was exposed! Their question was: ' + quoted(m[2]) + ' (majority: ' + quoted(m[3]) + ')'; }],
    [/^😎 (.+?) نجا واندمج! سؤاله كان: «(.+?)» \(الأغلبية: «(.+?)»\)$/, function (m) { return '😎 ' + slot(m[1]) + ' survived and blended in! Their question was: ' + quoted(m[2]) + ' (majority: ' + quoted(m[3]) + ')'; }],
    [/^🚨 (.+?) انكشف! كان الممثل واتكشف في المهمة (\d+)$/, function (m) { return '🚨 ' + slot(m[1]) + ' was exposed! They were the actor, caught on mission ' + m[2]; }],
    [/^🎭 (.+?) كان الممثل ونجا من الـ4 مهمات \(\+(\d+)\)$/, function (m) { return '🎭 ' + slot(m[1]) + ' was the actor and survived all 4 missions (+' + m[2] + ')'; }],
    [/^❌ غلط! (.+?) مش الممثل — مهمة جديدة بنفس الممثل$/, function (m) { return '❌ Wrong! ' + slot(m[1]) + ' is not the actor — a new mission with the same actor'; }],
    [/^(.+?) انكشف!?(.*)$/, function (m) { return slot(m[1]) + ' was exposed!' + translateText(m[2]); }],
    [/^😎 (.+?) نجا واندمج وخد \+(\d+)$/, function (m) { return '😎 ' + slot(m[1]) + ' survived, blended in and got +' + m[2]; }],
    [/^🎭 (.+?) نجا وخد \+(\d+)$/, function (m) { return '🎭 ' + slot(m[1]) + ' survived and got +' + m[2]; }],
    [/^⏰ (.+?) نجا!$/, function (m) { return '⏰ ' + slot(m[1]) + ' survived!'; }],
    [/^(.+?) نجا!?(.*)$/, function (m) { return slot(m[1]) + ' survived!' + translateText(m[2]); }],
    [/^🎉 الأبرياء كسبوا! القاتل كان (.+)$/, function (m) { return '🎉 The innocents won! The killer was ' + slot(m[1]); }],
    [/^😈 القاتل كسب! كان (.+)$/, function (m) { return '😈 The killer won! It was ' + slot(m[1]); }],

    /* drawing / playing cards */
    [/^🃏 (.+?) سحب \+(\d+)$/, function (m) { return '🃏 ' + slot(m[1]) + ' drew +' + m[2]; }],
    [/^🂠 (.+?) سحب (\d+) ورقات لحد ما لقى لعبة$/, function (m) { return '🂠 ' + slot(m[1]) + ' drew ' + m[2] + ' cards until finding a playable one'; }],
    [/^(.+?) سحب (\d+) (?:ورقات|كروت|كارت)$/, function (m) { return slot(m[1]) + ' drew ' + m[2] + ' cards'; }],
    [/^⏳ (.+?) بيسحب من (.+?)…$/, function (m) { return '⏳ ' + slot(m[1]) + ' is drawing from ' + slot(m[2]) + '…'; }],
    [/^⚠️ (.+?) خلّص ورقه ومستني اللي بعده يصدّق أو يشك$/, function (m) { return '⚠️ ' + slot(m[1]) + ' played their last card and is waiting for the next player to believe or doubt'; }],
    [/^⚠️ (.+?) خلّص ورقه! قول «أشك» لو شاكك، أو صدّقه وخلاص$/, function (m) { return '⚠️ ' + slot(m[1]) + ' played their last card! Say “Ashak” if you doubt it, or just believe them'; }],
    [/^🤥 ارمي (\d+) مقلوب(.*)$/, function (m) { return '🤥 Play ' + m[1] + ' face-down' + translateText(m[2]); }],
    [/^🂠 كروت (.+?) المقلوبة — اختار واحد$/, function (m) { return '🂠 ' + slot(m[1]) + '’s face-down cards — pick one'; }],
    [/^🎯 دورك — اسحب كارت مقلوب من (.+?) \(دوس على أي كارت في مروحته\)$/, function (m) { return '🎯 Your turn — draw a face-down card from ' + slot(m[1]) + ' (tap any card in their fan)'; }],
    [/^🎯 دورك — اختار (.+?) وارمي 1-(\d+) مقلوبين \(صادق أو كداب، محدش يعرف\) — مفيش تعدية وانت بتبدأ الكومة$/,
      function (m) { return '🎯 Your turn — choose ' + slot(m[1]) + ' and play 1-' + m[2] + ' face-down (honest or lying, nobody knows) — no passing while you start the pile'; }],
    [/^🎯 دورك — ارمي 1-(\d+) على إعلان «(.+?)»(.*?)، أو قول أشك على رمية (.+)$/,
      function (m) { return '🎯 Your turn — play 1-' + m[1] + ' on the declared ' + quoted(m[2]) + translateText(m[3]) + ', or call Ashak on ' + slot(m[4]) + '’s play'; }],
    [/^🎯 دورك — دوس على كارت تلعبه \(الولد يقش الأرض، و7 الديناري الكومي\)$/,
      function () { return '🎯 Your turn — tap a card to play it (the Jack sweeps the table, 7 of Diamonds is the Komi)'; }],
    [/^تلعب \[(.+?)\|(.+?)\] على أنهي طرف؟$/, function (m) { return 'Play [' + m[1] + '|' + m[2] + '] on which end?'; }],
    [/^اختار من 1 لـ(\d+) الأول$/, function (m) { return 'Choose from 1 to ' + m[1] + ' first'; }],
    [/^أقصى حاجة (\d+) في الرمية الواحدة$/, function (m) { return 'Maximum ' + m[1] + ' in a single play'; }],

    /* answers / questions / guesses (content stays verbatim) */
    [/^✅ جاوبت: «(.+?)» — مستنيين الباقيين أو التايمر…$/, function (m) { return '✅ You answered: ' + quoted(m[1]) + ' — waiting for the others or the timer…'; }],
    [/^✅ جاوبت: «(.+?)» — مستنيين الباقيين…$/, function (m) { return '✅ You answered: ' + quoted(m[1]) + ' — waiting for the others…'; }],
    [/^🎯 (.+?) خمّن: «(.+?)» — الحكم بيحكم…$/, function (m) { return '🎯 ' + slot(m[1]) + ' guessed: ' + quoted(m[2]) + ' — the referee is deciding…'; }],
    [/^❓ (.+?) سأل: «(.+?)» — الحكم بيأكد…$/, function (m) { return '❓ ' + slot(m[1]) + ' asked: ' + quoted(m[2]) + ' — the referee is confirming…'; }],
    [/^❓ (.+?): «(.+?)» — (.+?) يجاوب$/, function (m) { return '❓ ' + slot(m[1]) + ': ' + quoted(m[2]) + ' — ' + slot(m[3]) + ' answers'; }],
    [/^❓ «(.+?)» — (.+?) يجاوب أيوه ولا لأ$/, function (m) { return '❓ ' + quoted(m[1]) + ' — ' + slot(m[2]) + ' answers yes or no'; }],
    [/^تخمينك: «(.+?)»؟ لو غلط تخمينك بيتحرق في الكرسي ده\.$/, function (m) { return 'Your guess: ' + quoted(m[1]) + '? If wrong, your guess burns on this chair.'; }],
    [/^تخمينك النهائي: «(.+?)»؟ لو غلط هيتحرق تخمين والدور هيروح\.$/, function (m) { return 'Your final guess: ' + quoted(m[1]) + '? If wrong, a guess burns and the turn passes.'; }],
    [/^الكلمة كانت: «(.+?)»$/, function (m) { return 'The word was: ' + quoted(m[1]); }],
    [/^آخر كلمة كانت: «(.+?)»$/, function (m) { return 'The last word was: ' + quoted(m[1]); }],
    [/^✅ الإجابة: (.+)$/, function (m) { return '✅ Answer: ' + slot(m[1]); }],
    [/^الإجابة: (.+)$/, function (m) { return 'Answer: ' + slot(m[1]); }],
    [/^❓ الأغلبية: «(.+?)» · 🕵️ المختلف: «(.+?)»$/, function (m) { return '❓ Majority: ' + quoted(m[1]) + ' · 🕵️ Odd one: ' + quoted(m[2]); }],
    [/^🕵️ سؤال المكشوف \((.+?)\):$/, function (m) { return '🕵️ The exposed one’s question (' + slot(m[1]) + '):'; }],
    [/^🚫 ممنوع تقول: «(.+?)»$/, function (m) { return '🚫 Forbidden to say: ' + quoted(m[1]); }],
    [/^💡 من (.+?): «(.+?)»$/, function (m) { return '💡 From ' + slot(m[1]) + ': ' + quoted(m[2]); }],
    [/^💡 (.+?) مجبر يدّي تلميح دلوقتي$/, function (m) { return '💡 ' + slot(m[1]) + ' must give a hint now'; }],
    [/^🕵️ نتيجة التحقيق: «(.+?)» بريء$/, function (m) { return '🕵️ Investigation result: ' + quoted(m[1]) + ' is innocent'; }],
    [/^🕵️ نتيجة التحقيق: «(.+?)» مافيا!$/, function (m) { return '🕵️ Investigation result: ' + quoted(m[1]) + ' is Mafia!'; }],

    /* voting / waiting / progress counters */
    [/^🗳️ صوّتت على (.+?) — مستنيين باقي الأصوات…$/, function (m) { return '🗳️ You voted for ' + slot(m[1]) + ' — waiting for the other votes…'; }],
    [/^🗳️ صوّتوا على (.+?) \((\d+)\/(\d+)(?: صوتوا)?\)$/, function (m) { return '🗳️ Vote for ' + slot(m[1]) + ' (' + m[2] + '/' + m[3] + ' voted)'; }],
    [/^🗳️ صوّت على (.+?) \((\d+)\/(\d+) صوتوا\)$/, function (m) { return '🗳️ Vote for ' + slot(m[1]) + ' (' + m[2] + '/' + m[3] + ' voted)'; }],
    [/^🗳️ قصة (.+?) مقنعة ولا لأ؟ \(✅ (\d+) · ❌ (\d+)\)$/, function (m) { return '🗳️ Is ' + slot(m[1]) + '’s story convincing? (✅ ' + m[2] + ' · ❌ ' + m[3] + ')'; }],
    [/^🎤 (.+?) بيحكي قصته عن «(.+?)»…$/, function (m) { return '🎤 ' + slot(m[1]) + ' is telling their story about ' + quoted(m[2]) + '…'; }],
    [/^📣 «نزّل كارت لو انت (.+?)» — قرر: أنا ولا مش عليّا؟ القرار مبيتغيرش 🔒$/,
      function (m) { return '📣 “Drop a card if you ' + isolateName(m[1]) + '” — decide: that’s me or not me? The decision can’t be changed 🔒'; }],
    [/^👀 (.+?) بيختار أفضل إجابة…$/, function (m) { return '👀 ' + slot(m[1]) + ' is choosing the best answer…'; }],
    [/^(.+?) \((\d+)\/(\d+) جاوبوا\)$/, function (m) { return translateText(m[1]) + ' (' + m[2] + '/' + m[3] + ' answered)'; }],
    [/^(.+?) \((\d+)\/(\d+) جاهزين\)$/, function (m) { return translateText(m[1]) + ' (' + m[2] + '/' + m[3] + ' ready)'; }],
    [/^(.+?) \((\d+)\/(\d+) صوتوا\)$/, function (m) { return translateText(m[1]) + ' (' + m[2] + '/' + m[3] + ' voted)'; }],
    [/^مستنيين (.+?)…$/, function (m) { return 'Waiting for ' + translateText(m[1]) + '…'; }],
    [/^في انتظار (.+?)…$/, function (m) { return 'Waiting for ' + translateText(m[1]) + '…'; }],
    [/^⏳ مستنيين (.+?)…$/, function (m) { return '⏳ Waiting for ' + translateText(m[1]) + '…'; }],

    /* rounds / questions / challenges / missions with numbers */
    [/^(?:🔁 )?راوند (\d+)\/(\d+)(.*)$/, function (m) { return 'Round ' + m[1] + '/' + m[2] + translateText(m[3]); }],
    [/^جولة (\d+) من (\d+)(.*)$/, function (m) { return 'Round ' + m[1] + ' of ' + m[2] + translateText(m[3]); }],
    [/^جولة (\d+)(.*)$/, function (m) { return 'Round ' + m[1] + translateText(m[2]); }],
    [/^سؤال (\d+) من (\d+)(.*)$/, function (m) { return 'Question ' + m[1] + ' of ' + m[2] + translateText(m[3]); }],
    [/^تحدي (\d+) من (\d+)(.*)$/, function (m) { return 'Challenge ' + m[1] + ' of ' + m[2] + translateText(m[3]); }],
    [/^مهمة (\d+) من (\d+)(.*)$/, function (m) { return 'Mission ' + m[1] + ' of ' + m[2] + translateText(m[3]); }],
    [/^الليلة (\d+) — (.+)$/, function (m) { return 'Night ' + m[1] + ' — ' + translateText(m[2]); }],
    [/^🌙 الليلة (\d+) — الدكتور يستيقظ$/, function (m) { return '🌙 Night ' + m[1] + ' — the doctor wakes up'; }],
    [/^🌙 الليلة (\d+) — المافيا تستيقظ$/, function (m) { return '🌙 Night ' + m[1] + ' — the Mafia wakes up'; }],
    [/^🌙 الليلة (\d+) — المحقق يستيقظ$/, function (m) { return '🌙 Night ' + m[1] + ' — the detective wakes up'; }],
    [/^راوندات: (\d+) · أسئلة الراوند: (\d+)$/, function (m) { return 'Rounds: ' + m[1] + ' · Questions per round: ' + m[2]; }],
    [/^(\d+) راوندات$/, function (m) { return m[1] + ' rounds'; }],
    [/^(\d+) جولات$/, function (m) { return m[1] + ' rounds'; }],
    [/^(\d+) أسئلة$/, function (m) { return m[1] + ' questions'; }],
    [/^(\d+) تحديات$/, function (m) { return m[1] + ' challenges'; }],
    [/^(\d+) مهمات$/, function (m) { return m[1] + ' missions'; }],
    [/^(\d+) بصرات$/, function (m) { return m[1] + ' Basras'; }],
    [/^بصرات (\d+)$/, function (m) { return 'Basras ' + m[1]; }],
    [/^قتلة (\d+)$/, function (m) { return 'Killers ' + m[1]; }],
    [/^أحياء (\d+)$/, function (m) { return 'Alive ' + m[1]; }],
    [/^أحياء: (\d+)$/, function (m) { return 'Alive: ' + m[1]; }],

    /* players / points / cards counts */
    [/^(\d+) لـ(\d+) لاعبين?$/, function (m) { return m[1] + '–' + m[2] + ' players'; }],
    [/^(\d+) لاعبين$/, function (m) { return m[1] + ' players'; }],
    [/^(\d+) لاعب$/, function (m) { return m[1] + ' player' + (m[1] === '1' ? '' : 's'); }],
    [/^لاعبين: (\d+)(.*)$/, function (m) { return 'Players: ' + m[1] + translateText(m[2]); }],
    [/^مشاهدين: (\d+)$/, function (m) { return 'Spectators: ' + m[1]; }],
    [/^(\d+) نقطة$/, function (m) { return m[1] + ' points'; }],
    [/^(\d+) نقط$/, function (m) { return m[1] + ' points'; }],
    [/^النقط: (.+)$/, function (m) { return 'Points: ' + westernDigits(m[1]); }],
    [/^المجموع (\d+)$/, function (m) { return 'Total ' + m[1]; }],
    [/^الهدف (\d+) نقطة$/, function (m) { return 'Target ' + m[1] + ' points'; }],
    [/^(\d+) كارت$/, function (m) { return m[1] + ' cards'; }],
    [/^(\d+) كروت$/, function (m) { return m[1] + ' cards'; }],
    [/^(\d+) ورقات$/, function (m) { return m[1] + ' cards'; }],
    [/^(\d+) ورقة$/, function (m) { return m[1] + ' tile' + (m[1] === '1' ? '' : 's'); }],
    [/^(\d+)ث$/, function (m) { return m[1] + 's'; }],
    [/^(\d+) ثواني$/, function (m) { return m[1] + ' seconds'; }],
    [/^· ⏱️ (\d+)ث$/, function (m) { return '· ⏱️ ' + m[1] + 's'; }],
    [/^🎮 (\d+) لعبة$/, function (m) { return '🎮 ' + m[1] + ' games'; }],
    [/^(\d+) لعبة جماعية على الشبكة المحلية: UNO ومافيا ودومينو وتخمين وغيرها — بدون إنترنت\.$/,
      function (m) { return m[1] + ' party games on your local network: UNO, Mafia, Dominoes, guessing and more — no internet.'; }],
    [/^LAN Games — (\d+) لعبة جماعية على نفس الواي فاي، بدون نت$/,
      function (m) { return 'LAN Games — ' + m[1] + ' party games on the same Wi-Fi, no internet'; }],

    /* labels with a name/value slot */
    [/^⚖️ الحكم: (.+)$/, function (m) { return '⚖️ Referee: ' + slot(m[1]); }],
    [/^🏆 الفائز: (.+)$/, function (m) { return '🏆 Winner: ' + slot(m[1]); }],
    [/^🎭 الممثل كان: (.+)$/, function (m) { return '🎭 The actor was: ' + slot(m[1]); }],
    [/^🎡 العقاب على (.+)$/, function (m) { return '🎡 The punishment goes to ' + slot(m[1]); }],
    [/^العقاب وقع على (.+?)!$/, function (m) { return 'The punishment landed on ' + slot(m[1]) + '!'; }],
    [/^تشيل (.+?) من الغرفة؟$/, function (m) { return 'Remove ' + slot(m[1]) + ' from the room?'; }],
    [/^🚨 أتهم (.+)$/, function (m) { return '🚨 Accuse ' + slot(m[1]); }],
    [/^اتهم (.+)$/, function (m) { return 'Accuse ' + slot(m[1]); }],
    [/^🔍 افحص (.+)$/, function (m) { return '🔍 Check ' + slot(m[1]); }],
    [/^صوّت على (.+)$/, function (m) { return 'Vote for ' + slot(m[1]); }],
    [/^غرفة (.+)$/, function (m) { return 'Room ' + slot(m[1]); }],
    [/^دورك السري (.+)$/, function (m) { return 'Your secret role: ' + translateText(m[1]); }],
    [/^كل خانة لازم تبدأ بحرف «(.+?)»$/, function (m) { return 'Every field must start with the letter ' + quoted(m[1]); }],
    [/^لسه ناقصك (\d+) خانة — لو وقفت دلوقتي هتخسر 5 نقط عن كل خانة ناقصة\/غلط\. توقف برضه؟ 🚌$/,
      function (m) { return 'You still have ' + m[1] + ' field(s) missing — if you stop now you lose 5 points per missing/wrong field. Stop anyway? 🚌'; }],
    [/^كان في تعادل في الأقل بين: (.+?) — والاختيار العشوائي وقع عليه$/,
      function (m) { return 'There was a tie for lowest between: ' + slot(m[1]) + ' — and the random pick landed on them'; }],
    [/^عقاب عشوائي من البول السري — محدش يعرف مين كتبه · فاضل (\d+) في البول$/,
      function (m) { return 'A random punishment from the secret pool — nobody knows who wrote it · ' + m[1] + ' left in the pool'; }],
    [/^العقاب بيتحط في بول سري بيتراكم طول الماتش \((\d+) عقاب لحد دلوقتي\)\.(.*)$/,
      function (m) { return 'Punishments go into a secret pool that builds up all match (' + m[1] + ' so far).' + translateText(m[2]); }],

    /* option labels */
    [/^تايمر (.+?) \(ثواني، 0 = من غير(.*)\):$/,
      function (m) { return translateText(m[1]) + ' timer (seconds, 0 = off' + translateText(m[2]) + '):'; }],
    [/^عدد (.+?):$/, function (m) { return 'Number of ' + translateText(m[1]) + ':'; }],
    [/^تصنيف (.+?):$/, function (m) { return translateText(m[1]) + ' category:'; }],
    [/^(.+?) \(ث، 0=من غير\) (.+)$/, function (m) { return translateText(m[1]) + ' (s, 0=off) ' + westernDigits(m[2]); }],
    [/^⏰ (.+?) \(ث، 0=من غير\) (.+)$/, function (m) { return '⏰ ' + translateText(m[1]) + ' (s, 0=off) ' + westernDigits(m[2]); }],
    [/^🎛️ مود مخصص: (\d+) نسخة كومة = (\d+) كارت — الخسارة عند (\d+) كارت$/,
      function (m) { return '🎛️ Custom mode: ' + m[1] + ' deck copies = ' + m[2] + ' cards — you lose at ' + m[3] + ' cards'; }],
    [/^🏆 مود النقط: أول واحد يوصل (\d+) نقطة — فائز الراوند ياخد نقط ورق الخاسرين$/,
      function (m) { return '🏆 Points mode: first to reach ' + m[1] + ' points — the round winner takes the losers’ card points'; }],
    [/^🔁 مود الراوندات: الجيم (\d+) راوندات — النقط بتتراكم وأعلى مجموع يكسب$/,
      function (m) { return '🔁 Rounds mode: the game is ' + m[1] + ' rounds — points accumulate and the highest total wins'; }],

    /* report fragments */
    [/^انكشف ×(\d+) · نجا ×(\d+) · صوّت صح ×(\d+)(?: · خمّن الكلمة ×(\d+))?$/,
      function (m) { return 'Exposed ×' + m[1] + ' · Survived ×' + m[2] + ' · Voted right ×' + m[3] + (m[4] ? ' · Guessed the word ×' + m[4] : ''); }],
    [/^نجا ×(\d+) · عرف ×(\d+)$/, function (m) { return 'Survived ×' + m[1] + ' · Knew ×' + m[2]; }],
    [/^حكى ×(\d+) · مقنع ×(\d+)$/, function (m) { return 'Told ×' + m[1] + ' · Convincing ×' + m[2]; }],
    [/^🌟 فريدة ×(\d+) · 👥 مكررة ×(\d+) · 🚫 ممنوعة ×(\d+)$/,
      function (m) { return '🌟 Unique ×' + m[1] + ' · 👥 Duplicate ×' + m[2] + ' · 🚫 Forbidden ×' + m[3]; }],
    [/^✅ صح ×(\d+) · ⚡ أسرع ×(\d+)$/, function (m) { return '✅ Correct ×' + m[1] + ' · ⚡ Fastest ×' + m[2]; }],
    [/^🏆 فاز ×(\d+)(.*)$/, function (m) { return '🏆 Won ×' + m[1] + translateText(m[2]); }],
    [/^🚩 اعتراض ×(\d+)$/, function (m) { return '🚩 Objections ×' + m[1]; }],
    [/^✅ خرج مركز (\d+) ·(.*)$/, function (m) { return '✅ Finished in place ' + m[1] + ' ·' + translateText(m[2]); }],
    [/^· صح: (\d+)$/, function (m) { return '· Correct: ' + m[1]; }],
    [/^· محدش جاوب صح$/, function () { return '· Nobody answered correctly'; }],
    [/^· ⚡ الأسرع: (.+)$/, function (m) { return '· ⚡ Fastest: ' + slot(m[1]); }],
    [/^⚡ أسرع إجابة صح: (.+?) \(\+(\d+)\)$/, function (m) { return '⚡ Fastest correct answer: ' + slot(m[1]) + ' (+' + m[2] + ')'; }],
    [/^⚡ أسرع إجابة فريدة: (.+?) \(\+(\d+)\)$/, function (m) { return '⚡ Fastest unique answer: ' + slot(m[1]) + ' (+' + m[2] + ')'; }],
    [/^👥 مكررة مع (.+)$/, function (m) { return '👥 Duplicate with ' + slot(m[1]); }],
    [/^⏭️ لاعب عدّى دوره \((\d+) ورا بعض\)$/, function (m) { return '⏭️ A player passed (' + m[1] + ' in a row)'; }],
    [/^كل اللاعبين عدّوا ورا بعض$/, function () { return 'All players passed in a row'; }],
    [/^0️⃣ كل الأيادي اتبدلت مع الدوران!$/, function () { return '0️⃣ All hands rotated!'; }],
    [/^🃏 بصرة \(كوتشينة\): 👥 فرق 🅰️(\d+) ضد 🅱️(\d+) — عيّن فريقك من الأزرار جنب اسمك · 4 كروت لكل لاعب و4 على الأرض — (.+)$/,
      function (m) { return '🃏 Basra (cards): 👥 Teams 🅰️' + m[1] + ' vs 🅱️' + m[2] + ' — assign your team with the buttons beside your name · 4 cards per player and 4 on the table — ' + translateText(m[3]); }],
    [/^🃏 بصرة \(كوتشينة\): ⚔️ كل واحد ضد الكل بنقط فردية · 4 كروت لكل لاعب و4 على الأرض — (.+)$/,
      function (m) { return '🃏 Basra (cards): ⚔️ Free-for-all with individual points · 4 cards per player and 4 on the table — ' + translateText(m[1]); }],
    [/^الكومات الفعلية (\d+) × 52 = (\d+) كارت · التلقائي (\d+) لأن اللاعبين (\d+) \(كومة لكل 4\)(?: · \+(\d+) إضافية من الهوست)? · ممنوع النزول عن التلقائي$/,
      function (m) { return 'Effective decks ' + m[1] + ' × 52 = ' + m[2] + ' cards · automatic ' + m[3] + ' because there are ' + m[4] + ' players (one deck per 4)' + (m[5] ? ' · +' + m[5] + ' extra from the host' : '') + ' · cannot go below the automatic floor'; }],
    [/^مفيش عقاب اتسحب من البول، وفاضل (\d+) عقاب زي ما هما\. البوت يضيف عقاب بس، والتنفيذ على البشر فقط\.$/,
      function (m) { return 'No punishment was drawn from the pool, and ' + m[1] + ' punishments remain as they were. Bots only add punishments; execution is for humans only.'; }],
    [/^👑 فريق (🅰️ أ|🅱️ ب) كسب الجيم!$/,
      function (m) { return '👑 Team ' + (m[1].indexOf('🅰️') !== -1 ? '🅰️ A' : '🅱️ B') + ' won the game!'; }],
    [/^👑 (.+?) كسب الجيم(?: كله)?!$/,
      function (m) { return '👑 ' + slot(m[1]) + ' won the game!'; }],
    [/^👑 (.+?) كسب الجيم بـ(\d+) نقطة!$/,
      function (m) { return '👑 ' + slot(m[1]) + ' won the game with ' + m[2] + ' points!'; }],
    [/^(.+?) على (.+)$/, function (m) {
        // e.g. "أحمد على الشمال" — only when the tail is a known term,
        // otherwise leave it to phrase substitution.
        if (Object.prototype.hasOwnProperty.call(DICT, m[2].trim())) {
          return slot(m[1]) + ' ' + DICT[m[2].trim()];
        }
        return null;
      }]
  ];

  /* Phrase substitution vocabulary, longest first. */
  var PHRASES = Object.keys(DICT)
    .filter(function (k) { return ARABIC_RE.test(k) && k.length >= 1; })
    .sort(function (a, b) { return b.length - a.length; });

  var AR_LETTER = /[\u0621-\u064A\u066E-\u06D3]/;

  function phraseSubstitute(s) {
    var out = s;
    for (var i = 0; i < PHRASES.length; i++) {
      var key = PHRASES[i];
      var idx = out.indexOf(key);
      while (idx !== -1) {
        var before = idx > 0 ? out.charAt(idx - 1) : '';
        var after = out.charAt(idx + key.length);
        // Whole-word only: don't eat part of a longer Arabic word/name.
        if (!AR_LETTER.test(before) && !AR_LETTER.test(after)) {
          out = out.slice(0, idx) + DICT[key] + out.slice(idx + key.length);
          idx = out.indexOf(key, idx + DICT[key].length);
        } else {
          idx = out.indexOf(key, idx + 1);
        }
      }
    }
    return out;
  }

  /**
   * Translate one Arabic UI string (or template with names/numbers) to
   * English. Pure: does not depend on the current language.
   * `names` (optional array) are protected verbatim and bidi-isolated.
   * Quoted «…» content (answers, secret words, questions) is preserved
   * unless it is itself a known UI phrase.
   */
  function translateText(text, names) {
    if (text == null) return text;
    var s = String(text);
    if (names === 'ar') return s;
    var nameList = Array.isArray(names) ? names : null;
    if (!ARABIC_RE.test(s) && !/[\u0660-\u06F9]/.test(s)) {
      return nameList ? isolateNames(s, nameList) : s;
    }
    var lead = (s.match(/^\s*/) || [''])[0];
    var trail = (s.match(/\s*$/) || [''])[0];
    var core = s.slice(lead.length, s.length - trail.length || undefined);
    if (!core) return s;

    // A bare player name is never translated, even if it is a UI word.
    if (nameList && nameList.map(String).indexOf(core) !== -1) {
      return lead + isolateName(core) + trail;
    }
    // 1) exact phrase
    if (Object.prototype.hasOwnProperty.call(DICT, core)) {
      return lead + DICT[core] + trail;
    }
    // 2) dynamic templates (names/numbers/quoted content captured)
    var prevNames = activeNames;
    activeNames = nameList ? nameList.map(String) : prevNames;
    try {
      for (var i = 0; i < PATTERNS.length; i++) {
        var m = core.match(PATTERNS[i][0]);
        if (m) {
          var r = PATTERNS[i][1](m);
          if (r != null) {
            return lead + (nameList ? isolateNames(r, nameList) : r) + trail;
          }
        }
      }
    } finally {
      activeNames = prevNames;
    }
    // 3) phrase substitution, protecting names + quoted content
    var held = [];
    function hold(value) {
      held.push(value);
      return '\uE000' + (held.length - 1) + '\uE001';
    }
    var work = core;
    if (nameList) {
      nameList.filter(Boolean).map(String)
        .sort(function (a, b) { return b.length - a.length; })
        .forEach(function (name) {
          work = work.split(name).join(hold(isolateName(name)));
        });
    }
    work = work.replace(/«([^»]*)»/g, function (whole, inner) {
      var t = inner.trim();
      if (Object.prototype.hasOwnProperty.call(DICT, t)) return '“' + DICT[t] + '”';
      return hold(quoted(inner));
    });
    work = work
      .replace(/جولة (\d+) من (\d+)/g, 'round $1 of $2')
      .replace(/سؤال (\d+) من (\d+)/g, 'question $1 of $2')
      .replace(/تحدي (\d+) من (\d+)/g, 'challenge $1 of $2')
      .replace(/مهمة (\d+) من (\d+)/g, 'mission $1 of $2')
      .replace(/راوند (\d+)\/(\d+)/g, 'round $1/$2')
      .replace(/الهدف (\d+) نقطة/g, 'target $1 points')
      .replace(/الهدف (\d+)/g, 'target $1')
      .replace(/(\d+) نقطة/g, '$1 points')
      .replace(/(\d+) نقط/g, '$1 points')
      .replace(/(\d+) كارت/g, '$1 cards')
      .replace(/(\d+) كروت/g, '$1 cards')
      .replace(/(\d+) ورقات/g, '$1 cards')
      .replace(/(\d+) لاعبين/g, '$1 players')
      .replace(/(\d+) لاعب/g, '$1 players')
      .replace(/(\d+) راوندات/g, '$1 rounds')
      .replace(/(\d+) جولات/g, '$1 rounds')
      .replace(/(\d+) ثواني/g, '$1 seconds')
      .replace(/أحياء: (\d+)/g, 'alive: $1')
      .replace(/لاعبين: (\d+)/g, 'players: $1')
      .replace(/مشاهدين: (\d+)/g, 'spectators: $1');
    work = phraseSubstitute(work);
    work = westernDigits(work)
      .replace(/،/g, ',')
      .replace(/؟/g, '?')
      .replace(/؛/g, ';')
      .replace(/\s+([,.!?;:…])/g, '$1')
      .replace(/ {2,}/g, ' ')
      .trim();
    work = work.replace(/\uE000(\d+)\uE001/g, function (_, n) { return held[Number(n)]; });
    return lead + work + trail;
  }

  /* ---------------- state ---------------- */

  var doc = typeof document !== 'undefined' ? document : null;
  var store = null;
  try { store = root.localStorage || null; } catch (e) { store = null; }

  function readStoredLang() {
    try {
      var v = store && store.getItem(STORAGE_KEY);
      return v === 'en' || v === 'ar' ? v : 'ar';
    } catch (e) { return 'ar'; }
  }

  var lang = readStoredLang();
  var listeners = [];

  function t(text, names) {
    if (lang === 'ar') {
      return Array.isArray(names) && names.length ? isolateNames(text, names) : text;
    }
    return translateText(text, names);
  }

  /* ---------------- DOM translation ---------------- */

  var ATTRS = ['title', 'placeholder', 'aria-label'];
  var SKIP_TAGS = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, NOSCRIPT: 1, CODE: 1, PRE: 1 };
  var originalText = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  var writtenText = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  var originalAttrs = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  var writtenAttrs = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  var BUTTON_ID = 'lanGamesLangBtn';

  function isSkipped(node) {
    var el = node && node.nodeType === 1 ? node : node && node.parentNode;
    while (el && el.nodeType === 1) {
      if (el.id === BUTTON_ID) return true;
      if (SKIP_TAGS[el.tagName]) return true;
      if (el.getAttribute && (el.getAttribute('data-no-i18n') != null ||
          el.getAttribute('data-player-name') != null)) return true;
      el = el.parentNode;
    }
    return false;
  }

  function processTextNode(node) {
    if (!node || node.nodeType !== 3 || isSkipped(node)) return;
    var cur = node.nodeValue;
    if (cur == null || !/\S/.test(cur)) return;
    if (lang === 'en') {
      if (writtenText && writtenText.get(node) === cur) return; // our own write
      if (!ARABIC_RE.test(cur) && !/[\u0660-\u06F9]/.test(cur)) {
        if (originalText) originalText.set(node, cur);
        return;
      }
      if (originalText) originalText.set(node, cur);
      var out = translateText(cur);
      if (writtenText) writtenText.set(node, out);
      if (out !== cur) node.nodeValue = out;
    } else {
      // Arabic: restore the exact original we replaced, if any. Text the
      // app itself wrote while in Arabic becomes the new original.
      if (writtenText && writtenText.get(node) === cur &&
          originalText && originalText.has(node)) {
        var orig = originalText.get(node);
        if (writtenText.delete) writtenText.delete(node);
        if (orig !== cur) node.nodeValue = orig;
      } else if (originalText) {
        originalText.set(node, cur);
      }
    }
  }

  function processAttrs(el) {
    if (!el || el.nodeType !== 1 || isSkipped(el)) return;
    var names = ATTRS.slice();
    // <meta name="description" content="…"> only; never input values.
    if (el.tagName === 'META' && el.getAttribute &&
        el.getAttribute('name') === 'description') names.push('content');
    names.forEach(function (attr) {
      if (!el.getAttribute) return;
      var cur = el.getAttribute(attr);
      if (cur == null || !/\S/.test(cur)) return;
      var origMap = originalAttrs && originalAttrs.get(el);
      var writMap = writtenAttrs && writtenAttrs.get(el);
      if (lang === 'en') {
        if (writMap && writMap[attr] === cur) return;
        if (!ARABIC_RE.test(cur)) return;
        if (originalAttrs) {
          if (!origMap) { origMap = {}; originalAttrs.set(el, origMap); }
          origMap[attr] = cur;
        }
        var out = translateText(cur);
        if (writtenAttrs) {
          if (!writMap) { writMap = {}; writtenAttrs.set(el, writMap); }
          writMap[attr] = out;
        }
        if (out !== cur && el.setAttribute) el.setAttribute(attr, out);
      } else {
        if (writMap && writMap[attr] === cur && origMap && origMap[attr] != null) {
          delete writMap[attr];
          if (origMap[attr] !== cur && el.setAttribute) el.setAttribute(attr, origMap[attr]);
        } else if (originalAttrs) {
          if (!origMap) { origMap = {}; originalAttrs.set(el, origMap); }
          origMap[attr] = cur;
        }
      }
    });
  }

  function translateNode(node) {
    if (!node) return;
    if (node.nodeType === 3) { processTextNode(node); return; }
    if (node.nodeType !== 1 && node.nodeType !== 9 && node.nodeType !== 11) return;
    if (node.nodeType === 1) {
      if (isSkipped(node)) return;
      processAttrs(node);
    }
    var kids = node.childNodes || [];
    for (var i = 0; i < kids.length; i++) translateNode(kids[i]);
  }

  var observer = null;
  function startObserver() {
    if (observer || !doc || !doc.body || typeof MutationObserver === 'undefined') return;
    observer = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var mu = mutations[i];
        if (mu.type === 'characterData') {
          processTextNode(mu.target);
        } else if (mu.type === 'attributes') {
          processAttrs(mu.target);
        } else if (mu.type === 'childList') {
          var added = mu.addedNodes || [];
          for (var j = 0; j < added.length; j++) translateNode(added[j]);
        }
      }
      ensureButton();
    });
    observer.observe(doc.body, {
      childList: true, subtree: true, characterData: true,
      attributes: true, attributeFilter: ATTRS.concat(['content'])
    });
  }

  /* ---------------- toggle button ---------------- */

  function buttonLabel() { return lang === 'ar' ? '🌐 English' : '🌐 عربي'; }

  function ensureButton() {
    if (!doc || !doc.body || !doc.createElement) return null;
    var existing = doc.getElementById && doc.getElementById(BUTTON_ID);
    if (existing) {
      existing.textContent = buttonLabel();
      return existing;
    }
    var btn = doc.createElement('button');
    btn.id = BUTTON_ID;
    btn.type = 'button';
    btn.textContent = buttonLabel();
    if (btn.setAttribute) {
      btn.setAttribute('data-no-i18n', '');
      btn.setAttribute('aria-label', 'Switch language / تبديل اللغة');
      btn.setAttribute('title', 'Switch language / تبديل اللغة');
    }
    btn.addEventListener && btn.addEventListener('click', function () { toggle(); });

    var host = null;
    if (doc.querySelector) {
      host = doc.querySelector('#topbar') || doc.querySelector('.host-top') ||
             doc.querySelector('header') || doc.querySelector('.topbar');
    }
    var st = btn.style || {};
    st.font = 'inherit';
    st.fontWeight = '700';
    st.cursor = 'pointer';
    st.borderRadius = '999px';
    st.border = '1px solid rgba(127,127,127,.55)';
    st.background = 'rgba(127,127,127,.18)';
    st.color = 'inherit';
    st.whiteSpace = 'nowrap';
    if (host && host.appendChild) {
      st.padding = '6px 12px';
      st.marginInlineStart = '8px';
      st.flex = '0 0 auto';
      host.appendChild(btn);
    } else {
      // Floating fallback: small, top corner only — never near the
      // bottom-centre draw pile / play buttons.
      st.position = 'fixed';
      st.top = '10px';
      st.insetInlineEnd = '10px';
      st.zIndex = '9999';
      st.padding = '6px 10px';
      st.fontSize = '13px';
      st.background = 'rgba(20,26,46,.85)';
      st.color = '#fff';
      doc.body.appendChild(btn);
    }
    return btn;
  }

  /* ---------------- language switching ---------------- */

  function applyDocument() {
    if (!doc || !doc.documentElement) return;
    doc.documentElement.lang = lang;
    doc.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }

  function setLang(next) {
    if (next !== 'ar' && next !== 'en') return lang;
    var changed = next !== lang;
    lang = next;
    try { if (store) store.setItem(STORAGE_KEY, lang); } catch (e) { /* private mode */ }
    applyDocument();
    ensureButton();
    if (doc && doc.documentElement) translateNode(doc.documentElement);
    if (changed) {
      listeners.slice().forEach(function (cb) {
        try { cb(lang); } catch (e) { /* listener errors must not break UI */ }
      });
      if (root.dispatchEvent && typeof CustomEvent !== 'undefined') {
        try {
          root.dispatchEvent(new CustomEvent('lanGamesLangChange', { detail: { lang: lang } }));
          root.dispatchEvent(new CustomEvent('i18n:change', { detail: { lang: lang } }));
        } catch (e) { /* ignore */ }
      }
    }
    return lang;
  }

  function toggle() { return setLang(lang === 'ar' ? 'en' : 'ar'); }

  function onChange(cb) {
    if (typeof cb !== 'function') return function () {};
    listeners.push(cb);
    return function () {
      var i = listeners.indexOf(cb);
      if (i !== -1) listeners.splice(i, 1);
    };
  }

  function addTranslations(map) {
    if (!map) return;
    Object.keys(map).forEach(function (k) { DICT[k] = map[k]; });
    PHRASES = Object.keys(DICT)
      .filter(function (k) { return ARABIC_RE.test(k); })
      .sort(function (a, b) { return b.length - a.length; });
    if (lang === 'en' && doc && doc.documentElement) {
      // Re-translate from originals with the extended dictionary.
      if (doc.body) restoreThenTranslate();
    }
  }

  function restoreThenTranslate() {
    var keep = lang;
    lang = 'ar';
    translateNode(doc.documentElement);
    lang = keep;
    translateNode(doc.documentElement);
  }

  /* ---------------- init ---------------- */

  function init() {
    applyDocument();
    ensureButton();
    startObserver();
    if (lang === 'en' && doc && doc.documentElement) translateNode(doc.documentElement);
  }

  applyDocument();
  if (doc) {
    if (doc.readyState === 'loading' && doc.addEventListener) {
      doc.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }

  var I18N = {
    get lang() { return lang; },
    setLang: setLang,
    toggle: toggle,
    t: t,
    translateText: translateText,
    translateNode: translateNode,
    isolateNames: isolateNames,
    isolateName: isolateName,
    onChange: onChange,
    addTranslations: addTranslations,
    dict: DICT,
    storageKey: STORAGE_KEY
  };

  root.I18N = I18N;
  if (typeof module !== 'undefined' && module.exports) module.exports = I18N;
})(typeof window !== 'undefined' ? window : globalThis);
