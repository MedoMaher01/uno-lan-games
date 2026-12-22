'use strict';
/**
 * «عامل حالك» — Act Like You Know (from hazerfazer.com/party, 22 Dec 2026).
 *
 * Party game for 4–10 players, played face to face. Every round one player
 * is secretly الممثل (the actor): everyone else's phone shows the same
 * secret mission card (a face / fingers / gesture / number / pose to do
 * instantly, in real life), the actor's card only says «إنت الممثل» — they
 * do NOT know the mission and must copy the others. When everyone tapped
 * «جاهز» a synced countdown runs on every phone + the host display, then
 * everyone performs at the same moment and holds the pose. Only after the
 * performance is the mission revealed to everyone. Discussion, then a vote
 * on who the actor is:
 *   - Unique top vote IS the actor -> caught (انكشف), round over.
 *   - Wrong accusation / tie -> a NEW mission with the SAME actor, up to
 *     4 missions per round. Survive all 4 and the actor wins the round.
 *
 * Scoring (chosen here):
 *   - Every player who voted for the actor in ANY of the round's votes
 *     scores +50 — awarded once, only when the round ends, so the score
 *     board never leaks who voted right mid-round.
 *   - The actor surviving all 4 missions scores +200.
 *   - Caught actor scores nothing for the round.
 * Rounds repeat with a new actor (never the same twice in a row when
 * possible); highest total after the host-chosen rounds wins.
 *
 * Secrecy (server-enforced): the mission and who the actor is are never in
 * publicState() (host display) nor in the actor's / spectators' stateFor()
 * until the mission is performed (mission) / the round ends (actor).
 * Votes stay hidden; between missions only the vote TALLY is shown, never
 * who voted for whom, until the round ends.
 *
 * Mission bank: 150 Arabic missions written for this game (the source
 * site's data is paid/server-side and was NOT scraped), in 5 answer types
 * the host can pick or leave random: faces / fingers / gestures / numbers
 * / body poses. Every mission is performable instantly, seated, in front
 * of the group, with a specific side/number/detail the actor can get
 * wrong while copying.
 */

const MAX_MISSIONS = 4; // missions per round before the actor wins it

const BANK = {
  faces: { label: '😀 وجوه وتعبيرات', missions: [
    'غمّض عينك الشمال وافتح اليمين',
    'غمّض عينك اليمين وافتح الشمال',
    'غمّض عينيك الاتنين وافتح بقك',
    'ارفع حواجبك على آخرها وافتح عينيك واسع',
    'اعمل وش متفاجئ: حواجب مرفوعة وبق مفتوح على شكل O',
    'اعمل وش غضبان: حواجب معقودة وشفايف مضغوطة',
    'ابتسم ابتسامة واسعة باينة فيها سنانك اللي فوق',
    'ابتسم بشفايف مقفولة وغمّض عينيك نص غمضة',
    'اعمل وش حزين: شفايف لتحت وحواجب مرفوعة من النص',
    'طلّع لسانك بره وغمّض عينك الشمال',
    'انفخ خدودك الاتنين واكتم نفسك',
    'انفخ خدك اليمين بس',
    'انفخ خدك الشمال بس',
    'اعمل وش بيفكر: بص لفوق على اليمين واعض شفتك اللي تحت خفيف',
    'بص لتحت وحط دقنك على صدرك',
    'ميّل راسك على كتفك اليمين وابتسم',
    'ميّل راسك على كتفك الشمال واعمل وش نعسان',
    'افتح بقك نص فتحة وارفع حاجبك اليمين بس',
    'ارفع حاجبك الشمال بس وابتسم ابتسامة جانبية',
    'اعمل وش بيقرف: كرمش مناخيرك وارفع شفتك اللي فوق',
    'اعمل وش خايف: عينيك واسعة وبقك مفتوح فتحة صغيرة',
    'غمّض عينيك وابتسم كأنك مستمتع بأكلة حلوة',
    'اعمل وش مندهش وبص للي قاعد على يمينك',
    'اعمل وش مندهش وبص للي قاعد على شمالك',
    'زمّ شفايفك كأنك هتصفّر وغمّض عينك اليمين',
    'افتح بقك واسع كأنك بتتاوب وغمّض عينيك',
    'اعمل وش واثق: دقنك مرفوعة وابتسامة جانبية',
    'كرمش وشك كله كأنك شميت ريحة وحشة',
    'بص لفوق وافتح بقك كأنك مستني نقطة مطر تنزل',
    'اعمل وش بيضحك من غير صوت: بق مفتوح وعينيك مغمضة',
  ] },
  fingers: { label: '☝️ أصابع', missions: [
    'ارفع صباعك السبابة اليمين لفوق',
    'ارفع صباعك السبابة الشمال لفوق',
    'اعمل علامة النصر ✌️ بإيدك اليمين',
    'اعمل علامة النصر ✌️ بإيدك الشمال',
    'اعمل علامة النصر ✌️ بإيديك الاتنين',
    'اعمل علامة OK 👌 بإيدك اليمين',
    'اعمل علامة OK 👌 بإيدك الشمال',
    'ارفع الإبهام اليمين لفوق 👍 واقفل باقي صوابعك',
    'نزّل الإبهام اليمين لتحت 👎 واقفل باقي صوابعك',
    'ارفع الإبهامين الاتنين لفوق 👍👍',
    'شبّك صوابع إيديك الاتنين في بعض قدامك',
    'حط صباعك السبابة اليمين على شفايفك (اسكت 🤫)',
    'حط سبابتك اليمين على خدك اليمين',
    'حط سبابتك الشمال على خدك الشمال',
    'المس مناخيرك بسبابتك اليمين',
    'المس دقنك بإبهامك اليمين',
    'اعمل إطار مربع بصوابع إيديك الاتنين قدام وشك (كادر تصوير)',
    'اعمل شكل قلب بصوابع إيديك الاتنين 🫶',
    'اعمل قلب صغير بالإبهام والسبابة اليمين 🫰',
    'ارفع الخنصر والسبابة بس بإيدك اليمين 🤘',
    'ارفع الخنصر والسبابة بس بإيدك الشمال 🤘',
    'اقفل قبضتك اليمين وارفعها لفوق ✊',
    'اقفل قبضتيك الاتنين وحطهم قدام صدرك زي الملاكم',
    'افرد كفك اليمين ووجّهه لقدام (قف ✋)',
    'افرد كفيك الاتنين ووجّههم لقدام',
    'حط كفك اليمين على قلبك',
    'حط كفيك الاتنين على خدودك وافتح بقك (وش متفاجئ 😱)',
    'المس ودنك اليمين بسبابتك اليمين',
    'المس ودنك الشمال بإيدك اليمين من فوق راسك',
    'اعمل مسدس صوابع بإيدك اليمين ووجّهه لفوق',
  ] },
  gestures: { label: '🙌 إيماءات وإشارات', missions: [
    'لوّح بإيدك اليمين كأنك بتسلّم على حد بعيد 👋',
    'لوّح بإيديك الاتنين فوق راسك',
    'اعمل حركة «تعالى» بإيدك اليمين: كفك ليك وحرّك صوابعك',
    'اعمل حركة «امشي» بإيدك اليمين: زق الهوا لبره',
    'صقّف مرة واحدة واثبت وإيديك لازقة في بعض',
    'افرك كفيك في بعض كأنك مستني أكلة حلوة',
    'حط إيدك اليمين على جبهتك كأنك بتبص لبعيد',
    'حط إيديك الاتنين حوالين بقك كأنك بتنادي على حد بعيد',
    'اعمل حركة القيادة: امسك دركسيون وهمي بإيديك الاتنين',
    'اعمل حركة التليفون بإيدك اليمين: إبهام على ودنك وخنصر عند بقك 🤙',
    'اعمل حركة التليفون بإيدك الشمال: إبهام على ودنك وخنصر عند بقك 🤙',
    'مثّل إنك بتشرب من كوباية وهمية بإيدك اليمين',
    'مثّل إنك بتاكل بالمعلقة بإيدك اليمين',
    'مثّل إنك بتكتب على كيبورد وهمي بإيديك الاتنين',
    'مثّل إنك بتلعب جيتار وهمي',
    'مثّل إنك بتضرب طبلة بإيديك الاتنين',
    'اعمل حركة المصور: امسك كاميرا وهمية وغمّض عين واحدة',
    'اعمل حركة «فلوس»: افرك إبهامك اليمين في سبابتك والوسطى',
    'ارفع إيدك اليمين زي اللي عايز يجاوب في الفصل 🙋',
    'ارفع إيدك الشمال زي اللي عايز يجاوب في الفصل 🙋',
    'ارفع إيديك الاتنين لفوق زي الاحتفال بجون',
    'حط إيديك الاتنين ورا راسك واسترخي',
    'اعقد دراعاتك على صدرك وارفع دقنك',
    'حط إيديك الاتنين على وسطك (وقفة تحدي)',
    'اشاور بسبابتك اليمين على اللي قدامك',
    'اشاور بإبهامك اليمين ورا ضهرك',
    'اعمل حركة المقص بصوابع إيدك اليمين ✂️',
    'اعمل حركة «حجر»: قبضة يمين مقفولة على كف شمال مفتوح',
    'اعمل حركة «ورقة»: كفين مفتوحين فوق بعض',
    'مثّل إنك بترمي كورة بإيدك اليمين لفوق وبتمسكها',
  ] },
  numbers: { label: '🔢 أعداد', missions: [
    'ورّي رقم 1 بصوابعك',
    'ورّي رقم 2 بصوابعك',
    'ورّي رقم 3 بصوابعك',
    'ورّي رقم 4 بصوابعك',
    'ورّي رقم 5 بإيد واحدة مفرودة على آخرها',
    'ورّي رقم 6 بصوابع إيديك الاتنين',
    'ورّي رقم 7 بصوابع إيديك الاتنين',
    'ورّي رقم 8 بصوابع إيديك الاتنين',
    'ورّي رقم 9 بصوابع إيديك الاتنين',
    'ورّي رقم 10 بإيديك الاتنين مفرودين',
    'ورّي رقم 0: اعمل دايرة بصوابعك',
    'ارفع 3 صوابع بإيدك اليمين وصوبعين بالشمال',
    'ارفع صوبعين بإيدك اليمين و3 صوابع بالشمال',
    'ارفع 4 صوابع بإيدك اليمين وصوبع واحد بالشمال',
    'ارفع صوبع واحد بإيدك اليمين و4 صوابع بالشمال',
    'ارفع صوبعين في كل إيد (2 + 2)',
    'ارفع 3 صوابع في كل إيد (3 + 3)',
    'ارفع 4 صوابع في كل إيد (4 + 4)',
    'ارفع 5 صوابع بإيدك اليمين و3 بالشمال',
    'ارفع 3 صوابع بإيدك اليمين و5 بالشمال',
    'اخبط على رجلك 3 خبطات بإيدك اليمين واثبت',
    'اخبط على رجلك 5 خبطات بإيدك اليمين واثبت',
    'صقّف مرتين بالظبط واثبت',
    'صقّف 3 مرات بالظبط واثبت',
    'هز راسك «أيوه» 3 مرات واثبت',
    'هز راسك «لأ» يمين وشمال 3 مرات واثبت',
    'ارمش بعينيك 4 رمشات بسرعة واثبت',
    'ارفع كتافك ونزّلهم مرتين واثبت',
    'عدّ على صوابعك اليمين من 1 لـ5: المس كل صوبع بإبهامك',
    'ورّي رقم 11: ارفع سبابتك اليمين والشمال جنب بعض',
  ] },
  body: { label: '🧍 جسم ووقفات', missions: [
    'ميّل جسمك كله على اليمين',
    'ميّل جسمك كله على الشمال',
    'اقعد مستقيم وحط إيديك على ركبك زي التمثال',
    'انحني لقدام وحط دقنك على إيديك الاتنين',
    'ارجع بضهرك لورا وافتح دراعاتك على وسعهم',
    'لف راسك وبص وراك على اليمين',
    'لف راسك وبص وراك على الشمال',
    'ارفع كتفك اليمين بس لحد ودنك',
    'ارفع كتفك الشمال بس لحد ودنك',
    'ارفع كتافك الاتنين وافتح كفيك لفوق (مش عارف 🤷)',
    'حط إيدك اليمين ورا ضهرك وإيدك الشمال على صدرك',
    'حط إيدك الشمال ورا ضهرك وإيدك اليمين على صدرك',
    'المس كتفك اليمين بإيدك الشمال',
    'المس كتفك الشمال بإيدك اليمين',
    'المس ركبتك اليمين بإيدك الشمال (تقاطع)',
    'المس ركبتك الشمال بإيدك اليمين (تقاطع)',
    'حط إيديك الاتنين فوق راسك',
    'حط إيدك اليمين فوق راسك وإيدك الشمال على وسطك',
    'حط إيدك الشمال فوق راسك وإيدك اليمين على وسطك',
    'اعمل وضعية النوم: إيديك الاتنين تحت خدك اليمين وميّل راسك عليهم',
    'اعمل وضعية النوم: إيديك الاتنين تحت خدك الشمال وميّل راسك عليهم',
    'مثّل إنك بتتاوب: غطي بقك بإيدك اليمين وارفع إيدك الشمال لفوق',
    'اتمطّع: ارفع إيديك الاتنين لفوق وشد جسمك كله',
    'حط سبابتك اليمين على صدغك اليمين كأنك بتفكر جامد',
    'اسند خدك اليمين على قبضتك اليمين (وش ملل)',
    'اسند خدك الشمال على قبضتك الشمال (وش ملل)',
    'مد رجليك الاتنين لقدام وارفع صوابع رجليك لفوق',
    'ضم ركبك لبعض وحط إيديك عليهم وانحني سنة لقدام',
    'اعمل وضعية البطل: قبضة يمين مرفوعة لفوق وإيد شمال على وسطك',
    'اعمل وضعية البطل بالعكس: قبضة شمال مرفوعة لفوق وإيد يمين على وسطك',
  ] },
};

const CATEGORIES = Object.keys(BANK).map(id => ({ id, label: BANK[id].label, count: BANK[id].missions.length }));

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

class PretendGame {
  /**
   * @param {Array<{id,name,role:'player'|'spectator'}>} people
   * @param {object} options { totalRounds, category ('random'|catId),
   *   countdownSeconds, performSeconds, discussSeconds, voteSeconds,
   *   missions (test override: strings or {cat,text}), rng, now }
   */
  constructor(people, options = {}) {
    this.rng = options.rng || Math.random;
    this.now = options.now || (() => Date.now());
    this.totalRounds = Math.max(1, Math.min(Math.floor(+options.totalRounds) || 5, 100));
    this.countdownSeconds = options.countdownSeconds == null ? 3
      : Math.max(1, Math.min(Math.floor(+options.countdownSeconds) || 3, 30));
    this.performSeconds = options.performSeconds == null ? 5
      : Math.max(1, Math.min(Math.floor(+options.performSeconds) || 5, 60));
    this.discussSeconds = Math.max(0, Math.min(Math.floor(+options.discussSeconds) || 0, 1800));
    this.voteSeconds = Math.max(0, Math.min(Math.floor(+options.voteSeconds) || 0, 1800));
    this.category = (options.category && BANK[options.category]) ? options.category : 'random';
    this.categoryLabel = this.category === 'random' ? '🎲 عشوائي' : BANK[this.category].label;

    // Deck of {cat, text} — shuffled, reshuffled when exhausted.
    let deck = [];
    if (options.missions && options.missions.length) {
      deck = options.missions.map(m => (typeof m === 'string' ? { cat: 'test', text: m } : { cat: m.cat || 'test', text: m.text }));
    } else {
      const cats = this.category === 'random' ? Object.keys(BANK) : [this.category];
      for (const cat of cats)
        for (const text of BANK[cat].missions) deck.push({ cat, text });
    }
    this.deck = shuffle(deck, this.rng);
    this.deckIdx = 0;

    this.people = people.map(p => ({
      id: p.id, name: p.name,
      role: p.role === 'spectator' ? 'spectator' : 'player',
      removed: false, score: 0, caught: 0, survived: 0, correctVotes: 0,
    }));
    const n = this.players().length;
    if (n < 4 || n > 10)
      throw new Error('اللعبة محتاجة من 4 لـ10 لاعبين');

    this.round = 0;
    this.phase = 'card'; // card | countdown | perform | discuss | vote | missed | reveal | matchOver
    this.matchWinnerId = null;
    this.drawn = false;
    this.log = [];
    this.history = [];
    this.lastActorId = null;
    this._startRound();
  }

  person(id) { return this.people.find(p => p.id === id) || null; }
  players() { return this.people.filter(p => p.role === 'player' && !p.removed); }
  _err(error) { return { ok: false, error }; }
  _ok(events) { this.lastEvents = events; return { ok: true, events }; }

  _nextMission() {
    if (this.deckIdx >= this.deck.length) {
      shuffle(this.deck, this.rng);
      this.deckIdx = 0;
    }
    return this.deck[this.deckIdx++];
  }

  _startRound() {
    const ps = this.players();
    this.round++;
    // Pick the actor — avoid the same person twice in a row when possible.
    let pool = ps.filter(p => p.id !== this.lastActorId);
    if (!pool.length) pool = ps;
    this.actorId = pool[Math.floor(this.rng() * pool.length)].id;
    this.lastActorId = this.actorId;
    this.missionNumber = 0;
    this.roundMissions = [];       // mission texts performed this round
    this.roundVotes = [];          // per-mission {votes, counts, accusedId}
    this.correctVoterIds = new Set(); // voted for the actor in any vote (points at round end)
    this.lastResult = null;
    this.log.push(`🎭 جولة ${this.round} من ${this.totalRounds} — واحد فينا ممثل ميعرفش المهمة وهيقلد الباقيين!`);
    return this._startMission();
  }

  _startMission() {
    this.missionNumber++;
    this.mission = this._nextMission();
    this.roundMissions.push(this.mission.text);
    this.readyIds = new Set();
    this.votes = {}; // voterId -> targetId (this mission's vote)
    this.lastVote = null;
    this.timerEndsAt = null;
    this.timerPausedMs = null;
    this.phase = 'card';
    this.log.push(`🃏 مهمة ${this.missionNumber} من ${MAX_MISSIONS} — كل واحد يبص على بطاقته السرية ويدوس «جاهز»`);
    return [{ type: 'pretendMissionStart', round: this.round, missionNumber: this.missionNumber }];
  }

  _armTimer(seconds) {
    this.timerPausedMs = null;
    this.timerEndsAt = seconds > 0 ? this.now() + seconds * 1000 : null;
  }
  _clearTimer() { this.timerEndsAt = null; this.timerPausedMs = null; }

  /** Everyone confirms they saw their secret card; all ready = countdown. */
  ready(playerId) {
    if (this.phase !== 'card') return this._err('مش وقت الجاهزية دلوقتي');
    const p = this.person(playerId);
    if (!p || p.role !== 'player' || p.removed) return this._err('اللاعبين بس بيدوسوا جاهز');
    if (this.readyIds.has(playerId)) return this._err('إنت جاهز خلاص ✅');
    this.readyIds.add(playerId);
    const events = [{ type: 'pretendReady', playerId }];
    if (this.players().every(x => this.readyIds.has(x.id))) events.push(...this._startCountdown());
    return this._ok(events);
  }

  _startCountdown() {
    this.phase = 'countdown';
    this._armTimer(this.countdownSeconds);
    this.log.push('⏳ الكل جاهز — العد التنازلي بدأ… استعدوا تنفذوا مع بعض!');
    return [{ type: 'pretendCountdown', round: this.round, missionNumber: this.missionNumber, endsAt: this.timerEndsAt }];
  }

  _startPerform() {
    this.phase = 'perform';
    this._armTimer(this.performSeconds);
    this.log.push('🎬 نفّذوا دلوقتي! اثبتوا على وضعكم وبصوا على بعض 👀');
    return [{ type: 'pretendPerform', round: this.round, missionNumber: this.missionNumber, endsAt: this.timerEndsAt }];
  }

  _startDiscuss() {
    this.phase = 'discuss';
    this._armTimer(this.discussSeconds);
    this.log.push(`👀 المهمة كانت: «${this.mission.text}» — ناقشوا: مين كان بيقلد؟`);
    return [{ type: 'pretendMissionRevealed', round: this.round, missionNumber: this.missionNumber, mission: this.mission.text }];
  }

  _startVote() {
    this.phase = 'vote';
    this.votes = {};
    this._armTimer(this.voteSeconds);
    this.log.push('🗳️ وقت التصويت — كل واحد يصوت على اللي شاكك إنه الممثل');
    return [{ type: 'pretendVoteStart', round: this.round, missionNumber: this.missionNumber }];
  }

  /** Vote for who the actor is. Locked, no self-vote; the actor votes too. */
  vote(playerId, targetId) {
    if (this.phase !== 'vote') return this._err('مش وقت التصويت');
    const p = this.person(playerId);
    if (!p || p.role !== 'player' || p.removed) return this._err('اللاعبين بس بيصوتوا');
    const t = this.person(targetId);
    if (!t || t.role !== 'player' || t.removed) return this._err('اختار لاعب موجود');
    if (targetId === playerId) return this._err('مينفعش تصوت على نفسك');
    if (playerId in this.votes) return this._err('صوّتت خلاص في المهمة دي 🔒');
    this.votes[playerId] = targetId;
    const events = [{ type: 'pretendVoted', playerId }];
    if (this.players().every(x => x.id in this.votes)) events.push(...this._resolveVote());
    return this._ok(events);
  }

  _resolveVote() {
    this._clearTimer();
    const counts = {};
    for (const target of Object.values(this.votes)) counts[target] = (counts[target] || 0) + 1;
    const max = Math.max(0, ...Object.values(counts));
    const top = Object.keys(counts).filter(id => counts[id] === max && max > 0);
    const accusedId = top.length === 1 ? top[0] : null; // tie / no votes = nobody accused
    const caught = accusedId === this.actorId;
    for (const [voter, target] of Object.entries(this.votes))
      if (target === this.actorId) this.correctVoterIds.add(voter);
    this.lastVote = { missionNumber: this.missionNumber, mission: this.mission.text, accusedId, caught, counts };
    this.roundVotes.push({ ...this.lastVote, votes: { ...this.votes } });

    if (caught) return this._endRound(true);
    if (this.missionNumber >= MAX_MISSIONS) return this._endRound(false);

    // Wrong accusation: the actor stays secret, a new mission begins.
    this.phase = 'missed';
    const accused = accusedId ? this.person(accusedId) : null;
    this.log.push(accused
      ? `❌ غلط! ${accused.name} مش الممثل — مهمة جديدة بنفس الممثل (${this.missionNumber + 1} من ${MAX_MISSIONS})`
      : `🤝 تعادل في التصويت ومحدش اتتهم — مهمة جديدة بنفس الممثل (${this.missionNumber + 1} من ${MAX_MISSIONS})`);
    return [{ type: 'pretendMissed', ...this.lastVote }];
  }

  _endRound(caught) {
    const actor = this.person(this.actorId);
    const correctVoters = [...this.correctVoterIds].filter(id => {
      const v = this.person(id);
      return v && !v.removed;
    });
    for (const id of correctVoters) {
      const v = this.person(id);
      v.score += 50;
      v.correctVotes++;
    }
    if (caught) actor.caught++;
    else { actor.score += 200; actor.survived++; }
    this.lastResult = {
      round: this.round, actorId: this.actorId, caught,
      missionsPlayed: this.missionNumber,
      missions: [...this.roundMissions],
      correctVoters,
      votes: this.roundVotes.map(v => ({ ...v })),
    };
    this.history.push({ ...this.lastResult });
    this.phase = 'reveal';
    this.log.push(caught
      ? `🚨 انكشف! ${actor.name} هو الممثل — اتكشف في المهمة ${this.missionNumber}، واللي صوتوا عليه صح خدوا +50`
      : `🎭 ${actor.name} كان الممثل ونجا من الـ${MAX_MISSIONS} مهمات كلهم — خد +200${correctVoters.length ? '، واللي صوتوا عليه صح خدوا +50' : ''}`);
    return [{ type: 'pretendReveal', ...this.lastResult }];
  }

  _matchOver() {
    this._clearTimer();
    this.phase = 'matchOver';
    const ps = this.players();
    const best = ps.length ? Math.max(...ps.map(p => p.score)) : 0;
    const top = ps.filter(p => p.score === best);
    this.matchWinnerId = top.length === 1 ? top[0].id : null;
    this.drawn = top.length !== 1;
    this.log.push(this.matchWinnerId
      ? `🏁 خلصت الجولات — 👑 ${this.person(this.matchWinnerId).name} كسب «عامل حالك» بـ${best} نقطة!`
      : `🏁 خلصت الجولات — 🤝 تعادل على القمة بـ${best} نقطة`);
    return [{ type: 'pretendMatchOver', winnerId: this.matchWinnerId, drawn: this.drawn }];
  }

  /** Host/display moves reveal -> next round (new actor) or match over. */
  nextRound(playerId, isHost) {
    if (this.phase !== 'reveal') return this._err('لسه الجولة مخلصتش');
    if (!isHost) return this._err('الهوست بس يبدأ الجولة اللي بعدها');
    if (this.round >= this.totalRounds || this.players().length < 4)
      return this._ok(this._matchOver());
    return this._ok(this._startRound());
  }

  /** Server timer expiry drives countdown -> perform -> discuss -> vote. */
  expireTimer() {
    if (!this.timerEndsAt || this.now() < this.timerEndsAt)
      return { ok: false, error: 'no timer' };
    if (this.phase === 'countdown') return this._ok(this._startPerform());
    if (this.phase === 'perform') return this._ok(this._startDiscuss());
    if (this.phase === 'discuss') {
      this.log.push('⏰ وقت المناقشة خلص — على التصويت');
      return this._ok(this._startVote());
    }
    if (this.phase === 'vote') {
      this.log.push('⏰ وقت التصويت خلص — بنحسم بالأصوات اللي اتسجلت');
      return this._ok(this._resolveVote());
    }
    return { ok: false, error: 'no timer' };
  }

  pauseTimer(isHost) {
    if (!isHost) return this._err('الهوست بس');
    // The countdown/perform timers are the synced moment itself — pausing
    // them would break the simultaneity, so only discuss/vote can pause.
    if (this.phase !== 'discuss' && this.phase !== 'vote')
      return this._err('التايمر ده مبيتوقفش — ده لحظة التنفيذ المتزامنة');
    if (!this.timerEndsAt || this.timerPausedMs != null) return this._err('مفيش تايمر شغال يتوقف');
    this.timerPausedMs = Math.max(0, this.timerEndsAt - this.now());
    this.timerEndsAt = null;
    this.log.push('⏸️ التايمر وقف');
    return this._ok([{ type: 'pretendTimerPaused', remainingMs: this.timerPausedMs }]);
  }
  resumeTimer(isHost) {
    if (!isHost) return this._err('الهوست بس');
    if (this.timerPausedMs == null) return this._err('التايمر مش واقف');
    this.timerEndsAt = this.now() + this.timerPausedMs;
    const ms = this.timerPausedMs;
    this.timerPausedMs = null;
    this.log.push('▶️ التايمر كمّل');
    return this._ok([{ type: 'pretendTimerResumed', endsAt: this.timerEndsAt, ms }]);
  }

  /** Host force-advances a stuck phase. */
  hostAdvance(isHost) {
    if (!isHost) return this._err('الهوست بس');
    if (this.phase === 'card') {
      this.log.push('⏭️ الهوست بدأ العد التنازلي — اللي مداسش جاهز يلحق يبص على بطاقته');
      return this._ok(this._startCountdown());
    }
    if (this.phase === 'countdown') return this._ok(this._startPerform());
    if (this.phase === 'perform') return this._ok(this._startDiscuss());
    if (this.phase === 'discuss') return this._ok(this._startVote());
    if (this.phase === 'vote') return this._ok(this._resolveVote());
    if (this.phase === 'missed') return this._ok(this._startMission());
    if (this.phase === 'reveal') return this.nextRound(null, true);
    return this._err('مفيش حاجة تتقدم دلوقتي');
  }

  removePlayer(playerId, reason = 'left') {
    const p = this.person(playerId);
    if (!p || p.removed) return this._err('not found');
    p.removed = true;
    this.readyIds.delete(playerId);
    delete this.votes[playerId];
    this.correctVoterIds.delete(playerId);
    const events = [{ type: 'pretendPlayerLeft', playerId, name: p.name, reason }];
    this.log.push(`🚪 ${p.name} خرج من اللعبة`);
    if (this.phase === 'matchOver') return this._ok(events);
    if (this.players().length < 4) {
      events.push(...this._matchOver());
      return this._ok(events);
    }
    // The actor left mid-round: the round is void — restart it fresh with
    // a new actor (the secret left with them).
    if (playerId === this.actorId && this.phase !== 'reveal') {
      this.log.push('🔁 الممثل خرج في نص الجولة — الجولة اتلغت وبنبدأها من جديد بممثل جديد');
      this.round--;
      events.push(...this._startRound());
      return this._ok(events);
    }
    if (this.phase === 'card' && this.players().every(x => this.readyIds.has(x.id)))
      events.push(...this._startCountdown());
    else if (this.phase === 'vote' && this.players().every(x => x.id in this.votes))
      events.push(...this._resolveVote());
    return this._ok(events);
  }

  _report() {
    const nameOf = id => (this.person(id) || {}).name || '';
    // The mission is public only once performed (discuss onwards); the
    // actor is public only when the round ends.
    const missionOut = ['discuss', 'vote', 'missed', 'reveal', 'matchOver'].includes(this.phase);
    const revealed = this.phase === 'reveal' || this.phase === 'matchOver';
    return {
      game: 'pretend', phase: this.phase, round: this.round, totalRounds: this.totalRounds,
      missionNumber: this.missionNumber, maxMissions: MAX_MISSIONS,
      category: this.category, categoryLabel: this.categoryLabel,
      missionCategoryLabel: this.mission && BANK[this.mission.cat] ? BANK[this.mission.cat].label : null,
      countdownSeconds: this.countdownSeconds, performSeconds: this.performSeconds,
      discussSeconds: this.discussSeconds, voteSeconds: this.voteSeconds,
      mission: missionOut ? this.mission.text : null,
      actorId: revealed && this.lastResult ? this.lastResult.actorId : null,
      readyIds: [...this.readyIds],
      votedIds: Object.keys(this.votes),
      // Between missions the tally is public, who voted for whom is not.
      votes: revealed ? { ...this.votes } : {},
      lastVote: this.lastVote
        ? { missionNumber: this.lastVote.missionNumber, mission: this.lastVote.mission,
            accusedId: this.lastVote.accusedId, caught: this.lastVote.caught, counts: this.lastVote.counts }
        : null,
      timerEndsAt: this.timerEndsAt, timerPausedMs: this.timerPausedMs, serverNow: this.now(),
      players: this.players().map(p => ({
        id: p.id, name: p.name, score: p.score,
        caught: p.caught, survived: p.survived, correctVotes: p.correctVotes,
      })),
      spectators: this.people.filter(p => p.role === 'spectator' && !p.removed).map(p => p.name),
      lastResult: revealed ? this.lastResult : null,
      history: this.history.slice(-10).map(h => ({
        round: h.round, actorName: nameOf(h.actorId), caught: h.caught,
        missionsPlayed: h.missionsPlayed, missions: h.missions,
        correctVoterNames: h.correctVoters.map(nameOf),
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
    // Your secret card: the actor learns only that they ARE the actor;
    // everyone else sees the mission; spectators see nothing pre-reveal.
    const isPlayer = p && p.role === 'player' && !p.removed;
    st.youAreActor = !!(isPlayer && playerId === this.actorId && this.phase !== 'matchOver');
    st.yourMission = (isPlayer && playerId !== this.actorId && this.phase !== 'matchOver')
      ? this.mission.text : null;
    st.youReady = this.readyIds.has(playerId);
    st.yourVote = this.votes[playerId] ?? null;
    return st;
  }
}

module.exports = { PretendGame, BANK, CATEGORIES, MAX_MISSIONS };
