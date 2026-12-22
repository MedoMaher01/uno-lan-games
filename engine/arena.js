'use strict';
/**
 * «الكل ضد الكل» — All vs All trivia race (from hazerfazer.com rules,
 * 22 Dec 2026).
 *
 * 2–16 players (+ spectators), everyone on their own phone. The host picks
 * one or more categories, how many questions (10 / 20 / 30 in the UI) and a
 * per-question timer. The SAME question appears on every phone (and on the
 * host display) at the same moment; each player writes one short answer.
 *
 * Scoring (speed): correct answers are ranked by submission time.
 *   points = max(100, 1000 − 75×(rank−1) − 5×floor(seconds after the
 *            first correct answer))
 * so the first correct answer always scores exactly +1000, later correct
 * answers score less by both rank and delay, and every correct answer is
 * worth at least +100. Wrong / missing answers score 0. After each
 * question the answer is revealed with every player's answer, rank, time
 * and points, plus the live overall ranking. Rounds = number of questions.
 *
 * Answer matching is loose Arabic: diacritics/tatweel stripped, إ/أ/آ→ا,
 * ؤ→و, ئ→ي, ة→ه, ى→ي, standalone ء dropped, leading «ال» ignored per word,
 * punctuation ignored, Arabic-Indic digits (٠١٢٣) and Arabic number words
 * (سبعة / سبع / ٧) all match the digit, and each question carries accepted
 * synonyms. The host may also accept a near miss after the reveal — round
 * points are then recomputed by submission order (nobody keeps points for
 * a rank they no longer hold).
 *
 * Secrecy (server-enforced): the correct answer, its synonyms and who is
 * right never appear in publicState() / stateFor() before the reveal —
 * only the question, its category and who has answered.
 *
 * Question bank: written for this game (the source site's ~35k questions
 * live on its server behind paid/protected data, not in public pages) —
 * 260 Arabic general-knowledge questions in 10 categories, each with a
 * short answer and accepted synonyms: [question, answer, ...synonyms].
 */

const BANK = {
  general: { label: '🌐 معلومات عامة', questions: [
    ['كم عدد أيام السنة الكبيسة؟', '366'],
    ['كم عدد ألوان قوس قزح؟', '7', 'سبعة'],
    ['ما أسرع حيوان بري في العالم؟', 'الفهد', 'شيتا'],
    ['ما أكبر حيوان في العالم؟', 'الحوت الأزرق'],
    ['كم عدد أرجل العنكبوت؟', '8', 'ثمانية'],
    ['ما المعدن السائل في درجة حرارة الغرفة؟', 'الزئبق'],
    ['كم دقيقة في اليوم الواحد؟', '1440'],
    ['كم عدد حروف اللغة العربية؟', '28'],
    ['ما الحيوان الذي يُلقب بسفينة الصحراء؟', 'الجمل'],
    ['كم قلباً للأخطبوط؟', '3', 'ثلاثة'],
    ['كم عدد أسنان الإنسان البالغ عادة؟', '32'],
    ['ما أسرع طائر في الانقضاض على فريسته؟', 'الصقر الشاهين', 'الشاهين'],
    ['كم عدد أجنحة النحلة؟', '4', 'أربعة'],
    ['ما الحيوان الملقب بملك الغابة؟', 'الأسد'],
    ['ما اسم صغير الضفدع؟', 'الشرغوف', 'أبو ذنيبة'],
    ['كم عدد أوتار الجيتار عادة؟', '6', 'ستة'],
    ['ما اللغة الأكثر تحدثاً في العالم من حيث الناطقين الأصليين؟', 'الماندرين', 'الصينية', 'الصينية الماندرين'],
    ['كم ثانية في الساعة الواحدة؟', '3600'],
    ['ما اسم صوت الأسد؟', 'الزئير'],
    ['ما اسم صوت الحصان؟', 'الصهيل'],
    ['ما اسم بيت النحل؟', 'الخلية', 'خلية النحل'],
    ['كم عدد ألوان إشارة المرور؟', '3', 'ثلاثة'],
    ['ما المعدن الذي يجذبه المغناطيس؟', 'الحديد'],
    ['ما اسم العملة الرسمية في اليابان؟', 'الين'],
  ] },
  sports: { label: '⚽ رياضة', questions: [
    ['كم لاعباً من كل فريق يكون داخل الملعب في كرة القدم؟', '11'],
    ['كم دقيقة مدة مباراة كرة القدم الأصلية؟', '90'],
    ['في أي مدينة أُقيمت أول أولمبياد حديثة؟', 'أثينا'],
    ['كم عدد حلقات شعار الأولمبياد؟', '5', 'خمسة'],
    ['كم لاعباً من كل فريق يكون داخل الملعب في كرة السلة؟', '5', 'خمسة'],
    ['كم عدد أشواط مباراة كرة السلة؟', '4', 'أربعة'],
    ['كم لاعباً من كل فريق يكون داخل الملعب في الكرة الطائرة؟', '6', 'ستة'],
    ['كم لاعباً من كل فريق يكون داخل الملعب في كرة اليد؟', '7', 'سبعة'],
    ['كم كيلومتراً طول سباق الماراثون تقريباً؟', '42'],
    ['في أي لعبة يُقال «كش ملك»؟', 'الشطرنج'],
    ['كم عدد مربعات رقعة الشطرنج؟', '64'],
    ['في أي بلد نشأت رياضة الجودو؟', 'اليابان'],
    ['كم دقيقة مدة الشوط الواحد في كرة اليد؟', '30'],
    ['من فاز بأول كأس عالم لكرة القدم عام 1930؟', 'أوروغواي'],
    ['في أي مدينة أُقيمت أولمبياد 2012؟', 'لندن'],
    ['ما الرياضة التي تُلعب على الجليد بعصا وقرص؟', 'هوكي الجليد', 'الهوكي'],
    ['ما لون القميص الشهير لمنتخب إيطاليا؟', 'الأزرق', 'أزرق'],
    ['في التنس، ما النقطة التي تأتي بعد 30؟', '40'],
    ['كم عدد جولات مباراة بطولة العالم للملاكمة الاحترافية عادة؟', '12'],
    ['من العداء الجامايكي الملقب بأسرع رجل في العالم؟', 'يوسين بولت', 'بولت'],
    ['ما أول دولة عربية استضافت كأس العالم لكرة القدم؟', 'قطر'],
    ['كم لاعباً من كل فريق يكون داخل الملعب في البيسبول؟', '9', 'تسعة'],
    ['كم متراً طول حوض السباحة الأولمبي؟', '50'],
    ['ما اسم سباق الدراجات الشهير الذي يُقام في فرنسا؟', 'طواف فرنسا'],
    ['ما الرياضة التي تُلعب بكرة الريشة؟', 'الريشة الطائرة', 'البادمنتون'],
  ] },
  geography: { label: '🗺️ جغرافيا', questions: [
    ['ما عاصمة اليابان؟', 'طوكيو'],
    ['ما عاصمة أستراليا؟', 'كانبرا', 'كانبيرا'],
    ['ما عاصمة كندا؟', 'أوتاوا'],
    ['ما عاصمة البرازيل؟', 'برازيليا'],
    ['ما أطول نهر في العالم؟', 'النيل', 'نهر النيل'],
    ['ما أكبر صحراء حارة في العالم؟', 'الصحراء الكبرى'],
    ['ما أكبر محيطات العالم؟', 'المحيط الهادئ', 'الهادئ'],
    ['ما أعلى قمة جبلية في العالم؟', 'إفرست', 'جبل إفرست', 'إفريست'],
    ['ما أصغر دولة في العالم؟', 'الفاتيكان'],
    ['ما أكبر دولة في العالم من حيث المساحة؟', 'روسيا'],
    ['ما عاصمة تركيا؟', 'أنقرة'],
    ['ما عاصمة المغرب؟', 'الرباط'],
    ['ما عاصمة إسبانيا؟', 'مدريد'],
    ['ما عاصمة كوريا الجنوبية؟', 'سول'],
    ['ما النهر الذي يمر بمدينة بغداد؟', 'دجلة', 'نهر دجلة'],
    ['ما المضيق الذي يفصل بين المغرب وإسبانيا؟', 'جبل طارق', 'مضيق جبل طارق'],
    ['ما أكبر جزيرة في العالم؟', 'جرينلاند', 'غرينلاند'],
    ['ما عاصمة نيوزيلندا؟', 'ويلينجتون', 'ويلينغتون'],
    ['ما أطول سلسلة جبال في العالم؟', 'الأنديز', 'جبال الأنديز'],
    ['ما البحر الذي يفصل بين أوروبا وأفريقيا؟', 'البحر المتوسط', 'المتوسط'],
    ['ما العاصمة الفعلية لسويسرا؟', 'برن'],
    ['ما الدولة الأوروبية التي على شكل حذاء؟', 'إيطاليا'],
    ['ما عاصمة الأرجنتين؟', 'بوينس آيرس'],
    ['ما عاصمة الهند؟', 'نيودلهي'],
    ['ما عاصمة كينيا؟', 'نيروبي'],
  ] },
  science: { label: '🔬 علوم', questions: [
    ['ما الرمز الكيميائي للماء؟', 'H2O'],
    ['ما الرمز الكيميائي للذهب؟', 'Au'],
    ['ما الرمز الكيميائي للحديد؟', 'Fe'],
    ['ما أقرب كوكب إلى الشمس؟', 'عطارد'],
    ['ما أكبر كوكب في المجموعة الشمسية؟', 'المشتري'],
    ['ما الكوكب الملقب بالكوكب الأحمر؟', 'المريخ'],
    ['كم عدد كواكب المجموعة الشمسية؟', '8', 'ثمانية'],
    ['ما وحدة قياس القوة؟', 'نيوتن'],
    ['ما وحدة قياس التيار الكهربائي؟', 'أمبير'],
    ['كم ألف كيلومتر في الثانية سرعة الضوء تقريباً؟', '300'],
    ['ما الغاز الذي تمتصه النباتات لصنع غذائها؟', 'ثاني أكسيد الكربون'],
    ['ما اسم عملية صنع النبات لغذائه بضوء الشمس؟', 'البناء الضوئي', 'التمثيل الضوئي'],
    ['كم درجة مئوية درجة غليان الماء عند سطح البحر؟', '100'],
    ['كم درجة مئوية درجة تجمد الماء؟', '0', 'صفر'],
    ['ما العضو الذي يضخ الدم في الجسم؟', 'القلب'],
    ['ما أكبر عضو في جسم الإنسان؟', 'الجلد'],
    ['كم عدد عظام جسم الإنسان البالغ؟', '206'],
    ['من صاحب نظرية النسبية؟', 'ألبرت أينشتاين', 'أينشتاين'],
    ['من صاحب قانون الجذب العام؟', 'إسحاق نيوتن', 'نيوتن'],
    ['ما شحنة الإلكترون؟', 'سالبة', 'سالب'],
    ['كم يوماً تستغرق الأرض للدوران حول الشمس تقريباً؟', '365'],
    ['ما العنصر الأكثر وفرة في الكون؟', 'الهيدروجين'],
    ['ما الفيتامين الذي يصنعه الجلد بمساعدة الشمس؟', 'فيتامين د', 'د'],
    ['ما وحدة قياس التردد؟', 'هرتز'],
    ['كم عدد صمامات القلب؟', '4', 'أربعة'],
    ['ما الغاز الأكثر نسبة في الهواء؟', 'النيتروجين'],
  ] },
  history: { label: '🏺 تاريخ', questions: [
    ['في أي عام بدأت الحرب العالمية الثانية؟', '1939'],
    ['في أي عام انتهت الحرب العالمية الثانية؟', '1945'],
    ['من أول رئيس للولايات المتحدة؟', 'جورج واشنطن', 'واشنطن'],
    ['من قائد المسلمين في معركة حطين؟', 'صلاح الدين الأيوبي', 'صلاح الدين'],
    ['من القائد الذي فتح الأندلس؟', 'طارق بن زياد'],
    ['من الرحالة الأوروبي الذي وصل إلى الأمريكتين عام 1492؟', 'كريستوفر كولومبوس', 'كولومبوس'],
    ['في أي عام سقطت القسطنطينية؟', '1453'],
    ['من مؤسس الدولة الأموية؟', 'معاوية بن أبي سفيان', 'معاوية'],
    ['في أي عام هبط الإنسان على القمر لأول مرة؟', '1969'],
    ['من مخترع الطباعة الحديثة؟', 'يوهانس جوتنبرج', 'جوتنبرج', 'غوتنبرغ'],
    ['من رسم لوحة الموناليزا؟', 'ليوناردو دافنشي', 'دافنشي'],
    ['من قائد المسلمين في معركة عين جالوت؟', 'المظفر قطز', 'قطز'],
    ['في أي عام تأسست الأمم المتحدة؟', '1945'],
    ['من أول من نجح في الطيران بطائرة؟', 'الأخوان رايت', 'الأخوين رايت'],
    ['في أي عام بدأت الحرب العالمية الأولى؟', '1914'],
    ['من إمبراطور فرنسا الذي نُفي إلى جزيرة سانت هيلينا؟', 'نابليون بونابرت', 'نابليون'],
    ['من كتب ملحمة الإلياذة؟', 'هوميروس'],
    ['من مؤسس الإمبراطورية المغولية؟', 'جنكيز خان'],
    ['من قائد المسلمين في معركة القادسية؟', 'سعد بن أبي وقاص'],
    ['ما الحضارة التي اخترعت الكتابة المسمارية في جنوب بلاد الرافدين؟', 'السومريون', 'سومر'],
    ['من الملك الذي تُنسب إليه حدائق بابل المعلقة؟', 'نبوخذ نصر الثاني', 'نبوخذ نصر'],
    ['في أي عام انتهت الحرب العالمية الأولى؟', '1918'],
    ['من قائد أول رحلة دارت حول العالم؟', 'فرديناند ماجلان', 'ماجلان'],
    ['من اكتشف البنسلين؟', 'ألكسندر فلمنج', 'فلمنج'],
    ['من مخترع المصباح الكهربائي العملي؟', 'توماس إديسون', 'إديسون'],
  ] },
  religion: { label: '🕌 دين', questions: [
    ['كم عدد سور القرآن الكريم؟', '114'],
    ['ما أطول سورة في القرآن؟', 'البقرة', 'سورة البقرة'],
    ['ما أقصر سورة في القرآن؟', 'الكوثر', 'سورة الكوثر'],
    ['ما أول سورة نزلت منها آيات على النبي ﷺ؟', 'العلق', 'سورة العلق'],
    ['كم عدد أركان الإسلام؟', '5', 'خمسة'],
    ['كم عدد أركان الإيمان؟', '6', 'ستة'],
    ['في أي شهر يصوم المسلمون؟', 'رمضان'],
    ['ما أول مسجد أُسس في الإسلام؟', 'مسجد قباء', 'قباء'],
    ['من أول مؤذن في الإسلام؟', 'بلال بن رباح', 'بلال'],
    ['كم عدد أبواب الجنة؟', '8', 'ثمانية'],
    ['ما السورة التي تُلقب بقلب القرآن؟', 'يس', 'سورة يس'],
    ['ما أعظم آية في القرآن؟', 'آية الكرسي'],
    ['كم عدد أجزاء القرآن الكريم؟', '30'],
    ['من النبي الذي ابتلعه الحوت؟', 'يونس'],
    ['من النبي الملقب بكليم الله؟', 'موسى'],
    ['من النبي الملقب بخليل الله؟', 'إبراهيم'],
    ['من أول الأنبياء؟', 'آدم'],
    ['ما اسم أم النبي عيسى عليه السلام؟', 'مريم'],
    ['كم عدد الصلوات المفروضة في اليوم؟', '5', 'خمسة'],
    ['ما أول قبلة صلى إليها المسلمون؟', 'المسجد الأقصى', 'الأقصى'],
    ['في أي مدينة وُلد النبي محمد ﷺ؟', 'مكة المكرمة', 'مكة'],
    ['ما اسم الغار الذي نزل فيه الوحي؟', 'غار حراء', 'حراء'],
    ['من الصحابي الملقب بسيف الله المسلول؟', 'خالد بن الوليد'],
    ['ما السورة التي لا تبدأ بالبسملة؟', 'التوبة', 'سورة التوبة'],
    ['كم عدد آيات سورة الفاتحة؟', '7', 'سبعة'],
    ['ما اسم ملك الوحي؟', 'جبريل'],
  ] },
  movies: { label: '🎬 أفلام وسينما', questions: [
    ['من لعب دور جاك في فيلم تايتانيك؟', 'ليوناردو دي كابريو', 'دي كابريو'],
    ['من مخرج فيلم العراب؟', 'فرانسيس فورد كوبولا', 'كوبولا'],
    ['من لعب دور الجوكر في فيلم فارس الظلام؟', 'هيث ليدجر'],
    ['من مخرج سلسلة أفلام سيد الخواتم؟', 'بيتر جاكسون'],
    ['ما اسم مدرسة السحر في أفلام هاري بوتر؟', 'هوجورتس', 'هوجوورتس'],
    ['من لعب دور هاري بوتر؟', 'دانيال رادكليف'],
    ['ما اسم فيلم الرسوم عن سمكة تبحث عن ابنها؟', 'البحث عن نيمو', 'نيمو'],
    ['ما اسم الأسد بطل فيلم الأسد الملك؟', 'سيمبا'],
    ['من مخرج فيلم الأرض؟', 'يوسف شاهين'],
    ['من بطل فيلم الأرض؟', 'محمود المليجي'],
    ['من لعب دور عبد الغفور البرعي في لن أعيش في جلباب أبي؟', 'نور الشريف'],
    ['من بطل مسلسل رأفت الهجان؟', 'محمود عبد العزيز'],
    ['من مخرج فيلم إنترستيلر؟', 'كريستوفر نولان', 'نولان'],
    ['من لعب دور الجوكر في فيلم 2019؟', 'خواكين فينيكس'],
    ['ما اسم المدينة في أفلام باتمان؟', 'جوثام', 'غوثام'],
    ['من لعب دور آيرون مان؟', 'روبرت داوني جونيور'],
    ['ما أول فيلم رسوم متحركة طويل لديزني؟', 'بياض الثلج', 'سنو وايت', 'بياض الثلج والأقزام السبعة'],
    ['كم عدد الأقزام في قصة سنو وايت؟', '7', 'سبعة'],
    ['ما أقدم مهرجان سينمائي في العالم؟', 'مهرجان البندقية', 'البندقية', 'فينيسيا'],
    ['ما اسم الجائزة الكبرى في مهرجان كان؟', 'السعفة الذهبية'],
    ['من الممثل المصري الملقب بالزعيم؟', 'عادل إمام'],
    ['من الممثلة الملقبة بسيدة الشاشة العربية؟', 'فاتن حمامة'],
    ['من مخرج فيلم المومياء؟', 'شادي عبد السلام'],
    ['ما اسم راعي البقر في فيلم حكاية لعبة؟', 'وودي'],
    ['من لعب دور فورست جامب؟', 'توم هانكس'],
    ['من مخرج فيلم باراسايت؟', 'بونج جون هو'],
    ['من بطل سلسلة أفلام جون ويك؟', 'كيانو ريفز'],
    ['ما اسم الساحر في سيد الخواتم؟', 'جاندالف', 'غاندالف'],
  ] },
  anime: { label: '🌸 أنمي', questions: [
    ['من بطل أنمي ناروتو؟', 'ناروتو أوزوماكي', 'ناروتو'],
    ['ما اسم قرية ناروتو؟', 'كونوها'],
    ['من بطل أنمي ون بيس؟', 'مونكي دي لوفي', 'لوفي'],
    ['ما الكنز الأسطوري الذي يبحث عنه لوفي؟', 'ون بيس'],
    ['من بطل أنمي دراجون بول؟', 'سون جوكو', 'جوكو'],
    ['من بطل أنمي هجوم العمالقة؟', 'إرين ييجر', 'إرين'],
    ['من بطل أنمي ديث نوت؟', 'لايت ياجامي', 'لايت'],
    ['ما اسم الشينيجامي في ديث نوت؟', 'ريوك'],
    ['ما الاسم الحقيقي للمحقق كونان؟', 'شينتشي كودو', 'شينتشي'],
    ['ما اسم صديقة المحقق كونان؟', 'ران موري', 'ران'],
    ['من بطل أنمي فولميتال ألكيميست؟', 'إدوارد إلريك', 'إدوارد'],
    ['من بطل أنمي ديمون سلاير؟', 'تانجيرو كامادو', 'تانجيرو'],
    ['ما اسم أخت تانجيرو؟', 'نيزوكو'],
    ['من بطل أنمي جوجوتسو كايسن؟', 'يوجي إيتادوري', 'يوجي'],
    ['من أقوى ساحر في جوجوتسو كايسن؟', 'ساتورو جوجو', 'جوجو'],
    ['من بطل أنمي ماي هيرو أكاديميا؟', 'إيزوكو ميدوريا', 'ديكو', 'ميدوريا'],
    ['من بطل أنمي هنتر × هنتر؟', 'جون فريكس', 'جون'],
    ['ما اسم صديق جون في هنتر × هنتر؟', 'كيلوا زولديك', 'كيلوا'],
    ['من بطل أنمي بوكيمون؟', 'آش كيتشوم', 'آش'],
    ['ما أول بوكيمون حصل عليه آش؟', 'بيكاتشو'],
    ['ما اسم منظمة الشر في بوكيمون؟', 'فريق روكيت'],
    ['ما رياضة أنمي سلام دانك؟', 'كرة السلة'],
    ['من بطل أنمي كابتن ماجد؟', 'تسوباسا أوزورا', 'ماجد', 'تسوباسا'],
    ['من مؤلف مانجا ون بيس؟', 'إييتشيرو أودا', 'أودا'],
    ['ما الاستوديو الذي أنتج فيلم المخطوفة؟', 'استوديو جيبلي', 'جيبلي'],
    ['من بطل أنمي ون بانش مان؟', 'سايتاما'],
    ['من بطل أنمي بليتش؟', 'إيتشيجو كوروساكي', 'إيتشيجو'],
  ] },
  games: { label: '🎮 ألعاب إلكترونية', questions: [
    ['ما الشركة التي صنعت شخصية ماريو؟', 'نينتندو'],
    ['ما اسم أخو ماريو؟', 'لويجي'],
    ['ما اسم الأميرة في ألعاب ماريو؟', 'الأميرة بيتش', 'بيتش'],
    ['من بطل سلسلة ألعاب زيلدا؟', 'لينك'],
    ['ما لعبة البناء الشهيرة المصنوعة من المكعبات؟', 'ماين كرافت', 'ماينكرافت'],
    ['ما الشركة الأصلية التي طورت ماين كرافت؟', 'موجانج', 'موجانغ'],
    ['من بطل سلسلة جود أوف وار؟', 'كريتوس'],
    ['من بطل سلسلة ذا ويتشر؟', 'جيرالت', 'جيرالت من ريفيا'],
    ['ما اسم المدينة في لعبة GTA V؟', 'لوس سانتوس'],
    ['ما الشركة التي طورت سلسلة GTA؟', 'روكستار', 'روكستار جيمز'],
    ['ما الاسم القديم لسلسلة ألعاب كرة القدم EA FC؟', 'فيفا'],
    ['من بطل سلسلة هالو؟', 'ماستر تشيف'],
    ['من بطل سلسلة أنشارتد؟', 'ناثان دريك', 'دريك'],
    ['من بطلة سلسلة تومب رايدر؟', 'لارا كروفت'],
    ['ما اسم القنفذ الأزرق الشهير في الألعاب؟', 'سونيك'],
    ['ما الشركة التي صنعت سونيك؟', 'سيجا', 'سيغا'],
    ['ما لعبة الألغاز الشهيرة بترتيب القطع الساقطة؟', 'تتريس'],
    ['من مخترع لعبة تتريس؟', 'أليكسي باجيتنوف', 'باجيتنوف'],
    ['في أي عام صدر أول جهاز بلايستيشن؟', '1994'],
    ['ما الشركة التي تصنع بلايستيشن؟', 'سوني'],
    ['ما جهاز نينتندو الذي صدر عام 2017؟', 'نينتندو سويتش', 'سويتش'],
    ['من بطل لعبة ريد ديد ريدمبشن 2؟', 'آرثر مورجان'],
    ['من بطل أول لعبة أساسنز كريد؟', 'ألطاير', 'الطائر'],
    ['ما الشركة التي طورت سلسلة ريزدنت إيفل؟', 'كابكوم'],
    ['ما اسم عملة لعبة فورتنايت؟', 'في باكس', 'V-Bucks'],
    ['ما الشركة التي طورت ليج أوف ليجندز؟', 'ريوت جيمز', 'ريوت'],
    ['ما لعبة تنس الطاولة الشهيرة من أتاري عام 1972؟', 'بونج', 'Pong'],
  ] },
  egypt: { label: '🇪🇬 مصر', questions: [
    ['من الملك الذي بنى الهرم الأكبر؟', 'خوفو', 'الملك خوفو'],
    ['كم عدد أهرامات الجيزة الرئيسية؟', '3', 'ثلاثة'],
    ['ما اسم التمثال بجسم أسد ورأس إنسان؟', 'أبو الهول'],
    ['من أسس مدينة الإسكندرية؟', 'الإسكندر الأكبر'],
    ['في أي عام افتُتحت قناة السويس؟', '1869'],
    ['من أول رئيس لجمهورية مصر؟', 'محمد نجيب'],
    ['في أي عام قامت ثورة يوليو التي أنهت الملكية؟', '1952'],
    ['من قائد ثورة 1919؟', 'سعد زغلول'],
    ['ما أقدم جامعة إسلامية في مصر؟', 'الأزهر', 'الجامع الأزهر'],
    ['في أي مدينة يقع معبد الكرنك؟', 'الأقصر'],
    ['ما الاسم القديم لمدينة الأقصر؟', 'طيبة'],
    ['ما اسم السد الشهير في أسوان؟', 'السد العالي'],
    ['ما البرج القاهري المصمم على شكل زهرة اللوتس؟', 'برج القاهرة'],
    ['كم عدد محافظات مصر؟', '27'],
    ['ما أكبر محافظة مصرية من حيث المساحة؟', 'الوادي الجديد'],
    ['في أي محافظة تقع مدينة شرم الشيخ؟', 'جنوب سيناء'],
    ['في أي محافظة تقع مدينة الغردقة؟', 'البحر الأحمر'],
    ['ما القناة التي تصل البحر الأحمر بالبحر المتوسط؟', 'قناة السويس'],
    ['من الملكة الفرعونية المشهورة برحلة بونت؟', 'حتشبسوت'],
    ['من الملك الذي وحّد قطرَي مصر؟', 'الملك مينا', 'مينا', 'نارمر'],
    ['ما أول عاصمة لمصر الفرعونية؟', 'منف'],
    ['من اكتشف مقبرة توت عنخ آمون؟', 'هوارد كارتر'],
    ['في أي عام اكتُشفت مقبرة توت عنخ آمون؟', '1922'],
    ['ما الرمز الموجود في وسط علم مصر؟', 'نسر صلاح الدين', 'النسر'],
    ['ما لون الشريط الأوسط في علم مصر؟', 'الأبيض', 'أبيض'],
    ['ما أقدم مسجد في مصر؟', 'مسجد عمرو بن العاص'],
    ['ما المدينة المصرية الملقبة بالمدينة الباسلة؟', 'بورسعيد'],
  ] },
};

const CATEGORIES = Object.keys(BANK).map(id => ({ id, label: BANK[id].label, count: BANK[id].questions.length }));

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Arabic number words -> digits (after letter normalization, so ة is ه,
 *  hamzas are ا, ى is ي). Phrases first, then single tokens. */
const NUMBER_PHRASES = [
  ['احد عشر', '11'], ['اثنا عشر', '12'], ['اثني عشر', '12'],
  ['ثلاثه عشر', '13'], ['اربعه عشر', '14'], ['خمسه عشر', '15'],
  ['سته عشر', '16'], ['سبعه عشر', '17'], ['ثمانيه عشر', '18'],
  ['تسعه عشر', '19'],
];
const NUMBER_WORDS = {
  صفر: '0', واحد: '1', احد: '1', اول: '1',
  اثنين: '2', اثنان: '2', اتنين: '2', ثاني: '2',
  ثلاثه: '3', ثلاث: '3', تلاته: '3', تلات: '3', ثالث: '3',
  اربعه: '4', اربع: '4', رابع: '4',
  خمسه: '5', خمس: '5', خامس: '5',
  سته: '6', ست: '6', سادس: '6',
  سبعه: '7', سبع: '7', سابع: '7',
  ثمانيه: '8', ثمان: '8', تمانيه: '8', تمان: '8', ثامن: '8',
  تسعه: '9', تسع: '9', تاسع: '9',
  عشره: '10', عشر: '10', عاشر: '10',
  عشرون: '20', عشرين: '20',
  ثلاثون: '30', ثلاثين: '30', تلاتين: '30',
  اربعون: '40', اربعين: '40',
  خمسون: '50', خمسين: '50',
  ستون: '60', ستين: '60',
  سبعون: '70', سبعين: '70',
  ثمانون: '80', ثمانين: '80', تمانين: '80',
  تسعون: '90', تسعين: '90',
  مايه: '100', ميه: '100',
  الف: '1000',
};

/**
 * Loose Arabic compare for typed answers: diacritics/tatweel stripped,
 * إ/أ/آ/ٱ→ا, ؤ→و, ئ→ي, ة→ه, ى→ي, standalone ء dropped, punctuation
 * ignored, Arabic-Indic digits → western, Arabic number words → digits,
 * leading «ال» ignored on every word, Latin lower-cased.
 */
function normalizeAnswer(s) {
  let t = String(s || '')
    .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[إأآٱ]/g, 'ا').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ء/g, '')
    .toLowerCase()
    .replace(/[؟?!.,،:;'"«»()\[\]{}\-_\/\\|@#$%^&*+=<>~`]/g, ' ')
    .trim().replace(/\s+/g, ' ');
  // «ال» per word (الله -> له on both sides alike; اليابان -> يابان).
  t = t.split(' ').map(w => (w.length > 3 && w.startsWith('ال') ? w.slice(2) : w)).join(' ');
  for (const [phrase, digit] of NUMBER_PHRASES)
    t = t.replace(new RegExp(`(^| )${phrase}(?= |$)`, 'g'), `$1${digit}`);
  t = t.split(' ').map(w => NUMBER_WORDS[w] || w).join(' ');
  return t;
}

/** True when the typed answer matches the answer or any accepted synonym
 *  (spacing differences like عبد الناصر / عبدالناصر are ignored too). */
function matchesAnswer(text, entry) {
  const got = normalizeAnswer(text);
  if (!got) return false;
  const variants = t => {
    const tight = t.replace(/ /g, '');
    return [t, tight, tight.replace(/ال/g, '')];
  };
  const gotVars = variants(got);
  return [entry.answer, ...(entry.aliases || [])].some(w =>
    variants(normalizeAnswer(w)).some(v => gotVars.includes(v)));
}

/** Speed points for the rank-th correct answer (1-based), submitted
 *  `gapSeconds` after the first correct one. First correct = exactly 1000. */
function speedPoints(rank, gapSeconds) {
  if (rank <= 1) return 1000;
  return Math.max(100, 1000 - 75 * (rank - 1) - 5 * Math.floor(Math.max(0, gapSeconds)));
}

class ArenaGame {
  /**
   * @param {Array<{id,name,role:'player'|'spectator'}>} people
   * @param {object} options { totalRounds (= questions, UI: 10/20/30),
   *   categories (array of category ids; empty/invalid = all),
   *   answerSeconds (per question, 0 = off),
   *   questions (test override: [[question, answer, ...synonyms], ...]),
   *   rng, now }
   */
  constructor(people, options = {}) {
    this.rng = options.rng || Math.random;
    this.now = options.now || (() => Date.now());
    this.totalRounds = Math.max(1, Math.min(Math.floor(+options.totalRounds) || 10, 100));
    this.answerSeconds = options.answerSeconds == null ? 20
      : Math.max(0, Math.min(Math.floor(+options.answerSeconds) || 0, 1800));
    const wanted = Array.isArray(options.categories)
      ? [...new Set(options.categories.filter(c => BANK[c]))] : [];
    this.categories = wanted.length ? wanted : Object.keys(BANK);
    this.categoriesLabel = this.categories.length === Object.keys(BANK).length
      ? '🎲 كل الفئات'
      : this.categories.map(c => BANK[c].label).join(' · ');

    // Deck of {cat, question, answer, aliases} — shuffled; reshuffled when
    // exhausted (a single small category with 30 questions), avoiding an
    // immediate repeat of the last question where possible.
    let deck = [];
    const norm = (cat, q) => ({ cat, question: q[0], answer: q[1], aliases: q.slice(2) });
    if (options.questions && options.questions.length) {
      deck = options.questions.map(q => norm('test', q));
    } else {
      for (const cat of this.categories)
        for (const q of BANK[cat].questions) deck.push(norm(cat, q));
    }
    this.deck = shuffle(deck, this.rng);
    this.deckIdx = 0;
    this.lastEntry = null;

    this.people = people.map(p => ({
      id: p.id, name: p.name,
      role: p.role === 'spectator' ? 'spectator' : 'player',
      removed: false, score: 0, correct: 0, fastest: 0,
    }));
    const n = this.players().length;
    if (n < 2 || n > 16)
      throw new Error('اللعبة محتاجة من 2 لـ16 لاعب');

    this.round = 0;
    this.phase = 'answer'; // answer | reveal | matchOver
    this.matchWinnerId = null;
    this.drawn = false;
    this.log = [];
    this.history = [];
    this._startRound();
  }

  person(id) { return this.people.find(p => p.id === id) || null; }
  players() { return this.people.filter(p => p.role === 'player' && !p.removed); }
  _err(error) { return { ok: false, error }; }
  _ok(events) { this.lastEvents = events; return { ok: true, events }; }
  _armTimer(seconds) {
    this.timerPausedMs = null;
    this.pausedAt = null;
    this.timerEndsAt = seconds > 0 ? this.now() + seconds * 1000 : null;
  }
  _clearTimer() { this.timerEndsAt = null; this.timerPausedMs = null; this.pausedAt = null; }

  _nextQuestion() {
    if (this.deckIdx >= this.deck.length) {
      shuffle(this.deck, this.rng);
      // Avoid the same question twice in a row across the reshuffle.
      if (this.deck.length > 1 && this.deck[0] === this.lastEntry)
        [this.deck[0], this.deck[1]] = [this.deck[1], this.deck[0]];
      this.deckIdx = 0;
    }
    this.lastEntry = this.deck[this.deckIdx];
    return this.deck[this.deckIdx++];
  }

  _startRound() {
    this.round++;
    this.entry = this._nextQuestion();
    this.submissions = {};   // playerId -> {text, at, correct, accepted}
    this.lastResult = null;
    this.phase = 'answer';
    this.questionStartedAt = this.now();
    this._armTimer(this.answerSeconds);
    const catLabel = BANK[this.entry.cat] ? BANK[this.entry.cat].label : this.categoriesLabel;
    this.log.push(`⚔️ سؤال ${this.round} من ${this.totalRounds} (${catLabel}): «${this.entry.question}» — اكتب إجابتك بسرعة، أول إجابة صح +1000!`);
    return [{ type: 'arenaQuestion', round: this.round }];
  }

  /** One short locked answer per player per question. Correctness is
   *  decided now (with the server clock) but revealed to nobody yet. */
  answer(playerId, text) {
    if (this.phase !== 'answer') return this._err('مش وقت الإجابة دلوقتي');
    if (this.timerPausedMs != null) return this._err('التايمر واقف ⏸️ — استنى الهوست يكمّله');
    const p = this.person(playerId);
    if (!p || p.role !== 'player' || p.removed) return this._err('اللاعبين بس بيجاوبوا');
    if (playerId in this.submissions) return this._err('جاوبت خلاص في السؤال ده 🔒');
    const t = String(text || '').trim().slice(0, 80);
    if (!t) return this._err('اكتب إجابتك الأول');
    this.submissions[playerId] = {
      text: t, at: this.now(),
      correct: matchesAnswer(t, this.entry), accepted: false,
    };
    const events = [{ type: 'arenaAnswered', playerId }];
    if (this.players().every(x => x.id in this.submissions))
      events.push(...this._reveal());
    return this._ok(events);
  }

  /** Rank the correct answers by submission time and (re)award points.
   *  `scoreBefore` per player lets hostAccept recompute cleanly. */
  _scoreRound() {
    const rows = this.players().map(p => {
      const sub = this.submissions[p.id] || null;
      return {
        playerId: p.id, name: p.name,
        text: sub ? sub.text : null,
        at: sub ? sub.at : null,
        elapsedMs: sub ? Math.max(0, sub.at - this.questionStartedAt) : null,
        correct: !!(sub && (sub.correct || sub.accepted)),
        accepted: !!(sub && sub.accepted && !sub.correct),
        rank: null, points: 0,
      };
    });
    const right = rows.filter(r => r.correct).sort((a, b) => a.at - b.at);
    const firstAt = right.length ? right[0].at : null;
    right.forEach((r, i) => {
      r.rank = i + 1;
      r.points = speedPoints(r.rank, (r.at - firstAt) / 1000);
    });
    // Display order: correct by rank, then wrong answers by time, then silent.
    rows.sort((a, b) =>
      (a.rank || 99) - (b.rank || 99) ||
      (a.at == null ? Infinity : a.at) - (b.at == null ? Infinity : b.at));
    return rows;
  }

  _reveal() {
    this._clearTimer();
    this.phase = 'reveal';
    this.scoreBefore = {};
    for (const p of this.players()) this.scoreBefore[p.id] = p.score;
    const rows = this._scoreRound();
    for (const r of rows) {
      const p = this.person(r.playerId);
      if (!p) continue;
      p.score = (this.scoreBefore[p.id] || 0) + r.points;
      if (r.correct) p.correct++;
      if (r.rank === 1) p.fastest++;
    }
    this.lastResult = {
      round: this.round, question: this.entry.question,
      answer: this.entry.answer,
      categoryLabel: BANK[this.entry.cat] ? BANK[this.entry.cat].label : this.categoriesLabel,
      rows,
    };
    this.history.push(this.lastResult);
    const first = rows.find(r => r.rank === 1);
    this.log.push(first
      ? `✅ الإجابة: «${this.entry.answer}» — أسرع إجابة صح من ${first.name} (+1000 ⚡)`
      : `✅ الإجابة: «${this.entry.answer}» — محدش جاوبها صح المرة دي 🤷`);
    return [{ type: 'arenaReveal', round: this.round, answer: this.entry.answer,
      firstId: first ? first.playerId : null }];
  }

  /** Host accepts a near-miss answer after the reveal (spelling/synonym
   *  the matcher missed). Round points are recomputed by submission order:
   *  the accepted player takes their time-rank, everyone else re-ranks. */
  hostAccept(isHost, targetId) {
    if (!isHost) return this._err('الهوست بس');
    if (this.phase !== 'reveal' || !this.lastResult)
      return this._err('مفيش إجابة تتحسب صح دلوقتي');
    const sub = this.submissions[targetId];
    const p = this.person(targetId);
    if (!p || p.removed || !sub || sub.correct || sub.accepted)
      return this._err('الإجابة دي مش محتاجة تحكيم');
    // Undo this round's correct/fastest tallies, then re-award from scratch.
    for (const r of this.lastResult.rows) {
      const q = this.person(r.playerId);
      if (!q) continue;
      if (r.correct) q.correct--;
      if (r.rank === 1) q.fastest--;
    }
    sub.accepted = true;
    const rows = this._scoreRound();
    for (const r of rows) {
      const q = this.person(r.playerId);
      if (!q) continue;
      q.score = (this.scoreBefore[q.id] || 0) + r.points;
      if (r.correct) q.correct++;
      if (r.rank === 1) q.fastest++;
    }
    this.lastResult.rows = rows;
    this.log.push(`✅ الهوست حسب إجابة ${p.name} «${sub.text}» صح — النقط اتعاد ترتيبها بالسرعة`);
    return this._ok([{ type: 'arenaAccepted', playerId: targetId }]);
  }

  /** Host/display moves reveal -> next question (or match over). */
  nextRound(playerId, isHost) {
    if (this.phase !== 'reveal') return this._err('لسه السؤال مخلصش');
    if (!isHost) return this._err('الهوست بس يبدأ السؤال اللي بعده');
    if (this.round >= this.totalRounds || this.players().length < 2)
      return this._ok(this._matchOver());
    return this._ok(this._startRound());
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
      ? `🏁 خلصت الأسئلة — 👑 ${this.person(this.matchWinnerId).name} كسب الكل ضد الكل بـ${best} نقطة!`
      : `🏁 خلصت الأسئلة — 🤝 تعادل على القمة بـ${best} نقطة`);
    return [{ type: 'arenaMatchOver', winnerId: this.matchWinnerId, drawn: this.drawn }];
  }

  /** Server timer expiry: reveal with whatever answers arrived. */
  expireTimer() {
    if (!this.timerEndsAt || this.now() < this.timerEndsAt)
      return { ok: false, error: 'no timer' };
    if (this.phase !== 'answer') return { ok: false, error: 'no timer' };
    this.log.push('⏰ وقت السؤال خلص — بنكشف الإجابة');
    return this._ok(this._reveal());
  }

  pauseTimer(isHost) {
    if (!isHost) return this._err('الهوست بس');
    if (!this.timerEndsAt || this.timerPausedMs != null) return this._err('مفيش تايمر شغال يتوقف');
    this.timerPausedMs = Math.max(0, this.timerEndsAt - this.now());
    this.pausedAt = this.now();
    this.timerEndsAt = null;
    this.log.push('⏸️ التايمر وقف');
    return this._ok([{ type: 'arenaTimerPaused', remainingMs: this.timerPausedMs }]);
  }
  resumeTimer(isHost) {
    if (!isHost) return this._err('الهوست بس');
    if (this.timerPausedMs == null) return this._err('التايمر مش واقف');
    // Shift the question clock AND already-submitted answers: paused time
    // never counts as slow, neither in elapsed nor in the gap to first.
    if (this.pausedAt != null) {
      const shift = this.now() - this.pausedAt;
      this.questionStartedAt += shift;
      for (const sub of Object.values(this.submissions)) sub.at += shift;
    }
    this.timerEndsAt = this.now() + this.timerPausedMs;
    const ms = this.timerPausedMs;
    this.timerPausedMs = null;
    this.pausedAt = null;
    this.log.push('▶️ التايمر كمّل');
    return this._ok([{ type: 'arenaTimerResumed', endsAt: this.timerEndsAt, ms }]);
  }

  /** Host force-advances: reveal early, or next question from reveal. */
  hostAdvance(isHost) {
    if (!isHost) return this._err('الهوست بس');
    if (this.phase === 'answer') {
      this.log.push('⏭️ الهوست كشف الإجابة بدري');
      return this._ok(this._reveal());
    }
    if (this.phase === 'reveal') return this.nextRound(null, true);
    return this._err('مفيش حاجة تتقدم دلوقتي');
  }

  removePlayer(playerId, reason = 'left') {
    const p = this.person(playerId);
    if (!p || p.removed) return this._err('not found');
    p.removed = true;
    const events = [{ type: 'arenaPlayerLeft', playerId, name: p.name, reason }];
    this.log.push(`🚪 ${p.name} خرج من اللعبة`);
    if (this.phase === 'matchOver') return this._ok(events);
    if (this.players().length < 2) {
      events.push(...this._matchOver());
      return this._ok(events);
    }
    if (this.phase === 'answer') {
      delete this.submissions[playerId];
      if (this.players().every(x => x.id in this.submissions))
        events.push(...this._reveal());
    }
    return this._ok(events);
  }

  _report() {
    const revealed = this.phase === 'reveal' || this.phase === 'matchOver';
    return {
      game: 'arena', phase: this.phase,
      round: this.round, totalRounds: this.totalRounds,
      categories: this.categories, categoriesLabel: this.categoriesLabel,
      categoryLabel: BANK[this.entry.cat] ? BANK[this.entry.cat].label : this.categoriesLabel,
      answerSeconds: this.answerSeconds,
      question: this.phase === 'matchOver' && this.lastResult
        ? this.lastResult.question : this.entry.question,
      // The answer (and who is right) is secret until the reveal.
      answer: revealed && this.lastResult ? this.lastResult.answer : null,
      answeredIds: Object.keys(this.submissions),
      timerEndsAt: this.timerEndsAt, timerPausedMs: this.timerPausedMs,
      serverNow: this.now(),
      // Live ranking: sorted by score, updated after every question.
      players: this.players().map(p => ({
        id: p.id, name: p.name, score: p.score,
        correct: p.correct, fastest: p.fastest,
      })).sort((a, b) => b.score - a.score || b.correct - a.correct),
      spectators: this.people.filter(p => p.role === 'spectator' && !p.removed).map(p => p.name),
      lastResult: revealed ? this.lastResult : null,
      history: this.history.slice(-10).map(h => ({
        round: h.round, question: h.question, answer: h.answer,
        categoryLabel: h.categoryLabel,
        firstName: (h.rows.find(r => r.rank === 1) || {}).name || null,
        correctCount: h.rows.filter(r => r.correct).length,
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
    const sub = this.submissions[playerId];
    st.yourAnswer = sub ? sub.text : null; // text only — never right/wrong early
    return st;
  }
}

module.exports = { ArenaGame, BANK, CATEGORIES, normalizeAnswer, matchesAnswer, speedPoints };
