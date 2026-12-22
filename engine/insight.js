'use strict';
/**
 * Insight — إنسايت (from Maro's TikTok, 21 Dec 2026; everything Egyptian Arabic).
 *
 * One game, host-chosen flow:
 *  - classic (كلاسيك): a chosen player (المختار) is the subject. Everyone
 *    answers a question ABOUT them («إيه فيلم فلان المفضل؟»); the subject
 *    secretly writes their own true answer too. Then the subject picks the
 *    best/most convincing anonymous answer — its author scores +100
 *    (+50 extra if it matches the subject's own answer: قرأ دماغه!).
 *  - blackout (بلاك آوت): everyone answers EXCEPT one player, who picks the
 *    best answer (+100 to its author). Then the punishment wheel
 *    (عجلة العقوبات) spins and lands a playful punishment on a random
 *    answerer (not the winner).
 *  - battle (باتل): complete a funny sentence, then everyone votes for the
 *    best completion (no self-vote). Top answer +100 (tie: +50 each).
 * Question modes for classic/blackout: normal عادي / spicy سبايسي (أسرار
 * وحكايات مضحكة — نظيفة) / deep عميق / crazy مجنون / problems مشاكل.
 * Battle has its own sentence bank. 3–10 players + spectators, rounds,
 * points, ranking. Answers are anonymous while picking/voting; authors are
 * revealed after. Optional answer / pick timers; host can pause/advance.
 */

const BANK = {
  normal: { label: '😊 عادي', questions: [
    'إيه فيلم {name} المفضل؟', 'إيه أكلة {name} المفضلة؟', 'إيه أغنية {name} المفضلة؟',
    '{name} بيحب يشرب إيه أكتر حاجة؟', 'إيه هواية {name} المفضلة؟',
    'لو {name} كسب مليون جنيه أول حاجة يعملها إيه؟', '{name} بيصحى الساعة كام في العادي؟',
    'إيه أكتر مكان {name} بيحب يروحه؟', '{name} بيشجع فريق إيه؟',
    'إيه لعبة {name} المفضلة؟', '{name} بيحب الصيف ولا الشتا؟ وليه؟',
    'إيه أكتر حاجة بتضحك {name}؟', '{name} بيقضي يوم الأجازة إزاي؟',
    'إيه مسلسل {name} المفضل؟', '{name} بيحب ياكل حلو ولا حادق أكتر؟',
    'لو {name} سافر أي بلد يختار فين؟', 'إيه موبايل أحلام {name}؟',
    '{name} بيحب القهوة ولا الشاي؟', 'إيه أكتر مادة {name} كان بيحبها في المدرسة؟',
    '{name} بيخاف من إيه؟', 'إيه صفة {name} المشهور بيها بين صحابه؟',
    '{name} بينام بدري ولا بيسهر؟', 'إيه عربية أحلام {name}؟',
    '{name} بيحب البحر ولا الجبل؟', 'إيه أكتر أكلة {name} بيطلبها دليفري؟',
    '{name} بيتفرج على إيه قبل ما ينام؟', 'إيه رياضة {name} المفضلة؟',
    '{name} بيحب يلبس ألوان إيه؟', 'لو {name} بقى مشهور هيبقى مشهور بإيه؟',
    'إيه أول حاجة {name} بيعملها لما يصحى؟', '{name} بيحب الكلاب ولا القطط؟',
    'إيه حلم {name} اللي نفسه يحققه؟',
  ] },
  spicy: { label: '🌶️ سبايسي', questions: [
    'إيه أحرج موقف حصل لـ{name} قدام الناس؟', 'إيه السر اللي {name} مخبيه عن أهله؟',
    '{name} عمل إيه مرة وندم عليه على طول؟', 'إيه أكبر كدبة {name} قالها وعدت؟',
    '{name} بيخبي إيه في موبايله؟', 'مين آخر حد {name} عمل له بلوك وليه؟',
    'إيه الموقف اللي {name} بيتمنى يمسحه من ذاكرته؟', '{name} نام فين مرة في مكان غريب؟',
    'إيه أغرب حاجة {name} اشتراها وخباها؟', '{name} بيكلم مين في السر؟',
    'إيه الحاجة اللي {name} بيعملها لوحده ومحدش يعرف؟', '{name} اتقفش مرة وهو بيعمل إيه؟',
    'إيه أكتر مرة {name} اتكسف فيها؟', '{name} بيغير من مين في القعدة دي؟',
    'إيه الرسالة اللي {name} بعتها بالغلط لحد تاني؟', '{name} هرب من إيه مرة؟',
    'إيه الحاجة اللي {name} بيقول إنه مش بيحبها وهو بيحبها في السر؟',
    '{name} أكل إيه مرة من ورا أهله؟', 'إيه أطرف عذر {name} قاله عشان يزوغ؟',
    '{name} بيحلم بمين وهو نايم؟', 'إيه الحاجة اللي {name} سرقها وهو صغير؟',
    '{name} بيخاف أهله يعرفوا عنه إيه؟', 'إيه أكتر مرة {name} ضحك في وقت غلط؟',
    '{name} عمل مقلب في مين ونجح؟', 'إيه الصورة اللي {name} نفسه يمسحها من عند كل الناس؟',
    '{name} بيقلد مين وهو لوحده قدام المراية؟', 'إيه أغرب حاجة {name} بحث عنها على النت؟',
    '{name} وقع في موقف محرج مع مين؟', 'إيه الحاجة اللي {name} بيصرف عليها فلوسه في السر؟',
    '{name} قال «أنا في الطريق» وهو فين بجد؟', 'إيه أكتر مرة {name} اتزنق فيها ومكانش معاه فلوس؟',
    '{name} بيخبي إيه في أوضته؟',
  ] },
  deep: { label: '🧠 عميق', questions: [
    'إيه معنى السعادة بالنسبة لـ{name}؟', 'لو {name} يقدر يغير حاجة واحدة في ماضيه يغير إيه؟',
    '{name} بيخاف من الموت ولا من إنه يعيش حياة عادية؟', 'إيه الحاجة اللي {name} مستعد يضحي عشانها؟',
    'لو {name} عرف إنه فاضل له سنة واحدة يعمل إيه؟', '{name} شايف نفسه فين بعد عشر سنين؟',
    'إيه أكبر درس {name} اتعلمه من الحياة؟', '{name} بيؤمن بالقدر ولا إن الإنسان بيصنع مصيره؟',
    'إيه الحاجة اللي {name} نفسه الناس تفتكره بيها؟', '{name} بيندم على إيه أكتر حاجة؟',
    'لو {name} يقابل نفسه وهو صغير يقول له إيه؟', 'إيه تعريف النجاح عند {name}؟',
    '{name} بيحب يكون غني ومشهور ولا مرتاح ومحدش يعرفه؟', 'إيه السؤال اللي {name} نفسه يعرف إجابته؟',
    '{name} شايف إيه أكبر مشكلة في الدنيا؟', 'لو {name} يقدر يقرأ أفكار الناس هيعمل إيه؟',
    'إيه الحاجة اللي {name} مش قادر يسامح نفسه عليها؟', '{name} بيصدق في الحب من أول نظرة؟',
    'إيه أهم حاجة في الحياة بالنسبة لـ{name}؟', 'لو {name} يقدر يعيش حياة حد تاني يوم واحد يختار مين؟',
    '{name} بيخاف يكبر ولا نفسه يكبر بسرعة؟', 'إيه الذكرى اللي {name} نفسه يعيشها تاني؟',
    '{name} شايف الفلوس بتشتري السعادة؟', 'لو {name} يقدر يمسح ذكرى واحدة يمسح إيه؟',
    'إيه الحاجة اللي {name} بيحس إنها ناقصاه؟', '{name} بيؤمن إن كل حاجة بتحصل لسبب؟',
    'إيه أصعب قرار {name} خده في حياته؟', '{name} نفسه يبقى عامل إزاي لما يكبر؟',
    'لو {name} يقدر يسأل سؤال واحد ويعرف إجابته الأكيدة يسأل إيه؟',
    'إيه الحاجة اللي {name} اتعلمها متأخر؟', '{name} بيحب الوحدة ولا اللمة؟ وليه بجد؟',
    'إيه الحاجة اللي {name} شايف إنها تستاهل تعيش عشانها؟',
  ] },
  crazy: { label: '🤪 مجنون / تراش', questions: [
    'لو {name} بقى حيوان هيبقى إيه؟', '{name} لو دخل السجن هيبقى بسبب إيه؟',
    'إيه أغرب حاجة {name} ممكن ياكلها؟', 'لو {name} بقى رئيس جمهورية أول قرار ياخده إيه؟',
    '{name} لو صحي ولقى نفسه بقى بنت يوم واحد يعمل إيه؟', 'إيه اسم {name} لو كان رابر؟',
    'لو {name} عنده قوة خارقة هتبقى إيه؟', '{name} ممكن يبيع إيه عشان ١٠٠ جنيه؟',
    'إيه أتفه سبب {name} ممكن يتخانق عشانه؟', 'لو {name} بقى مشهور على التيك توك هيعمل محتوى إيه؟',
    '{name} لو تاه في الصحرا أول حاجة يعملها إيه؟', 'إيه الحاجة اللي {name} لو عملها الناس هتتصدم؟',
    'لو {name} يقدر يبدل جسمه مع حد في القعدة يختار مين؟', '{name} بيغني إيه وهو بيستحمى؟',
    'إيه أغرب اسم {name} ممكن يسمي بيه ابنه؟', 'لو {name} بقى زومبي هياكل مين الأول؟',
    '{name} لو كسب اليانصيب هيصرف الفلوس في إيه تافه؟', 'إيه الموهبة السرية التافهة عند {name}؟',
    'لو {name} فتح مطعم هيسميه إيه؟', '{name} ممكن ينام فين أغرب مكان؟',
    'إيه الحاجة اللي {name} بيخاف منها وهي تافهة؟', 'لو {name} بقى كرتون هيبقى شخصية مين؟',
    '{name} لو اتحبس في أسانسير مع حد يختار مين؟', 'إيه أطرف لقب ممكن يتقال على {name}؟',
    'لو {name} يقدر يلغي حاجة من الدنيا يلغي إيه؟', '{name} بيضحك على إيه محدش غيره بيضحك عليه؟',
    'إيه الحاجة اللي {name} ممكن يعملها وهو نايم؟', 'لو {name} بقى مدير المدرسة هيعمل إيه؟',
    '{name} لو معاه آلة زمن يروح فين يعمل إيه تافه؟', 'إيه أغرب عادة عند {name}؟',
    'لو {name} اتجوز أكلة هيتجوز إيه؟', '{name} ممكن يرقص على أغنية إيه قدام الناس؟',
  ] },
  problems: { label: '🆘 مشاكل', questions: [
    '{name} عنده مشكلة ومش عارف يحلها، إيه هي؟', 'إيه أكتر حاجة مضايقة {name} اليومين دول؟',
    '{name} بيشتكي من إيه على طول؟', 'إيه المشكلة اللي {name} بيهرب منها؟',
    '{name} محتاج نصيحة في إيه؟', 'إيه الحاجة اللي {name} مش قادر يقرر فيها؟',
    '{name} بيصرف فلوسه غلط في إيه؟', 'إيه العادة اللي {name} نفسه يبطلها ومش عارف؟',
    '{name} متخانق مع مين ومش عارف يصالحه؟', 'إيه أكتر حاجة {name} بيأجلها؟',
    '{name} نومه بايظ ليه؟', 'إيه المشكلة اللي {name} بيخبيها عن صحابه؟',
    '{name} بيضيع وقته في إيه؟', 'إيه الحاجة اللي {name} خايف يواجهها؟',
    '{name} محتاج يتعلم إيه عشان حياته تتظبط؟', 'إيه أكتر حاجة بتضغط على {name}؟',
    '{name} بيغلط نفس الغلطة في إيه؟', 'إيه القرار اللي {name} ندمان إنه مخدوش؟',
    '{name} مشكلته مع الموبايل إيه؟', 'إيه الحاجة اللي {name} بيتمنى حد يساعده فيها؟',
    '{name} بيكسل يعمل إيه كل يوم؟', 'إيه أكتر حاجة {name} بيقلق منها بالليل؟',
    '{name} علاقته بأهله فيها مشكلة إيه؟', 'إيه الحاجة اللي {name} بيحس إنه متأخر فيها عن صحابه؟',
    '{name} بيخسر فلوسه في إيه؟', 'إيه المشكلة الصحية البسيطة اللي عند {name}؟',
    '{name} مش عارف ينظم إيه في حياته؟', 'إيه الحاجة اللي {name} بيقول هبدأها بكرة ومبيبدأش؟',
    '{name} محتاج يعتذر لمين؟', 'إيه أكتر حاجة {name} بيحس بالذنب بسببها؟',
    '{name} شايف نفسه ضعيف في إيه؟', 'إيه المشكلة اللي لو اتحلت حياة {name} هتتغير؟',
  ] },
};

const BATTLE = [
  'أنا مش كسلان، أنا بس…', 'أمي قالت لي «هات العيش» فرجعت بـ…',
  'لو الفلوس بتتكلم كانت قالت لي…', 'أكتر حاجة بتخوفني في الامتحان هي…',
  'صاحبي قال لي «ثق فيا» فحصل…', 'لو عندي سوبر باور هتكون… عشان…',
  'الدكتور قال لي «متقلقش» وبعدين…', 'أنا والرياضيات علاقتنا…',
  'لو النوم كان شغلانة كنت هبقى…', 'أكتر كدبة بقولها هي…',
  'لما أمي تقول «تعالى هنا» بحس إن…', 'لو الموبايل فصل شحن وأنا برا…',
  'أنا مش بتأخر، أنا بوصل في الوقت اللي…', 'أحلى حاجة في الأجازة هي…',
  'لو بقيت غني فجأة أول حاجة هعملها…', 'صاحبي اللي بيقول «أنا في الطريق» هو في الحقيقة…',
  'أكتر حاجة بتعصبني هي لما…', 'لو الحيوانات بتتكلم القط بتاعي هيقول…',
  'أنا عندي موهبة سرية في…', 'لما أفتح التلاجة بالليل بلاقي…',
  'أستاذ الرياضيات كان شايفني…', 'لو الزمن رجع بيا هعمل…',
  'أكتر حاجة بضحك عليها لوحدي هي…', 'أنا والصبح علاقتنا…',
  'لو عندي مطعم هسميه… وهقدم فيه…', 'أمي شايفة إني هبقى… بس أنا عايز أبقى…',
  'أكتر موقف محرج حصلي كان لما…', 'لو الفلوس بتنمو على الشجر كنت هزرع…',
  'أنا مش بنسى، أنا بس بفتكر…', 'لما حد يقول لي «متزعلش» بزعل أكتر عشان…',
  'أحلى إحساس في الدنيا هو لما…', 'لو بقيت مشهور هعمل فيديوهات عن…',
  'صاحبي الأنتيم يعرف عني…', 'أكتر حاجة بكرهها في المواصلات هي…',
  'لو عندي يوم زيادة في الأسبوع هقضيه في…', 'أنا والقهوة علاقتنا…',
  'لما أقول «آخر مرة» ببقى قصدي…', 'أغرب حلم حلمته كان…',
  'لو أقدر ألغي حاجة من الدنيا هلغي… عشان…', 'أنا شاطر في… بس فاشل في…',
];

const PUNISHMENTS = [
  '🎤 غني مقطع من أغنية بصوت عالي', '💃 ارقص ٣٠ ثانية على أي إيقاع',
  '🤣 احكي نكتة، ولو محدش ضحك احكي واحدة تانية', '🐒 قلّد حيوان والكل يخمن هو إيه',
  '📱 سلّم موبايلك للي جنبك دقيقة كاملة', '🗣️ اتكلم بلهجة صعيدي لحد آخر الجولة',
  '🧦 البس الشراب في إيدك لحد آخر الجولة', '🤸 اعمل ١٠ ضغط دلوقتي',
  '🎭 مثّل مشهد من فيلم مشهور من غير كلام', '🍋 كل شريحة ليمون من غير ما تعمل وش',
  '📸 اعمل أغرب وش وخلي حد يصورك', '👑 اللي جنبك يبقى الملك ويطلب منك طلب واحد',
  '🔇 متتكلمش لحد آخر الجولة، إشارات بس', '🐔 امشِ زي الفرخة حوالين القعدة',
  '🎤 اعمل إعلان تلفزيوني عن أي حاجة في الأوضة', '🙃 قول جملة واحدة بالمقلوب',
  '💪 شيل اللي جنبك أو اعمل ١٥ سكوات', '🤡 البس أي حاجة على راسك لحد آخر الجولة',
  '📞 كلم حد من صحابك وقول له «أنا بحبك» واقفل', '🎶 غني أغنية أطفال بصوت أوبرا',
  '🧊 امسك مكعب تلج في إيدك دقيقة', '👀 متغمضش عينك دقيقة كاملة',
  '🕺 اعمل حركة رقص وكل القعدة تقلدك', '🍬 وزّع حاجة حلوة على كل القعدة على حسابك',
];

const CATEGORIES = Object.keys(BANK).map(id => ({ id, label: BANK[id].label, count: BANK[id].questions.length }));
const FLOWS = [
  { id: 'classic', label: '🎯 كلاسيك' },
  { id: 'blackout', label: '🌑 بلاك آوت + عجلة عقوبات' },
  { id: 'battle', label: '⚔️ باتل' },
];

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
const norm = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

class InsightGame {
  constructor(people, options = {}) {
    this.rng = options.rng || Math.random;
    this.now = options.now || (() => Date.now());
    this.flow = ['classic', 'blackout', 'battle'].includes(options.flow) ? options.flow : 'classic';
    this.category = BANK[options.category] ? options.category : 'normal';
    this.categoryLabel = this.flow === 'battle' ? '⚔️ إكمال جمل' : BANK[this.category].label;
    this.totalRounds = Math.max(1, Math.min(Math.floor(+options.totalRounds) || 5, 100));
    this.answerSeconds = Math.max(0, Math.min(Math.floor(+options.answerSeconds) || 0, 1800));
    this.pickSeconds = Math.max(0, Math.min(Math.floor(+options.pickSeconds) || 0, 1800));

    let deck = options.questions && options.questions.length
      ? options.questions.slice()
      : (this.flow === 'battle' ? BATTLE.slice() : BANK[this.category].questions.slice());
    this.deck = shuffle(deck, this.rng);
    this.deckIdx = 0;

    this.people = people.map(p => ({
      id: p.id, name: p.name,
      role: p.role === 'spectator' ? 'spectator' : 'player',
      removed: false, score: 0, wins: 0, punished: 0,
    }));
    const n = this.players().length;
    if (n < 3 || n > 10) throw new Error('اللعبة محتاجة من 3 لـ10 لاعبين');

    this.round = 0;
    this.phase = 'answer'; // answer | pick | vote | wheel | reveal | matchOver
    this.matchWinnerId = null;
    this.drawn = false;
    this.log = [];
    this.history = [];
    this.subjectOrder = shuffle(this.players().map(p => p.id), this.rng);
    this.subjectIdx = 0;
    this._startRound();
  }

  person(id) { return this.people.find(p => p.id === id) || null; }
  players() { return this.people.filter(p => p.role === 'player' && !p.removed); }
  _err(error) { return { ok: false, error }; }
  _ok(events) { this.lastEvents = events; return { ok: true, events }; }

  _nextQuestion() {
    if (this.deckIdx >= this.deck.length) { shuffle(this.deck, this.rng); this.deckIdx = 0; }
    return this.deck[this.deckIdx++];
  }
  _armTimer(seconds) {
    this.timerPausedMs = null;
    this.timerEndsAt = seconds > 0 ? this.now() + seconds * 1000 : null;
  }
  _clearTimer() { this.timerEndsAt = null; this.timerPausedMs = null; }

  /** Who must answer this round. */
  answerers() {
    const ps = this.players();
    if (this.flow === 'blackout') return ps.filter(p => p.id !== this.subjectId);
    return ps; // classic: subject answers secretly too; battle: everyone
  }

  _startRound() {
    const ps = this.players();
    this.round++;
    // Subject/chooser rotates through a shuffled order (battle: no subject).
    let subject = null;
    if (this.flow !== 'battle') {
      for (let i = 0; i < this.subjectOrder.length; i++) {
        const cand = this.subjectOrder[(this.subjectIdx + i) % this.subjectOrder.length];
        if (ps.some(p => p.id === cand)) { subject = cand; this.subjectIdx = (this.subjectIdx + i + 1) % this.subjectOrder.length; break; }
      }
      if (!subject) subject = ps[0].id;
    }
    this.subjectId = subject;
    const raw = this._nextQuestion();
    const subjectName = subject ? this.person(subject).name : '';
    this.question = raw.replaceAll('{name}', subjectName);
    this.answers = {};       // playerId -> text
    this.answerOrder = [];   // shuffled playerIds for anonymous pick/vote
    this.votes = {};         // battle: voterId -> authorId (hidden until reveal)
    this.pickedId = null;
    this.wheel = null;       // {punishment, targetId}
    this.lastResult = null;
    this.phase = 'answer';
    this._armTimer(this.answerSeconds);
    const flowLabel = FLOWS.find(f => f.id === this.flow).label;
    this.log.push(this.flow === 'battle'
      ? `⚔️ جولة ${this.round} من ${this.totalRounds} — كمّلوا الجملة: «${this.question}»`
      : `${flowLabel} — جولة ${this.round} من ${this.totalRounds} — المختار: ${subjectName} · «${this.question}»`);
    return [{ type: 'insightRoundStart', round: this.round }];
  }

  answer(playerId, text) {
    if (this.phase !== 'answer') return this._err('مش وقت الإجابة دلوقتي');
    const p = this.person(playerId);
    if (!p || p.role !== 'player' || p.removed) return this._err('اللاعبين بس بيجاوبوا');
    if (!this.answerers().some(x => x.id === playerId))
      return this._err(this.flow === 'blackout' ? 'إنت اللي هتختار أفضل إجابة — متجاوبش 🌑' : 'مش دورك تجاوب');
    if (playerId in this.answers) return this._err('جاوبت خلاص في الجولة دي 🔒');
    const t = String(text || '').trim().slice(0, 160);
    if (!t) return this._err('اكتب إجابتك الأول');
    this.answers[playerId] = t;
    const events = [{ type: 'insightAnswered', playerId }];
    if (this.answerers().every(x => x.id in this.answers)) events.push(...this._closeAnswers());
    return this._ok(events);
  }

  _closeAnswers() {
    // Anonymous shuffled order of the pickable answers (classic: everyone
    // except the subject's own secret answer; blackout/battle: all answers).
    const pickable = Object.keys(this.answers).filter(id => !(this.flow === 'classic' && id === this.subjectId));
    this.answerOrder = shuffle(pickable.slice(), this.rng);
    this._armTimer(this.pickSeconds);
    if (this.flow === 'battle') {
      this.phase = 'vote';
      this.log.push('🗳️ الإجابات جاهزة من غير أسماء — صوّتوا على أفضل إكمال!');
      return [{ type: 'insightVoteStart', round: this.round }];
    }
    this.phase = 'pick';
    const subject = this.person(this.subjectId);
    this.log.push(`👀 الإجابات وصلت — ${subject.name} يختار أفضل/أقنع إجابة (من غير ما يعرف أصحابها)`);
    return [{ type: 'insightPickStart', round: this.round }];
  }

  /** Classic/blackout: subject picks anonymous answer by its index key. */
  pick(playerId, key) {
    if (this.phase !== 'pick') return this._err('مش وقت الاختيار');
    if (playerId !== this.subjectId) return this._err('المختار بس هو اللي يختار أفضل إجابة');
    const authorId = this.answerOrder[+key];
    if (!authorId || !(authorId in this.answers)) return this._err('اختار إجابة موجودة');
    return this._ok(this._resolvePick(authorId));
  }

  _resolvePick(authorId) {
    this._clearTimer();
    this.pickedId = authorId;
    const author = this.person(authorId);
    const subject = this.person(this.subjectId);
    let bonus = 0;
    if (this.flow === 'classic' && this.answers[this.subjectId] &&
        norm(this.answers[this.subjectId]) === norm(this.answers[authorId])) bonus = 50;
    author.score += 100 + bonus;
    author.wins++;
    this.lastResult = {
      round: this.round, question: this.question, subjectId: this.subjectId,
      pickedId: authorId, bonus, subjectAnswer: this.answers[this.subjectId] ?? null,
    };
    this.log.push(`🏆 ${subject.name} اختار إجابة ${author.name}: «${this.answers[authorId]}» — +100${bonus ? ' +50 بونص قرأ دماغه 🧠' : ''}`);
    if (this.flow === 'classic' && this.answers[this.subjectId])
      this.log.push(`💡 إجابة ${subject.name} الحقيقية كانت: «${this.answers[this.subjectId]}»`);
    if (this.flow === 'blackout') {
      // Punishment wheel: random answerer (not the winner) gets a punishment.
      const pool = this.answerOrder.filter(id => id !== authorId);
      const targetId = pool.length ? pool[Math.floor(this.rng() * pool.length)] : this.subjectId;
      const punishment = PUNISHMENTS[Math.floor(this.rng() * PUNISHMENTS.length)];
      this.wheel = { punishment, targetId };
      const target = this.person(targetId);
      if (target) target.punished++;
      this.phase = 'wheel';
      this.log.push(`🎡 عجلة العقوبات لفت… ووقفت على ${target ? target.name : ''}: ${punishment}`);
      this.history.push({ ...this.lastResult, wheel: { ...this.wheel }, answers: { ...this.answers } });
      return [{ type: 'insightWheel', ...this.wheel, pickedId: authorId }];
    }
    this.phase = 'reveal';
    this.history.push({ ...this.lastResult, answers: { ...this.answers } });
    return [{ type: 'insightReveal', ...this.lastResult }];
  }

  /** Battle: vote for anonymous answer by index key (no self-vote). */
  vote(playerId, key) {
    if (this.phase !== 'vote') return this._err('مش وقت التصويت');
    const p = this.person(playerId);
    if (!p || p.role !== 'player' || p.removed) return this._err('اللاعبين بس بيصوتوا');
    const authorId = this.answerOrder[+key];
    if (!authorId) return this._err('اختار إجابة موجودة');
    if (authorId === playerId) return this._err('مينفعش تصوت على إجابتك');
    if (playerId in this.votes) return this._err('صوّتت خلاص 🔒');
    this.votes[playerId] = authorId;
    const events = [{ type: 'insightVoted', playerId }];
    if (this.players().every(x => x.id in this.votes)) events.push(...this._resolveBattle());
    return this._ok(events);
  }

  _resolveBattle() {
    this._clearTimer();
    const counts = {};
    for (const t of Object.values(this.votes)) counts[t] = (counts[t] || 0) + 1;
    const max = Math.max(0, ...Object.values(counts));
    const winners = Object.keys(counts).filter(id => counts[id] === max && max > 0);
    const pts = winners.length === 1 ? 100 : 50;
    for (const id of winners) { const w = this.person(id); if (w) { w.score += pts; w.wins++; } }
    this.lastResult = { round: this.round, question: this.question, winners, counts, pts };
    this.phase = 'reveal';
    this.log.push(winners.length
      ? `🏆 أفضل إكمال: ${winners.map(id => `${this.person(id).name} «${this.answers[id]}»`).join(' و')} — +${pts}`
      : '🤷 محدش صوّت — الجولة من غير فائز');
    this.history.push({ ...this.lastResult, answers: { ...this.answers }, votes: { ...this.votes } });
    return [{ type: 'insightReveal', ...this.lastResult }];
  }

  nextRound(playerId, isHost) {
    if (this.phase !== 'reveal' && this.phase !== 'wheel') return this._err('لسه الجولة مخلصتش');
    if (!isHost) return this._err('الهوست بس يبدأ الجولة اللي بعدها');
    if (this.round >= this.totalRounds || this.players().length < 3) {
      this.phase = 'matchOver';
      const ps = this.players();
      const best = Math.max(...ps.map(p => p.score));
      const top = ps.filter(p => p.score === best);
      this.matchWinnerId = top.length === 1 ? top[0].id : null;
      this.drawn = top.length > 1;
      this.log.push(this.matchWinnerId
        ? `🏁 خلصت الجولات — 👑 ${this.person(this.matchWinnerId).name} كسب بـ${best} نقطة!`
        : `🏁 خلصت الجولات — 🤝 تعادل على القمة بـ${best} نقطة`);
      return this._ok([{ type: 'insightMatchOver', winnerId: this.matchWinnerId, drawn: this.drawn }]);
    }
    return this._ok(this._startRound());
  }

  expireTimer() {
    if (!this.timerEndsAt || this.now() < this.timerEndsAt) return { ok: false, error: 'no timer' };
    this.log.push('⏰ الوقت خلص');
    return this._ok(this._forceAdvance());
  }

  _forceAdvance() {
    if (this.phase === 'answer') {
      for (const p of this.answerers()) if (!(p.id in this.answers)) this.answers[p.id] = '—';
      return this._closeAnswers();
    }
    if (this.phase === 'pick') {
      const key = Math.floor(this.rng() * this.answerOrder.length);
      this.log.push('🎲 المختار مختارش — الاختيار بقى عشوائي');
      return this._resolvePick(this.answerOrder[key]);
    }
    if (this.phase === 'vote') return this._resolveBattle();
    return [];
  }

  pauseTimer(isHost) {
    if (!isHost) return this._err('الهوست بس');
    if (!this.timerEndsAt || this.timerPausedMs != null) return this._err('مفيش تايمر شغال يتوقف');
    this.timerPausedMs = Math.max(0, this.timerEndsAt - this.now());
    this.timerEndsAt = null;
    this.log.push('⏸️ التايمر وقف');
    return this._ok([{ type: 'insightTimerPaused', remainingMs: this.timerPausedMs }]);
  }
  resumeTimer(isHost) {
    if (!isHost) return this._err('الهوست بس');
    if (this.timerPausedMs == null) return this._err('التايمر مش واقف');
    this.timerEndsAt = this.now() + this.timerPausedMs;
    const ms = this.timerPausedMs;
    this.timerPausedMs = null;
    this.log.push('▶️ التايمر كمّل');
    return this._ok([{ type: 'insightTimerResumed', endsAt: this.timerEndsAt, ms }]);
  }
  hostAdvance(isHost) {
    if (!isHost) return this._err('الهوست بس');
    if (this.phase === 'reveal' || this.phase === 'wheel') return this.nextRound(null, true);
    if (['answer', 'pick', 'vote'].includes(this.phase)) {
      this.log.push('⏭️ الهوست كمّل المرحلة يدوياً');
      return this._ok(this._forceAdvance());
    }
    return this._err('مفيش حاجة تتقدم دلوقتي');
  }

  removePlayer(playerId, reason = 'left') {
    const p = this.person(playerId);
    if (!p || p.removed) return this._err('not found');
    p.removed = true;
    const events = [{ type: 'insightPlayerLeft', playerId, name: p.name, reason }];
    this.log.push(`🚪 ${p.name} خرج من اللعبة`);
    if (this.phase === 'matchOver') return this._ok(events);
    const ps = this.players();
    if (ps.length < 3) {
      this.phase = 'matchOver';
      const best = ps.length ? Math.max(...ps.map(x => x.score)) : 0;
      const top = ps.filter(x => x.score === best);
      this.matchWinnerId = top.length === 1 ? top[0].id : null;
      this.drawn = top.length !== 1;
      if (this.matchWinnerId) this.log.push(`👑 ${this.person(this.matchWinnerId).name} كسب بالنقط (${best}) — اللاعبين بقوا أقل من 3`);
      events.push({ type: 'insightMatchOver', winnerId: this.matchWinnerId, drawn: this.drawn });
      return this._ok(events);
    }
    if (playerId === this.subjectId && ['answer', 'pick'].includes(this.phase)) {
      this.log.push('🔁 المختار خرج في نص الجولة — الجولة اتلغت وبنبدأها من جديد');
      this.round--;
      events.push(...this._startRound());
      return this._ok(events);
    }
    delete this.answers[playerId];
    this.answerOrder = this.answerOrder.filter(id => id !== playerId);
    if (this.phase === 'answer' && this.answerers().every(x => x.id in this.answers))
      events.push(...this._closeAnswers());
    else if (this.phase === 'vote' && ps.every(x => x.id in this.votes))
      events.push(...this._resolveBattle());
    return this._ok(events);
  }

  _report() {
    const nameOf = id => (this.person(id) || {}).name || '';
    const revealed = ['reveal', 'wheel', 'matchOver'].includes(this.phase);
    const anonymous = ['pick', 'vote'].includes(this.phase)
      ? this.answerOrder.map((id, i) => ({ key: i, text: this.answers[id] }))
      : [];
    return {
      game: 'insight', flow: this.flow,
      flowLabel: FLOWS.find(f => f.id === this.flow).label,
      category: this.category, categoryLabel: this.categoryLabel,
      phase: this.phase, round: this.round, totalRounds: this.totalRounds,
      question: this.question, subjectId: this.subjectId,
      subjectName: this.subjectId ? nameOf(this.subjectId) : null,
      answeredIds: Object.keys(this.answers),
      answererIds: this.answerers().map(p => p.id),
      anonymousAnswers: anonymous,
      answers: revealed ? { ...this.answers } : {},
      votes: revealed ? { ...this.votes } : {},
      votedIds: Object.keys(this.votes),
      pickedId: revealed ? this.pickedId : null,
      wheel: this.phase === 'wheel' || this.phase === 'matchOver' ? this.wheel : null,
      lastResult: revealed ? this.lastResult : null,
      timerEndsAt: this.timerEndsAt, timerPausedMs: this.timerPausedMs, serverNow: this.now(),
      players: this.players().map(p => ({
        id: p.id, name: p.name, score: p.score, wins: p.wins, punished: p.punished,
      })).sort((a, b) => b.score - a.score),
      spectators: this.people.filter(p => p.role === 'spectator' && !p.removed).map(p => p.name),
      history: this.history.slice(-10).map(h => ({
        round: h.round, question: h.question,
        subjectName: h.subjectId ? nameOf(h.subjectId) : null,
        pickedName: h.pickedId ? nameOf(h.pickedId) : null,
        winners: (h.winners || []).map(nameOf),
        wheel: h.wheel ? { punishment: h.wheel.punishment, targetName: nameOf(h.wheel.targetId) } : null,
      })),
      matchWinnerId: this.matchWinnerId, drawn: this.drawn,
      log: this.log.slice(-30),
    };
  }
  publicState() { return this._report(); }
  stateFor(playerId) {
    const p = this.person(playerId);
    const st = this._report();
    st.you = p ? { id: p.id, name: p.name, role: p.role } : null;
    st.yourAnswer = this.answers[playerId] ?? null;
    st.yourVoteKey = this.votes[playerId] ? this.answerOrder.indexOf(this.votes[playerId]) : null;
    st.isSubject = playerId === this.subjectId;
    return st;
  }
}

module.exports = { InsightGame, BANK, BATTLE, PUNISHMENTS, CATEGORIES, FLOWS };
