'use strict';
/* Insight UI — كلاسيك / بلاك آوت + عجلة عقوبات / باتل. Answers anonymous
   while picking/voting; authors revealed after (server-enforced). */
const InsightUI = {
  state: null, timerInt: null, wheelShownFor: null,

  onEvents(events) {
    for (const e of events || []) {
      if (e.type === 'insightPickStart') App.toast('👀 الإجابات وصلت — المختار يختار الأفضل!', 3200);
      if (e.type === 'insightVoteStart') App.toast('🗳️ صوّتوا على أفضل إكمال!', 3200);
      if (e.type === 'insightWheel') App.toast('🎡 عجلة العقوبات لفت!', 3600);
      if (e.type === 'insightMatchOver') App.toast('🏁 اللعبة خلصت!', 3600);
    }
  },

  onState(st) {
    this.state = st;
    const me = st.you || {};
    const nameOf = id => (st.players.find(p => p.id === id) || {}).name || '';
    const isPlayer = me.role === 'player';
    const revealed = ['reveal', 'wheel', 'matchOver'].includes(st.phase);

    $('insightBoard').innerHTML = st.players.map(p => `
      <div class="guess-side ${p.id === st.subjectId && st.phase !== 'matchOver' ? 'active' : ''}">
        <div class="guess-side-name">${p.id === st.subjectId && st.flow !== 'battle' ? '🎯' : '🧍'} ${escapeHtml(p.name)}${p.id === me.id ? ' (إنت)' : ''}${st.phase === 'answer' && st.answeredIds.includes(p.id) ? ' ✅' : ''}${st.phase === 'vote' && st.votedIds.includes(p.id) ? ' 🗳️' : ''}</div>
        <div class="guess-score">${p.score}</div>
        <div class="guess-side-meta">🏆 فاز ×${p.wins}${p.punished ? ` · 🎡 اتعاقب ×${p.punished}` : ''}</div>
      </div>`).join('');
    $('insightMeta').textContent = `جولة ${st.round} من ${st.totalRounds} · ${st.flowLabel} · ${st.categoryLabel} · أفضل إجابة +100`;

    // question + wheel
    let q = `<div class="guess-secret-box">${st.flow === 'battle' ? '✍️ كمّل الجملة' : '❓ السؤال'}: <b>${escapeHtml(st.question || '')}</b>`;
    if (st.flow === 'classic' && st.phase === 'answer')
      q += `<div class="hint">${st.isSubject ? '🎯 إنت المختار! جاوب إجابتك الحقيقية في السر، وبعدين اختار أفضل إجابة من الباقيين' : `جاوب زي ما تفتكر ${escapeHtml(st.subjectName || '')} هيجاوب — أو بأقنع إجابة!`}</div>`;
    if (st.flow === 'blackout' && st.phase === 'answer')
      q += `<div class="hint">${st.isSubject ? '🌑 إنت اللي مش هتجاوب — هتختار أفضل إجابة، وبعدها عجلة العقوبات هتلف 🎡' : 'جاوب، وبعدها عجلة العقوبات هتلف على حد فيكم 🎡'}</div>`;
    q += '</div>';
    if (st.phase === 'wheel' && st.wheel) {
      q += `<div class="guess-secret-box" style="text-align:center">
        <div style="font-size:64px" class="insight-wheel">🎡</div>
        <div style="font-size:22px;font-weight:900">العقاب وقع على ${escapeHtml(nameOf(st.wheel.targetId))}!</div>
        <div style="font-size:20px">${escapeHtml(st.wheel.punishment)}</div>
        <div class="hint">نفّذ العقاب في الحقيقة قدام القعدة 😈</div></div>`;
    }
    $('insightQuestion').innerHTML = q;

    let status = '';
    if (st.phase === 'matchOver') status = st.matchWinnerId
      ? `👑 ${escapeHtml(nameOf(st.matchWinnerId))} كسب اللعبة بأعلى نقط!` : '🤝 تعادل على القمة في النقط';
    else if (st.phase === 'answer') status = `✍️ وقت الإجابة (${st.answeredIds.length}/${st.answererIds.length} جاوبوا)`;
    else if (st.phase === 'pick') status = st.isSubject
      ? '👀 اختار أفضل/أقنع إجابة — الأسماء مخفية!'
      : `👀 ${escapeHtml(st.subjectName || '')} بيختار أفضل إجابة…`;
    else if (st.phase === 'vote') status = `🗳️ صوّت على أفضل إكمال (${st.votedIds.length}/${st.players.length} صوتوا)`;
    else if (st.phase === 'wheel') status = '🎡 عجلة العقوبات حسمت — نفّذوا العقاب!';
    else if (st.phase === 'reveal' && st.lastResult) {
      status = st.flow === 'battle'
        ? (st.lastResult.winners && st.lastResult.winners.length
          ? `🏆 أفضل إكمال من ${st.lastResult.winners.map(id => escapeHtml(nameOf(id))).join(' و')} (+${st.lastResult.pts})`
          : '🤷 الجولة من غير فائز')
        : `🏆 ${escapeHtml(st.subjectName || '')} اختار إجابة ${escapeHtml(nameOf(st.pickedId))} (+100${st.lastResult.bonus ? ' +50 بونص 🧠' : ''})`;
    }
    $('insightStatus').innerHTML = status;

    clearInterval(this.timerInt);
    const timerEl = $('insightTimer');
    if (st.timerEndsAt && ['answer', 'pick', 'vote'].includes(st.phase)) {
      const offset = (st.serverNow || Date.now()) - Date.now();
      const tick = () => {
        const left = Math.max(0, st.timerEndsAt - (Date.now() + offset));
        const sec = Math.ceil(left / 1000);
        timerEl.textContent = `⏰ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
        timerEl.classList.toggle('hidden', left <= 0);
        if (left <= 0) clearInterval(this.timerInt);
      };
      tick(); this.timerInt = setInterval(tick, 200);
    } else if (st.timerPausedMs != null) {
      const sec = Math.ceil(st.timerPausedMs / 1000);
      timerEl.textContent = `⏸️ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
      timerEl.classList.remove('hidden');
    } else timerEl.classList.add('hidden');

    const A = [];
    const iAnswer = isPlayer && st.answererIds.includes(me.id);
    if (st.phase === 'answer' && iAnswer) {
      if (st.yourAnswer == null) {
        A.push(`<div class="guess-input-row"><input id="insightAnswerInput" maxlength="160" placeholder="إجابتك…">
          <button class="btn go" onclick="InsightUI.answer()">✍️ جاوب</button></div>
          <p class="hint">إجابتك هتظهر من غير اسمك 🔒</p>`);
      } else A.push(`<p class="hint">✅ جاوبت: «${escapeHtml(st.yourAnswer)}» — مستنيين الباقيين…</p>`);
    } else if (st.phase === 'answer' && st.isSubject && st.flow === 'blackout') {
      A.push('<p class="hint">🌑 إنت مش بتجاوب الجولة دي — استنى الإجابات واختار الأفضل</p>');
    } else if (st.phase === 'pick' && st.isSubject) {
      A.push('<p class="hint">اختار أفضل/أقنع إجابة — صاحبها هياخد +100 🏆</p>');
      for (const a of st.anonymousAnswers)
        A.push(`<button class="btn" style="display:block;width:100%;margin:6px 0" onclick="App.action('pick',{key:${a.key}})">💬 ${escapeHtml(a.text)}</button>`);
    } else if (st.phase === 'vote' && isPlayer) {
      if (st.yourVoteKey == null) {
        A.push('<p class="hint">صوّت على أفضل إكمال — مينفعش تصوت على إجابتك 🔒</p>');
        for (const a of st.anonymousAnswers)
          A.push(`<button class="btn" style="display:block;width:100%;margin:6px 0" onclick="App.action('vote',{key:${a.key}})">💬 ${escapeHtml(a.text)}</button>`);
      } else A.push('<p class="hint">🗳️ صوّتت — مستنيين باقي الأصوات…</p>');
    }
    if (me.role === 'spectator' && st.phase !== 'matchOver')
      A.push('<p class="hint">👀 إنت مشاهد — الإجابات والاختيار قدامك!</p>');
    if (App.isHost && st.phase !== 'matchOver') {
      if (st.phase === 'reveal' || st.phase === 'wheel')
        A.push(`<button class="big-btn go-btn" onclick="App.action('nextRound')">${st.round >= st.totalRounds ? '🏁 النتيجة النهائية' : '⏭️ الجولة اللي بعدها'}</button>`);
      else {
        if (st.timerEndsAt) A.push(`<button class="btn small" onclick="App.action('pauseTimer')">⏸️ وقّف التايمر</button>`);
        else if (st.timerPausedMs != null) A.push(`<button class="btn small go" onclick="App.action('resumeTimer')">▶️ كمّل التايمر</button>`);
        A.push(`<button class="btn small" onclick="if(confirm('تكمّل المرحلة دي يدوياً؟'))App.action('hostAdvance')">⏭️ كمّل المرحلة (هوست)</button>`);
      }
    }
    if (st.phase === 'matchOver' && App.isHost)
      A.push(`<button class="big-btn go-btn" onclick="App.send({type:'backToLobby'})">↩️ ارجع للوبي</button>`);
    $('insightActions').innerHTML = A.join('');
    const ai = $('insightAnswerInput');
    if (ai) { ai.onkeydown = e => { if (e.key === 'Enter') InsightUI.answer(); }; ai.focus(); }

    // report
    let lines = [];
    if (revealed) {
      lines = Object.entries(st.answers).map(([id, text]) =>
        `<li>${id === st.pickedId || (st.lastResult && (st.lastResult.winners || []).includes(id)) ? '🏆' : id === st.subjectId && st.flow === 'classic' ? '💡' : '🧍'} <b>${escapeHtml(nameOf(id))}</b>: «${escapeHtml(text)}»</li>`);
    } else if (st.phase === 'pick' || st.phase === 'vote') {
      lines = st.anonymousAnswers.map(a => `<li>💬 «${escapeHtml(a.text)}»</li>`);
    } else {
      lines = st.answererIds.map(id => `<li>${st.answeredIds.includes(id) ? '✅' : '⏳'} ${escapeHtml(nameOf(id))}</li>`);
    }
    const hist = (st.history || []).slice().reverse().map(h =>
      `<li>جولة ${h.round} · «${escapeHtml(h.question)}»` +
      (h.pickedName ? `<br>🏆 اختار إجابة <b>${escapeHtml(h.pickedName)}</b>` : '') +
      (h.winners && h.winners.length ? `<br>🏆 الفائز: <b>${h.winners.map(escapeHtml).join(' و')}</b>` : '') +
      (h.wheel ? `<br>🎡 العقاب على <b>${escapeHtml(h.wheel.targetName)}</b>: ${escapeHtml(h.wheel.punishment)}` : '') + '</li>');
    $('insightReport').innerHTML = [...lines, ...hist].join('') || '<li class="dim">لسه أول جولة بتبدأ!</li>';
    $('insightLog').innerHTML = (st.log || []).slice().reverse().map(l => `<li>${escapeHtml(l)}</li>`).join('');
  },

  answer() {
    const v = $('insightAnswerInput').value.trim();
    if (v) App.action('answer', { text: v });
  },
};
