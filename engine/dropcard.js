'use strict';
/**
 * Drop a Card — «نزّل كارت لو عليك» (دسوت جانج, from Maro's reel, 21 Dec 2026).
 *
 * Every player starts with N cards (host-chosen, default 5). Each round the
 * turn player calls «نزّل كارت لو انت…» + a personal situation (from the
 * ready-made Egyptian-Arabic bank below, or typed by hand). Every other
 * player must declare:
 *   - «أنا» — it applies to me: drop one card, then tell the story.
 *   - «مش عليّا» — locked for this round, cannot be changed afterwards
 *     (declarations are final either way).
 * After each story the other players vote: convincing or not?
 *   - Majority YES  -> the storyteller gets the dropped card back.
 *   - Otherwise (majority no, tie, or nobody voted) -> the card stays dropped.
 *
 * The game ends when a player runs out of cards (checked after a full round
 * resolves, so a refund can still save them). Winner = the player left with
 * the MOST cards (آخر واحد يفضل معاه كروت); tie at the top = draw.
 * Cards are the score — there are no separate points.
 *
 * Roles: 'player' | 'spectator'. Optional story/vote timers (host-chosen,
 * 0 = off): story timer expiry moves to the vote, vote timer expiry
 * resolves with the votes cast so far.
 *
 * No secrets in this game: publicState() (host display) == the report —
 * prompt, declarations, stories, votes, cards left, round log.
 */

const PROMPTS = [
  'اتخانقت مع دكتور في الكلية قبل كده',
  'نمت في محاضرة والدكتور صحّاك',
  'هربت من محاضرة واتمسكت',
  'نسيت اسم صاحبك وانت بتعرّفه على حد',
  'بعت رسالة لشخص غلط وندمت',
  'كلمت نفسك في المراية قبل ما تخرج',
  'أكلت أكل التلاجة كله بالليل ومحدش عرف',
  'كذبت على مامتك وقلت إنك ذاكرت',
  'وقعت قدام ناس كتير وعملت نفسك مش واخد بالك',
  'نسيت عيد ميلاد صاحبك القريب',
  'دخلت امتحان وانت مش مذاكر ولا كلمة',
  'غشيت في امتحان واتمسكت أو قربت تتمسك',
  'نامت عليك المواصلات وصحيت في آخر الخط',
  'ركبت مواصلة غلط ورحت مكان تاني خالص',
  'ضيّعت موبايلك ولقيته في جيبك',
  'قعدت تدوّر على النضارة وهي على راسك',
  'طلبت أكل وندمت أول ما وصل',
  'دفعت فلوس في حاجة ولسه ما استخدمتهاش',
  'اشتريت هدوم ولسه بالتكت بتاعها في الدولاب',
  'قلت «خمس دقايق وأوصل» وانت لسه في البيت',
  'اتأخرت على ميعاد مهم بسبب النوم',
  'صحيت مفزوع فاكر إن عندك امتحان وهو أجازة',
  'حلمت حلم غريب وفضلت فاكره طول اليوم',
  'عيّطت على فيلم أو مسلسل',
  'ضحكت في وقت غلط خالص ومقدرتش تمسك نفسك',
  'غنّيت في الحمّام بصوت عالي',
  'رقصت لوحدك في الأوضة على أغنية',
  'كلمت حيوان أليف كأنه بني آدم بيرد عليك',
  'خفت من ضلك أو من صوت في البيت بالليل',
  'هربت من كلب في الشارع',
  'وقعت من على السرير وانت نايم',
  'نمت وانت بتتفرج وصحيت على صوت عالي',
  'قعدت على الموبايل لحد الفجر من غير ما تحس',
  'فتحت التلاجة عشر مرات وانت عارف إن مفيش حاجة',
  'أكلت من ورا أهلك وحلفت إنك ما أكلتش',
  'خبيت أكل في أوضتك عشان محدش ياخده',
  'اتخانقت مع أخوك أو أختك على الريموت',
  'سرقت الشاحن بتاع حد في البيت',
  'استلفت فلوس ونسيت ترجعها',
  'سلّفت حد فلوس ولسه مستنيها لحد دلوقتي',
  'عملت نفسك مش سامع لما حد نادى عليك تعمل حاجة',
  'هربت من زيارة عائلية بحجة المذاكرة',
  'قلت إنك تعبان عشان ما تروحش مشوار',
  'اتصورت صورة وندمت عليها بعدين',
  'بعت فويس ومسحته قبل ما يتسمع',
  'كتبت رسالة طويلة ومسحتها كلها',
  'راقبت بروفايل حد من غير ما يعرف',
  'عملت بلوك لحد وبعدين فكيته',
  'نسيت كلمة السر وقعدت تحاول ساعة',
  'دخلت جروب واتساب بالغلط وبعت فيه',
  'ضحكت على نكتة وانت مش فاهمها',
  'قلت «أيوه فاهم» وانت مش فاهم حاجة',
  'سألت سؤال والإجابة كانت قدامك',
  'دوّرت على حاجة وهي في إيدك',
  'لبست هدوم مقلوبة وخرجت بيها',
  'نسيت تقفل سوستة البنطلون وحد نبهك',
  'اتكعبلت في الشارع وعملت نفسك بتجري',
  'جريت ورا الأتوبيس وفاتك برضه',
  'نسيت المحفظة وانت عند الكاشير',
  'طلبت حسابك في مطعم واكتشفت إن فلوسك مش مكفية',
  'أكلت أكلة حارة وندمت طول اليوم',
  'شربت قهوة بالليل ومنمتش خالص',
  'لعبت لعبة لحد ما عينك وجعتك',
  'خسرت في لعبة وكسرت أو رميت حاجة من العصبية',
  'اتعصبت على حد وبعدين اكتشفت إنك انت الغلطان',
  'اعتذرت لحد وانت مش مقتنع بس عشان تخلص',
  'وعدت نفسك تبدأ دايت من بكرة وبكرة لسه مجاش',
  'وعدت نفسك تذاكر بدري وذاكرت ليلة الامتحان',
  'حفظت حاجة ليلة الامتحان ونسيتها أول ما دخلت',
  'جاوبت سؤال وانت متأكد وطلع غلط',
  'سلّمت ورقة الامتحان وافتكرت الإجابة بره اللجنة',
  'نامت عليك نومة العصر وصحيت مش عارف انت فين',
  'قمت من النوم أكلت ورجعت نمت تاني',
  'سمعت أغنية علقت في دماغك أسبوع كامل',
  'حفظت كلمات أغنية غلط واكتشفت بعد سنين',
  'غنّيت قدام صحابك وطلبوا منك تسكت',
  'رقصت في فرح واتصورت فيديو',
  'لبست بدلة أو فستان واتخنقت منه طول الفرح',
  'أكلت في فرح لحد ما تعبت',
  'هربت من حد في الشارع عشان مش عايز تسلّم',
  'عملت نفسك بتتكلم في الموبايل عشان تهرب من حد',
  'نسيت اسم اللي بيكلمك وفضلت تقوله «يا باشا»',
  'سلّمت على حد واكتشفت إنه مش هو',
  'حضنت حد بالغلط فاكره صاحبك',
  'وقفت في طابور غلط واكتشفت في الآخر',
  'دخلت حمّام غلط أو قربت تدخله',
  'قفلت الباب على نفسك والمفتاح جوه',
  'نسيت المفتاح جوه الشقة ووقفت بره',
  'كسرت حاجة في البيت وخبيتها',
  'بوّظت أكلة وانت بتحاول تطبخ',
  'حرقت الأكل وقلت دي نكهة الشوي',
  'عملت شاي من غير سكر لضيوف',
  'نسيت ملح الأكل وخليت الكل ياكل ساكت',
  'اتلسعت من الشاي أو القهوة قدام ناس',
  'عضيت لسانك وانت بتاكل',
  'شرقت وانت بتشرب قدام صحابك',
  'عطست عشر مرات ورا بعض في مكان هادي',
  'كركبت بطنك في مكان هادي والكل سمع',
  'نمت في مواصلة وسندت على اللي جنبك',
  'صحيت لقيت نفسك لابس هدوم الخروج من امبارح',
  'قعدت يوم كامل بالبيجامة من غير ما تخرج',
  'أجلت مشوار مهم أسبوع كامل كل يوم «بكرة»',
  'فتحت كتاب مذاكرة ونمت على أول صفحة',
  'اشتريت كورس أونلاين ولسه ما فتحتوش',
  'بدأت هواية جديدة وسيبتها بعد أسبوع',
  'قلت هتتعلم لغة ووقفت عند أول درس',
  'وعدت صاحبك تخرجوا واعتذرت في آخر لحظة',
  'نام صاحبك وانت مستنيه في الشارع',
  'استنيت حد ساعة كاملة ومجاش',
  'رحت مكان واكتشفت إن الميعاد كان امبارح',
  'حجزت حاجة في يوم غلط',
  'بعت لوكيشن غلط لصاحبك',
  'ضلّيت الطريق وانت فاكر نفسك عارفه',
  'سألت عن مكان وانت واقف قدامه',
  'دفعت تذكرة واكتشفت إنك راكب غلط',
  'نسيت تنزل في محطتك وكملت للآخر',
  'قعدت جنب حد بيتكلم بصوت عالي طول الطريق',
  'اتخانقت مع سواق أو كمسري',
  'زعقت لحد في الشارع وندمت بعدها',
  'شفت خناقة في الشارع ووقفت تتفرج',
  'ساعدت حد غريب وطلع بيستغلك',
  'اديت فلوس لشحات واكتشفت إنه أغنى منك',
  'اشتريت حاجة من بياع واكتشفت إنها بايظة',
  'فاصلت في سعر وخدتها أغلى من صاحبك',
  'رجعت حاجة للمحل بعد ما لبستها مرة',
  'لبست حذاء جديد ووجع رجلك طول اليوم',
  'نسيت تربط رباط الجزمة ووقعت',
  'مطرت عليك وانت لابس أبيض',
  'نسيت الشمسية والمطر نزل عليك في الطريق',
  'حرقت الشمس وشك وفضلت أحمر أسبوع',
  'نامت عليك الشمس على البحر وصحيت محروق',
  'غرقت أو قربت تغرق وانت بتعوم',
  'خفت تنط في الميه وصحابك ضحكوا عليك',
  'ركبت ملاهي وصرخت طول اللعبة',
  'دوخت من لعبة في الملاهي',
  'أكلت قبل الملاهي وندمت',
  'صورت فيديو لنفسك ومسحته من الإحراج',
  'عملت لايف ومحدش دخل',
  'نزلت بوست ومحدش عمل لايك فمسحته',
  'كتبت كومنت وندمت ومسحته بسرعة',
  'دخلت نقاش على النت وخرجت خسران',
  'صدقت خبر وطلع إشاعة',
  'بعت ميم لحد ومكنش فاهمه',
  'ضحكت على ميم وانت في عزا أو مكان جد',
  'نامت عليك عينك وانت بتسوق أو راكب جنب السواق',
  'خبطت العربية وانت بتركن',
  'نسيت العربية فين ركنتها في المول',
  'دوّرت على العربية ساعة في الجراج',
  'خلص بنزين العربية في نص الطريق',
  'نسيت تشحن الموبايل وطفى وانت بره',
  'الموبايل وقع واتكسرت شاشته',
  'وقعت الموبايل في الميه',
  'نسيت سماعاتك وحسيت إن اليوم باظ',
  'سمعت أغنية حزينة وعيّطت عليها لوحدك',
  'افتكرت موقف محرج من سنين وانت نايم',
  'قلت كلمة غلط قدام ناس كتير وفضلت تفتكرها',
  'نسيت اسم مدرسك وانت بتكلمه',
  'ندهت على الدكتور «يا ماما» أو «يا بابا»',
  'رفعت إيدك تجاوب واكتشفت إنك مش عارف',
  'دخلت قاعة غلط وقعدت محاضرة كاملة',
  'حضرت سكشن مش بتاعك واكتشفت في الآخر',
  'سلّمت تكليف متأخر واتخصم منك',
  'نسيت التكليف خالص وافتكرته يوم التسليم',
  'عملت التكليف كله في آخر ساعة قبل التسليم',
  'نامت عليك نومة وانت بتذاكر على المكتب',
  'شربت نسكافيه كتير وإيدك بقت ترتعش',
  'أكلت وانت بتذاكر ووسخت الكتاب',
  'كتبت على إيدك عشان ما تنساش ومسحتها بالغلط',
  'حفظت رقم تليفون غلط وفضلت تتصل بحد غريب',
  'رديت على مكالمة فاكرها صاحبك وطلعت حد تاني',
  'سمعت رنة موبايل شبه رنتك وبصيت في جيبك',
  'عملت منبه ونمت عليه برضه',
  'صحيت قبل المنبه بدقيقة وحسيت بالانتصار',
  'قعدت تقول «آخر فيديو» لحد ما الفجر طلع',
  'فتحت الثلاجة وانت شبعان بس زهقان',
  'أكلت حلويات كتير وبطنك وجعتك',
  'شربت عصير واكتشفت إنه منتهي الصلاحية',
  'أكلت أكل بايت وندمت',
  'طلبت أكل أونلاين ووصلك بارد',
  'استنيت الدليفري ساعة واتصلت بيه عشر مرات',
  'اديت الدليفري عنوان غلط',
  'فتحت الباب لحد وانت بالبيجامة وشعرك منكوش',
  'نسيت تقفل الكاميرا وانت في اجتماع أونلاين',
  'اتكلمت وانت عامل ميوت ومحدش سمعك',
  'دخلت اجتماع أونلاين ببيجامة النوم',
  'نامت عليك عينك في اجتماع شغل أو كلية',
  'بعت إيميل من غير المرفق',
  'كتبت اسم حد غلط في إيميل رسمي',
  'وصلت الشغل أو الكلية واكتشفت إنه أجازة',
  'لبست وخرجت واكتشفت إن النهاردة الجمعة',
  'خلطت بين يومين وروحت ميعاد بدري يوم كامل',
  'نسيت مناسبة عائلية مهمة',
  'جبت هدية واكتشفت إن عنده زيها بالظبط',
  'نسيت تلف الهدية واديتها في كيس المحل',
  'أكلت من تورتة عيد الميلاد قبل ما تتقطع',
  'طفّيت الشمع مكان صاحب عيد الميلاد',
  'غنّيت «هابي بيرثداي» وانت مش عارف اسم صاحبها',
  'رقصت على أغنية وانت مش عارف كلماتها',
  'حفظت رقصة تيك توك وجربتها قدام المراية',
  'عملت تحدي على النت وندمت',
  'جربت أكلة غريبة وندمت فوراً',
  'أكلت سوشي أو أكل غريب عشان ما تكسفش حد',
  'قلت الأكل حلو وانت مش طايقه',
  'شربت حاجة مرة وعملت وشك عادي',
  'اتحديت صاحبك في أكل شطة وخسرت',
  'خسرت رهان واضطريت تعمل حاجة محرجة',
  'كسبت رهان وصاحبك لسه مديون لك',
  'لعبت صراحة وندمت على إجابتك',
  'اخترت جرأة وندمت عليها',
  'حكيت سر لصاحبك وحكاه للكل',
  'سمعت سر ووعدت ما تقولش وقلته',
  'اتكلمت على حد وهو وراك وسمعك',
  'بعت سكرين شوت لصاحب المحادثة نفسه بالغلط',
  'عملت جروب ونسيت تضيف صاحب الموضوع',
  'خرجت من جروب عائلي من الزهق',
  'كتمت جروب العيلة عشان الرسايل الكتير',
  'رديت «تمام» على رسالة طويلة من غير ما تقراها',
  'بعت إيموجي غلط في موقف جد',
  'ضحكت وانت بتقرأ رسالة حزينة بالغلط',
  'نسيت ترد على رسالة أسبوع وقلت «لسه شايفها»',
  'شفت الرسالة وعملت نفسك ما شفتهاش',
  'اتصلت بحد بالغلط من جيبك',
  'الموبايل اتصل بحد وانت بتتكلم عليه',
  'سجلت فويس طويل وبعته لشخص غلط',
  'سمعت فويسك واتكسفت من صوتك',
  'غيّرت صورتك الشخصية عشر مرات في يوم',
  'حطيت صورة قديمة عشان شكلك فيها أحلى',
  'اتصورت سيلفي مية مرة عشان تختار واحدة',
  'فلتر الصورة خلاك شكلك حد تاني',
  'نسيت اسم فيلم وفضلت توصفه لصحابك',
  'حكيت نهاية فيلم لحد لسه ما شافوش',
  'نامت عليك عينك في السينما',
  'أكلت الفشار كله قبل ما الفيلم يبدأ',
  'دخلت فيلم غلط وقعدت تتفرج',
  'حجزت تذاكر سينما في يوم غلط',
  'قعدت في كرسي مش بتاعك في السينما',
  'ضحكت بصوت عالي في السينما والكل بص لك',
  'عيّطت في السينما ومسحت دموعك بسرعة',
  'خلصت مسلسل كامل في يومين',
  'سهرت لحد الفجر عشان حلقة أخيرة',
  'اتحرق عليك مسلسل من بوست على النت',
  'أعدت مشاهدة مسلسل للمرة العاشرة',
  'حفظت حوارات مسلسل وبتقولها في حياتك',
  'اتعلقت بشخصية خيالية وزعلت عليها',
  'لبست زي شخصية في هالوين أو حفلة تنكرية',
  'رسمت على وشك في ماتش كورة',
  'صرخت في ماتش وصحيت البيت كله',
  'كسرت حاجة وانت بتحتفل بهدف',
  'عيّطت عشان فريقك خسر',
  'شجعت فريق ضد صحابك وخسرت الرهان',
  'لعبت كورة ووقعت على وشك قدام الكل',
  'شوطت الكورة بره الملعب خالص',
  'جبت جون في نفسك',
  'نسيت لبس الرياضة وحضرت بالجينز',
  'جريت ورا حد في الشارع فاكره صاحبك',
  'لوّحت لحد واكتشفت إنه مش بيكلمك',
  'ابتسمت لحد واكتشفت إنه بيبص للي وراك',
  'قلت «إيه؟» تلات مرات وبعدين هزيت راسك',
  'ضحكت على كلام ما سمعتوش عشان ما تبانش مش مركز',
  'نسيت انت كنت رايح تعمل إيه في الأوضة التانية',
  'فتحت الموبايل ونسيت كنت هتعمل إيه',
  'دخلت المطبخ ووقفت مش فاكر جيت ليه',
  'حطيت حاجة في مكان «أمين» ونسيت المكان',
  'خبيت فلوس ونسيت مكانها لحد ما لقيتها صدفة',
  'لقيت فلوس في جيب قديم وفرحت بيها',
  'اشتريت حاجة ولقيتها أرخص في المحل اللي جنبه',
  'نسيت كيس المشتريات في المواصلات',
  'نسيت الشنطة في مكان ورجعت جري',
  'قعدت على نضارة حد وكسرتها',
  'دست على رجل حد واعتذرت عشر مرات',
  'خبطت في باب إزاز فاكره مفتوح',
  'حاولت تفتح باب بالدفع وهو بيشد',
  'وقفت قدام باب أوتوماتيك ما فتحش',
  'ركبت أسانسير وطلعت دور غلط',
  'الأسانسير وقف بيك مرة وخفت',
  'طلعت السلم كله واكتشفت إنك نسيت حاجة تحت',
  'نزلت وطلعت تلات مرات عشان حاجات نسيتها',
  'قفلت على نفسك في الحمّام مرة',
  'خلصت ورق الحمّام وانت جوه وناديت على حد',
  'نسيت الفوطة وانت بتستحمى وناديت على حد يجيبها',
  'المية قطعت وانت مليان صابون',
  'الكهربا قطعت وانت في الأسانسير أو الحمّام',
  'سمعت صوت غريب بالليل وقمت تدور في البيت',
  'خفت من فيلم رعب ونمت والنور والع',
  'شفت فيلم رعب وفضلت تتخيل حاجات أسبوع',
  'حلمت إنك بتقع وصحيت مفزوع',
  'اتكلمت وانت نايم وحد سمعك',
  'مشيت وانت نايم مرة',
  'صحيت لقيت نفسك على الأرض',
  'نامت عليك نومة في محاضرة أونلاين والكاميرا مفتوحة',
  'أكلت وانت في محاضرة أونلاين ونسيت الميوت',
  'قلت حاجة في البيت ونسيت إن الميك مفتوح',
  'ضحكت على ميم وانت في اجتماع جد',
  'رسمت وشوش في كراسة المحاضرات بدل ما تكتب',
  'كتبت اسمك مية مرة في الكراسة من الزهق',
  'سرحت في المحاضرة وصحيت على سؤال الدكتور',
  'الدكتور سألك وانت سرحان وجاوبت أي حاجة',
  'اتأخرت على المحاضرة ودخلت والكل بص لك',
  'قعدت في أول صف وندمت',
  'نسيت الكارنيه ووقفت على البوابة',
  'ضيّعت الكارنيه وعملت بدل فاقد',
  'نسيت رقم جلوسك يوم الامتحان',
  'دخلت لجنة غلط في الامتحان',
  'كتبت اسمك غلط في ورقة الامتحان',
  'نسيت القلم يوم الامتحان واستلفت',
  'القلم خلص وانت في نص الامتحان',
  'سلّمت الامتحان بدري واكتشفت إنك نسيت سؤال',
  'راجعت إجاباتك بعد الامتحان وزعلت',
  'قارنت إجاباتك بصحابك بعد الامتحان وندمت',
  'حسبت درجاتك وطلعت أقل ما توقعت',
  'فرحت بدرجة واكتشفت إنها مش درجتك',
  'نامت عليك نومة يوم النتيجة وصحيت على مكالمات',
  'خبيت النتيجة عن أهلك يومين',
  'قلت لأهلك درجة أعلى من الحقيقية',
  'اتخانقت مع أهلك على الموبايل أو الخروج',
  'هربت من البيت ساعة ورجعت لوحدك',
  'قفلت على نفسك الأوضة من الزعل',
  'عيّطت وانت بتتخانق ومقدرتش تكمل كلامك',
  'اعتذرت لأهلك بعد خناقة كبيرة',
  'عملت مفاجأة لحد وباظت',
  'نسيت تجيب هدية ورحت إيدك فاضية',
  'أكلت هدية الشوكولاتة اللي كنت جايبها لحد',
  'فتحت هدية مش بتاعتك بالغلط',
  'لبست هدية مش عاجباك قدام اللي جابها',
  'قلت «عجبتني أوي» وانت مش عاجباك الهدية',
  'رجعت هدية للمحل وبدلتها',
  'اشتريت لنفسك هدية في عيد ميلادك',
  'أكلت تورتة عيد ميلادك لوحدك',
  'نامت عليك نومة في عيد ميلادك نفسه',
  'نسيت عيد ميلادك وحد فكرك',
  'احتفلت بعيد ميلاد حد في يوم غلط',
  'بعت «كل سنة وانت طيب» لحد في يوم مش عيد ميلاده',
];

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

class DropCardGame {
  /**
   * @param {Array<{id,name,role:'player'|'spectator'}>} people
   * @param {object} options { startCards, storySeconds, voteSeconds, prompts, rng, now }
   */
  constructor(people, options = {}) {
    this.rng = options.rng || Math.random;
    this.now = options.now || (() => Date.now());
    this.startCards = Math.max(1, Math.min(Math.floor(+options.startCards) || 5, 50));
    this.storySeconds = Math.max(0, Math.min(Math.floor(+options.storySeconds) || 0, 1800));
    this.voteSeconds = Math.max(0, Math.min(Math.floor(+options.voteSeconds) || 0, 1800));
    const bank = (options.prompts && options.prompts.length ? options.prompts : PROMPTS)
      .filter(p => typeof p === 'string' && p.trim());
    this.promptDeck = shuffle([...bank], this.rng);
    this.promptIdx = 0;

    this.people = people.map(p => ({
      id: p.id, name: p.name,
      role: p.role === 'spectator' ? 'spectator' : 'player',
      removed: false, cards: this.startCards,
      stories: 0, convincing: 0, dropped: 0,
    }));
    if (this.players().length < 3)
      throw new Error('اللعبة محتاجة 3 لاعبين على الأقل (واحد يقول الموقف والباقيين يقرروا ويصوتوا)');

    this.round = 0;
    this.phase = 'prompt'; // prompt | claim | story | vote | matchOver
    this.matchWinnerId = null;
    this.drawn = false;
    this.log = [];
    this.lastEvents = [];
    this.history = []; // finished rounds for the report
    this.turnIdx = 0; // index into players() order
    this._startRound();
  }

  person(id) { return this.people.find(p => p.id === id) || null; }
  players() { return this.people.filter(p => p.role === 'player' && !p.removed); }
  turnPlayer() { return this.person(this.turnId) || null; }
  _err(error) { return { ok: false, error }; }
  _ok(events) { this.lastEvents = events; return { ok: true, events }; }

  _nextPrompt() {
    if (this.promptIdx >= this.promptDeck.length) {
      shuffle(this.promptDeck, this.rng);
      this.promptIdx = 0;
    }
    return this.promptDeck[this.promptIdx++];
  }
  /** Three fresh bank suggestions for the turn player to pick from. */
  _suggestions() {
    const out = [];
    let guard = 0;
    while (out.length < 3 && guard++ < 30) {
      const p = this._nextPrompt();
      if (!out.includes(p)) out.push(p);
    }
    return out;
  }

  _startRound() {
    const ps = this.players();
    this.round++;
    this.turnId = ps[this.turnIdx % ps.length].id;
    this.prompt = null;
    this.suggestions = this._suggestions();
    this.declarations = {}; // playerId -> 'me' | 'notMe' (locked once set)
    this.claimQueue = [];   // claimants still to tell their story
    this.storytellerId = null;
    this.storyText = '';
    this.votes = {};        // voterId -> true (convincing) | false
    this.lastResult = null; // {storytellerId, yes, no, convincing}
    this.timerEndsAt = null;
    this.timerPausedMs = null;
    this.phase = 'prompt';
    this.log.push(`🃏 جولة ${this.round} — دور ${this.turnPlayer().name} يقول «نزّل كارت لو انت…»`);
    return [{ type: 'dropRoundStart', round: this.round, turnId: this.turnId }];
  }

  _armTimer(seconds) {
    this.timerPausedMs = null;
    this.timerEndsAt = seconds > 0 ? this.now() + seconds * 1000 : null;
  }
  _clearTimer() { this.timerEndsAt = null; this.timerPausedMs = null; }

  /** Turn player sets the situation (picked from suggestions or typed). */
  setPrompt(playerId, text) {
    if (this.phase !== 'prompt') return this._err('الموقف اتحدد خلاص في الجولة دي');
    if (playerId !== this.turnId) return this._err('مش دورك تقول الموقف');
    const t = String(text || '').trim().slice(0, 200);
    if (t.length < 3) return this._err('اكتب الموقف أو اختار واحد من المقترحات');
    this.prompt = t;
    this.phase = 'claim';
    this.log.push(`📣 ${this.turnPlayer().name}: «نزّل كارت لو انت ${t}»`);
    return this._ok([{ type: 'dropPrompt', turnId: this.turnId, prompt: t }]);
  }

  /** Declare «أنا» (me=true, drop a card) or «مش عليّا» (me=false). Locked. */
  declare(playerId, me) {
    if (this.phase !== 'claim') return this._err('مش وقت القرار دلوقتي');
    const p = this.person(playerId);
    if (!p || p.role !== 'player' || p.removed) return this._err('اللاعبين بس');
    if (playerId === this.turnId) return this._err('انت اللي قلت الموقف — الباقيين يقرروا');
    if (this.declarations[playerId]) return this._err('قرارك اتسجل ومينفعش يتغير في الجولة دي 🔒');
    this.declarations[playerId] = me ? 'me' : 'notMe';
    const events = [{ type: 'dropDeclared', playerId, me: !!me }];
    if (me) {
      p.cards = Math.max(0, p.cards - 1);
      p.dropped++;
      this.claimQueue.push(playerId);
      this.log.push(`🃏 ${p.name} قال «أنا» ونزّل كارت (باقي معاه ${p.cards})`);
    } else {
      this.log.push(`🙅 ${p.name} قال «مش عليّا»`);
    }
    const waiting = this.players().filter(x => x.id !== this.turnId && !this.declarations[x.id]);
    if (!waiting.length) events.push(...this._afterClaims());
    return this._ok(events);
  }

  _afterClaims() {
    if (!this.claimQueue.length) {
      this.log.push('😅 محدش قال «أنا» — الجولة عدت من غير ما حد ينزّل كارت');
      this.history.push({ round: this.round, turnId: this.turnId, prompt: this.prompt, results: [] });
      return this._endRound();
    }
    return this._nextStoryteller();
  }

  _nextStoryteller() {
    while (this.claimQueue.length) {
      const id = this.claimQueue.shift();
      const p = this.person(id);
      if (p && !p.removed) {
        this.storytellerId = id;
        this.storyText = '';
        this.votes = {};
        this.phase = 'story';
        this._armTimer(this.storySeconds);
        this.log.push(`🎤 ${p.name} يحكي قصته…`);
        return [{ type: 'dropStoryStart', storytellerId: id }];
      }
    }
    this.storytellerId = null;
    this.history.push({
      round: this.round, turnId: this.turnId, prompt: this.prompt,
      results: this.roundResults || [],
    });
    this.roundResults = null;
    return this._endRound();
  }

  /** Storyteller finished telling (story is spoken; optional written summary). */
  finishStory(playerId, text) {
    if (this.phase !== 'story') return this._err('مش وقت الحكاية');
    if (playerId !== this.storytellerId) return this._err('صاحب القصة بس هو اللي يخلصها');
    this.storyText = String(text || '').trim().slice(0, 300);
    return this._ok(this._startVote());
  }

  _startVote() {
    this.phase = 'vote';
    this.votes = {};
    this._armTimer(this.voteSeconds);
    const p = this.person(this.storytellerId);
    p.stories++;
    this.log.push(`🗳️ ${p.name} خلّص حكايته${this.storyText ? `: «${this.storyText}»` : ''} — صوّتوا: مقنعة ولا لأ؟`);
    return [{ type: 'dropVoteStart', storytellerId: this.storytellerId, storyText: this.storyText }];
  }

  /** Everyone except the storyteller votes. One vote each, locked. */
  vote(playerId, convincing) {
    if (this.phase !== 'vote') return this._err('مش وقت التصويت');
    const p = this.person(playerId);
    if (!p || p.role !== 'player' || p.removed) return this._err('اللاعبين بس بيصوتوا');
    if (playerId === this.storytellerId) return this._err('صاحب القصة ميصوتش على نفسه');
    if (playerId in this.votes) return this._err('صوّتت خلاص في القصة دي 🔒');
    this.votes[playerId] = !!convincing;
    const events = [{ type: 'dropVoted', playerId, convincing: !!convincing }];
    const waiting = this.players().filter(x => x.id !== this.storytellerId && !(x.id in this.votes));
    if (!waiting.length) events.push(...this._resolveVote());
    return this._ok(events);
  }

  _resolveVote() {
    this._clearTimer();
    const yes = Object.values(this.votes).filter(Boolean).length;
    const no = Object.values(this.votes).filter(v => !v).length;
    const convincing = yes > no; // majority yes; tie / no votes = not convincing
    const p = this.person(this.storytellerId);
    if (convincing) { p.cards++; p.convincing++; }
    this.lastResult = { storytellerId: this.storytellerId, yes, no, convincing };
    this.roundResults = this.roundResults || [];
    this.roundResults.push({ ...this.lastResult, storyText: this.storyText });
    this.log.push(convincing
      ? `✅ القصة مقنعة (${yes} أيوه / ${no} لأ) — الكارت رجع لـ${p.name} (معاه ${p.cards})`
      : `❌ القصة مش مقنعة (${yes} أيوه / ${no} لأ) — الكارت فضل مرمي، ${p.name} معاه ${p.cards}`);
    const events = [{ type: 'dropVoteResult', ...this.lastResult }];
    events.push(...this._nextStoryteller());
    return events;
  }

  _endRound() {
    this._clearTimer();
    const ps = this.players();
    const someoneOut = ps.some(p => p.cards <= 0);
    if (someoneOut || ps.length <= 1) {
      this.phase = 'matchOver';
      const best = Math.max(...ps.map(p => p.cards));
      const top = ps.filter(p => p.cards === best);
      this.matchWinnerId = top.length === 1 ? top[0].id : null;
      this.drawn = top.length > 1;
      const outNames = ps.filter(p => p.cards <= 0).map(p => p.name).join(' و');
      this.log.push(this.matchWinnerId
        ? `🏁 كروت ${outNames} خلصت — 👑 ${this.person(this.matchWinnerId).name} آخر واحد فضل معاه كروت (${best}) وكسب!`
        : `🏁 كروت ${outNames} خلصت — 🤝 تعادل على القمة بـ${best} كارت`);
      return [{ type: 'dropMatchOver', winnerId: this.matchWinnerId, drawn: this.drawn }];
    }
    this.turnIdx++;
    return this._startRound();
  }

  /** Server timer expiry: story -> vote, vote -> resolve with votes cast. */
  expireTimer() {
    if (!this.timerEndsAt || this.now() < this.timerEndsAt)
      return { ok: false, error: 'no timer' };
    if (this.phase === 'story') {
      this.log.push('⏰ وقت الحكاية خلص — على التصويت');
      return this._ok(this._startVote());
    }
    if (this.phase === 'vote') {
      this.log.push('⏰ وقت التصويت خلص — بنحسم بالأصوات اللي اتسجلت');
      return this._ok(this._resolveVote());
    }
    return { ok: false, error: 'no timer' };
  }

  /** Host (player or display screen) pauses/resumes the phase timer. */
  pauseTimer(isHost) {
    if (!isHost) return this._err('الهوست بس');
    if (!this.timerEndsAt || this.timerPausedMs != null) return this._err('مفيش تايمر شغال يتوقف');
    this.timerPausedMs = Math.max(0, this.timerEndsAt - this.now());
    this.timerEndsAt = null;
    this.log.push('⏸️ التايمر وقف');
    return this._ok([{ type: 'dropTimerPaused', remainingMs: this.timerPausedMs }]);
  }
  resumeTimer(isHost) {
    if (!isHost) return this._err('الهوست بس');
    if (this.timerPausedMs == null) return this._err('التايمر مش واقف');
    this.timerEndsAt = this.now() + this.timerPausedMs;
    const ms = this.timerPausedMs;
    this.timerPausedMs = null;
    this.log.push('▶️ التايمر كمّل');
    return this._ok([{ type: 'dropTimerResumed', endsAt: this.timerEndsAt, ms }]);
  }

  /** Host force-advances a stuck phase (missing declaration/story/votes). */
  hostAdvance(isHost) {
    if (!isHost) return this._err('الهوست بس');
    if (this.phase === 'claim') {
      // Anyone who never declared counts as «مش عليّا» (locked).
      for (const p of this.players())
        if (p.id !== this.turnId && !this.declarations[p.id]) this.declarations[p.id] = 'notMe';
      this.log.push('⏭️ الهوست كمّل الجولة — اللي مقررش اتحسب «مش عليّا»');
      return this._ok(this._afterClaims());
    }
    if (this.phase === 'story') return this._ok(this._startVote());
    if (this.phase === 'vote') return this._ok(this._resolveVote());
    return this._err('مفيش حاجة تتقدم دلوقتي');
  }

  removePlayer(playerId, reason = 'left') {
    const p = this.person(playerId);
    if (!p || p.removed) return this._err('not found');
    p.removed = true;
    const events = [{ type: 'dropPlayerLeft', playerId, name: p.name, reason }];
    this.log.push(`🚪 ${p.name} خرج من اللعبة`);
    if (this.phase === 'matchOver') return this._ok(events);
    const ps = this.players();
    if (ps.length <= 1) {
      this.phase = 'matchOver';
      this.matchWinnerId = ps.length ? ps[0].id : null;
      this.drawn = !ps.length;
      if (this.matchWinnerId) this.log.push(`👑 ${ps[0].name} آخر واحد فضل — كسب!`);
      events.push({ type: 'dropMatchOver', winnerId: this.matchWinnerId, drawn: this.drawn });
      return this._ok(events);
    }
    if (this.phase === 'prompt' && playerId === this.turnId) {
      this.round--; // restart the round with the next player
      events.push(...this._startRound());
    } else if (this.phase === 'claim') {
      const waiting = ps.filter(x => x.id !== this.turnId && !this.declarations[x.id]);
      if (!waiting.length) events.push(...this._afterClaims());
    } else if (this.phase === 'story' && playerId === this.storytellerId) {
      this._clearTimer();
      events.push(...this._nextStoryteller());
    } else if (this.phase === 'vote') {
      if (playerId === this.storytellerId) {
        this._clearTimer();
        events.push(...this._nextStoryteller());
      } else {
        const waiting = ps.filter(x => x.id !== this.storytellerId && !(x.id in this.votes));
        if (!waiting.length) events.push(...this._resolveVote());
      }
    }
    return this._ok(events);
  }

  _report() {
    const nameOf = id => (this.person(id) || {}).name || '';
    return {
      game: 'dropcard', phase: this.phase, round: this.round,
      startCards: this.startCards, storySeconds: this.storySeconds, voteSeconds: this.voteSeconds,
      turnId: this.turnId, prompt: this.prompt,
      suggestions: this.phase === 'prompt' ? this.suggestions : [],
      declarations: this.declarations,
      storytellerId: this.storytellerId, storyText: this.storyText,
      claimQueue: [...this.claimQueue],
      votes: this.votes,
      voteCount: {
        yes: Object.values(this.votes).filter(Boolean).length,
        no: Object.values(this.votes).filter(v => !v).length,
      },
      timerEndsAt: this.timerEndsAt, timerPausedMs: this.timerPausedMs, serverNow: this.now(),
      players: this.players().map(p => ({
        id: p.id, name: p.name, cards: p.cards,
        stories: p.stories, convincing: p.convincing, dropped: p.dropped,
      })),
      spectators: this.people.filter(p => p.role === 'spectator' && !p.removed).map(p => p.name),
      lastResult: this.lastResult,
      history: this.history.slice(-10).map(h => ({
        round: h.round, turnName: nameOf(h.turnId), prompt: h.prompt,
        results: h.results.map(r => ({ name: nameOf(r.storytellerId), yes: r.yes, no: r.no, convincing: r.convincing })),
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
    return st;
  }
}

module.exports = { DropCardGame, PROMPTS };
