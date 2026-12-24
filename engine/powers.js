'use strict';
/**
 * ⚡ مود القوى السرية — optional secret-powers mode for table games only
 * (UNO / Domino / Basra / Shayeb / Ashak cards+domino).
 *
 * Design (Maro, 24 Dec 2026):
 *  - Everyone consents in the lobby; round 1 is always clean.
 *  - After every intermediate round, players are ranked by that round's
 *    performance. 1st secretly chooses 1 of 3 large powers, 2nd chooses
 *    1 of 2 medium powers, middle ranks get a random small power, and
 *    last place gets no power but a secret one-round handicap.
 *    Ties share a level; if everyone ties, nothing is distributed.
 *    Basra teams rank by team (members share the level/handicap).
 *  - Secrecy: a player only ever sees their own options/power/handicap
 *    and their own private result. Other phones and the host display
 *    only learn that powers were distributed. Activation emits exactly
 *    one generic public event {type:'powerUsed', playerId} — no power
 *    name, no target, no result. Private results travel as
 *    {type:'powerResult', privateTo} events.
 *  - No accumulation: powers/handicaps expire at round end and are
 *    redistributed from the next ranking; a new match starts clean;
 *    nothing is distributed after the final round.
 *  - Balance: large = once per round, medium = twice per round or once
 *    per lap, small = once per lap. A lap = every active player has
 *    completed a turn. Information powers work any time; action powers
 *    only on the owner's turn; passive shields trigger by themselves.
 *
 * Catalog: data-driven, 15 powers per table game (5 large / 5 medium /
 * 5 small = 75 total), mixing secret information, actions and passive
 * shields. Every definition has a real handler below; reusable query
 * helpers (count / sample / majority / peek / swap) keep the catalog
 * expandable without touching the game engines. Engine hooks are tiny
 * and explicit (shield sets, restriction sets, bonus points).
 */

const TABLE_GAMES = ['uno', 'domino', 'basra', 'shayeb', 'ashak'];

function normalizePowersOptions(prev, patch) {
  const o = { ...(prev || {}), ...(patch || {}) };
  return { powersEnabled: !!o.powersEnabled };
}

/* ------------------------------------------------------------------ *
 * Catalog definitions. use: 'round1' | 'round2' | 'lap'.
 * params: { target, item, choice:{type:'number'|'select',...} }
 * ------------------------------------------------------------------ */
const P = (id, level, kind, use, params, nameAr, nameEn, descAr, descEn, extra = {}) =>
  ({ id, level, kind, use, params: params || {}, nameAr, nameEn, descAr, descEn, ...extra });
const T = { target: true };
const I = { item: true };
const TI = { target: true, item: true };
const numChoice = (min, max, labelAr, labelEn, def) =>
  ({ choice: { type: 'number', min, max, labelAr, labelEn, default: def } });
const endChoice = { choice: { type: 'select', labelAr: 'الطرف', labelEn: 'End', default: 'left',
  options: [{ value: 'left', labelAr: 'الشمال', labelEn: 'Left' },
            { value: 'right', labelAr: 'اليمين', labelEn: 'Right' }] } };

const CATALOG = {
  uno: [
    // large
    P('unoWildSense', 'large', 'info', 'round1', T, 'حس الوايلد', 'Wild Sense',
      'اعرف لاعب مختار معاه كام كارت وايلد، من غير ما تعرف ايه هم.', 'Learn how many wild cards a chosen player holds, not which ones.'),
    P('unoPeekTop3', 'large', 'info', 'round1', {}, 'كشف الكومة', 'Peek the Pile',
      'شوف أعلى 3 كروت في كومة السحب بالترتيب.', 'See the top 3 cards of the draw pile, in order.'),
    P('unoStackShield', 'large', 'passive', 'round1', {}, 'درع الستاك', 'Stack Shield',
      'سلبي: أول ستاك سحب يقع عليك يتقسم للنص (تقريب لفوق).', 'Passive: the next draw stack that lands on you is halved (rounded up).'),
    P('unoDrawTwoKeepOne', 'large', 'action', 'round1', {}, 'اسحب واختار', 'Draw Two, Keep One',
      'في دورك: اسحب كارتين في السر، احتفظ بواحد ورجّع التاني تحت الكومة.', 'On your turn: secretly draw two cards, keep one and bury the other under the pile.'),
    P('unoSwapRandom', 'large', 'action', 'round1', T, 'تبديل عشوائي', 'Random Swap',
      'في دورك: بدّل كارت عشوائي من إيدك مع كارت عشوائي من إيد لاعب مختار.', 'On your turn: swap a random card from your hand with a random card from a chosen player.'),
    // medium
    P('unoColorCounts', 'medium', 'info', 'lap', T, 'عداد الألوان', 'Color Counter',
      'اعرف توزيع ألوان إيد لاعب مختار (والوايلد لوحده).', 'Learn the color breakdown of a chosen player’s hand (wilds counted separately).'),
    P('unoDrawCardCount', 'medium', 'info', 'round2', T, 'حس السحب', 'Draw Sense',
      'اعرف لاعب مختار معاه كام كارت سحب (+2/+4/+6/+10 ووايلد ريفيرس).', 'Learn how many draw cards (+2/+4/+6/+10 and Wild Reverse) a chosen player holds.'),
    P('unoDiscardOne', 'medium', 'action', 'round2', I, 'تخلّص من كارت', 'Shed a Card',
      'في دورك: ادفن كارت من إيدك تحت كومة السحب (لازم يفضل معاك كارتين على الأقل).', 'On your turn: bury one card from your hand under the draw pile (you must keep at least two).'),
    P('unoCatchShield', 'medium', 'passive', 'lap', {}, 'درع الكاتش', 'Catch Shield',
      'سلبي: أول مرة حد يمسكك ناسي تقول UNO، الدرع يلغي الكاتش.', 'Passive: the first time someone catches you forgetting UNO, the shield cancels the catch.'),
    P('unoMajorityColor', 'medium', 'info', 'lap', T, 'لون الأغلبية', 'Majority Color',
      'اعرف أكتر لون موجود في إيد لاعب مختار وعدده.', 'Learn the most common color in a chosen player’s hand and its count.'),
    // small
    P('unoTopDrawColor', 'small', 'info', 'lap', {}, 'لون اللي جاي', 'Next Color',
      'اعرف لون أعلى كارت في كومة السحب (أو إنه وايلد).', 'Learn the color of the top draw-pile card (or that it is wild).'),
    P('unoControlCount', 'small', 'info', 'lap', T, 'حس التحكم', 'Control Sense',
      'اعرف لاعب مختار معاه كام كارت تخطي/عكس/تخطي الكل.', 'Learn how many Skip/Reverse/Skip-Everyone cards a chosen player holds.'),
    P('unoPlayableCount', 'small', 'info', 'lap', T, 'عداد اللعب', 'Playable Counter',
      'اعرف كام كارت في إيد لاعب مختار ينفع يتلعب دلوقتي، من غير ما تعرف ايه هم.', 'Learn how many cards in a chosen player’s hand are playable right now, not which.'),
    P('unoBuryTopCard', 'small', 'action', 'lap', {}, 'ادفن اللي جاي', 'Bury the Top Card',
      'في دورك: انقل أعلى كارت في كومة السحب لتحتها.', 'On your turn: move the top card of the draw pile to the bottom.'),
    P('unoRouletteShield', 'small', 'passive', 'lap', {}, 'درع الروليت', 'Roulette Shield',
      'سلبي: روليت الألوان عليك يقف بعد 3 كروت بالكتير.', 'Passive: Color Roulette against you stops after at most 3 cards.'),
  ],
  domino: [
    // large
    P('domPeekBoneyard3', 'large', 'info', 'round1', {}, 'كشف اللي على جنب', 'Peek the Boneyard',
      'شوف أعلى 3 بلاطات في اللي على جنب بالترتيب.', 'See the top 3 boneyard tiles, in order.'),
    P('domSwapBoneyard', 'large', 'action', 'round1', I, 'تبديل مع اللي على جنب', 'Swap with the Boneyard',
      'في دورك: بدّل بلاطة من إيدك مع أعلى بلاطة على جنب.', 'On your turn: swap one of your tiles with the top boneyard tile.'),
    P('domCloseEnd', 'large', 'action', 'round1', endChoice, 'اقفل طرف', 'Close an End',
      'في دورك: اقفل طرف مختار على خصومك لحد آخر اللفة (انت تقدر تلعب عليه).', 'On your turn: close a chosen end to your opponents until the lap ends (you may still play there).'),
    P('domPipsHeaviest', 'large', 'info', 'round1', T, 'ميزان الخصم', 'Opponent’s Weight',
      'اعرف مجموع نقط إيد لاعب مختار وأتقل بلاطة عنده.', 'Learn a chosen player’s total hand pips and their heaviest tile.'),
    P('domDoubleHunter', 'large', 'info', 'round1', numChoice(0, 6, 'رقم الدبل', 'Double number', 6),
      'صياد الدبل', 'Double Hunter',
      'اختار رقم واعرف الدبل بتاعه مع مين، ولا على جنب، ولا اتلعب.', 'Pick a number and learn who holds its double — or whether it is in the boneyard or already played.'),
    // medium
    P('domNumberCount', 'medium', 'info', 'lap',
      { target: true, ...numChoice(0, 6, 'الرقم', 'Number', 6) }, 'عداد الرقم', 'Number Counter',
      'اعرف لاعب مختار معاه كام بلاطة فيها الرقم اللي تختاره.', 'Learn how many tiles containing your chosen number a player holds.'),
    P('domLightestTile', 'medium', 'info', 'round2', T, 'أخف بلاطة', 'Lightest Tile',
      'اعرف أخف بلاطة في إيد لاعب مختار.', 'Learn the lightest tile in a chosen player’s hand.'),
    P('domSwapRandomTile', 'medium', 'action', 'round2', T, 'تبديل بلاطة عشوائي', 'Random Tile Swap',
      'في دورك: بدّل بلاطة عشوائية من إيدك مع بلاطة عشوائية من لاعب مختار.', 'On your turn: swap a random tile of yours with a random tile from a chosen player.'),
    P('domPeekBoneyard1', 'medium', 'info', 'lap', {}, 'لمحة اللي على جنب', 'Boneyard Glimpse',
      'شوف أعلى بلاطة على جنب.', 'See the top boneyard tile.'),
    P('domPassShield', 'medium', 'passive', 'lap', {}, 'درع التعدية', 'Pass Shield',
      'سلبي: مرة كل لفة تقدر تعدّي دورك حتى لو لسه في بلاطات على جنب تسحب منها.', 'Passive: once per lap you may pass even while the boneyard still has tiles to draw.'),
    // small
    P('domDoublesCount', 'small', 'info', 'lap', T, 'عداد الدبلات', 'Doubles Counter',
      'اعرف لاعب مختار معاه كام دبل.', 'Learn how many doubles a chosen player holds.'),
    P('domEndMatchCount', 'small', 'info', 'lap', T, 'عداد الطرفين', 'End-Match Counter',
      'اعرف كام بلاطة في إيد لاعب مختار تنفع على أي طرف مفتوح دلوقتي.', 'Learn how many tiles in a chosen player’s hand match either open end right now.'),
    P('domHeaviestPips', 'small', 'info', 'lap', T, 'أتقل وزن', 'Heaviest Weight',
      'اعرف وزن أتقل بلاطة عند لاعب مختار من غير ما تعرف هي ايه.', 'Learn the pip weight of a chosen player’s heaviest tile, not which tile it is.'),
    P('domShuffleBoneyard', 'small', 'action', 'lap', {}, 'اخلط اللي على جنب', 'Shuffle the Boneyard',
      'في دورك: اخلط بلاطات اللي على جنب من جديد.', 'On your turn: reshuffle the boneyard tiles.'),
    P('domBuryBoneyardTop', 'small', 'action', 'lap', {}, 'ادفن اللي جاية', 'Bury the Next Tile',
      'في دورك: انقل أعلى بلاطة على جنب لتحت خالص.', 'On your turn: move the top boneyard tile to the very bottom.'),
  ],
  basra: [
    // large
    P('basGlimpseHand2', 'large', 'info', 'round1', T, 'لمحة إيد', 'Hand Glimpse',
      'شوف كارتين عشوائيين من إيد لاعب مختار.', 'See two random cards from a chosen player’s hand.'),
    P('basCaptureBonus', 'large', 'passive', 'round1', {}, 'مكافأة الأكلة', 'Capture Bonus',
      'سلبي: أول أكلة تعملها في الراوند تاخد +5 نقط زيادة.', 'Passive: your first capture this round earns +5 bonus points.'),
    P('basSwapDeck', 'large', 'action', 'round1', I, 'تبديل مع الكومة', 'Swap with the Deck',
      'في دورك: بدّل كارت من إيدك مع أعلى كارت في الكومة.', 'On your turn: swap one of your cards with the top card of the deck.'),
    P('basJackKoomiSense', 'large', 'info', 'round1', T, 'حس الولد والكومي', 'Jack & Koomi Sense',
      'اعرف لاعب مختار معاه كام ولد وكام كومي (7 ديناري).', 'Learn how many Jacks and how many Koomi (7 of Diamonds) a chosen player holds.'),
    P('basBasraShield', 'large', 'passive', 'round1', {}, 'درع البصرة', 'Basra Shield',
      'سلبي: أول بصرة يعملها خصم في الراوند متتحسبش له +10.', 'Passive: the first Basra an opponent makes this round does not earn them the +10.'),
    // medium
    P('basPeekDeck2', 'medium', 'info', 'lap', {}, 'كشف الكومة', 'Peek the Deck',
      'شوف أعلى كارتين في الكومة بالترتيب.', 'See the top two cards of the deck, in order.'),
    P('basAceJackCount', 'medium', 'info', 'round2', T, 'عداد الآص والولد', 'Ace & Jack Counter',
      'اعرف لاعب مختار معاه كام آص وكام ولد.', 'Learn how many Aces and Jacks a chosen player holds.'),
    P('basCapturedValue', 'medium', 'info', 'lap', T, 'قيمة الأكلة الحالية', 'Current Capture Value',
      'اعرف قيمة اللي أكله لاعب مختار (أو فريقه) لحد دلوقتي: كروت ونقط مميزة وبصرات.', 'Learn the current captured value of a chosen player (or their team): cards, special points and Basras.'),
    P('basBigCaptureBonus', 'medium', 'passive', 'round2', {}, 'مكافأة الأكلة الكبيرة', 'Big Capture Bonus',
      'سلبي: أول أكلة تاخد فيها 3 كروت أو أكتر من الأرض تاخد +3 نقط زيادة.', 'Passive: the first capture taking 3+ table cards earns +3 bonus points.'),
    P('basSwapRandomHand', 'medium', 'action', 'round2', T, 'تبديل كارت عشوائي', 'Random Card Swap',
      'في دورك: بدّل كارت عشوائي من إيدك مع كارت عشوائي من لاعب مختار.', 'On your turn: swap a random card of yours with a random card from a chosen player.'),
    // small
    P('basPeekDeck1', 'small', 'info', 'lap', {}, 'لمحة الكومة', 'Deck Glimpse',
      'شوف أعلى كارت في الكومة.', 'See the top card of the deck.'),
    P('basFaceCount', 'small', 'info', 'lap', T, 'عداد الوشوش', 'Face-Card Counter',
      'اعرف لاعب مختار معاه كام كارت وش (ولد/بنت/شايب).', 'Learn how many face cards (Jack/Queen/King) a chosen player holds.'),
    P('basSpecialCount', 'small', 'info', 'lap', T, 'حس النقط', 'Points Sense',
      'اعرف لاعب مختار معاه كام كارت بنقط (آص/ولد/2 تريفل/10 ديناري).', 'Learn how many point cards (Ace/Jack/2 of Clubs/10 of Diamonds) a chosen player holds.'),
    P('basBuryDeckTop', 'small', 'action', 'lap', {}, 'ادفن اللي جاي', 'Bury the Next Card',
      'في دورك: انقل أعلى كارت في الكومة لتحتها.', 'On your turn: move the top deck card to the bottom.'),
    P('basTablePotential', 'small', 'info', 'lap', {}, 'حس الأرض', 'Table Sense',
      'اعرف أكبر أكلة ممكنة من إيدك على الأرض دلوقتي، وهل فيها بصرة ولا لأ.', 'Learn the biggest capture your hand can make on the current table, and whether it is a Basra.'),
  ],
  shayeb: [
    // large
    P('shyShayebSense', 'large', 'info', 'round1', T, 'حس الشايب', 'Shayeb Sense',
      'اعرف هل الشايب (شايب الكبة) عند لاعب مختار ولا لأ.', 'Learn whether a chosen player holds the Shayeb (King of Hearts).'),
    P('shyPeekPosition', 'large', 'info', 'round1',
      { target: true, ...numChoice(0, 20, 'مكان الكارت (من 0)', 'Card position (from 0)', 0) },
      'كشف مكان', 'Peek a Position',
      'في دورك قبل السحب: اختار مكان في مروحة اللي بتسحب منه وشوف الكارت اللي فيه، والمروحة تفضل ثابتة لسحبتك.', 'On your turn before drawing: pick a position in your draw source’s fan and see that card; the fan stays locked for your draw.',
      { requiresTurn: true }),
    P('shyExtraDraw', 'large', 'action', 'round1', {}, 'سحبة تانية', 'Second Draw',
      'في دورك قبل ما تسحب: بعد سحبتك العادية تسحب مرة كمان بدل ما الدور يعدي.', 'On your turn before drawing: after your normal draw you draw once more instead of passing the turn.'),
    P('shyDrawFromAny', 'large', 'action', 'round1', T, 'اسحب من أي حد', 'Draw from Anyone',
      'في دورك: سحبتك المرة دي من لاعب تختاره بدل اللي قبلك.', 'On your turn: draw from a player you choose instead of the player before you.'),
    P('shySafeDrawShield', 'large', 'passive', 'round1', {}, 'درع السحبة', 'Safe-Draw Shield',
      'سلبي: أول مرة تسحب الشايب نفسه، يرجع مكانه وتسحب كارت تاني بدلاً منه (لو في بديل).', 'Passive: the first time you draw the Shayeb itself, it goes back and you draw another card instead (if an alternative exists).'),
    // medium
    P('shyRankCount', 'medium', 'info', 'lap',
      { target: true, ...numChoice(1, 13, 'رقم الكارت (1=آص، 13=شايب)', 'Rank (1=Ace, 13=King)', 13) },
      'عداد الرقم', 'Rank Counter',
      'اعرف لاعب مختار معاه كام كارت من الرقم اللي تختاره.', 'Learn how many cards of your chosen rank a player holds.'),
    P('shyDangerSense', 'medium', 'info', 'lap', {}, 'حس الخطر', 'Danger Sense',
      'في دورك: اعرف هل اللي هتسحب منه معاه الشايب ولا لأ، من غير ما تعرف مكانه.', 'On your turn: learn whether your draw source holds the Shayeb, not where it is.',
      { requiresTurn: true }),
    P('shyGlimpseRandom', 'medium', 'info', 'round2', T, 'لمحة كارت', 'Card Glimpse',
      'شوف كارت عشوائي واحد من إيد لاعب مختار.', 'See one random card from a chosen player’s hand.'),
    P('shySwapChosenRandom', 'medium', 'action', 'round2', TI, 'بدّل وجرّب حظك', 'Swap and Gamble',
      'في دورك: بدّل كارت تختاره من إيدك مع كارت عشوائي من لاعب مختار، والأزواج تترمي كالعادة.', 'On your turn: swap a chosen card of yours with a random card from a chosen player; pairs are thrown as usual.'),
    P('shyPairBonus', 'medium', 'passive', 'round2', {}, 'مكافأة الزوج', 'Pair Bonus',
      'سلبي: أول زوج ترميه بعد تفعيل الدرع يديك +10 نقط في الراوند.', 'Passive: the first pair you throw earns +10 round points.'),
    // small
    P('shySuitMajority', 'small', 'info', 'lap', T, 'نوع الأغلبية', 'Majority Suit',
      'اعرف أكتر نوع (هارت/ديناري/تريفل/بستوني) في إيد لاعب مختار وعدده.', 'Learn the most common suit in a chosen player’s hand and its count.'),
    P('shyRedBlackCount', 'small', 'info', 'lap', T, 'أحمر ولا أسود', 'Red or Black',
      'اعرف لاعب مختار معاه كام كارت أحمر وكام أسود.', 'Learn how many red and black cards a chosen player holds.'),
    P('shyFaceCount', 'small', 'info', 'lap', T, 'عداد الوشوش', 'Face-Card Counter',
      'اعرف لاعب مختار معاه كام كارت وش (ولد/بنت/شايب).', 'Learn how many face cards (Jack/Queen/King) a chosen player holds.'),
    P('shySafePositionSense', 'small', 'info', 'lap',
      { target: true, ...numChoice(0, 20, 'مكان الكارت (من 0)', 'Card position (from 0)', 0) },
      'حس المكان الآمن', 'Safe-Position Sense',
      'في دورك قبل السحب: اختار مكان في مروحة اللي بتسحب منه واعرف بس هل الكارت ده الشايب ولا لأ، والمروحة تفضل ثابتة لسحبتك.', 'On your turn before drawing: pick a position in your draw source’s fan and learn only whether that card is the Shayeb; the fan stays locked for your draw.',
      { requiresTurn: true }),
    P('shySingletonCount', 'small', 'info', 'lap', T, 'عداد الوحيدين', 'Singleton Counter',
      'اعرف لاعب مختار معاه كام رقم وحيد مستني زوجه.', 'Learn how many lone ranks a chosen player holds, each waiting for its pair.'),
  ],
  ashak: [
    // large
    P('ashTruthSense', 'large', 'info', 'round1', {}, 'حس الحقيقة', 'Truth Sense',
      'اعرف هل آخر رمية كانت صادقة ولا كدب، من غير ما تعرف هي ايه.', 'Learn whether the last throw was honest or a lie, not what it was.'),
    P('ashGlimpseLastThrow', 'large', 'info', 'round1', {}, 'لمحة الرمية', 'Throw Glimpse',
      'شوف حاجة عشوائية واحدة من آخر رمية مقلوبة.', 'See one random item from the last face-down throw.'),
    P('ashChallengeShield', 'large', 'passive', 'round1', {}, 'درع التحدي', 'Challenge Shield',
      'سلبي: لو قلت أشك وطلعت غلط، تشيل نص الكومة بس والباقي يتشال من اللعبة.', 'Passive: if you challenge and are wrong, you take only half the pile and the rest leaves the game.'),
    P('ashGlimpseHand2', 'large', 'info', 'round1', T, 'لمحة إيد', 'Hand Glimpse',
      'شوف حاجتين عشوائيتين من إيد لاعب مختار.', 'See two random items from a chosen player’s hand.'),
    P('ashPileCut', 'large', 'action', 'round1', {}, 'قص الكومة', 'Cut the Pile',
      'في دورك: شيل نص الكومة القديم نهائياً (آخر رمية تفضل زي ما هي).', 'On your turn: permanently remove the older half of the pile (the last throw stays untouched).'),
    // medium
    P('ashHonestInHand', 'medium', 'info', 'lap', T, 'عداد الصادق', 'Honest Counter',
      'اعرف لاعب مختار معاه كام حاجة صادقة على الإعلان الحالي.', 'Learn how many items matching the current claim a chosen player holds.'),
    P('ashHonestInPile', 'medium', 'info', 'round2', {}, 'صادق الكومة', 'Honest in the Pile',
      'اعرف كام حاجة صادقة على الإعلان الحالي مستخبية في الكومة كلها.', 'Learn how many items matching the current claim are hidden in the whole pile.'),
    P('ashFreePass', 'medium', 'passive', 'lap', {}, 'تعدية حرة', 'Free Pass',
      'سلبي: مرة كل لفة تقدر تعدّي دورك حتى لو التعدية ممنوعة بعد رفض تصويت موت الكومة.', 'Passive: once per lap you may pass even when passing is locked after a rejected pile-death vote.'),
    P('ashMajorityClaim', 'medium', 'info', 'lap', T, 'أغلب إعلان', 'Majority Claim',
      'اعرف أكتر رقم/إعلان يقدر لاعب مختار يرمي عليه بصدق وعدد اللي معاه منه.', 'Learn the claim a chosen player can throw most honestly, and how many they hold for it.'),
    P('ashReducePenalty', 'medium', 'passive', 'round2', {}, 'تخفيف العقوبة', 'Penalty Reducer',
      'سلبي: لو قلت أشك وطلعت غلط، 3 حاجات من الكومة تتشال قبل ما تشيل الباقي.', 'Passive: if you challenge and are wrong, 3 pile items are removed before you take the rest.'),
    // small
    P('ashLastThrowHonestCount', 'small', 'info', 'lap', {}, 'صادق الرمية', 'Honest in the Throw',
      'اعرف كام حاجة صادقة في آخر رمية، من غير ما تعرف هي ايه.', 'Learn how many items in the last throw are honest, not which ones.'),
    P('ashHasHonest', 'small', 'info', 'lap', T, 'معاه صادق؟', 'Holding Honest?',
      'اعرف بس هل لاعب مختار معاه أي حاجة صادقة على الإعلان الحالي ولا لأ.', 'Learn only whether a chosen player holds anything matching the current claim.'),
    P('ashPileHonestMajority', 'small', 'info', 'lap', {}, 'أغلبية الكومة', 'Pile Majority',
      'اعرف هل الصادق هو الأغلبية في الكومة ولا الكدب أكتر.', 'Learn whether honest items are the majority of the pile or lies outnumber them.'),
    P('ashGlimpseHand1', 'small', 'info', 'lap', T, 'لمحة واحدة', 'Single Glimpse',
      'شوف حاجة عشوائية واحدة من إيد لاعب مختار.', 'See one random item from a chosen player’s hand.'),
    P('ashDiscardToPile', 'small', 'action', 'lap', I, 'زوّد الكومة في السر', 'Feed the Pile',
      'في دورك والكومة شغالة: حط حاجة من إيدك مقلوبة في الكومة من غير ما تغير الإعلان أو آخر رمية (لازم يفضل معاك 3 على الأقل).', 'On your turn while a pile is live: slip one of your items face-down into the pile without changing the claim or last throw (keep at least 3).'),
  ],
};

const HANDICAPS = {
  uno: { id: 'unoPlusThree', nameAr: 'عبء البداية', nameEn: 'Heavy Start',
    descAr: 'إعاقة سرية: تبدأ الراوند بـ3 كروت زيادة فوق إيدك.', descEn: 'Secret handicap: you start the round with 3 extra cards.' },
  domino: { id: 'domNoDoublesFirstLap', nameAr: 'ممنوع الدبل', nameEn: 'No Doubles',
    descAr: 'إعاقة سرية: ممنوع تلعب أي دبل في أول لفة من الراوند.', descEn: 'Secret handicap: you cannot play any double during the first lap.' },
  basra: { id: 'basShortFirstDeal', nameAr: 'إيد قصيرة', nameEn: 'Short Hand',
    descAr: 'إعاقة سرية: أول توزيعة في الراوند تاخد 3 كروت بدل 4.', descEn: 'Secret handicap: your first deal this round is 3 cards instead of 4.' },
  shayeb: { id: 'shyHoldFirstPair', nameAr: 'زوج محبوس', nameEn: 'Held Pair',
    descAr: 'إعاقة سرية: أول زوج عندك مبيترميش إلا بعد أول دور ليك.', descEn: 'Secret handicap: your first pair is not thrown until after your first turn.' },
  ashak: { id: 'ashNoChallengeFirstLap', nameAr: 'ممنوع الأشك', nameEn: 'No Challenge',
    descAr: 'إعاقة سرية: ممنوع تقول أشك في أول لفة من الراوند.', descEn: 'Secret handicap: you cannot challenge during the first lap.' },
};

/* ------------------------------------------------------------------ *
 * Labels + reusable query helpers
 * ------------------------------------------------------------------ */
const UNO_COLORS = { red: ['أحمر', 'Red'], yellow: ['أصفر', 'Yellow'], green: ['أخضر', 'Green'], blue: ['أزرق', 'Blue'] };
const UNO_KINDS = {
  num: ['', ''], skip: ['تخطي', 'Skip'], reverse: ['عكس', 'Reverse'], draw2: ['+2', '+2'],
  draw4c: ['+4', '+4'], skipAll: ['تخطي الكل', 'Skip Everyone'], discardAll: ['ارمي اللون كله', 'Discard All'],
  wildRev4: ['وايلد عكس +4', 'Wild Reverse +4'], roulette: ['روليت الألوان', 'Color Roulette'],
  wild6: ['وايلد +6', 'Wild +6'], wild10: ['وايلد +10', 'Wild +10'],
};
function unoLabel(card, lang = 'ar') {
  if (!card) return lang === 'en' ? 'nothing' : 'مفيش';
  const i = lang === 'en' ? 1 : 0;
  const kind = card.kind === 'num' ? String(card.value) : (UNO_KINDS[card.kind] || [card.kind, card.kind])[i];
  const color = card.color ? UNO_COLORS[card.color][i] : (lang === 'en' ? 'Wild' : 'وايلد');
  return card.kind === 'num' ? `${kind} ${color}` : `${color} ${kind}`.trim();
}
const SUIT_LABELS = { hearts: ['هارت ♥', 'Hearts ♥'], diamonds: ['ديناري ♦', 'Diamonds ♦'],
  clubs: ['تريفل ♣', 'Clubs ♣'], spades: ['بستوني ♠', 'Spades ♠'] };
const RANK_LABELS = { 1: ['آص', 'Ace'], 11: ['ولد', 'Jack'], 12: ['بنت', 'Queen'], 13: ['شايب', 'King'] };
function stdLabel(card, lang = 'ar') {
  if (!card) return lang === 'en' ? 'nothing' : 'مفيش';
  const i = lang === 'en' ? 1 : 0;
  const rank = RANK_LABELS[card.rank] ? RANK_LABELS[card.rank][i] : String(card.rank);
  return `${rank} ${SUIT_LABELS[card.suit][i]}`;
}
const tileLabel = t => (t ? `[${t.a}|${t.b}]` : '—');
function ashakLabel(engine, item, lang = 'ar') {
  return engine.mode === 'domino' ? tileLabel(item) : stdLabel(item, lang);
}
const R = (ar, en, data) => ({ ok: true, ar, en, data });
const fail = (ar, en) => ({ ok: false, error: ar, errorAr: ar, errorEn: en });
const countWhere = (arr, fn) => (arr || []).filter(fn).length;
function sample(arr, n, rng) {
  const copy = [...(arr || [])];
  const out = [];
  while (copy.length && out.length < n) out.push(copy.splice(Math.floor(rng() * copy.length), 1)[0]);
  return out;
}
function majorityOf(values) {
  const counts = new Map();
  for (const v of values) counts.set(v, (counts.get(v) || 0) + 1);
  let best = null;
  for (const [value, count] of counts) if (!best || count > best.count) best = { value, count };
  return best;
}
function topOf(pile, n) { return (pile || []).slice(-n).reverse(); } // top first
function buryTop(pile) { if (!pile || pile.length < 2) return false; pile.unshift(pile.pop()); return true; }
function swapRandomItems(a, b, rng) {
  if (!a.length || !b.length) return false;
  const i = Math.floor(rng() * a.length), j = Math.floor(rng() * b.length);
  [a[i], b[j]] = [b[j], a[i]];
  return true;
}
const peopleOf = engine => engine.people || engine.players || [];
const playerOf = (engine, id) => peopleOf(engine).find(p => p.id === id);
const isShayebCard = c => c && c.rank === 13 && c.suit === 'hearts';
const basraCardPoints = c => (c.rank === 10 && c.suit === 'diamonds') ? 3
  : (c.rank === 2 && c.suit === 'clubs') ? 2 : (c.rank === 1 || c.rank === 11) ? 1 : 0;
const unoCardPoints = c => c.kind === 'num' ? c.value
  : ['skip', 'reverse', 'draw2'].includes(c.kind) ? 20
  : ['draw4c', 'skipAll', 'discardAll'].includes(c.kind) ? 30 : 50;

/* ------------------------------------------------------------------ *
 * Handlers. ctx: { system, game, engine, player, target, params, rng }
 * Return R(ar,en) on success (consume), fail(ar,en) to refuse without
 * consuming. extraEvents are public engine events (e.g. pair throws).
 * ------------------------------------------------------------------ */
const HANDLERS = {
  /* ---- UNO ---- */
  unoWildSense: ({ target }) => {
    const n = countWhere(target.hand, c => !c.color);
    return R(`⚡ ${target.name} معاه ${n} كارت وايلد.`, `⚡ ${target.name} holds ${n} wild card(s).`, { count: n });
  },
  unoPeekTop3: ({ engine }) => {
    const cards = topOf(engine.drawPile, 3);
    if (!cards.length) return fail('كومة السحب فاضية.', 'The draw pile is empty.');
    return R(`⚡ أعلى الكومة: ${cards.map(c => unoLabel(c)).join(' ← ')}`,
      `⚡ Top of the pile: ${cards.map(c => unoLabel(c, 'en')).join(' ← ')}`, { cards: cards.map(c => c.id) });
  },
  unoDrawTwoKeepOne: ({ engine, player }) => {
    if (engine.drawPile.length < 2 && engine.reshuffle) engine.reshuffle([]);
    if (engine.drawPile.length < 2) return fail('مفيش كروت كفاية في الكومة.', 'Not enough cards in the draw pile.');
    const items = [engine.drawPile.pop(), engine.drawPile.pop()];
    return { ...R('⚡ اختار كارت تحتفظ بيه من تلفونك.', '⚡ Pick one card to keep on your phone.'),
      pendingPick: { items } };
  },
  unoSwapRandom: ({ player, target, rng }) => {
    if (!swapRandomItems(player.hand, target.hand, rng))
      return fail('لازم يكون في كروت في الإيدين عشان التبديل.', 'Both hands need cards to swap.');
    return R(`⚡ بدّلت كارت عشوائي مع ${target.name}.`, `⚡ You swapped a random card with ${target.name}.`);
  },
  unoColorCounts: ({ target }) => {
    const counts = { red: 0, yellow: 0, green: 0, blue: 0, wild: 0 };
    for (const c of target.hand) counts[c.color || 'wild']++;
    return R(`⚡ ألوان ${target.name}: أحمر ${counts.red} · أصفر ${counts.yellow} · أخضر ${counts.green} · أزرق ${counts.blue} · وايلد ${counts.wild}.`,
      `⚡ ${target.name}’s colors: Red ${counts.red} · Yellow ${counts.yellow} · Green ${counts.green} · Blue ${counts.blue} · Wild ${counts.wild}.`, counts);
  },
  unoDrawCardCount: ({ target }) => {
    const n = countWhere(target.hand, c => ['draw2', 'draw4c', 'wildRev4', 'wild6', 'wild10'].includes(c.kind));
    return R(`⚡ ${target.name} معاه ${n} كارت سحب.`, `⚡ ${target.name} holds ${n} draw card(s).`, { count: n });
  },
  unoDiscardOne: ({ engine, player, params }) => {
    if (player.hand.length <= 2) return fail('لازم يفضل معاك كارتين على الأقل بعد التخلص.', 'You must keep at least two cards after shedding.');
    const i = player.hand.findIndex(c => c.id === params.itemId);
    if (i < 0) return fail('الكارت ده مش في إيدك.', 'That card is not in your hand.');
    const [card] = player.hand.splice(i, 1);
    engine.drawPile.unshift(card);
    return R(`⚡ دفنت ${unoLabel(card)} تحت الكومة.`, `⚡ You buried ${unoLabel(card, 'en')} under the pile.`);
  },
  unoMajorityColor: ({ target }) => {
    const best = majorityOf(target.hand.filter(c => c.color).map(c => c.color));
    if (!best) return R(`⚡ ${target.name} معاه وايلد بس، مفيش لون غالب.`, `⚡ ${target.name} holds only wilds — no majority color.`, { color: null, count: 0 });
    return R(`⚡ أكتر لون عند ${target.name} هو ${UNO_COLORS[best.value][0]} (${best.count}).`,
      `⚡ ${target.name}’s majority color is ${UNO_COLORS[best.value][1]} (${best.count}).`, best);
  },
  unoTopDrawColor: ({ engine }) => {
    const top = engine.drawPile[engine.drawPile.length - 1];
    if (!top) return fail('كومة السحب فاضية.', 'The draw pile is empty.');
    return top.color
      ? R(`⚡ أعلى كارت في الكومة لونه ${UNO_COLORS[top.color][0]}.`, `⚡ The top draw card is ${UNO_COLORS[top.color][1]}.`, { color: top.color })
      : R('⚡ أعلى كارت في الكومة وايلد.', '⚡ The top draw card is wild.', { color: null });
  },
  unoControlCount: ({ target }) => {
    const n = countWhere(target.hand, c => ['skip', 'reverse', 'skipAll'].includes(c.kind));
    return R(`⚡ ${target.name} معاه ${n} كارت تخطي/عكس.`, `⚡ ${target.name} holds ${n} Skip/Reverse card(s).`, { count: n });
  },
  unoPlayableCount: ({ engine, target }) => {
    const top = engine.topCard ? engine.topCard() : null;
    const playable = c => {
      if (engine.pendingStack)
        return ({ draw2: 2, draw4c: 4, wildRev4: 4, wild6: 6, wild10: 10 })[c.kind] >= engine.pendingStack.minValue;
      if (!c.color) return true;
      if (c.color === engine.currentColor) return true;
      if (!top) return false;
      return (c.kind === 'num' && top.kind === 'num' && c.value === top.value)
        || (c.kind !== 'num' && c.kind === top.kind);
    };
    const n = countWhere(target.hand, playable);
    return R(`⚡ ${target.name} عنده ${n} كارت ينفع يتلعب دلوقتي.`,
      `⚡ ${target.name} has ${n} currently playable card(s).`, { count: n });
  },
  unoBuryTopCard: ({ engine }) => buryTop(engine.drawPile)
    ? R('⚡ دفنت أعلى كارت تحت الكومة.', '⚡ You buried the top card under the pile.')
    : fail('مفيش كروت كفاية في الكومة.', 'Not enough cards in the draw pile.'),

  /* ---- Domino ---- */
  domPeekBoneyard3: ({ engine }) => {
    const tiles = topOf(engine.boneyard, 3);
    if (!tiles.length) return fail('مفيش بلاطات على جنب.', 'The boneyard is empty.');
    return R(`⚡ أعلى اللي على جنب: ${tiles.map(tileLabel).join(' ← ')}`,
      `⚡ Top of the boneyard: ${tiles.map(tileLabel).join(' ← ')}`, { tiles: tiles.map(t => t.id) });
  },
  domSwapBoneyard: ({ engine, player, params }) => {
    if (!engine.boneyard.length) return fail('مفيش بلاطات على جنب للتبديل.', 'No boneyard tiles to swap with.');
    const i = player.hand.findIndex(t => t.id === params.itemId);
    if (i < 0) return fail('البلاطة دي مش في إيدك.', 'That tile is not in your hand.');
    const mine = player.hand[i];
    player.hand[i] = engine.boneyard.pop();
    engine.boneyard.push(mine);
    return R(`⚡ بدّلت ${tileLabel(mine)} وخدت ${tileLabel(player.hand[i])}.`,
      `⚡ You swapped ${tileLabel(mine)} for ${tileLabel(player.hand[i])}.`);
  },
  domCloseEnd: ({ engine, player, params, system }) => {
    if (!engine.chain.length) return fail('لسه مفيش سلسلة عشان تقفل طرفها.', 'There is no chain yet to close an end of.');
    if (engine.powerClosedEnd && engine.powerClosedEnd.untilLap >= system.lap)
      return fail('في طرف مقفول أصلاً في اللفة دي.', 'An end is already closed this lap.');
    engine.powerClosedEnd = { end: params.choice, ownerId: player.id, untilLap: system.lap };
    return R(`⚡ قفلت طرف ${params.choice === 'left' ? 'الشمال' : 'اليمين'} على خصومك لآخر اللفة.`,
      `⚡ You closed the ${params.choice} end to your opponents until the lap ends.`);
  },
  domPipsHeaviest: ({ target }) => {
    const total = target.hand.reduce((s, t) => s + t.a + t.b, 0);
    const heaviest = [...target.hand].sort((x, y) => (y.a + y.b) - (x.a + x.b))[0] || null;
    return R(`⚡ ${target.name}: مجموع إيده ${total} نقطة، وأتقل بلاطة ${tileLabel(heaviest)}.`,
      `⚡ ${target.name}: hand total ${total} pips, heaviest tile ${tileLabel(heaviest)}.`,
      { total, heaviest: heaviest && heaviest.id });
  },
  domDoubleHunter: ({ engine, player, params }) => {
    const n = params.choice;
    const isDouble = t => t.a === n && t.b === n;
    const holder = engine.players.find(p => !p.removed && p.hand.some(isDouble));
    if (holder && holder.id === player.id)
      return R(`⚡ الدبل [${n}|${n}] معاك انت أصلاً.`, `⚡ You hold the [${n}|${n}] double yourself.`, { where: 'self' });
    if (holder)
      return R(`⚡ الدبل [${n}|${n}] مع ${holder.name}.`, `⚡ ${holder.name} holds the [${n}|${n}] double.`, { where: holder.id });
    if (engine.boneyard.some(isDouble))
      return R(`⚡ الدبل [${n}|${n}] لسه على جنب.`, `⚡ The [${n}|${n}] double is still in the boneyard.`, { where: 'boneyard' });
    if (engine.chain.some(isDouble))
      return R(`⚡ الدبل [${n}|${n}] اتلعب خلاص في السلسلة.`, `⚡ The [${n}|${n}] double is already on the chain.`, { where: 'chain' });
    return R(`⚡ الدبل [${n}|${n}] مش موجود في اللعب دلوقتي.`, `⚡ The [${n}|${n}] double is not in play right now.`, { where: 'gone' });
  },
  domNumberCount: ({ target, params }) => {
    const n = countWhere(target.hand, t => t.a === params.choice || t.b === params.choice);
    return R(`⚡ ${target.name} معاه ${n} بلاطة فيها ${params.choice}.`,
      `⚡ ${target.name} holds ${n} tile(s) containing ${params.choice}.`, { count: n });
  },
  domLightestTile: ({ target }) => {
    const lightest = [...target.hand].sort((x, y) => (x.a + x.b) - (y.a + y.b))[0] || null;
    return R(`⚡ أخف بلاطة عند ${target.name} هي ${tileLabel(lightest)}.`,
      `⚡ ${target.name}’s lightest tile is ${tileLabel(lightest)}.`, { tile: lightest && lightest.id });
  },
  domSwapRandomTile: ({ player, target, rng }) => swapRandomItems(player.hand, target.hand, rng)
    ? R(`⚡ بدّلت بلاطة عشوائية مع ${target.name}.`, `⚡ You swapped a random tile with ${target.name}.`)
    : fail('لازم يكون في بلاطات في الإيدين عشان التبديل.', 'Both hands need tiles to swap.'),
  domPeekBoneyard1: ({ engine }) => {
    const top = engine.boneyard[engine.boneyard.length - 1];
    if (!top) return fail('مفيش بلاطات على جنب.', 'The boneyard is empty.');
    return R(`⚡ أعلى بلاطة على جنب هي ${tileLabel(top)}.`, `⚡ The top boneyard tile is ${tileLabel(top)}.`, { tile: top.id });
  },
  domDoublesCount: ({ target }) => {
    const n = countWhere(target.hand, t => t.a === t.b);
    return R(`⚡ ${target.name} معاه ${n} دبل.`, `⚡ ${target.name} holds ${n} double(s).`, { count: n });
  },
  domEndMatchCount: ({ engine, target }) => {
    if (!engine.chain.length)
      return R(`⚡ لسه مفيش سلسلة — أي بلاطة عند ${target.name} تنفع (${target.hand.length}).`,
        `⚡ No chain yet — every tile ${target.name} holds can open (${target.hand.length}).`, { count: target.hand.length });
    const ends = [engine.leftEnd(), engine.rightEnd()];
    const n = countWhere(target.hand, t => ends.includes(t.a) || ends.includes(t.b));
    return R(`⚡ ${target.name} عنده ${n} بلاطة تنفع على الطرفين دلوقتي.`,
      `⚡ ${target.name} has ${n} tile(s) matching the open ends right now.`, { count: n });
  },
  domHeaviestPips: ({ target }) => {
    const max = target.hand.reduce((m, t) => Math.max(m, t.a + t.b), 0);
    return R(`⚡ أتقل بلاطة عند ${target.name} وزنها ${max} نقطة.`,
      `⚡ ${target.name}’s heaviest tile weighs ${max} pips.`, { max });
  },
  domShuffleBoneyard: ({ engine, rng }) => {
    if (engine.boneyard.length < 2) return fail('مفيش بلاطات كفاية على جنب للخلط.', 'Not enough boneyard tiles to shuffle.');
    for (let i = engine.boneyard.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [engine.boneyard[i], engine.boneyard[j]] = [engine.boneyard[j], engine.boneyard[i]];
    }
    return R('⚡ خلطت اللي على جنب من جديد.', '⚡ You reshuffled the boneyard.');
  },
  domBuryBoneyardTop: ({ engine }) => buryTop(engine.boneyard)
    ? R('⚡ دفنت أعلى بلاطة لتحت اللي على جنب.', '⚡ You buried the top boneyard tile at the bottom.')
    : fail('مفيش بلاطات كفاية على جنب.', 'Not enough boneyard tiles.'),

  /* ---- Basra ---- */
  basGlimpseHand2: ({ target, rng }) => {
    const cards = sample(target.hand, 2, rng);
    if (!cards.length) return fail('إيد اللاعب ده فاضية دلوقتي.', 'That player’s hand is empty right now.');
    return R(`⚡ لمحة من إيد ${target.name}: ${cards.map(c => stdLabel(c)).join('، ')}.`,
      `⚡ Glimpse of ${target.name}’s hand: ${cards.map(c => stdLabel(c, 'en')).join(', ')}.`,
      { cards: cards.map(c => c.id) });
  },
  basSwapDeck: ({ engine, player, params }) => {
    if (!engine.deck.length) return fail('الكومة خلصت، مفيش تبديل.', 'The deck is empty — nothing to swap with.');
    const i = player.hand.findIndex(c => c.id === params.itemId);
    if (i < 0) return fail('الكارت ده مش في إيدك.', 'That card is not in your hand.');
    const mine = player.hand[i];
    const received = engine.deck.pop();
    player.hand[i] = received;
    engine.deck.push(mine);
    player.hand.sort((a, b) => a.rank - b.rank || a.suit.localeCompare(b.suit));
    return R(`⚡ بدّلت ${stdLabel(mine)} وخدت ${stdLabel(received)}.`,
      `⚡ You swapped ${stdLabel(mine, 'en')} and took ${stdLabel(received, 'en')}.`);
  },
  basJackKoomiSense: ({ target }) => {
    const jacks = countWhere(target.hand, c => c.rank === 11);
    const koomi = countWhere(target.hand, c => c.rank === 7 && c.suit === 'diamonds');
    return R(`⚡ ${target.name} معاه ${jacks} ولد و${koomi} كومي.`,
      `⚡ ${target.name} holds ${jacks} Jack(s) and ${koomi} Koomi.`, { jacks, koomi });
  },
  basPeekDeck2: ({ engine }) => {
    const cards = topOf(engine.deck, 2);
    if (!cards.length) return fail('الكومة خلصت.', 'The deck is empty.');
    return R(`⚡ أعلى الكومة: ${cards.map(c => stdLabel(c)).join(' ← ')}`,
      `⚡ Top of the deck: ${cards.map(c => stdLabel(c, 'en')).join(' ← ')}`, { cards: cards.map(c => c.id) });
  },
  basAceJackCount: ({ target }) => {
    const aces = countWhere(target.hand, c => c.rank === 1);
    const jacks = countWhere(target.hand, c => c.rank === 11);
    return R(`⚡ ${target.name} معاه ${aces} آص و${jacks} ولد.`,
      `⚡ ${target.name} holds ${aces} Ace(s) and ${jacks} Jack(s).`, { aces, jacks });
  },
  basCapturedValue: ({ engine, target }) => {
    const members = engine.teams ? engine.teamMembers(target.team) : [target];
    const cards = members.flatMap(p => p.captured);
    const specials = cards.reduce((s, c) => s + basraCardPoints(c), 0);
    const basras = members.reduce((s, p) => s + p.basras, 0);
    const bonus = members.reduce((s, p) => s + (p.powerBonusPoints || 0), 0);
    const who = engine.teams ? `فريق ${target.name}` : target.name;
    return R(`⚡ ${who} أكل لحد دلوقتي ${cards.length} كارت: نقط مميزة ${specials} + بصرات ${basras * 10}${bonus ? ` + مكافآت ${bonus}` : ''} = ${specials + basras * 10 + bonus} (من غير أغلبية).`,
      `⚡ ${target.name}${engine.teams ? '’s team' : ''} has captured ${cards.length} cards so far: specials ${specials} + Basras ${basras * 10}${bonus ? ` + bonuses ${bonus}` : ''} = ${specials + basras * 10 + bonus} (before majority).`,
      { cards: cards.length, specials, basras, bonus });
  },
  basSwapRandomHand: ({ player, target, rng }) => {
    if (!swapRandomItems(player.hand, target.hand, rng))
      return fail('لازم يكون في كروت في الإيدين عشان التبديل.', 'Both hands need cards to swap.');
    const sort = h => h.sort((a, b) => a.rank - b.rank || a.suit.localeCompare(b.suit));
    sort(player.hand); sort(target.hand);
    return R(`⚡ بدّلت كارت عشوائي مع ${target.name}.`, `⚡ You swapped a random card with ${target.name}.`);
  },
  basPeekDeck1: ({ engine }) => {
    const top = engine.deck[engine.deck.length - 1];
    if (!top) return fail('الكومة خلصت.', 'The deck is empty.');
    return R(`⚡ أعلى كارت في الكومة هو ${stdLabel(top)}.`, `⚡ The top deck card is ${stdLabel(top, 'en')}.`, { card: top.id });
  },
  basFaceCount: ({ target }) => {
    const n = countWhere(target.hand, c => c.rank >= 11);
    return R(`⚡ ${target.name} معاه ${n} كارت وش.`, `⚡ ${target.name} holds ${n} face card(s).`, { count: n });
  },
  basSpecialCount: ({ target }) => {
    const n = countWhere(target.hand, c => basraCardPoints(c) > 0);
    return R(`⚡ ${target.name} معاه ${n} كارت بنقط.`, `⚡ ${target.name} holds ${n} point card(s).`, { count: n });
  },
  basBuryDeckTop: ({ engine }) => buryTop(engine.deck)
    ? R('⚡ دفنت أعلى كارت لتحت الكومة.', '⚡ You buried the top deck card at the bottom.')
    : fail('مفيش كروت كفاية في الكومة.', 'Not enough cards in the deck.'),
  basTablePotential: ({ engine, player }) => {
    let best = { taken: [], basra: false };
    for (const card of player.hand) {
      const r = engine.captureFor(card);
      if (r.taken.length > best.taken.length || (r.basra && !best.basra)) best = r;
    }
    return R(`⚡ أكبر أكلة من إيدك دلوقتي تاخد ${best.taken.length} كارت من الأرض${best.basra ? ' — وفيها بصرة! 🔥' : '، ومفيش بصرة جاهزة.'}`,
      `⚡ Your biggest capture right now takes ${best.taken.length} table card(s)${best.basra ? ' — and it is a Basra! 🔥' : ', with no Basra available.'}`,
      { taken: best.taken.length, basra: best.basra });
  },

  /* ---- Shayeb ---- */
  shyShayebSense: ({ target }) => {
    const has = target.hand.some(isShayebCard);
    return R(has ? `⚡ أيوه — الشايب عند ${target.name}! 👴` : `⚡ لأ — الشايب مش عند ${target.name}.`,
      has ? `⚡ Yes — ${target.name} holds the Shayeb! 👴` : `⚡ No — ${target.name} does not hold the Shayeb.`, { has });
  },
  shyPeekPosition: ({ engine, player, target, params }) => {
    const source = engine.drawFrom(player);
    if (!source || source.id !== target.id)
      return fail('اختار اللاعب اللي هتسحب منه فعلاً في دورك.', 'Choose the player you will actually draw from this turn.');
    const idx = params.choice;
    if (idx < 0 || idx >= target.hand.length)
      return fail(`المكان ده بره المروحة (عنده ${target.hand.length} كارت).`, `That position is outside the fan (${target.hand.length} cards).`);
    const card = target.hand[idx];
    engine.powerFanLocks = engine.powerFanLocks || new Map();
    engine.powerFanLocks.set(player.id, { fromId: target.id, index: idx, cardId: card.id });
    return R(`⚡ الكارت اللي في مكان ${idx} عند ${target.name} هو ${stdLabel(card)} — والمروحة ثابتة لسحبتك.`,
      `⚡ The card at position ${idx} in ${target.name}’s fan is ${stdLabel(card, 'en')} — the fan stays locked for your draw.`,
      { card: card.id, index: idx });
  },
  shyExtraDraw: ({ engine, player }) => {
    engine.powerExtraDrawIds = engine.powerExtraDrawIds || new Set();
    if (engine.powerExtraDrawIds.has(player.id))
      return fail('السحبة التانية مفعّلة أصلاً لدورك ده.', 'Your second draw is already armed for this turn.');
    engine.powerExtraDrawIds.add(player.id);
    return R('⚡ تمام — بعد سحبتك العادية هتسحب مرة كمان.', '⚡ Done — after your normal draw you will draw once more.');
  },
  shyDrawFromAny: ({ engine, player, target }) => {
    if (!target.hand.length || target.finishedPlace != null)
      return fail('اللاعب ده مش متاح تسحب منه دلوقتي.', 'That player is not available to draw from right now.');
    engine.powerDrawFromOverride = engine.powerDrawFromOverride || new Map();
    engine.powerDrawFromOverride.set(player.id, target.id);
    return R(`⚡ سحبتك المرة دي من ${target.name}.`, `⚡ This turn you draw from ${target.name}.`);
  },
  shyRankCount: ({ target, params }) => {
    const n = countWhere(target.hand, c => c.rank === params.choice);
    const label = RANK_LABELS[params.choice] ? RANK_LABELS[params.choice][0] : params.choice;
    const labelEn = RANK_LABELS[params.choice] ? RANK_LABELS[params.choice][1] : params.choice;
    return R(`⚡ ${target.name} معاه ${n} من رقم ${label}.`,
      `⚡ ${target.name} holds ${n} card(s) of rank ${labelEn}.`, { count: n });
  },
  shyDangerSense: ({ engine, player }) => {
    const source = engine.drawFrom(player);
    if (!source) return fail('مفيش حد تسحب منه دلوقتي.', 'There is nobody to draw from right now.');
    const has = source.hand.some(isShayebCard);
    return R(has ? `⚡ خلي بالك — الشايب عند ${source.name} اللي هتسحب منه! 👴`
                 : `⚡ اطمّن — الشايب مش عند ${source.name} اللي هتسحب منه.`,
      has ? `⚡ Careful — ${source.name}, your draw source, holds the Shayeb! 👴`
          : `⚡ Relax — ${source.name}, your draw source, does not hold the Shayeb.`, { has, sourceId: source.id });
  },
  shyGlimpseRandom: ({ target, rng }) => {
    const cards = sample(target.hand, 1, rng);
    if (!cards.length) return fail('إيد اللاعب ده فاضية دلوقتي.', 'That player’s hand is empty right now.');
    return R(`⚡ لمحة من إيد ${target.name}: ${stdLabel(cards[0])}.`,
      `⚡ Glimpse of ${target.name}’s hand: ${stdLabel(cards[0], 'en')}.`, { card: cards[0].id });
  },
  shySwapChosenRandom: ({ engine, player, target, params, rng }) => {
    const i = player.hand.findIndex(c => c.id === params.itemId);
    if (i < 0) return fail('الكارت ده مش في إيدك.', 'That card is not in your hand.');
    if (!target.hand.length) return fail('إيد اللاعب ده فاضية دلوقتي.', 'That player’s hand is empty right now.');
    const j = Math.floor(rng() * target.hand.length);
    [player.hand[i], target.hand[j]] = [target.hand[j], player.hand[i]];
    const events = [];
    engine.throwPairs(player, events);
    engine.throwPairs(target, events);
    for (const p of [player, target]) if (!p.hand.length) engine.finishPlayer(p, events);
    if (!engine.checkRoundEnd(events)
        && (player.finishedPlace != null || !engine.currentPlayer().hand.length
            || engine.currentPlayer().finishedPlace != null))
      engine.advanceTurn();
    return { ...R(`⚡ بدّلت كارتك المختار مع كارت عشوائي من ${target.name}، والأزواج اترمت كالعادة.`,
      `⚡ You swapped your chosen card with a random card from ${target.name}; pairs were thrown as usual.`),
      extraEvents: events };
  },
  shySuitMajority: ({ target }) => {
    const best = majorityOf(target.hand.map(c => c.suit));
    if (!best) return fail('إيد اللاعب ده فاضية دلوقتي.', 'That player’s hand is empty right now.');
    return R(`⚡ أكتر نوع عند ${target.name} هو ${SUIT_LABELS[best.value][0]} (${best.count}).`,
      `⚡ ${target.name}’s majority suit is ${SUIT_LABELS[best.value][1]} (${best.count}).`, best);
  },
  shyRedBlackCount: ({ target }) => {
    const red = countWhere(target.hand, c => c.suit === 'hearts' || c.suit === 'diamonds');
    const black = target.hand.length - red;
    return R(`⚡ ${target.name} معاه ${red} أحمر و${black} أسود.`,
      `⚡ ${target.name} holds ${red} red and ${black} black.`, { red, black });
  },
  shyFaceCount: ({ target }) => {
    const n = countWhere(target.hand, c => c.rank >= 11);
    return R(`⚡ ${target.name} معاه ${n} كارت وش.`, `⚡ ${target.name} holds ${n} face card(s).`, { count: n });
  },
  shySafePositionSense: ({ engine, player, target, params }) => {
    const source = engine.drawFrom(player);
    if (!source || source.id !== target.id)
      return fail('اختار اللاعب اللي هتسحب منه فعلاً في دورك.', 'Choose the player you will actually draw from this turn.');
    const idx = params.choice;
    if (idx < 0 || idx >= target.hand.length)
      return fail(`المكان ده بره المروحة (عنده ${target.hand.length} كارت).`, `That position is outside the fan (${target.hand.length} cards).`);
    const card = target.hand[idx];
    engine.powerFanLocks = engine.powerFanLocks || new Map();
    engine.powerFanLocks.set(player.id, { fromId: target.id, index: idx, cardId: card.id });
    const danger = isShayebCard(card);
    return R(danger ? `⚡ مكان ${idx} خطر — ده الشايب نفسه! 👴 والمروحة ثابتة لسحبتك.`
                    : `⚡ مكان ${idx} آمن — مش الشايب. والمروحة ثابتة لسحبتك.`,
      danger ? `⚡ Position ${idx} is danger — that is the Shayeb itself! 👴 The fan stays locked.`
             : `⚡ Position ${idx} is safe — not the Shayeb. The fan stays locked.`,
      { danger, index: idx });
  },
  shySingletonCount: ({ target }) => {
    const counts = new Map();
    for (const c of target.hand) counts.set(c.rank, (counts.get(c.rank) || 0) + 1);
    const n = [...counts.values()].filter(v => v % 2 === 1).length;
    return R(`⚡ ${target.name} عنده ${n} رقم وحيد مستني زوجه.`,
      `⚡ ${target.name} has ${n} lone rank(s) waiting for a pair.`, { count: n });
  },

  /* ---- Ashak ---- */
  ashTruthSense: ({ engine }) => {
    if (!engine.lastThrow) return fail('مفيش رمية لسه تتحسسها.', 'There is no throw to sense yet.');
    const items = engine.pile.slice(engine.pile.length - engine.lastThrow.count);
    const honest = items.every(c => engine.honest(c));
    return R(honest ? '⚡ آخر رمية كانت صادقة كلها. 😇' : '⚡ آخر رمية فيها كدب. 🤥',
      honest ? '⚡ The last throw was fully honest. 😇' : '⚡ The last throw contains a lie. 🤥', { honest });
  },
  ashGlimpseLastThrow: ({ engine, rng }) => {
    if (!engine.lastThrow) return fail('مفيش رمية لسه تبص عليها.', 'There is no throw to glimpse yet.');
    const items = engine.pile.slice(engine.pile.length - engine.lastThrow.count);
    const [item] = sample(items, 1, rng);
    return R(`⚡ لمحة من آخر رمية: ${ashakLabel(engine, item)}.`,
      `⚡ Glimpse of the last throw: ${ashakLabel(engine, item, 'en')}.`, { item: item.id });
  },
  ashGlimpseHand2: ({ engine, target, rng }) => {
    const items = sample(target.hand, 2, rng);
    if (!items.length) return fail('إيد اللاعب ده فاضية دلوقتي.', 'That player’s hand is empty right now.');
    return R(`⚡ لمحة من إيد ${target.name}: ${items.map(c => ashakLabel(engine, c)).join('، ')}.`,
      `⚡ Glimpse of ${target.name}’s hand: ${items.map(c => ashakLabel(engine, c, 'en')).join(', ')}.`,
      { items: items.map(c => c.id) });
  },
  ashPileCut: ({ engine }) => {
    if (!engine.lastThrow || engine.pile.length <= engine.lastThrow.count)
      return fail('الكومة كلها آخر رمية — مفيش قديم يتقص.', 'The pile is only the last throw — nothing older to cut.');
    const cut = Math.min(Math.floor(engine.pile.length / 2), engine.pile.length - engine.lastThrow.count);
    if (cut < 1) return fail('الكومة صغيرة على القص.', 'The pile is too small to cut.');
    engine.pile.splice(0, cut);
    engine.deadCount += cut;
    return R(`⚡ قصيت ${cut} من الكومة القديمة واتشالوا نهائياً.`,
      `⚡ You cut ${cut} older pile item(s) out of the game.`, { cut });
  },
  ashHonestInHand: ({ engine, target }) => {
    if (engine.claim == null) return fail('لسه مفيش إعلان شغال تحسب عليه.', 'There is no live claim to count against yet.');
    const n = countWhere(target.hand, c => engine.honest(c));
    return R(`⚡ ${target.name} معاه ${n} صادق على إعلان ${engine.claimLabel()}.`,
      `⚡ ${target.name} holds ${n} honest item(s) for the claim ${engine.claimLabel()}.`, { count: n });
  },
  ashHonestInPile: ({ engine }) => {
    if (engine.claim == null || !engine.pile.length)
      return fail('مفيش كومة/إعلان شغال دلوقتي.', 'There is no live pile/claim right now.');
    const n = countWhere(engine.pile, c => engine.honest(c));
    return R(`⚡ في الكومة ${n} صادق من أصل ${engine.pile.length} على إعلان ${engine.claimLabel()}.`,
      `⚡ The pile hides ${n} honest item(s) out of ${engine.pile.length} for the claim ${engine.claimLabel()}.`,
      { count: n, pile: engine.pile.length });
  },
  ashMajorityClaim: ({ engine, target }) => {
    if (!target.hand.length) return fail('إيد اللاعب ده فاضية دلوقتي.', 'That player’s hand is empty right now.');
    let best;
    if (engine.mode === 'domino') {
      best = majorityOf(target.hand.flatMap(t => [...new Set([t.a, t.b])]));
      // majorityOf counts tile-ends; recount tiles containing the number.
      best = { value: best.value, count: countWhere(target.hand, t => t.a === best.value || t.b === best.value) };
      for (let n = 0; n <= 6; n++) {
        const c = countWhere(target.hand, t => t.a === n || t.b === n);
        if (c > best.count) best = { value: n, count: c };
      }
    } else {
      best = majorityOf(target.hand.map(c => c.rank));
    }
    const label = engine.claimLabel(best.value);
    return R(`⚡ أكتر إعلان صادق عند ${target.name} هو ${label} ومعاه منه ${best.count}.`,
      `⚡ ${target.name}’s strongest honest claim is ${label} with ${best.count} item(s).`, best);
  },
  ashLastThrowHonestCount: ({ engine }) => {
    if (!engine.lastThrow) return fail('مفيش رمية لسه تحسبها.', 'There is no throw to count yet.');
    const items = engine.pile.slice(engine.pile.length - engine.lastThrow.count);
    const n = countWhere(items, c => engine.honest(c));
    return R(`⚡ آخر رمية فيها ${n} صادق من أصل ${items.length}.`,
      `⚡ The last throw contains ${n} honest item(s) out of ${items.length}.`, { count: n });
  },
  ashHasHonest: ({ engine, target }) => {
    if (engine.claim == null) return fail('لسه مفيش إعلان شغال تحسب عليه.', 'There is no live claim to count against yet.');
    const has = target.hand.some(c => engine.honest(c));
    return R(has ? `⚡ أيوه — ${target.name} معاه صادق على الإعلان الحالي.`
                 : `⚡ لأ — ${target.name} معهوش أي صادق على الإعلان الحالي، أي رمية منه كدب.`,
      has ? `⚡ Yes — ${target.name} holds something honest for the current claim.`
          : `⚡ No — ${target.name} holds nothing honest for the current claim; any throw is a lie.`, { has });
  },
  ashPileHonestMajority: ({ engine }) => {
    if (engine.claim == null || !engine.pile.length)
      return fail('مفيش كومة/إعلان شغال دلوقتي.', 'There is no live pile/claim right now.');
    const honest = countWhere(engine.pile, c => engine.honest(c));
    const majority = honest * 2 > engine.pile.length;
    return R(majority ? '⚡ الصادق هو أغلبية الكومة.' : '⚡ الكدب أكتر من الصادق في الكومة.',
      majority ? '⚡ Honest items are the pile majority.' : '⚡ Lies outnumber honest items in the pile.',
      { honest, pile: engine.pile.length, majority });
  },
  ashGlimpseHand1: ({ engine, target, rng }) => {
    const items = sample(target.hand, 1, rng);
    if (!items.length) return fail('إيد اللاعب ده فاضية دلوقتي.', 'That player’s hand is empty right now.');
    return R(`⚡ لمحة من إيد ${target.name}: ${ashakLabel(engine, items[0])}.`,
      `⚡ Glimpse of ${target.name}’s hand: ${ashakLabel(engine, items[0], 'en')}.`, { item: items[0].id });
  },
  ashDiscardToPile: ({ engine, player, params }) => {
    if (engine.claim == null || !engine.pile.length)
      return fail('لازم تكون في كومة شغالة عشان تزودها في السر.', 'A live pile is required to feed it secretly.');
    if (player.hand.length <= 3)
      return fail('لازم يفضل معاك 3 على الأقل بعد ما تزود الكومة.', 'You must keep at least 3 items after feeding the pile.');
    const i = player.hand.findIndex(c => c.id === params.itemId);
    if (i < 0) return fail('الحاجة دي مش في إيدك.', 'That item is not in your hand.');
    const [item] = player.hand.splice(i, 1);
    // Slip it under the last throw so the challenge flip is untouched.
    const insertAt = engine.lastThrow ? engine.pile.length - engine.lastThrow.count : engine.pile.length;
    engine.pile.splice(insertAt, 0, item);
    return R('⚡ زوّدت الكومة بحاجة مقلوبة في السر.', '⚡ You secretly slipped an item into the pile.');
  },
};

/* ------------------------------------------------------------------ *
 * Ranking: best -> worst groups. Exact ties share a group/level.
 * Basra teams group by team; everyone else is their own group.
 * ------------------------------------------------------------------ */
function participantsOf(engine) {
  return peopleOf(engine).filter(p => p.role !== 'spectator' && !p.removed);
}
function rankTuple(game, engine, p) {
  switch (game) {
    case 'uno': {
      const bd = (engine.lastRoundScores && engine.lastRoundScores.breakdown) || {};
      return [p.id === engine.winnerId ? 0 : 1, p.eliminated ? 1 : 0, bd[p.id] ?? 0];
    }
    case 'domino': {
      const bd = (engine.lastRound && engine.lastRound.breakdown) || {};
      return [p.id === engine.winnerId ? 0 : 1, bd[p.id] ?? p.hand.reduce((s, t) => s + t.a + t.b, 0)];
    }
    case 'basra': {
      const bd = (engine.lastRound && engine.lastRound.breakdown) || {};
      const group = bd[p.team];
      return [-(group ? group.total : 0)];
    }
    case 'shayeb': {
      const finished = engine.finished || [];
      if (p.id === engine.loserId) return [finished.length + 1];
      const idx = finished.indexOf(p.id);
      return [idx >= 0 ? idx : finished.length];
    }
    case 'ashak': {
      const left = (engine.lastRound && engine.lastRound.left) || {};
      return [p.id === engine.winnerId ? 0 : 1, left[p.id] ?? p.hand.length];
    }
    default: return [0];
  }
}
function rankingGroups(game, engine) {
  const byKey = new Map();
  for (const p of participantsOf(engine)) {
    const key = game === 'basra' ? `team:${p.team}` : p.id;
    if (!byKey.has(key)) byKey.set(key, { key, members: [], tuple: rankTuple(game, engine, p) });
    byKey.get(key).members.push(p);
  }
  const groups = [...byKey.values()].sort((a, b) => {
    for (let i = 0; i < Math.max(a.tuple.length, b.tuple.length); i++) {
      const d = (a.tuple[i] ?? 0) - (b.tuple[i] ?? 0);
      if (d) return d;
    }
    return 0;
  });
  // Merge exact ties into one rank group (same level for everyone tied).
  const merged = [];
  for (const g of groups) {
    const last = merged[merged.length - 1];
    if (last && last.tuple.length === g.tuple.length
        && last.tuple.every((v, i) => v === g.tuple[i])) last.members.push(...g.members);
    else merged.push({ tuple: g.tuple, members: [...g.members] });
  }
  return merged;
}
function levelForRank(rankIndex, groupCount) {
  if (rankIndex === 0) return 'large';
  if (rankIndex === groupCount - 1) return 'handicap';
  if (rankIndex === 1) return 'medium';
  return 'small';
}

const PASSIVE_SETS = {
  unoStackShield: 'powerStackShieldIds',
  unoCatchShield: 'powerCatchShieldIds',
  unoRouletteShield: 'powerRouletteShieldIds',
  domPassShield: 'powerPassShieldIds',
  basCaptureBonus: 'powerCaptureBonusIds',
  basBigCaptureBonus: 'powerBigCaptureBonusIds',
  basBasraShield: 'powerBasraShieldIds',
  shySafeDrawShield: 'powerSafeDrawIds',
  shyPairBonus: 'powerPairBonusIds',
  ashChallengeShield: 'powerChallengeShieldIds',
  ashReducePenalty: 'powerReducePenaltyIds',
  ashFreePass: 'powerFreePassIds',
};
function publicDef(def) {
  if (!def) return null;
  const { id, level, kind, use, params, nameAr, nameEn, descAr, descEn, requiresTurn } = def;
  return { id, level, kind, use, params, nameAr, nameEn, descAr, descEn, requiresTurn: !!requiresTurn };
}
function defOf(game, powerId) {
  return (CATALOG[game] || []).find(d => d.id === powerId) || null;
}
function usesFor(def) {
  if (!def) return null;
  return def.use === 'round1' ? 1 : def.use === 'round2' ? 2 : null; // lap = reusable per lap
}

class PowersSystem {
  constructor(game, options = {}, players = []) {
    this.game = game;
    this.enabled = !!options.powersEnabled && TABLE_GAMES.includes(game);
    this.rng = options.rng || Math.random;
    this.players = players;
    this.engine = null;
    this.stage = 'idle'; // idle (round 1 / expired) | choosing | ready | playing
    this.assignments = new Map(); // playerId -> assignment (secret)
    this.lap = 1;
    this.completedTurns = new Set();
    this.lastTurnId = null;
    this.distributedForRound = null;
  }

  reset() {
    this.stage = 'idle';
    this.assignments.clear();
    this.lap = 1;
    this.completedTurns.clear();
    this.lastTurnId = null;
    this.distributedForRound = null;
  }

  /* ---- distribution after an intermediate round ---- */
  prepareDistribution(engine, players = this.players) {
    this.engine = engine;
    this.players = players;
    this.assignments.clear();
    this.distributedForRound = (engine.round || 0) + 1;
    if (!this.enabled || engine.phase === 'matchOver') {
      this.stage = 'idle';
      return { distributed: false, needsChoice: false, reason: 'final' };
    }
    const groups = rankingGroups(this.game, engine);
    if (groups.length <= 1) {
      // Everyone tied (or a single group): no powers, no handicap.
      this.stage = 'idle';
      return { distributed: false, needsChoice: false, reason: 'tie' };
    }
    const meta = new Map(players.map(p => [p.id, p]));
    groups.forEach((group, rankIndex) => {
      const level = levelForRank(rankIndex, groups.length);
      for (const p of group.members) {
        const isBot = !!(meta.get(p.id) && meta.get(p.id).isBot) || !!p.isBot;
        const assignment = {
          playerId: p.id, isBot, level,
          options: [], powerId: null, chosen: false,
          handicapId: level === 'handicap' ? HANDICAPS[this.game].id : null,
          usesLeft: null, lastUsedLap: 0, lastResult: null,
          pendingPick: null, botAttemptLap: 0,
        };
        if (level === 'handicap') {
          assignment.chosen = true;
        } else {
          const pool = CATALOG[this.game].filter(d => d.level === level);
          const want = level === 'large' ? 3 : level === 'medium' ? 2 : 1;
          assignment.options = sample(pool, Math.min(want, pool.length), this.rng).map(d => d.id);
          if (level === 'small') {
            // Middle ranks: one random small power, assigned secretly.
            assignment.powerId = assignment.options[0];
            assignment.options = [];
            assignment.chosen = true;
            assignment.usesLeft = usesFor(defOf(this.game, assignment.powerId));
          } else if (isBot) {
            assignment.powerId = assignment.options[Math.floor(this.rng() * assignment.options.length)];
            assignment.options = [];
            assignment.chosen = true;
            assignment.usesLeft = usesFor(defOf(this.game, assignment.powerId));
          }
        }
        this.assignments.set(p.id, assignment);
      }
    });
    const needsChoice = [...this.assignments.values()].some(a => !a.chosen);
    this.stage = needsChoice ? 'choosing' : 'ready';
    return { distributed: true, needsChoice };
  }

  choiceComplete() {
    return [...this.assignments.values()].every(a => a.chosen);
  }
  choose(playerId, powerId) {
    if (this.stage !== 'choosing') return fail('مش وقت اختيار قدرة دلوقتي.', 'It is not power-choice time.');
    const a = this.assignments.get(playerId);
    if (!a || a.chosen) return fail('انت اخترت خلاص أو مفيش اختيار ليك.', 'You already chose, or you have no choice to make.');
    if (!a.options.includes(powerId)) return fail('القدرة دي مش من خياراتك.', 'That power is not among your options.');
    a.powerId = powerId;
    a.options = [];
    a.chosen = true;
    a.usesLeft = usesFor(defOf(this.game, powerId));
    if (this.choiceComplete()) this.stage = 'ready';
    return { ok: true, complete: this.stage === 'ready' };
  }
  forceChoose() {
    if (this.stage !== 'choosing') return { ok: false };
    for (const a of this.assignments.values()) {
      if (!a.chosen && a.options.length) {
        a.powerId = a.options[0];
        a.options = [];
        a.chosen = true;
        a.usesLeft = usesFor(defOf(this.game, a.powerId));
      }
    }
    this.stage = 'ready';
    return { ok: true, complete: true };
  }
  handlePlayerRemoved(playerId) {
    const a = this.assignments.get(playerId);
    if (a && a.pendingPick && this.engine && this.engine.drawPile)
      for (const c of a.pendingPick.items) this.engine.drawPile.unshift(c);
    this.assignments.delete(playerId);
    if (this.stage === 'choosing' && this.choiceComplete()) {
      this.stage = 'ready';
      return true;
    }
    return false;
  }
  handleConvertedToBot(playerId) {
    const a = this.assignments.get(playerId);
    if (!a) return false;
    a.isBot = true;
    if (!a.chosen && a.options.length) {
      a.powerId = a.options[Math.floor(this.rng() * a.options.length)];
      a.options = [];
      a.chosen = true;
      a.usesLeft = usesFor(defOf(this.game, a.powerId));
    }
    if (this.stage === 'choosing' && this.choiceComplete()) {
      this.stage = 'ready';
      return true;
    }
    return false;
  }

  /* ---- round start: pre-deal flags, then activation ---- */
  handicappedIds() {
    return [...this.assignments.values()].filter(a => a.handicapId).map(a => a.playerId);
  }
  beforeRoundStart(engine) {
    this.engine = engine;
    if (this.stage !== 'ready') return;
    const ids = this.handicappedIds();
    if (this.game === 'basra' && ids.length) {
      engine.powerShortDealIds = new Set(ids);
      engine._powerShortDealPending = true;
    }
    if (this.game === 'shayeb' && ids.length) {
      engine.powerHoldPairIds = new Set(ids);
    }
  }
  armPassive(engine, assignment) {
    const setName = PASSIVE_SETS[assignment.powerId];
    if (!setName) return;
    engine[setName] = engine[setName] || new Set();
    engine[setName].add(assignment.playerId);
  }
  activate(engine, players = this.players) {
    this.engine = engine;
    this.players = players;
    if (this.stage !== 'ready') return [];
    this.stage = 'playing';
    this.lap = 1;
    this.completedTurns.clear();
    this.lastTurnId = engine.currentPlayer && engine.currentPlayer()
      ? engine.currentPlayer().id : null;
    engine.powerLap = 1;
    engine.onPowerConsumed = (playerId, powerId) => this.onPassiveConsumed(playerId, powerId);
    const events = [];
    for (const a of this.assignments.values()) {
      const def = defOf(this.game, a.powerId);
      if (def && def.kind === 'passive') this.armPassive(engine, a);
      if (!a.handicapId) continue;
      const p = playerOf(engine, a.playerId);
      if (this.game === 'uno' && p && !p.removed) {
        for (let i = 0; i < 3; i++) {
          if (!engine.drawPile.length && engine.reshuffle) engine.reshuffle([]);
          if (engine.drawPile.length) p.hand.push(engine.drawPile.pop());
        }
      } else if (this.game === 'domino') {
        engine.powerNoDoublesIds = engine.powerNoDoublesIds || new Set();
        engine.powerNoDoublesIds.add(a.playerId);
      } else if (this.game === 'ashak') {
        engine.powerNoChallengeIds = engine.powerNoChallengeIds || new Set();
        engine.powerNoChallengeIds.add(a.playerId);
      }
      // Passive handicap activation: same generic notice, no details.
      events.push({ type: 'powerUsed', playerId: a.playerId });
    }
    return events;
  }
  onPassiveConsumed(playerId, powerId) {
    const a = this.assignments.get(playerId);
    if (!a || a.powerId !== powerId) return;
    const def = defOf(this.game, powerId);
    if (!def) return;
    if (def.use === 'lap') a.lastUsedLap = this.lap;
    else if (a.usesLeft != null) a.usesLeft = Math.max(0, a.usesLeft - 1);
    a.lastResult = { ar: '⚡ قدرتك السلبية اشتغلت.', en: '⚡ Your passive power triggered.' };
    if (def.use !== 'lap' && a.usesLeft > 0 && this.engine) this.armPassive(this.engine, a);
  }

  /* ---- lap tracking: a lap completes when every active player has
   * completed a turn. Called by the server before each broadcast. ---- */
  activeTurnIds(engine) {
    return participantsOf(engine).filter(p => {
      if (this.game === 'uno') return !p.eliminated;
      if (this.game === 'basra') return p.hand.length > 0;
      if (this.game === 'shayeb') return p.finishedPlace == null && p.hand.length > 0;
      return true;
    }).map(p => p.id);
  }
  observe(engine) {
    if (!this.enabled || this.stage !== 'playing' || !engine || engine.phase !== 'playing') return;
    this.engine = engine;
    const current = engine.currentPlayer && engine.currentPlayer();
    const currentId = current ? current.id : null;
    if (this.lastTurnId && currentId && currentId !== this.lastTurnId)
      this.completedTurns.add(this.lastTurnId);
    const active = this.activeTurnIds(engine);
    if (active.length && active.every(id => this.completedTurns.has(id))) {
      this.lap++;
      this.completedTurns.clear();
      engine.powerLap = this.lap;
      if (engine.powerClosedEnd && engine.powerClosedEnd.untilLap < this.lap)
        engine.powerClosedEnd = null;
      for (const a of this.assignments.values()) {
        const def = defOf(this.game, a.powerId);
        if (def && def.kind === 'passive' && def.use === 'lap' && a.lastUsedLap < this.lap)
          this.armPassive(engine, a);
      }
    }
    this.lastTurnId = currentId;
  }

  readyToUse(assignment) {
    const def = defOf(this.game, assignment.powerId);
    if (!def || this.stage !== 'playing') return false;
    if (def.use === 'lap') return assignment.lastUsedLap < this.lap;
    return (assignment.usesLeft ?? 0) > 0;
  }

  /* ---- use a power ---- */
  use(playerId, engine, params = {}, players = this.players) {
    this.engine = engine;
    this.players = players;
    if (!this.enabled || this.stage !== 'playing' || !engine || engine.phase !== 'playing')
      return fail('القوى مش شغالة دلوقتي.', 'Powers are not active right now.');
    const a = this.assignments.get(playerId);
    if (!a || !a.powerId) return fail('معكش قدرة الراوند ده.', 'You have no power this round.');
    const def = defOf(this.game, a.powerId);
    if (!def) return fail('قدرة غير معروفة.', 'Unknown power.');
    if (def.kind === 'passive')
      return fail('دي قدرة سلبية — بتشتغل لوحدها وقت ما تيجي لحظتها.', 'This is a passive power — it triggers by itself.');
    if (a.pendingPick)
      return fail('اختار الكارت اللي هتحتفظ بيه الأول.', 'Pick the card you will keep first.');
    if (!this.readyToUse(a))
      return fail(def.use === 'lap' ? 'القدرة مستنية اللفة الجاية.' : 'استخدامات القدرة خلصت الراوند ده.',
        def.use === 'lap' ? 'The power is waiting for the next lap.' : 'This power is used up for the round.');
    const player = playerOf(engine, playerId);
    if (!player || player.removed || player.role === 'spectator'
        || (this.game === 'uno' && player.eliminated)
        || (this.game === 'shayeb' && player.finishedPlace != null))
      return fail('مش لاعب نشط في الراوند ده.', 'You are not an active player this round.');
    const needsTurn = def.kind === 'action' || def.requiresTurn;
    const current = engine.currentPlayer && engine.currentPlayer();
    if (needsTurn && (!current || current.id !== playerId))
      return fail('قدرات الأفعال في دورك بس.', 'Action powers work only on your turn.');
    if (def.kind === 'action' && engine.awaiting)
      return fail('خلّص اختيار الكارت اللي سحبته الأول.', 'Finish your drawn-card choice first.');
    if (def.kind === 'action' && engine.pendingStack)
      return fail('في ستاك سحب شغال — اتعامل معاه الأول.', 'A draw stack is live — deal with it first.');
    if (def.kind === 'action' && engine.vote)
      return fail('في تصويت شغال — صوّت الأول.', 'A vote is running — vote first.');
    let target = null;
    if (def.params.target) {
      target = playerOf(engine, params.targetId);
      if (!target || target.id === playerId || target.removed || target.role === 'spectator'
          || (this.game === 'uno' && target.eliminated)
          || (this.game === 'shayeb' && target.finishedPlace != null))
        return fail('اختار لاعب هدف صحيح.', 'Choose a valid target player.');
    }
    if (def.params.item) {
      if (!params.itemId || !(player.hand || []).some(c => c.id === params.itemId))
        return fail('اختار حاجة من إيدك الأول.', 'Choose an item from your hand first.');
    }
    if (def.params.choice) {
      const c = def.params.choice;
      if (c.type === 'number') {
        params = { ...params, choice: Math.floor(+params.choice) };
        if (!Number.isFinite(params.choice) || params.choice < c.min || params.choice > c.max)
          return fail('الاختيار بره النطاق المسموح.', 'That choice is out of range.');
      } else if (!c.options.some(o => o.value === params.choice)) {
        return fail('اختيار غير صحيح.', 'Invalid choice.');
      }
    }
    const handler = HANDLERS[def.id];
    if (!handler) return fail('القدرة دي مش منفذة.', 'This power is not implemented.');
    const result = handler({ system: this, game: this.game, engine, player, target, params, rng: this.rng });
    if (!result || !result.ok) return result || fail('القدرة منفعتش دلوقتي.', 'The power cannot be used right now.');
    if (def.use === 'lap') a.lastUsedLap = this.lap;
    else a.usesLeft = Math.max(0, (a.usesLeft ?? 0) - 1);
    a.lastResult = { ar: result.ar, en: result.en };
    if (result.pendingPick) a.pendingPick = { powerId: def.id, items: result.pendingPick.items };
    const events = [
      { type: 'powerUsed', playerId }, // generic public notice only
      { type: 'powerResult', privateTo: playerId, ar: result.ar, en: result.en },
      ...(result.extraEvents || []),
    ];
    return { ok: true, events, result };
  }
  pick(playerId, engine, itemId) {
    const a = this.assignments.get(playerId);
    if (!a || !a.pendingPick) return fail('مفيش اختيار كارت مستنيك.', 'No card pick is waiting for you.');
    const items = a.pendingPick.items;
    const kept = items.find(c => c.id === itemId);
    if (!kept) return fail('اختار واحد من الكارتين اللي سحبتهم.', 'Pick one of the two cards you drew.');
    const player = playerOf(engine, playerId);
    if (!player) return fail('مش لاعب في الجيم.', 'You are not a player in this game.');
    player.hand.push(kept);
    for (const c of items) if (c.id !== kept.id) engine.drawPile.unshift(c);
    a.pendingPick = null;
    const ar = `⚡ احتفظت بـ${unoLabel(kept)}.`;
    const en = `⚡ You kept ${unoLabel(kept, 'en')}.`;
    a.lastResult = { ar, en };
    return { ok: true, events: [{ type: 'powerResult', privateTo: playerId, ar, en }] };
  }
  hasPendingPick(playerId) {
    const a = this.assignments.get(playerId);
    return !!(a && a.pendingPick);
  }

  /* ---- bots: choose automatically, use safely on their turn ---- */
  botUse(playerId, engine, players = this.players) {
    const a = this.assignments.get(playerId);
    if (!a || !a.powerId || this.stage !== 'playing' || !engine || engine.phase !== 'playing') return [];
    const def = defOf(this.game, a.powerId);
    if (!def || def.kind === 'passive' || !this.readyToUse(a)) return [];
    if (a.botAttemptLap === this.lap && def.use === 'lap') return [];
    const player = playerOf(engine, playerId);
    if (!player) return [];
    const others = participantsOf(engine).filter(p => p.id !== playerId
      && !(this.game === 'uno' && p.eliminated)
      && !(this.game === 'shayeb' && p.finishedPlace != null));
    const params = {};
    if (def.params.target) {
      let target = others.find(p => p.hand && p.hand.length) || others[0];
      if ((def.id === 'shyPeekPosition' || def.id === 'shySafePositionSense') && engine.drawFrom)
        target = engine.drawFrom(player) || target;
      if (!target) return [];
      params.targetId = target.id;
    }
    if (def.params.item) {
      const hand = player.hand || [];
      if (!hand.length) return [];
      let item = hand[0];
      if (this.game === 'uno') item = [...hand].sort((x, y) => unoCardPoints(y) - unoCardPoints(x))[0];
      else if (this.game === 'domino') item = [...hand].sort((x, y) => (y.a + y.b) - (x.a + x.b))[0];
      else if (this.game === 'basra') item = [...hand].sort((x, y) => x.rank - y.rank)[0];
      params.itemId = item.id;
    }
    if (def.params.choice) {
      const c = def.params.choice;
      params.choice = c.default;
      if (def.id === 'domNumberCount' && engine.chain && engine.chain.length)
        params.choice = engine.rightEnd();
    }
    a.botAttemptLap = this.lap;
    const r = this.use(playerId, engine, params, players);
    if (!r.ok) return [];
    const events = [...r.events];
    if (a.pendingPick) {
      const best = [...a.pendingPick.items].sort((x, y) => unoCardPoints(y) - unoCardPoints(x))[0];
      const picked = this.pick(playerId, engine, best.id);
      if (picked.ok) events.push(...picked.events);
    }
    return events;
  }

  /* ---- state views: public is generic, private is owner-only ---- */
  publicState(engine) {
    if (!this.enabled) return null;
    const expired = this.stage === 'playing' && engine && engine.phase !== 'playing';
    return {
      enabled: true,
      stage: expired ? 'idle' : this.stage,
      active: this.stage === 'playing' && !!engine && engine.phase === 'playing',
      lap: this.lap,
      distributedForRound: this.distributedForRound,
    };
  }
  privateState(playerId, engine) {
    if (!this.enabled) return null;
    const a = this.assignments.get(playerId);
    if (!a) return { enabled: true, stage: this.stage, waiting: this.stage === 'choosing' };
    const expired = this.stage === 'playing' && engine && engine.phase !== 'playing';
    if (expired) return { enabled: true, stage: 'idle', waiting: false };
    const def = defOf(this.game, a.powerId);
    return {
      enabled: true,
      stage: this.stage,
      level: a.level,
      options: a.options.map(id => publicDef(defOf(this.game, id))),
      power: publicDef(def),
      handicap: a.handicapId ? { ...HANDICAPS[this.game] } : null,
      usesLeft: a.usesLeft,
      ready: this.readyToUse(a),
      lap: this.lap,
      lastResult: a.lastResult,
      pendingPick: a.pendingPick ? {
        powerId: a.pendingPick.powerId,
        items: a.pendingPick.items.map(c => ({
          id: c.id, labelAr: unoLabel(c), labelEn: unoLabel(c, 'en'),
        })),
      } : null,
    };
  }
}

module.exports = {
  PowersSystem, CATALOG, HANDICAPS, HANDLERS, TABLE_GAMES,
  normalizePowersOptions, rankingGroups, levelForRank, defOf, publicDef, PASSIVE_SETS,
};
