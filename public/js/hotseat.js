'use strict';
/* Hot Seat UI (الكرسي السخن — Who Said It / You're Out).
   The server enforces word visibility; this file only renders what the
   state it received contains. Host screen (publicState) never has the word. */
const HotSeatUI = {
  state: null, timerInt: null,

  onEvents(events) {
    for (const e of events || []) {
      if (e.type === 'hotSeatOver' && e.outcome === 'caught') App.toast('🎯 اتكشف! You\'re Out!', 3200);
      if (e.type === 'hotSeatOver' && e.outcome === 'survived') App.toast('⏰ نجا! الكلمة فضلت مخفية', 3200);
      if (e.type === 'hotGuessWrong') App.toast('❌ تخمين غلط — اتحرق تخمينك في الكرسي ده', 2800);
      if (e.type === 'hotAnswered' && e.answer === 'evade') App.toast('🌀 مراوغة!', 2000);
    }
  },

  onState(st) {
    this.state = st;
    const me = st.you || {};
    const isHot = me.id === st.hotSeatId;
    const isAsker = me.id === st.askerId && st.phase === 'playing';
    const isRef = me.role === 'referee';
    const pend = st.pending;
    const nameOf = id => (st.players.find(p => p.id === id) || {}).name || '';

    // ---- scoreboard ----
    $('hotBoard').innerHTML = st.players.map(p => `
      <div class="guess-side ${p.id === st.hotSeatId && st.phase === 'playing' ? 'active' : ''}" style="${p.out ? 'opacity:.45' : ''}">
        <div class="guess-side-name">${p.out ? '💀' : p.id === st.hotSeatId ? '🔥' : p.id === st.askerId ? '🎤' : '🧍'} ${escapeHtml(p.name)}${p.id === me.id ? ' (إنت)' : ''}</div>
        <div class="guess-score">${p.score}</div>
        <div class="guess-side-meta">${p.out ? 'بره — You\'re Out!' : `نجا ×${p.survived} · عرف ×${p.guessedRight}`}</div>
      </div>`).join('');
    $('hotMeta').textContent = `راوند ${st.round}/${st.totalRounds} · ${st.categoryLabel} · الكذب ممنوع، المراوغة مسموحة${st.referee ? ' · ⚖️ الحكم: ' + st.referee : ''}`;

    // ---- secret word (only if the server sent it to ME) ----
    $('hotSecret').innerHTML = st.word ? `
      <div class="guess-secrets single"><div class="guess-secret">
        <div class="guess-secret-cap">${isHot ? '🔥 كلمتك السرية — جاوب أيوه/لأ/مراوغة، ممنوع الكذب!' : '🙈 الكلمة السرية (إنت شايفها لأنك حكم/مشاهد)'}</div>
        ${st.word.img ? `<img src="${st.word.img}" alt="">` : ''}
        <div class="guess-secret-name">${escapeHtml(st.word.name)}</div>
      </div></div>` : '';

    // ---- status ----
    let status = '';
    if (st.phase === 'matchOver') {
      status = st.matchWinnerId
        ? `👑 ${escapeHtml(nameOf(st.matchWinnerId))} آخر واحد فضل مخفي — كسب الماتش!`
        : '🤝 الماتش خلص تعادل في النقط';
      if (st.revealed) status += `<br>آخر كلمة كانت: «${escapeHtml(st.revealed.name)}»`;
    } else if (st.phase === 'seatOver') {
      status = (st.seatResult.outcome === 'survived'
        ? `⏰ ${escapeHtml(nameOf(st.seatResult.hotSeatId))} نجا!`
        : `🎯 ${escapeHtml(nameOf(st.seatResult.hotSeatId))} اتكشف — You're Out!`)
        + (st.revealed ? `<br>الكلمة كانت: «${escapeHtml(st.revealed.name)}»` : '');
    } else if (pend && pend.kind === 'guess') {
      status = `🎯 ${escapeHtml(nameOf(pend.byId))} خمّن: «${escapeHtml(pend.text)}» — الحكم بيحكم…`;
    } else if (pend && pend.kind === 'question') {
      status = `❓ ${escapeHtml(nameOf(pend.byId))}: «${escapeHtml(pend.text)}» — ${escapeHtml(nameOf(st.hotSeatId))} يجاوب`;
    } else {
      status = `🔥 ${escapeHtml(nameOf(st.hotSeatId))} في الكرسي · 🎤 دور ${escapeHtml(nameOf(st.askerId))} يسأل`;
    }
    $('hotStatus').innerHTML = status;

    // ---- seat timer ----
    clearInterval(this.timerInt);
    const timerEl = $('hotTimer');
    if (st.timerEndsAt && st.phase === 'playing') {
      const offset = (st.serverNow || Date.now()) - Date.now();
      const tick = () => {
        const left = Math.max(0, st.timerEndsAt - (Date.now() + offset));
        const sec = Math.ceil(left / 1000);
        timerEl.textContent = `⏰ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
        timerEl.classList.toggle('hidden', left <= 0);
        if (left <= 0) clearInterval(this.timerInt);
      };
      tick(); this.timerInt = setInterval(tick, 200);
    } else if (st.timerPausedMs != null && st.phase === 'playing') {
      const sec = Math.ceil(st.timerPausedMs / 1000);
      timerEl.textContent = `⏸️ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
      timerEl.classList.remove('hidden');
    } else timerEl.classList.add('hidden');

    // ---- actions by role ----
    const A = [];
    if (st.phase === 'playing') {
      if (isAsker && !pend) {
        A.push(`<div class="guess-input-row"><input id="hotAskInput" maxlength="200" placeholder="سؤال أيوه/لأ لـ${escapeHtml(nameOf(st.hotSeatId))}…">
          <button class="btn go" onclick="HotSeatUI.ask()">❓ اسأل</button></div>`);
        const myGuesses = (st.players.find(p => p.id === me.id) || {}).guessesLeft;
        if (myGuesses > 0)
          A.push(`<div class="guess-input-row"><input id="hotGuessInput" maxlength="120" placeholder="تخمينك للكلمة (مرة واحدة في الكرسي ده)…">
            <button class="btn" onclick="HotSeatUI.guess()">🎯 خمّن</button></div>`);
        else A.push('<p class="hint">🎯 تخمينك اتحرق في الكرسي ده — اسأل بس</p>');
      }
      if (isHot && pend && pend.kind === 'question') {
        A.push(`<div class="guess-answer-row">
          <button class="btn go big-answer" onclick="App.action('answer',{answer:true})">✅ أيوه</button>
          <button class="btn danger big-answer" onclick="App.action('answer',{answer:false})">❌ لأ</button>
          <button class="btn big-answer" onclick="App.action('answer',{answer:'evade'})">🌀 مراوغة</button></div>`);
      }
      if (isRef && pend && pend.kind === 'guess') {
        A.push(`<button class="btn go" onclick="App.action('refJudge',{correct:true})">🎯 صح — بره!</button>`);
        A.push(`<button class="btn danger" onclick="App.action('refJudge',{correct:false})">❌ غلط</button>`);
      }
      if (isRef || App.isHost) {
        if (st.timerEndsAt) A.push(`<button class="btn small" onclick="App.action('pauseTimer')">⏸️ وقّف التايمر</button>`);
        else if (st.timerPausedMs != null) A.push(`<button class="btn small go" onclick="App.action('resumeTimer')">▶️ كمّل التايمر</button>`);
        A.push(`<button class="btn small" onclick="HotSeatUI.endSeat()">🏁 إنهاء الكرسي</button>`);
      }
      if (me.role === 'spectator') A.push('<p class="hint">👀 إنت مشاهد — الكلمة والتقرير قدامك، استمتع بالاستجواب!</p>');
      const myP = st.players.find(p => p.id === me.id);
      if (myP && myP.out) A.push('<p class="hint">💀 إنت بره — تتفرج على الباقيين بيقعوا واحد واحد</p>');
    } else if (st.phase === 'seatOver') {
      if (isRef || App.isHost) A.push(`<button class="big-btn go-btn" onclick="App.action('nextSeat')">▶ الكرسي اللي بعده</button>`);
      else A.push('<p class="hint">في انتظار الهوست يبدأ الكرسي اللي بعده…</p>');
    } else if (st.phase === 'matchOver') {
      if (App.isHost) A.push(`<button class="big-btn go-btn" onclick="App.send({type:'backToLobby'})">↩️ ارجع للوبي</button>`);
    }
    $('hotActions').innerHTML = A.join('');
    const askInput = $('hotAskInput');
    if (askInput) askInput.onkeydown = e => { if (e.key === 'Enter') HotSeatUI.ask(); };
    const guessInput = $('hotGuessInput');
    if (guessInput) guessInput.onkeydown = e => { if (e.key === 'Enter') HotSeatUI.guess(); };

    // ---- report ----
    const ansIcon = a => a === true ? '✅ أيوه' : a === false ? '❌ لأ' : a === 'evade' ? '🌀 مراوغة'
      : a === 'guess-wrong' ? '❌ غلط' : a === 'guess-right' ? '🎯 صح — بره!' : '⏳';
    $('hotQuestions').innerHTML = st.questionLog.map(q =>
      `<li>🎤 ${escapeHtml(q.byName)}: ${escapeHtml(q.text)} <b>${ansIcon(q.answer)}</b></li>`).join('')
      || '<li class="dim">لسه مفيش أسئلة — الاستجواب يبدأ!</li>';
    $('hotLog').innerHTML = (st.log || []).slice().reverse().map(l => `<li>${escapeHtml(l)}</li>`).join('');
  },

  ask() { const v = $('hotAskInput').value.trim(); if (v) App.action('ask', { text: v }); },
  guess() {
    const v = $('hotGuessInput').value.trim();
    if (v && confirm(`تخمينك: «${v}»؟ لو غلط تخمينك بيتحرق في الكرسي ده.`)) App.action('guess', { text: v });
  },
  endSeat() {
    showModal(`<h3>🏁 إنهاء الكرسي</h3>
      <button class="btn go" style="display:block;width:100%;margin:8px 0" onclick="hideModal();App.action('endSeat',{outcome:'survived'})">⏰ نجا — الكلمة فضلت مخفية</button>
      <button class="btn danger" style="display:block;width:100%;margin:8px 0" onclick="hideModal();App.action('endSeat',{outcome:'caught'})">🎯 اتكشف — You're Out!</button>
      <button class="btn small" onclick="hideModal()">إلغاء</button>`);
  },
};
