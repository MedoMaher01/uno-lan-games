'use strict';
/* الألعاب المصرية: بصرة (كوتشينة) + الشايب + أشك (كروت/دومينو).
 * الكروت مرسومة CSS، وبلاطات أشك دومينو بنفس وشوش الدومينو. */
const EgCards = {
  SUITS: { hearts: ['♥', 'هارت', 1], diamonds: ['♦', 'ديناري', 1], clubs: ['♣', 'تريفل', 0], spades: ['♠', 'بستوني', 0] },
  rankLabel(r) { return r === 1 ? 'A' : r === 11 ? 'J' : r === 12 ? 'Q' : r === 13 ? 'K' : String(r); },
  rankName(r) { return r === 1 ? 'آص' : r === 11 ? 'ولد' : r === 12 ? 'بنت' : r === 13 ? 'شايب' : String(r); },
  cardHTML(c, cls = '', onclick = '', cardId = '') {
    const [sym, name, red] = this.SUITS[c.suit];
    const special = (c.rank === 11 ? ' eg-jack' : '') + (c.rank === 7 && c.suit === 'diamonds' ? ' eg-koomi' : '');
    return `<span class="eg-card${red ? ' red' : ''}${special} ${cls}" ${cardId ? `data-card-id="${cardId}"` : ''} title="${this.rankName(c.rank)} ${name}" ${onclick ? `onclick="${onclick}"` : ''}>
      <span class="eg-corner">${this.rankLabel(c.rank)}<br>${sym}</span>
      <span class="eg-center">${c.rank > 10 ? this.rankName(c.rank) : sym}</span>
      <span class="eg-corner flip">${this.rankLabel(c.rank)}<br>${sym}</span></span>`;
  },
  backHTML(cls = '', onclick = '') {
    return `<span class="eg-card eg-back ${cls}" ${onclick ? `onclick="${onclick}"` : ''}><span class="eg-center">🂠</span></span>`;
  },
  playersHTML(st, metaFn) {
    return `<div class="dom-players">${st.players.filter(p => p.role === 'player').map(p => `
      <div class="dom-player ${st.turnId === p.id ? 'turn' : ''} ${p.removed ? 'removed' : ''}">
        <div class="dom-pname">${st.turnId === p.id ? '🎯 ' : ''}${escapeHtml(p.name)}${p.isBot ? ' 🤖' : ''}${p.id === App.playerId ? ' (إنت)' : ''}${p.removed ? ' 🚪' : ''}</div>
        <div class="dom-pmeta">${metaFn(p)}</div>
      </div>`).join('')}</div>`;
  },
  endHTML(st, winnerText) {
    if (st.phase !== 'roundOver' && st.phase !== 'matchOver') return '';
    return `<div class="dom-result"><p class="status-line">${winnerText}</p>
      ${App.isHost
        ? (st.phase === 'roundOver'
          ? `<button class="big-btn go-btn" onclick="App.action('nextRound')">▶ الراوند اللي بعده</button>`
          : `<button class="btn" onclick="App.send({type:'backToLobby'})">🔄 لعبة جديدة</button>`)
        : '<p class="hint">بانتظار المضيف…</p>'}</div>`;
  },
  nameOf(st, id) { return (st.players.find(p => p.id === id) || {}).name || 'لاعب'; },
};

/* ---------------- بصرة (كوتشينة) ---------------- */
const BasraUI = {
  state: null,
  onEvents(events) {
    for (const e of events || []) {
      if (e.type === 'basra') { SoundFX.uno(); App.toast('🔥 بصرة! +10'); }
      if (e.type === 'capture') SoundFX.play();
      if (e.type === 'threw') SoundFX.tick();
      if (e.type === 'redeal' || e.type === 'roundStart') SoundFX.deal();
      if (e.type === 'matchEnd') SoundFX.win();
    }
  },
  onState(st) {
    this.state = st;
    const myTurn = st.phase === 'playing' && st.turnId === App.playerId;
    $('basraBoard').innerHTML = EgCards.playersHTML(st, p =>
      `${st.mode === 'ffa' ? '⚔️ فردي · ' : (p.team === 0 || p.team === 'A' ? '🅰️ فريق أ · ' : '🅱️ فريق ب · ')}🂠 ${p.count} في الإيد · خد ${p.captured} · 🔥×${p.basras} · <b>${p.totalScore}</b> نقطة`);
    // Highlight what the hovered/selected card would take: cards that any
    // of my cards can capture get a glow; the exact preview is in title.
    const capturable = new Set(Object.values(st.captures || {}).flatMap(c => c.takenIds));
    $('basraTable').innerHTML = `<div class="eg-table">
      <div class="eg-table-head">الأرض · ${st.mode === 'ffa' ? '⚔️ كل واحد ضد الكل' : '👥 فرق'} · باقي في الكومة ${st.deckCount} من ${st.totalCards || ((st.deckCopies || 1) * 52)} (${st.deckCopies || 1} كومة) · راوند ${st.round}${st.totalRounds ? '/' + st.totalRounds : ''} · الهدف ${st.targetPoints} نقطة${st.totalRounds ? ` أو ${st.totalRounds} راوندات أيهما أول` : ''}</div>
      <div class="eg-row">${st.table.length
        ? st.table.map(c => EgCards.cardHTML(c, capturable.has(c.id) ? 'eg-takeable' : '')).join('')
        : '<span class="hint">الأرض فاضية — اللي يرمي كارت واللي بعده ياخده بنفس الرقم يعمل بصرة 🔥</span>'}</div></div>`;
    let status = '';
    if (st.phase === 'playing')
      status = myTurn ? '🎯 دورك — دوس على كارت تلعبه (الولد يقش الأرض، و7 الديناري الكومي)'
        : `⏳ دور ${escapeHtml(EgCards.nameOf(st, st.turnId))}…`;
    else if (st.phase === 'roundOver') status = '🏁 خلص الراوند — شوف النقط تحت';
    else if (st.matchWinnerTeam == null && !st.matchWinnerId) status = '🤝 تعادل في نهاية الراوندات — محدش كسب الجيم!';
    else if (st.mode === 'ffa') status = `👑 ${escapeHtml(EgCards.nameOf(st, st.matchWinnerId || st.matchWinnerTeam))} كسب الجيم!`;
    else status = `👑 فريق ${String(st.matchWinnerTeam) === '0' || st.matchWinnerTeam === 'A' ? '🅰️ أ' : '🅱️ ب'} كسب الجيم!`;
    $('basraStatus').textContent = status;
    const hand = st.me ? st.me.hand : [];
    $('basraHand').innerHTML = `<div class="eg-row eg-hand">${hand.map(c => {
      const cap = (st.captures || {})[c.id];
      const cls = myTurn ? (cap && cap.takenIds.length ? 'eg-legal' : '') : '';
      const label = cap && cap.basra ? '<span class="eg-badge">🔥 بصرة</span>'
        : cap && cap.takenIds.length ? `<span class="eg-badge">ياخد ${cap.takenIds.length}</span>` : '';
      return `<span class="eg-hand-item" data-card-id="${c.id}">${EgCards.cardHTML(c, cls, myTurn ? `App.action('playCard',{cardId:'${c.id}'})` : '')}${label}</span>`;
    }).join('') || '<span class="hint">إيدك فاضية</span>'}</div>`;
    let end = '';
    if (st.phase !== 'playing' && st.lastRound) {
      const rows = Object.entries(st.lastRound.breakdown).map(([team, b]) => {
        const names = st.mode === 'ffa'
          ? (st.players.find(p => p.id === team) || {}).name || team
          : st.players.filter(p => p.role === 'player' && String(p.team) === team).map(p => p.name).join(' و');
        return `<tr><td>${escapeHtml(names)}</td><td>${b.cards} كارت${b.majority ? ' (+30 أغلبية)' : ''}</td>
          <td>صور/مميز ${b.specials}</td><td>بصرات ${b.basraPts}</td><td><b>${b.total}</b></td>
          <td>المجموع ${st.teamScores[team]}</td></tr>`;
      }).join('');
      end = `<table class="score-table">${rows}</table>` + EgCards.endHTML(st,
        st.phase === 'matchOver' ? '👑 الفائز بالجيم اتحدد من المجموع فوق' : 'الراوند اللي بعده يبدأ بتوزيع جديد');
    }
    $('basraActions').innerHTML = end;
    $('basraLog').innerHTML = (st.log || []).map(l => `<li>${escapeHtml(l)}</li>`).join('');
  },
};

/* ---------------- الشايب ---------------- */
const ShayebUI = {
  state: null,
  onEvents(events) {
    for (const e of events || []) {
      if (e.type === 'drew') SoundFX.draw();
      if (e.type === 'pairThrown') SoundFX.play();
      if (e.type === 'finished') SoundFX.uno();
      if (e.type === 'roundEnd') SoundFX.tick();
      if (e.type === 'matchEnd') SoundFX.win();
      if (e.type === 'roundStart') SoundFX.deal();
    }
  },
  onState(st) {
    this.state = st;
    const myTurn = st.phase === 'playing' && st.turnId === App.playerId;
    $('shayebBoard').innerHTML = EgCards.playersHTML(st, p =>
      p.finishedPlace ? `✅ خرج مركز ${p.finishedPlace} · <b>${p.totalScore}</b> نقطة`
        : `🂠 ${p.count} كارت · أزواج ${p.pairs} · <b>${p.totalScore}</b> نقطة`);
    let status = '';
    if (st.phase === 'playing')
      status = myTurn
        ? `🎯 دورك — اسحب كارت مقلوب من ${escapeHtml(EgCards.nameOf(st, st.drawFromId))} (دوس على أي كارت في مروحته)`
        : `⏳ ${escapeHtml(EgCards.nameOf(st, st.turnId))} بيسحب من ${escapeHtml(EgCards.nameOf(st, st.drawFromId))}…`;
    else if (st.phase === 'roundOver')
      status = `👴 ${escapeHtml(EgCards.nameOf(st, st.loserId))} فضل معاه الشايب وخسر الراوند!`;
    else status = `👑 ${escapeHtml(EgCards.nameOf(st, st.matchWinnerId))} كسب الجيم!`;
    $('shayebStatus').textContent = `راوند ${st.round}/${st.totalRounds} · ${status}`;
    // The fan of face-down cards I draw from (only on my turn).
    let fan = '';
    if (myTurn && st.drawFromId) {
      const from = st.players.find(p => p.id === st.drawFromId);
      fan = `<div class="eg-table"><div class="eg-table-head">🂠 كروت ${escapeHtml(from.name)} المقلوبة — اختار واحد</div>
        <div class="eg-row eg-fan">${Array.from({ length: from.count }, (_, i) =>
          EgCards.backHTML('eg-legal', `App.action('drawCard',{index:${i}})`)).join('')}</div></div>`;
    }
    $('shayebFan').innerHTML = fan;
    const hand = st.me ? st.me.hand : [];
    $('shayebHand').innerHTML = `<div class="eg-row eg-hand">${hand.map(c =>
      EgCards.cardHTML(c, c.rank === 13 && c.suit === 'hearts' ? 'eg-shayeb' : '', '', c.id)).join('')
      || '<span class="hint">إيدك فاضية — إنت في أمان ✅</span>'}</div>
      ${st.me && st.me.hasShayeb ? '<p class="hint" style="text-align:center">👴 الشايب معاك! متخليش حد يعرف، وخلي اللي بعدك يسحبه منك</p>' : ''}`;
    $('shayebActions').innerHTML = EgCards.endHTML(st, status);
    $('shayebLog').innerHTML = (st.log || []).map(l => `<li>${escapeHtml(l)}</li>`).join('');
  },
};

/* ---------------- أشك (كروت / دومينو) ---------------- */
const AshakUI = {
  state: null,
  selected: new Set(),
  claimChoice: null,
  onEvents(events) {
    for (const e of events || []) {
      if (e.type === 'throw') SoundFX.play();
      if (e.type === 'challenge') { SoundFX.uno(); App.toast(e.honest === false ? '🚨 كداب فعلاً! شال الكومة' : '😇 كان صادق! اللي شك شال الكومة'); }
      if (e.type === 'passed') App.toast(`⏭️ لاعب عدّى دوره (${e.passStreak} ورا بعض)`);
      if (e.type === 'pileVoteStart') App.toast('🗳️ الكل عدّى! صوّتوا: الكومة تموت وتتشال نهائياً؟ لازم الكل يوافق', 5000);
      if (e.type === 'pileDied') App.toast(`💀 الكل وافق — الكومة ماتت واتشالت من اللعبة نهائياً (${e.pileCount})`, 5000);
      if (e.type === 'pileVoteRejected') App.toast('❌ حد رفض موت الكومة — اللي عليه الدور لازم يرمي أو يقول أشك (مفيش تعدية)', 5000);
      if (e.type === 'roundEnd') SoundFX.tick();
      if (e.type === 'matchEnd') SoundFX.win();
      if (e.type === 'roundStart') SoundFX.deal();
    }
  },
  tileHTML(t, cls = '', onclick = '', cardId = '') {
    return `<span class="dom-tile eg-tile ${cls}" ${cardId ? `data-card-id="${cardId}"` : ''} title="[${t.a}|${t.b}]" ${onclick ? `onclick="${onclick}"` : ''}>${DominoUI.faceHTML(t.a)}<span class="dom-sep"></span>${DominoUI.faceHTML(t.b)}</span>`;
  },
  itemHTML(st, item, cls, onclick) {
    return st.mode === 'domino' ? this.tileHTML(item, cls, onclick, item.id) : EgCards.cardHTML(item, cls, onclick, item.id);
  },
  toggle(id) {
    if (this.selected.has(id)) this.selected.delete(id);
    else if (this.selected.size < ((this.state && this.state.maxThrow) || 4)) this.selected.add(id);
    else App.toast(`أقصى حاجة ${(this.state && this.state.maxThrow) || 4} في الرمية الواحدة`);
    if (this.state) this.onState(this.state);
  },
  setClaim(claim) { this.claimChoice = claim; if (this.state) this.onState(this.state); },
  throwSelected() {
    const st = this.state;
    if (!st || !this.selected.size) { App.toast(`اختار من 1 لـ${st ? (st.maxThrow || 4) : 4} الأول`); return; }
    const extra = { itemIds: [...this.selected] };
    if (st.claim == null) {
      if (this.claimChoice == null) { App.toast(st.mode === 'domino' ? 'اختار رقم الإعلان' : 'اختار رقم الكارت اللي هتعلن بيه (A لحد K)'); return; }
      extra.claim = this.claimChoice;
    }
    this.selected.clear();
    this.claimChoice = null;
    App.action('throw', extra);
  },
  onState(st) {
    this.state = st;
    const myTurn = st.phase === 'playing' && st.turnId === App.playerId;
    if (!myTurn) { this.selected.clear(); }
    const handIds = new Set((st.me ? st.me.hand : []).map(c => c.id));
    for (const id of [...this.selected]) if (!handIds.has(id)) this.selected.delete(id);
    $('ashakBoard').innerHTML = EgCards.playersHTML(st, p =>
      `${st.mode === 'domino' ? '🁢' : '🂠'} ${p.count} · 🏆×${p.roundsWon} · <b>${p.totalScore}</b> نقطة`);
    const lastName = st.lastThrow ? EgCards.nameOf(st, st.lastThrow.playerId) : null;
    $('ashakPile').innerHTML = `<div class="eg-table">
      <div class="eg-table-head">${st.mode === 'domino' ? '🁢 أشك دومينو' : '🃏 أشك كروت'} · راوند ${st.round}/${st.totalRounds}
      ${st.claim != null ? `· الإعلان: <b>${escapeHtml(st.claimLabel)}</b> · الكومة فيها ${st.pileCount}` : '· كومة جديدة'}${st.passStreak ? ` · عدّى ${st.passStreak} ورا بعض` : ''}${st.deadCount ? ` · 💀 مات ${st.deadCount} من اللعبة` : ''}</div>
      <div class="eg-row">${st.pileCount
        ? Array.from({ length: Math.min(st.pileCount, 12) }, () =>
            st.mode === 'domino' ? '<span class="dom-tile eg-tile eg-back-tile"></span>' : EgCards.backHTML()).join('')
          + (st.pileCount > 12 ? `<span class="hint">+${st.pileCount - 12}</span>` : '')
        : '<span class="hint">مفيش كومة — اللي يبدأ يعلن ويرمي</span>'}</div>
      ${st.lastChallenge ? `<p class="hint" style="text-align:center">آخر أشك: ${escapeHtml(EgCards.nameOf(st, st.lastChallenge.challengerId))}
        شك في ${escapeHtml(EgCards.nameOf(st, st.lastChallenge.throwerId))} —
        ${st.lastChallenge.honest === false ? '🚨 طلع كداب وشال الكومة' : '😇 طلع صادق واللي شك شال الكومة'}
        (الرمية كانت: ${st.lastChallenge.flipped.map(c => st.mode === 'domino' ? `[${c.a}|${c.b}]` : `${EgCards.rankName(c.rank)} ${EgCards.SUITS[c.suit][1]}`).join('، ')})</p>` : ''}
    </div>`;
    let status = '';
    if (st.phase === 'playing' && st.vote)
      status = `🗳️ الكل عدّى ورا بعض — تصويت على موت الكومة (${st.vote.yesCount} موافق من ${st.vote.votedCount} صوّتوا، ولازم الكل يوافق من ${st.vote.total})`;
    else if (st.phase === 'playing') {
      if (st.pendingWinId && st.pendingWinId !== App.playerId)
        status = myTurn
          ? `⚠️ ${escapeHtml(EgCards.nameOf(st, st.pendingWinId))} خلّص ورقه! قول «أشك» لو شاكك، أو صدّقه وخلاص`
          : `⚠️ ${escapeHtml(EgCards.nameOf(st, st.pendingWinId))} خلّص ورقه ومستني اللي بعده يصدّق أو يشك`;
      else if (myTurn)
        status = st.claim == null
          ? `🎯 دورك — اختار ${st.mode === 'domino' ? 'رقم الإعلان' : 'رقم الكارت اللي هتعلن بيه (A لحد K)'} وارمي 1-${st.maxThrow || 4} مقلوبين (صادق أو كداب، محدش يعرف) — مفيش تعدية وانت بتبدأ الكومة`
          : `🎯 دورك — ارمي 1-${st.maxThrow || 4} على إعلان «${escapeHtml(st.claimLabel)}»${st.noPass ? ' (التعدية اترفضت — لازم ترمي أو تقول أشك)' : '، أو عدّي دورك'}، أو قول أشك على رمية ${escapeHtml(lastName || '')}`;
      else status = `⏳ دور ${escapeHtml(EgCards.nameOf(st, st.turnId))}…`;
    } else if (st.phase === 'roundOver')
      status = `🏆 ${escapeHtml(EgCards.nameOf(st, st.winnerId))} كسب الراوند +100`;
    else status = `👑 ${escapeHtml(EgCards.nameOf(st, st.matchWinnerId))} كسب الجيم!`;
    $('ashakStatus').textContent = status;
    // Actions ABOVE the hand — nothing is placed next to a bottom draw area.
    let actions = '';
    if (st.phase === 'playing' && st.vote) {
      const voted = st.vote.votes[App.playerId] !== undefined;
      actions = `<div class="eg-actions">
        <button class="big-btn go-btn" ${voted ? 'disabled' : ''} onclick="App.action('votePile',{approve:true})">✅ الكومة تموت (${st.vote.yesCount}/${st.vote.total})</button>
        <button class="big-btn danger" ${voted ? 'disabled' : ''} onclick="App.action('votePile',{approve:false})">❌ لأ، الكومة تفضل</button>
      </div><p class="hint" style="text-align:center">${voted ? 'صوّتك اتسجل — مستنيين الباقيين…' : 'لازم الكل يوافق عشان الكومة تموت وتتشال نهائياً. رفض واحد يخليها، وساعتها اللي عليه الدور لازم يرمي أو يقول أشك.'}</p>`;
    } else if (myTurn && st.phase === 'playing') {
      let claimBtns = '';
      if (st.claim == null) {
        const opts = st.mode === 'domino'
          ? [0, 1, 2, 3, 4, 5, 6].map(n => [n, `${['أبيض', 'يك', 'دو', 'سه', 'جهار', 'بيش', 'شيش'][n]} ${n}`])
          : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map(r => [r, EgCards.rankLabel(r)]);
        claimBtns = `<div class="eg-claims">${opts.map(([v, label]) =>
          `<button class="btn small ${String(this.claimChoice) === String(v).replace(/'/g, '') ? 'eg-claim-on' : ''}" onclick="AshakUI.setClaim(${v})">${label}</button>`).join('')}</div>`;
      }
      actions = `${claimBtns}<div class="eg-actions">
        <button class="big-btn go-btn" onclick="AshakUI.throwSelected()">🤥 ارمي ${this.selected.size || ''} مقلوب${st.claim != null ? ` على «${escapeHtml(st.claimLabel)}»` : ''}</button>
        ${st.lastThrow ? `<button class="big-btn danger" onclick="App.action('challenge')">🚨 أشك!</button>` : ''}
        ${st.pileCount && (!st.noPass || (st.powers && st.powers.power && st.powers.power.id === 'ashFreePass' && st.powers.ready)) ? `<button class="big-btn" onclick="App.action('pass')">⏭️ عدّي دوري</button>` : ''}
        ${st.pendingWinId && st.pendingWinId !== App.playerId
          ? `<button class="btn" onclick="App.action('concede')">🏳️ صدّقته، يكسب</button>` : ''}
      </div>`;
    }
    $('ashakActions').innerHTML = actions + EgCards.endHTML(st, status);
    const hand = st.me ? st.me.hand : [];
    $('ashakHand').innerHTML = `<div class="eg-row eg-hand">${hand.map(c =>
      this.itemHTML(st, c, (this.selected.has(c.id) ? 'eg-picked' : '') + (myTurn ? ' eg-legal' : ''),
        myTurn ? `AshakUI.toggle('${c.id}')` : '')).join('')
      || '<span class="hint">إيدك فاضية 🎉</span>'}</div>`;
    $('ashakLog').innerHTML = (st.log || []).map(l => `<li>${escapeHtml(l)}</li>`).join('');
  },
};
