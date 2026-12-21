'use strict';
/**
 * «لا تنكشف» — Don't Get Exposed (from Maro's TikTok, 21 Dec 2026).
 *
 * Party game for 3–10 players. Every round everyone gets the SAME question
 * except ONE player (المكشوف / the odd one) who secretly gets a different,
 * closely-related question. Everyone answers (short text); answers are
 * revealed together only after everybody answered. Then discussion and a
 * vote: who got the different question?
 *
 * Scoring:
 *   - The most-voted player (unique top) is the accused. If the accused IS
 *     the odd one -> exposed (انكشف), and every player who voted for them
 *     scores +50.
 *   - If the accused is NOT the odd one, or the top vote is tied -> the odd
 *     one blended in and survives: +100 for the odd one, and players who
 *     still voted correctly for the odd one get +50.
 *   - The odd one may also vote (for anyone except themselves) to blend in.
 * Highest total after the host-chosen rounds wins (tie at the top = draw).
 *
 * Secrecy (server-enforced): the odd question and who has it are never in
 * publicState() (host display) nor in other players' stateFor() until the
 * reveal phase, when both questions + the odd one are shown to everyone.
 * Spectators see no question at all until the reveal. Answers stay hidden
 * until everyone answered; votes stay hidden until the reveal.
 *
 * Optional discussion / vote timers (host-chosen, 0 = off). The host can
 * pause/resume the timer and force-advance a stuck phase.
 *
 * Question bank: pairs [majorityQuestion, oddQuestion] per category.
 */

const BANK = {
  food: { label: '🍔 أكل', pairs: [
    ['مخلل على البيتزا؟', 'أناناس على البيتزا؟'],
    ['تحب الشطة في أكلك قد إيه؟', 'تحب الليمون في أكلك قد إيه؟'],
    ['أحلى فطار مصري إيه؟', 'أحلى عشا مصري إيه؟'],
    ['تشرب الشاي بسكر قد إيه؟', 'تشرب القهوة بسكر قد إيه؟'],
    ['إيه أكتر أكلة بتطلبها دليفري؟', 'إيه أكتر أكلة بتطبخها بنفسك؟'],
    ['تحب الكشري بالشطة ولا من غير؟', 'تحب الكشري بالدقة ولا من غير؟'],
    ['أحلى حلو بعد الأكل إيه؟', 'أحلى فاكهة بعد الأكل إيه؟'],
    ['تاكل الملوخية بالأرز ولا بالعيش؟', 'تاكل الفتة بالأرز ولا بالعيش؟'],
    ['تحب الجبنة القريش ولا الرومي؟', 'تحب الجبنة البيضا ولا الشيدر؟'],
    ['إيه المشروب اللي ما تستغناش عنه؟', 'إيه الأكلة اللي ما تستغناش عنها؟'],
    ['تاكل البيض مسلوق ولا مقلي؟', 'تاكل البطاطس محمرة ولا مهروسة؟'],
    ['تحب السمك مشوي ولا مقلي؟', 'تحب الفراخ مشوية ولا مقلية؟'],
    ['أحلى ساندويتش في الشارع إيه؟', 'أحلى ساندويتش بتعمله في البيت إيه؟'],
    ['تحط كاتشب على البطاطس ولا مايونيز؟', 'تحط طحينة على الشاورما ولا تومية؟'],
    ['إيه أكلة طفولتك المفضلة؟', 'إيه أكلة دلوقتي بقيت تحبها وما كنتش تحبها وانت صغير؟'],
    ['تاكل الحلويات بعد الأكل على طول ولا تستنى؟', 'تشرب الشاي بعد الأكل على طول ولا تستنى؟'],
    ['تحب العصير الطبيعي ولا الغازي؟', 'تحب المشروبات السخنة ولا الساقعة؟'],
    ['إيه أغرب أكلة جربتها؟', 'إيه أغرب مشروب جربته؟'],
    ['تاكل الفول بالزيت الحار ولا بالسمنة؟', 'تاكل الطعمية سخنة ولا باردة؟'],
    ['لو هتاكل أكلة واحدة أسبوع كامل تختار إيه؟', 'لو هتشرب مشروب واحد أسبوع كامل تختار إيه؟'],
  ] },
  daily: { label: '🌅 عادات يومية', pairs: [
    ['تصحى الساعة كام في العادي؟', 'تنام الساعة كام في العادي؟'],
    ['أول حاجة بتعملها لما تصحى إيه؟', 'آخر حاجة بتعملها قبل ما تنام إيه؟'],
    ['بتاخد وقت قد إيه عشان تجهز وتنزل؟', 'بتاخد وقت قد إيه في المواصلات كل يوم؟'],
    ['بتشرب قهوة كام مرة في اليوم؟', 'بتفتح الموبايل كام مرة في اليوم تقريباً؟'],
    ['أحلى وقت في اليوم عندك إمتى؟', 'أصعب وقت في اليوم عندك إمتى؟'],
    ['بتنام كام ساعة في الليلة؟', 'بتقعد على الموبايل كام ساعة في اليوم؟'],
    ['بتعمل رياضة كام مرة في الأسبوع؟', 'بتخرج مع صحابك كام مرة في الأسبوع؟'],
    ['إيه أكتر حاجة بتضيع وقتك؟', 'إيه أكتر حاجة بتوفر وقتك؟'],
    ['بتحب تصحى بدري ولا تسهر؟', 'بتحب تذاكر/تشتغل بالنهار ولا بالليل؟'],
    ['ترتب أوضتك كل قد إيه؟', 'تغسل هدومك كل قد إيه؟'],
    ['بتسمع أغاني وانت بتعمل إيه غالباً؟', 'بتتفرج على فيديوهات وانت بتعمل إيه غالباً؟'],
    ['إيه العادة اللي نفسك تبطلها؟', 'إيه العادة اللي نفسك تبدأها؟'],
    ['بتاكل كام وجبة في اليوم؟', 'بتشرب مية كام كوباية في اليوم؟'],
    ['أول تطبيق بتفتحه الصبح إيه؟', 'آخر تطبيق بتفتحه قبل النوم إيه؟'],
    ['بتحب الهدوء ولا الدوشة وانت مركز؟', 'بتحب النور القوي ولا الخافت وانت قاعد؟'],
    ['بتعمل قايمة مهام ولا بتمشي بدماغك؟', 'بتحفظ مواعيدك في دماغك ولا بتكتبها؟'],
    ['إيه أكتر يوم بتحبه في الأسبوع؟', 'إيه أكتر يوم بتكرهه في الأسبوع؟'],
    ['بتاخد دش الصبح ولا بالليل؟', 'بتغسل سنانك كام مرة في اليوم؟'],
    ['بتحب تقعد في البيت ولا تخرج؟', 'بتحب تقعد لوحدك ولا مع ناس؟'],
    ['إيه الحاجة اللي لو نسيتها يومك يبوظ؟', 'إيه الحاجة اللي لو عملتها يومك يبقى حلو؟'],
  ] },
  college: { label: '🎓 كلية وشغل', pairs: [
    ['إيه أصعب مادة عدت عليك؟', 'إيه أسهل مادة عدت عليك؟'],
    ['بتذاكر قبل الامتحان بكام يوم؟', 'بتذاكر كام ساعة ليلة الامتحان؟'],
    ['تحب المحاضرات الصبح ولا بعد الضهر؟', 'تحب السكاشن ولا المحاضرات أكتر؟'],
    ['إيه أكتر حاجة بتكرهها في الكلية/الشغل؟', 'إيه أكتر حاجة بتحبها في الكلية/الشغل؟'],
    ['بتكتب المحاضرة ورا الدكتور ولا تصورها؟', 'بتذاكر من الكتاب ولا من الملخصات؟'],
    ['لو غبت عن محاضرة بتعوضها إزاي؟', 'لو فاتك تسليم بتعمل إيه؟'],
    ['إيه المادة اللي جبت فيها أعلى درجة؟', 'إيه المادة اللي جبت فيها أقل درجة؟'],
    ['بتحب تشتغل في تيم ولا لوحدك؟', 'بتحب تقدم بريزنتيشن ولا تكتب تقرير؟'],
    ['أحلى دكتور/مدير اتعاملت معاه كان ليه؟', 'أصعب دكتور/مدير اتعاملت معاه كان ليه؟'],
    ['بتوصل الكلية/الشغل إزاي؟', 'بتاخد وقت قد إيه في الطريق للكلية/الشغل؟'],
    ['إيه أول حاجة هتعملها بعد التخرج؟', 'إيه أول حاجة عملتها أول يوم كلية؟'],
    ['بتحب الامتحانات الشفوي ولا التحريري؟', 'بتحب الأسئلة الاختيارية ولا المقالية؟'],
    ['كام مرة نمت في محاضرة؟', 'كام مرة اتأخرت على محاضرة؟'],
    ['إيه المهارة اللي نفسك تتعلمها لشغلك؟', 'إيه المهارة اللي عندك وبتفيدك في شغلك؟'],
    ['لو تقدر تلغي مادة واحدة تلغي إيه؟', 'لو تقدر تزود مادة واحدة تزود إيه؟'],
    ['بتشرب إيه وانت بتذاكر؟', 'بتاكل إيه وانت بتذاكر؟'],
    ['أحلى مكان تذاكر فيه فين؟', 'أحلى مكان ترتاح فيه في الكلية فين؟'],
    ['بتخلص التكليفات بدري ولا آخر لحظة؟', 'بتسلم الامتحان بدري ولا آخر واحد؟'],
    ['إيه أكتر حاجة بتشتتك وانت بتذاكر؟', 'إيه أكتر حاجة بتخليك تركز وانت بتذاكر؟'],
    ['حلمك تشتغل إيه بعدين؟', 'كنت عايز تشتغل إيه وانت صغير؟'],
  ] },
  fun: { label: '🎬 ترفيه', pairs: [
    ['إيه آخر فيلم شفته وعجبك؟', 'إيه آخر مسلسل شفته وعجبك؟'],
    ['تحب الأفلام الأكشن ولا الكوميدي؟', 'تحب المسلسلات الدراما ولا الكوميدي؟'],
    ['إيه اللعبة اللي لعبتها أكتر حاجة؟', 'إيه اللعبة اللي نفسك تجربها؟'],
    ['بتتفرج على يوتيوب ولا تيك توك أكتر؟', 'بتسمع أغاني ولا بودكاست أكتر؟'],
    ['مين الممثل اللي بتحب أفلامه؟', 'مين المغني اللي بتحب أغانيه؟'],
    ['إيه أكتر أنمي/كرتون بتحبه؟', 'إيه أكتر فيلم كرتون بتحبه؟'],
    ['تلعب على الموبايل ولا الكمبيوتر/البلايستيشن؟', 'تلعب لوحدك ولا مع صحابك؟'],
    ['إيه الأغنية اللي علقت في دماغك الفترة دي؟', 'إيه الميم اللي بيضحكك كل مرة؟'],
    ['تحب تتفرج في السينما ولا في البيت؟', 'تحب تتفرج لوحدك ولا مع حد؟'],
    ['كام ساعة بتلعب في الأسبوع تقريباً؟', 'كام ساعة بتتفرج في الأسبوع تقريباً؟'],
    ['إيه نوع الموسيقى اللي بتسمعه أكتر؟', 'إيه نوع الأفلام اللي بتتفرج عليه أكتر؟'],
    ['لو هتعيش جوه فيلم تختار إيه؟', 'لو هتعيش جوه لعبة تختار إيه؟'],
    ['إيه الشخصية الخيالية اللي بتحبها؟', 'إيه الشرير الخيالي اللي بتحبه؟'],
    ['بتحب النهايات السعيدة ولا الصادمة؟', 'بتحب الأفلام الطويلة ولا القصيرة؟'],
    ['إيه آخر حاجة ضحكتك جامد؟', 'إيه آخر حاجة عيّطتك؟'],
    ['تتابع كورة ولا رياضة تانية؟', 'تشجع فريق إيه؟'],
    ['إيه الهواية اللي بتعملها في وقت فراغك؟', 'إيه الهواية اللي نفسك تجربها؟'],
    ['بتقرأ كتب ولا مانجا/كوميكس أكتر؟', 'بتكتب ولا بترسم أكتر؟'],
    ['إيه أقدم فيلم شفته ولسه فاكره؟', 'إيه أقدم لعبة لعبتها ولسه فاكرها؟'],
    ['لو هتعمل قناة يوتيوب هتكون عن إيه؟', 'لو هتعمل لعبة هتكون عن إيه؟'],
  ] },
  travel: { label: '✈️ سفر وخروجات', pairs: [
    ['أحلى مكان سافرت له فين؟', 'المكان اللي نفسك تسافر له فين؟'],
    ['تحب البحر ولا الجبل؟', 'تحب الصيف ولا الشتا في السفر؟'],
    ['بتحب تسافر لوحدك ولا مع صحابك؟', 'بتحب تخرج لوحدك ولا مع صحابك؟'],
    ['أطول رحلة عملتها كانت لفين؟', 'أقصر خروجة حلوة عملتها كانت فين؟'],
    ['بتحب تخطط للرحلة ولا تمشي عشوائي؟', 'بتحب تحجز بدري ولا آخر لحظة؟'],
    ['إيه أكتر حاجة بتنساها وانت مسافر؟', 'إيه أول حاجة بتحطها في الشنطة؟'],
    ['تحب الفنادق ولا الشقق في السفر؟', 'تحب الأكل بره ولا تطبخ في السفر؟'],
    ['ركبت طيارة كام مرة؟', 'ركبت قطر كام مرة؟'],
    ['أحلى أكلة جربتها في سفر كانت إيه؟', 'أحلى منظر شفته في سفر كان فين؟'],
    ['بتحب تصور كل حاجة في السفر ولا تعيش اللحظة؟', 'بتشتري هدايا وتذكارات ولا لأ؟'],
    ['لو معاك تذكرة مجانية تروح فين؟', 'لو معاك أجازة أسبوع تعمل إيه؟'],
    ['إيه أكتر مدينة نفسك تعيش فيها؟', 'إيه أكتر مدينة نفسك تزورها بس؟'],
    ['بتحب الخروجات بالنهار ولا بالليل؟', 'بتحب الكافيهات ولا الأماكن المفتوحة؟'],
    ['أحلى خروجة مع صحابك كانت إيه؟', 'أحلى خروجة مع أهلك كانت إيه؟'],
    ['بتتوه في الأماكن الجديدة ولا بتعرف طريقك؟', 'بتستخدم خرايط ولا تسأل الناس؟'],
    ['إيه الحاجة اللي لازم تكون معاك في أي خروجة؟', 'إيه الحاجة اللي دايماً بتنساها في الخروجات؟'],
    ['تحب المغامرات ولا الراحة في السفر؟', 'تحب تزور أماكن تاريخية ولا طبيعية؟'],
    ['أبعد مكان رحت له عن بيتك فين؟', 'أقرب مكان حلو لبيتك فين؟'],
    ['بتحب تسوق في السفر ولا حد يسوق بيك؟', 'بتحب الطريق الطويل ولا توصلوا بسرعة؟'],
    ['لو هتخيم ليلة تختار فين؟', 'لو هتقضي يوم على البحر تروح فين؟'],
  ] },
  tech: { label: '📱 موبايل وتكنولوجيا', pairs: [
    ['موبايلك نوعه إيه؟', 'اللاب بتاعك نوعه إيه؟'],
    ['بتغير موبايلك كل قد إيه؟', 'بتغير خلفية موبايلك كل قد إيه؟'],
    ['إيه أكتر تطبيق بتستخدمه؟', 'إيه أكتر تطبيق مسحته؟'],
    ['بطارية موبايلك بتكمل اليوم ولا بتشحن في النص؟', 'بتشحن موبايلك كام مرة في اليوم؟'],
    ['تحب آيفون ولا أندرويد؟', 'تحب ويندوز ولا ماك/لينكس؟'],
    ['كام صورة على موبايلك تقريباً؟', 'كام تطبيق على موبايلك تقريباً؟'],
    ['بتستخدم سماعات سلك ولا بلوتوث؟', 'بتستخدم ساعة ذكية ولا لأ؟'],
    ['إيه أكتر حاجة بتزعجك في الموبايلات؟', 'إيه أكتر حاجة بتحبها في موبايلك؟'],
    ['بتكتب بسرعة على الموبايل ولا بطيء؟', 'بتستخدم فويس نوت ولا كتابة أكتر؟'],
    ['عندك كام إيميل؟', 'عندك كام حساب سوشيال ميديا؟'],
    ['بتعمل نسخة احتياطية لصورك ولا لأ؟', 'بتحفظ كلمات السر فين؟'],
    ['إيه أول موبايل جبته كان إيه؟', 'إيه أول لعبة لعبتها على الكمبيوتر؟'],
    ['بتحب الذكاء الاصطناعي ولا خايف منه؟', 'بتستخدم أدوات ذكاء اصطناعي في إيه؟'],
    ['النت عندك سريع ولا بطيء؟', 'بتستهلك باقة قد إيه في الشهر؟'],
    ['بتقفل إشعارات الموبايل ولا سايبها؟', 'موبايلك على صامت ولا بصوت غالباً؟'],
    ['إيه أكتر موقع بتدخله؟', 'إيه أكتر قناة يوتيوب بتتابعها؟'],
    ['بتعرف تصلح حاجات في الكمبيوتر ولا بتوديه لحد؟', 'بتعرف تطبخ ولا بتطلب جاهز؟'],
    ['لو موبايلك ضاع أول حاجة هتعملها إيه؟', 'لو النت قطع يوم كامل هتعمل إيه؟'],
    ['تحب الشاشات الكبيرة ولا الصغيرة؟', 'تحب الكيبورد العادي ولا الميكانيكي؟'],
    ['إيه الاختراع اللي نفسك يخترعوه؟', 'إيه الاختراع اللي غير حياتك؟'],
  ] },
  sports: { label: '⚽ رياضة', pairs: [
    ['بتشجع فريق إيه؟', 'بتكره فريق إيه؟'],
    ['بتلعب رياضة إيه؟', 'نفسك تلعب رياضة إيه؟'],
    ['مين لاعبك المفضل؟', 'مين المدرب اللي بتحترمه؟'],
    ['بتتفرج على ماتشات كام مرة في الأسبوع؟', 'بتلعب كورة كام مرة في الشهر؟'],
    ['أحلى جون شفته كان لمين؟', 'أحلى ماتش شفته كان إيه؟'],
    ['تحب تلعب مهاجم ولا مدافع؟', 'تحب تلعب حارس مرمى ولا لأ؟'],
    ['بتجري مسافة قد إيه من غير ما تقف؟', 'بتعمل كام ضغطة ورا بعض؟'],
    ['إيه الرياضة اللي بتتعبك بسرعة؟', 'إيه الرياضة اللي بتستمتع بيها؟'],
    ['بتروح جيم ولا بتتمرن في البيت؟', 'بتتمرن الصبح ولا بالليل؟'],
    ['مين الرياضي اللي بتعتبره قدوة؟', 'مين الرياضي اللي شايفه مبالغ فيه؟'],
    ['تحب كأس العالم ولا دوري الأبطال أكتر؟', 'تحب الدوري المحلي ولا الأوروبي أكتر؟'],
    ['لعبت شطرنج قبل كده؟ مستواك إيه؟', 'لعبت بينج بونج قبل كده؟ مستواك إيه؟'],
    ['بتعرف تعوم ولا لأ؟', 'بتعرف تسوق عجلة ولا لأ؟'],
    ['إيه أصعب تمرين جربته؟', 'إيه أسهل تمرين بتحبه؟'],
    ['لو هتحضر ماتش في الاستاد تختار مين ضد مين؟', 'لو هتلعب ماتش مع نجوم تختار تلعب مع مين؟'],
    ['بتتابع أخبار الرياضة منين؟', 'بتتابع نتائج الماتشات على طول ولا بعدين؟'],
    ['أكتر إصابة رياضية جت لك كانت إيه؟', 'أكتر مرة تعبت من التمرين كانت إمتى؟'],
    ['تحب الرياضات الفردية ولا الجماعية؟', 'تحب المنافسة ولا اللعب للمتعة؟'],
    ['إيه الرقم اللي بتحب تلبسه في التيشيرت؟', 'إيه اللون اللي بتحب تلبسه وانت بتلعب؟'],
    ['لو هتتعلم رياضة جديدة تختار إيه؟', 'لو هتتفرج على رياضة غريبة تختار إيه؟'],
  ] },
  memories: { label: '🧸 ذكريات وطفولة', pairs: [
    ['إيه لعبتك المفضلة وانت صغير؟', 'إيه الكرتون المفضل وانت صغير؟'],
    ['كنت بتخاف من إيه وانت صغير؟', 'إيه أكتر حاجة كانت بتفرحك وانت صغير؟'],
    ['أحلى عيدية خدتها كانت كام؟', 'أحلى هدية جت لك وانت صغير كانت إيه؟'],
    ['كنت شاطر في مادة إيه في المدرسة؟', 'كنت ضعيف في مادة إيه في المدرسة؟'],
    ['مين صاحبك من الطفولة ولسه معاك؟', 'مين المدرس اللي لسه فاكره من المدرسة؟'],
    ['إيه أكتر موقف محرج حصل لك في المدرسة؟', 'إيه أكتر موقف مضحك حصل لك في المدرسة؟'],
    ['كنت بتحلم تبقى إيه وانت صغير؟', 'كنت بتحب تلعب إيه في الشارع؟'],
    ['أول مرة ركبت عجلة كان عندك كام سنة؟', 'أول مرة سافرت لوحدك كان عندك كام سنة؟'],
    ['إيه الأكلة اللي مامتك كانت بتعملها وبتحبها؟', 'إيه الحلو اللي كان بيجيلك وانت صغير؟'],
    ['كنت بتخبي إيه عن أهلك وانت صغير؟', 'إيه الحاجة اللي أهلك كانوا بيمنعوك منها؟'],
    ['أحلى صيف قضيته كان فين؟', 'أحلى رمضان قضيته كان إمتى؟'],
    ['إيه أول فيلم شفته في السينما؟', 'إيه أول لعبة فيديو لعبتها؟'],
    ['كنت بتقضي الأجازة الصيفية إزاي؟', 'كنت بتقضي يوم الجمعة إزاي وانت صغير؟'],
    ['مين كان بيصحيك للمدرسة؟', 'كنت بتصحى للمدرسة الساعة كام؟'],
    ['إيه الحاجة اللي كنت بتجمعها وانت صغير؟', 'إيه الحاجة اللي لسه محتفظ بيها من طفولتك؟'],
    ['أكتر مرة اتعاقبت فيها كانت ليه؟', 'أكتر مرة اتكافأت فيها كانت ليه؟'],
    ['كنت بتتفرج على إيه بعد المدرسة؟', 'كنت بتلعب إيه بعد المدرسة؟'],
    ['إيه أغنية الطفولة اللي لسه حافظها؟', 'إيه لعبة الشارع اللي لسه فاكر قواعدها؟'],
    ['لو ترجع يوم واحد لطفولتك تعمل إيه؟', 'لو تقابل نفسك وانت صغير تقول لها إيه؟'],
    ['إيه المكان اللي كنت بتحبه وانت صغير ولسه موجود؟', 'إيه المكان اللي كنت بتحبه واتغير خلاص؟'],
  ] },
  money: { label: '💰 فلوس وتسوق', pairs: [
    ['بتصرف مصروفك/مرتبك على إيه أكتر حاجة؟', 'بتحوش فلوسك عشان إيه؟'],
    ['أغلى حاجة اشتريتها كانت إيه؟', 'أرخص حاجة اشتريتها وفرحت بيها كانت إيه؟'],
    ['بتحب تشتري أونلاين ولا من المحلات؟', 'بتحب تدفع كاش ولا بالكارت؟'],
    ['بتفاصل في الأسعار ولا بتدفع على طول؟', 'بتقارن الأسعار قبل ما تشتري ولا لأ؟'],
    ['إيه الحاجة اللي اشتريتها وندمت عليها؟', 'إيه الحاجة اللي اشتريتها وكانت تستاهل كل قرش؟'],
    ['لو معاك مليون جنيه تعمل بيهم إيه؟', 'لو كسبت جايزة كبيرة أول حاجة تشتريها إيه؟'],
    ['بتدي صحابك فلوس سلف ولا لأ؟', 'بتستلف من صحابك ولا لأ؟'],
    ['إيه أكتر حاجة غليت ووجعتك؟', 'إيه أكتر حاجة سعرها معقول وبتحبها؟'],
    ['بتشتري هدوم كل قد إيه؟', 'بتشتري جزم كل قد إيه؟'],
    ['عندك محفظة جلد ولا بتحط الفلوس في جيبك؟', 'بتعد فلوسك كل يوم ولا لأ؟'],
    ['إيه أول شغل اشتغلته وكسبت منه؟', 'إيه أول حاجة اشتريتها بفلوسك؟'],
    ['بتحب العروض والتخفيضات ولا شايفها خدعة؟', 'بتشتري في البلاك فرايدي ولا لأ؟'],
    ['لو هتفتح مشروع تفتح إيه؟', 'لو هتستثمر فلوسك تستثمر في إيه؟'],
    ['بتدفع اشتراكات في إيه كل شهر؟', 'إيه الاشتراك اللي لغيته وحسيت إنك كسبت؟'],
    ['أكتر مرة صرفت فيها في يوم واحد كانت كام وليه؟', 'أكتر مرة حوشت فيها وصلت لكام؟'],
    ['بتحب البراندات ولا أي حاجة عملية؟', 'بتشتري مستعمل ولا جديد بس؟'],
    ['إيه الحاجة اللي نفسك تشتريها ومش قادر؟', 'إيه الحاجة اللي تقدر تشتريها بس مش عايز؟'],
    ['بتدي صدقة/زكاة بانتظام ولا على حسب؟', 'بتساعد أهلك بمصاريف البيت ولا لأ؟'],
    ['لو مرتبك زاد الضعف أول حاجة تتغير إيه؟', 'لو دخلك قل النص أول حاجة هتستغنى عنها إيه؟'],
    ['إيه أغرب حاجة دفعت فيها فلوس؟', 'إيه أحسن صفقة عملتها في حياتك؟'],
  ] },
  friends: { label: '👥 صحاب وعلاقات', pairs: [
    ['مين أقرب صاحب ليك؟', 'مين أقدم صاحب ليك؟'],
    ['بتكلم صحابك كل قد إيه؟', 'بتقابل صحابك كل قد إيه؟'],
    ['إيه أكتر حاجة بتضحكك مع صحابك؟', 'إيه أكتر حاجة بتزعلك من صحابك؟'],
    ['لو صاحبك زعل منك بتصالحه إزاي؟', 'لو زعلت من صاحبك بتقوله ولا بتسكت؟'],
    ['بتحب القعدات الكبيرة ولا الصغيرة؟', 'بتحب الخروجات ولا قعدات البيت؟'],
    ['مين اللي بتكلمه أول واحد لما تحصل لك مشكلة؟', 'مين اللي بتكلمه أول واحد لما تفرح؟'],
    ['إيه الصفة اللي لازم تكون في صاحبك؟', 'إيه الصفة اللي مستحيل تقبلها في صاحب؟'],
    ['بتحتفظ بأسرار صحابك ولا بتفلت منك؟', 'بتحكي أسرارك لصحابك ولا بتخبي؟'],
    ['أحلى ذكرى مع صحابك إيه؟', 'أوحش خناقة مع صاحب كانت ليه؟'],
    ['بتحب تهزر هزار تقيل ولا خفيف؟', 'بتتقبل الهزار على نفسك ولا بتزعل؟'],
    ['كام صاحب قريب عندك بجد؟', 'كام جروب واتساب انت فيه؟'],
    ['لو صاحبك طلب منك حاجة صعبة تعملها ولا تعتذر؟', 'لو احتجت حاجة صعبة تطلبها من مين؟'],
    ['بتحب تعرف ناس جديدة ولا دايرتك مقفولة؟', 'بتندمج بسرعة في القعدات الجديدة ولا بتاخد وقت؟'],
    ['إيه أكتر حاجة صحابك بيقولوا إنها فيك؟', 'إيه أكتر حاجة انت شايفها في نفسك؟'],
    ['بتفتكر أعياد ميلاد صحابك ولا بتنسى؟', 'بتجيب هدايا لصحابك في المناسبات ولا لأ؟'],
    ['لو هتسافر مع صاحب واحد تختار مين؟', 'لو هتشتغل مشروع مع صاحب واحد تختار مين؟'],
    ['بتحب تتكلم في التليفون ولا شات؟', 'بتحب الفويس نوت ولا الكتابة؟'],
    ['إيه الموضوع اللي ممكن تتكلم فيه ساعات؟', 'إيه الموضوع اللي بتزهق منه بسرعة؟'],
    ['بتسامح بسرعة ولا بتشيل في قلبك؟', 'بتعتذر بسرعة ولا بتكابر؟'],
    ['إيه أكتر حاجة بتخليك تثق في حد؟', 'إيه أكتر حاجة بتخليك تفقد الثقة في حد؟'],
  ] },
};

const CATEGORIES = Object.keys(BANK).map(id => ({ id, label: BANK[id].label, count: BANK[id].pairs.length }));

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

class HiddenGame {
  /**
   * @param {Array<{id,name,role:'player'|'spectator'}>} people
   * @param {object} options { totalRounds, category ('random'|catId),
   *   discussSeconds, voteSeconds, pairs (test override), rng, now }
   */
  constructor(people, options = {}) {
    this.rng = options.rng || Math.random;
    this.now = options.now || (() => Date.now());
    this.totalRounds = Math.max(1, Math.min(Math.floor(+options.totalRounds) || 5, 100));
    this.discussSeconds = Math.max(0, Math.min(Math.floor(+options.discussSeconds) || 0, 1800));
    this.voteSeconds = Math.max(0, Math.min(Math.floor(+options.voteSeconds) || 0, 1800));
    this.category = (options.category && BANK[options.category]) ? options.category : 'random';
    this.categoryLabel = this.category === 'random' ? '🎲 عشوائي' : BANK[this.category].label;

    // Deck of {cat, majority, odd} — shuffled, reshuffled when exhausted.
    let deck = [];
    if (options.pairs && options.pairs.length) {
      deck = options.pairs.map(p => ({ cat: 'test', majority: p[0], odd: p[1] }));
    } else {
      const cats = this.category === 'random' ? Object.keys(BANK) : [this.category];
      for (const cat of cats)
        for (const [majority, odd] of BANK[cat].pairs) deck.push({ cat, majority, odd });
    }
    this.deck = shuffle(deck, this.rng);
    this.deckIdx = 0;

    this.people = people.map(p => ({
      id: p.id, name: p.name,
      role: p.role === 'spectator' ? 'spectator' : 'player',
      removed: false, score: 0, caught: 0, survived: 0, correctVotes: 0,
    }));
    const n = this.players().length;
    if (n < 3 || n > 10)
      throw new Error('اللعبة محتاجة من 3 لـ10 لاعبين');

    this.round = 0;
    this.phase = 'answer'; // answer | discuss | vote | reveal | matchOver
    this.matchWinnerId = null;
    this.drawn = false;
    this.log = [];
    this.history = [];
    this.lastOddId = null;
    this._startRound();
  }

  person(id) { return this.people.find(p => p.id === id) || null; }
  players() { return this.people.filter(p => p.role === 'player' && !p.removed); }
  _err(error) { return { ok: false, error }; }
  _ok(events) { this.lastEvents = events; return { ok: true, events }; }

  _nextPair() {
    if (this.deckIdx >= this.deck.length) {
      shuffle(this.deck, this.rng);
      this.deckIdx = 0;
    }
    return this.deck[this.deckIdx++];
  }

  _startRound() {
    const ps = this.players();
    this.round++;
    this.pair = this._nextPair();
    // Pick the odd one — avoid the same person twice in a row when possible.
    let pool = ps.filter(p => p.id !== this.lastOddId);
    if (!pool.length) pool = ps;
    this.oddId = pool[Math.floor(this.rng() * pool.length)].id;
    this.lastOddId = this.oddId;
    this.answers = {}; // playerId -> text
    this.votes = {};   // voterId -> targetId
    this.lastResult = null;
    this.timerEndsAt = null;
    this.timerPausedMs = null;
    this.phase = 'answer';
    this.log.push(`🕵️ جولة ${this.round} من ${this.totalRounds} — كل واحد يجاوب على سؤاله… واحد بس جاه سؤال مختلف!`);
    return [{ type: 'hiddenRoundStart', round: this.round }];
  }

  _armTimer(seconds) {
    this.timerPausedMs = null;
    this.timerEndsAt = seconds > 0 ? this.now() + seconds * 1000 : null;
  }
  _clearTimer() { this.timerEndsAt = null; this.timerPausedMs = null; }

  /** Everyone answers their own question; answers stay hidden until all in. */
  answer(playerId, text) {
    if (this.phase !== 'answer') return this._err('مش وقت الإجابة دلوقتي');
    const p = this.person(playerId);
    if (!p || p.role !== 'player' || p.removed) return this._err('اللاعبين بس بيجاوبوا');
    if (playerId in this.answers) return this._err('جاوبت خلاص في الجولة دي 🔒');
    const t = String(text || '').trim().slice(0, 120);
    if (!t) return this._err('اكتب إجابتك الأول');
    this.answers[playerId] = t;
    const events = [{ type: 'hiddenAnswered', playerId }];
    if (this.players().every(x => x.id in this.answers)) events.push(...this._revealAnswers());
    return this._ok(events);
  }

  _revealAnswers() {
    this.phase = 'discuss';
    this._armTimer(this.discussSeconds);
    this.log.push('👀 الإجابات ظهرت كلها — ناقشوا: مين اللي جاه سؤال مختلف؟');
    return [{ type: 'hiddenAnswersRevealed', round: this.round }];
  }

  _startVote() {
    this.phase = 'vote';
    this.votes = {};
    this._armTimer(this.voteSeconds);
    this.log.push('🗳️ وقت التصويت — كل واحد يصوت على اللي شاكك إنه المكشوف');
    return [{ type: 'hiddenVoteStart', round: this.round }];
  }

  /** Vote for who got the different question. Locked, no self-vote. */
  vote(playerId, targetId) {
    if (this.phase !== 'vote') return this._err('مش وقت التصويت');
    const p = this.person(playerId);
    if (!p || p.role !== 'player' || p.removed) return this._err('اللاعبين بس بيصوتوا');
    const t = this.person(targetId);
    if (!t || t.role !== 'player' || t.removed) return this._err('اختار لاعب موجود');
    if (targetId === playerId) return this._err('مينفعش تصوت على نفسك');
    if (playerId in this.votes) return this._err('صوّتت خلاص في الجولة دي 🔒');
    this.votes[playerId] = targetId;
    const events = [{ type: 'hiddenVoted', playerId }];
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
    const caught = accusedId === this.oddId;
    const odd = this.person(this.oddId);
    const correctVoters = Object.keys(this.votes).filter(id => this.votes[id] === this.oddId);
    for (const id of correctVoters) {
      const v = this.person(id);
      if (v) { v.score += 50; v.correctVotes++; }
    }
    if (caught) odd.caught++;
    else { odd.score += 100; odd.survived++; }
    this.lastResult = {
      round: this.round, oddId: this.oddId, accusedId, caught,
      majorityQuestion: this.pair.majority, oddQuestion: this.pair.odd,
      counts, correctVoters,
    };
    this.history.push({
      ...this.lastResult,
      answers: { ...this.answers }, votes: { ...this.votes },
    });
    this.phase = 'reveal';
    this.log.push(caught
      ? `🚨 انكشف! ${odd.name} هو اللي جاه السؤال المختلف («${this.pair.odd}») — اللي صوتوا عليه صح خدوا +50`
      : `😎 ${odd.name} نجا واندمج! كان سؤاله «${this.pair.odd}» — خد +100${correctVoters.length ? '، واللي صوتوا عليه صح خدوا +50' : ''}`);
    return [{ type: 'hiddenReveal', ...this.lastResult }];
  }

  /** Host/display moves reveal -> next round (or match over). */
  nextRound(playerId, isHost) {
    if (this.phase !== 'reveal') return this._err('لسه الجولة مخلصتش');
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
      return this._ok([{ type: 'hiddenMatchOver', winnerId: this.matchWinnerId, drawn: this.drawn }]);
    }
    return this._ok(this._startRound());
  }

  /** Server timer expiry: discuss -> vote, vote -> resolve with votes cast. */
  expireTimer() {
    if (!this.timerEndsAt || this.now() < this.timerEndsAt)
      return { ok: false, error: 'no timer' };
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
    if (!this.timerEndsAt || this.timerPausedMs != null) return this._err('مفيش تايمر شغال يتوقف');
    this.timerPausedMs = Math.max(0, this.timerEndsAt - this.now());
    this.timerEndsAt = null;
    this.log.push('⏸️ التايمر وقف');
    return this._ok([{ type: 'hiddenTimerPaused', remainingMs: this.timerPausedMs }]);
  }
  resumeTimer(isHost) {
    if (!isHost) return this._err('الهوست بس');
    if (this.timerPausedMs == null) return this._err('التايمر مش واقف');
    this.timerEndsAt = this.now() + this.timerPausedMs;
    const ms = this.timerPausedMs;
    this.timerPausedMs = null;
    this.log.push('▶️ التايمر كمّل');
    return this._ok([{ type: 'hiddenTimerResumed', endsAt: this.timerEndsAt, ms }]);
  }

  /** Host force-advances a stuck phase. */
  hostAdvance(isHost) {
    if (!isHost) return this._err('الهوست بس');
    if (this.phase === 'answer') {
      for (const p of this.players())
        if (!(p.id in this.answers)) this.answers[p.id] = '—';
      this.log.push('⏭️ الهوست كمّل — اللي مجاوبش اتحسبت إجابته «—»');
      return this._ok(this._revealAnswers());
    }
    if (this.phase === 'discuss') return this._ok(this._startVote());
    if (this.phase === 'vote') return this._ok(this._resolveVote());
    return this._err('مفيش حاجة تتقدم دلوقتي');
  }

  removePlayer(playerId, reason = 'left') {
    const p = this.person(playerId);
    if (!p || p.removed) return this._err('not found');
    p.removed = true;
    const events = [{ type: 'hiddenPlayerLeft', playerId, name: p.name, reason }];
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
      events.push({ type: 'hiddenMatchOver', winnerId: this.matchWinnerId, drawn: this.drawn });
      return this._ok(events);
    }
    // The odd one left mid-round: the round is void — restart it fresh.
    if (playerId === this.oddId && (this.phase === 'answer' || this.phase === 'discuss' || this.phase === 'vote')) {
      this.log.push('🔁 المكشوف خرج في نص الجولة — الجولة اتلغت وبنبدأها من جديد بسؤال جديد');
      this.round--;
      events.push(...this._startRound());
      return this._ok(events);
    }
    if (this.phase === 'answer' && ps.every(x => x.id in this.answers))
      events.push(...this._revealAnswers());
    else if (this.phase === 'vote' && ps.every(x => x.id in this.votes))
      events.push(...this._resolveVote());
    return this._ok(events);
  }

  _report() {
    const nameOf = id => (this.person(id) || {}).name || '';
    const answersOut = this.phase !== 'answer';
    const revealed = this.phase === 'reveal' || this.phase === 'matchOver';
    return {
      game: 'hidden', phase: this.phase, round: this.round, totalRounds: this.totalRounds,
      category: this.category, categoryLabel: this.categoryLabel,
      discussSeconds: this.discussSeconds, voteSeconds: this.voteSeconds,
      // Questions are secret until the reveal — never in the public report.
      majorityQuestion: revealed && this.lastResult ? this.lastResult.majorityQuestion : null,
      oddQuestion: revealed && this.lastResult ? this.lastResult.oddQuestion : null,
      oddId: revealed && this.lastResult ? this.lastResult.oddId : null,
      answers: answersOut ? { ...this.answers } : {},
      answeredIds: Object.keys(this.answers),
      votes: revealed ? { ...this.votes } : {},
      votedIds: Object.keys(this.votes),
      timerEndsAt: this.timerEndsAt, timerPausedMs: this.timerPausedMs, serverNow: this.now(),
      players: this.players().map(p => ({
        id: p.id, name: p.name, score: p.score,
        caught: p.caught, survived: p.survived, correctVotes: p.correctVotes,
      })),
      spectators: this.people.filter(p => p.role === 'spectator' && !p.removed).map(p => p.name),
      lastResult: revealed ? this.lastResult : null,
      history: this.history.slice(-10).map(h => ({
        round: h.round, oddName: nameOf(h.oddId),
        accusedName: h.accusedId ? nameOf(h.accusedId) : null, caught: h.caught,
        majorityQuestion: h.majorityQuestion, oddQuestion: h.oddQuestion,
        answers: Object.entries(h.answers).map(([id, text]) => ({ name: nameOf(id), text })),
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
    // Your own question only — the odd one sees theirs, everyone else sees
    // the majority one, spectators see nothing until the reveal.
    st.yourQuestion = (p && p.role === 'player' && !p.removed && this.phase !== 'matchOver')
      ? (playerId === this.oddId ? this.pair.odd : this.pair.majority)
      : null;
    st.yourAnswer = this.answers[playerId] ?? null;
    st.yourVote = this.votes[playerId] ?? null;
    return st;
  }
}

module.exports = { HiddenGame, BANK, CATEGORIES };
