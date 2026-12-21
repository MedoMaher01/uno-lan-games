'use strict';
/* Guessing game UI (لعبة التخمين). Roles: player / referee / spectator.
   The server enforces picture visibility; this file only renders what the
   state it received contains. Host screen (publicState) never has pictures. */
const GuessUI = {
  state: null, timerInt: null,

  onEvents(events) {
    for (const e of events || []) {
      if (e.type === 'guessTimerExpired') App.toast('⏰ الوقت خلص — السؤال راح!', 3000);
      if (e.type === 'guessQuestionRejected') App.toast('🚫 الحكم رفض السؤال (مكرر؟) — اسأل غيره', 3000);
      if (e.type === 'guessWrong') App.toast('❌ تخمين غلط!', 2600);
      if (e.type === 'guessHintCard') App.toast('💡 كارت التلميح اتلعب!', 2600);
      if (e.type === 'guessTripleCard') App.toast('🔥 كارت الـ3 أسئلة اتلعب!', 2600);
    }
  },

  onState(st) {
    this.state = st;
    const me = st.you || {};
    const mySide = me.role === 'player' ? me.team : null;
    const isRef = me.role === 'referee';
    const asking = st.asking;
    const myTurn = mySide && mySide === asking && st.phase === 'playing';
    const iAnswer = mySide && mySide !== asking && st.phase === 'playing';
    const pend = st.pending;

    // ---- scoreboard / report header ----
    const sideCard = s => {
      const d = st.sides[s];
      return `<div class="guess-side ${asking === s && st.phase === 'playing' ? 'active' : ''}">
        <div class="guess-side-name">${s === 'A' ? '🅰️' : '🅱️'} ${escapeHtml(d.name)}</div>
        <div class="guess-score">${d.score}</div>
        <div class="guess-side-meta">راوندات: ${d.roundsWon} · أسئلة الراوند: ${d.questions}<br>
        🎯 تخمينات: ${d.guessesLeft}/${st.maxGuesses}<br>${d.cards.hint ? '💡' : '🚫💡'} ${d.cards.triple ? '🔥' : '🚫🔥'}${d.players.length > 1 || st.mode === 'team' ? '<br>' + d.players.map(escapeHtml).join('، ') : ''}</div>
      </div>`;
    };
    $('guessBoard').innerHTML = sideCard('A') +
      `<div class="guess-mid">راوند ${st.round}/${st.totalRounds}<br><small>${escapeHtml(st.categoryLabel)}</small><br>
       <small>⚖️ الحكم: ${escapeHtml(st.referee)}</small></div>` + sideCard('B');

    // ---- secret picture(s) ----
    let secretHtml = '';
    if (st.secrets) { // referee / spectator: both
      const box = s => `<div class="guess-secret"><div class="guess-secret-cap">صورة ${escapeHtml(st.sides[s].name)} — الخصم بيخمنها</div>
        <img src="${st.secrets[s].img}" alt=""><div class="guess-secret-name">${escapeHtml(st.secrets[s].name)}</div></div>`;
      secretHtml = `<div class="guess-secrets">${box('A')}${box('B')}</div>`;
    } else if (st.mySecret) { // player: only what opponent must guess
      secretHtml = `<div class="guess-secrets single"><div class="guess-secret">
        <div class="guess-secret-cap">🙈 الصورة اللي خصمك بيخمنها — جاوب على أسئلته</div>
        <img src="${st.mySecret.img}" alt=""><div class="guess-secret-name">${escapeHtml(st.mySecret.name)}</div></div></div>`;
    }
    $('guessSecret').innerHTML = secretHtml;

    // ---- status line ----
    let status = '';
    if (st.phase === 'matchOver') {
      status = st.matchWinner === 'draw' ? '🤝 الماتش خلص تعادل!'
        : `🏆 ${escapeHtml(st.sides[st.matchWinner].name)} كسب الماتش ${st.sides.A.score}–${st.sides.B.score}`;
    } else if (st.phase === 'roundOver') {
      status = (st.roundWinner ? `🎯 ${escapeHtml(st.sides[st.roundWinner].name)} كسب الراوند!` : '🏁 الراوند خلص من غير فائز')
        + (st.revealed ? `<br>الصورتين كانوا: 🅰️ ${escapeHtml(st.revealed.A)} · 🅱️ ${escapeHtml(st.revealed.B)}` : '');
    } else if (st.hintDemand) {
      status = `💡 ${escapeHtml(st.sides[st.hintDemand].name)} مجبر يدّي تلميح دلوقتي`;
    } else if (pend && pend.status === 'awaitingReferee') {
      status = pend.kind === 'guess'
        ? `🎯 ${escapeHtml(st.sides[pend.side].name)} خمّن: «${escapeHtml(pend.text)}» — الحكم بيحكم…`
        : `❓ ${escapeHtml(st.sides[pend.side].name)} سأل: «${escapeHtml(pend.text)}» — الحكم بيأكد…`;
    } else if (pend && pend.status === 'awaitingAnswer') {
      status = `❓ «${escapeHtml(pend.text)}» — ${escapeHtml(st.sides[pend.side === 'A' ? 'B' : 'A'].name)} يجاوب أيوه ولا لأ`;
    } else {
      status = `🎤 دور ${escapeHtml(st.sides[asking].name)} يسأل${st.tripleLeft ? ` (🔥 باقي ${st.tripleLeft + 1} أسئلة ورا بعض)` : ''}`;
    }
    $('guessStatus').innerHTML = status;

    // ---- pressure timer ----
    clearInterval(this.timerInt);
    const timerEl = $('guessTimer');
    if (st.timerEndsAt && st.phase === 'playing') {
      const offset = (st.serverNow || Date.now()) - Date.now();
      const tick = () => {
        const left = Math.max(0, st.timerEndsAt - (Date.now() + offset));
        timerEl.textContent = `⏰ ${(left / 1000).toFixed(1)}`;
        timerEl.classList.toggle('hidden', left <= 0);
        if (left <= 0) clearInterval(this.timerInt);
      };
      tick(); this.timerInt = setInterval(tick, 100);
    } else if (st.timerPausedMs != null && st.phase === 'playing') {
      timerEl.textContent = `⏸️ ${(st.timerPausedMs / 1000).toFixed(1)}`;
      timerEl.classList.remove('hidden');
    } else timerEl.classList.add('hidden');

    // ---- action area by role ----
    const A = [];
    if (st.phase === 'playing') {
      if (isRef) {
        if (pend && pend.status === 'awaitingReferee' && pend.kind === 'question') {
          A.push(`<button class="btn go" onclick="App.action('refConfirm')">✅ أكّد السؤال</button>`);
          A.push(`<button class="btn danger" onclick="App.action('refReject')">🚫 ارفض (مكرر)</button>`);
        } else if (pend && pend.kind === 'guess') {
          A.push(`<button class="btn go" onclick="App.action('refJudge',{correct:true})">🎯 صح!</button>`);
          A.push(`<button class="btn danger" onclick="App.action('refJudge',{correct:false})">❌ غلط</button>`);
        } else if (!pend && !st.hintDemand) {
          if (st.timerEndsAt) A.push(`<button class="btn" onclick="App.action('refPauseTimer')">⏸️ وقّف التايمر</button>`);
          else if (st.timerPausedMs != null) A.push(`<button class="btn go" onclick="App.action('refResumeTimer')">▶️ كمّل التايمر</button>`);
          else A.push(`<button class="btn danger" onclick="App.action('refTimer')">⏰ شغّل تايمر الـ5 ثواني</button>`);
        }
        A.push(`<button class="btn small" onclick="GuessUI.endRound()">🏁 إنهاء الراوند</button>`);
      }
      if (myTurn && !pend && !st.hintDemand) {
        A.push(`<div class="guess-input-row"><input id="guessAskInput" maxlength="200" placeholder="سؤال أيوه/لأ…">
          <button class="btn go" onclick="GuessUI.ask()">❓ اسأل</button></div>`);
        if (st.sides[mySide].guessesLeft > 0)
          A.push(`<div class="guess-input-row"><input id="guessGuessInput" maxlength="120" placeholder="تخمينك النهائي… (باقي ${st.sides[mySide].guessesLeft})">
            <button class="btn" onclick="GuessUI.guess()">🎯 خمّن</button></div>`);
        else A.push('<p class="hint">🎯 تخميناتك خلصت في الراوند ده — اسأل بس</p>');
        const cards = st.sides[mySide].cards;
        A.push(`<div class="guess-cards">
          <button class="btn small" ${cards.hint ? '' : 'disabled'} onclick="App.action('useCard',{card:'hint'})">💡 إجبار تلميح ${cards.hint ? '(مرة واحدة)' : '(اتستخدم)'}</button>
          <button class="btn small" ${cards.triple ? '' : 'disabled'} onclick="App.action('useCard',{card:'triple'})">🔥 3 أسئلة ورا بعض ${cards.triple ? '(مرة واحدة)' : '(اتستخدم)'}</button>
        </div>`);
      }
      if (iAnswer && pend && pend.status === 'awaitingAnswer') {
        A.push(`<div class="guess-answer-row">
          <button class="btn go big-answer" onclick="App.action('answer',{yes:true})">✅ أيوه</button>
          <button class="btn danger big-answer" onclick="App.action('answer',{yes:false})">❌ لأ</button></div>`);
      }
      if (mySide && st.hintDemand === mySide) {
        A.push(`<div class="guess-input-row"><input id="guessHintInput" maxlength="200" placeholder="اكتب التلميح (من غير ما تقول الاسم!)…">
          <button class="btn go" onclick="GuessUI.hint()">💡 ابعت التلميح</button></div>`);
      }
      if (me.role === 'spectator') A.push('<p class="hint">👀 إنت مشاهد — الصور والتقرير قدامك، استمتع!</p>');
    } else if (st.phase === 'roundOver') {
      if (isRef || App.isHost) A.push(`<button class="big-btn go-btn" onclick="App.action('nextRound')">▶ الراوند اللي بعده</button>`);
      else A.push('<p class="hint">في انتظار الحكم يبدأ الراوند اللي بعده…</p>');
    } else if (st.phase === 'matchOver') {
      if (App.isHost) A.push(`<button class="big-btn go-btn" onclick="App.send({type:'backToLobby'})">↩️ ارجع للوبي</button>`);
    }
    $('guessActions').innerHTML = A.join('');
    const askInput = $('guessAskInput');
    if (askInput) askInput.onkeydown = e => { if (e.key === 'Enter') GuessUI.ask(); };
    const guessInput = $('guessGuessInput');
    if (guessInput) guessInput.onkeydown = e => { if (e.key === 'Enter') GuessUI.guess(); };

    // ---- report: question log + hints + log ----
    const ansIcon = a => a === true ? '✅ أيوه' : a === false ? '❌ لأ' : a === 'rejected' ? '🚫 مرفوض'
      : a === 'guess-wrong' ? '❌ غلط' : a === 'guess-right' ? '🎯 صح' : '⏳';
    $('guessQuestions').innerHTML = st.questionLog.map(q =>
      `<li>${q.side === 'A' ? '🅰️' : '🅱️'} ${escapeHtml(q.text)} <b>${ansIcon(q.answer)}</b></li>`).join('')
      || '<li class="dim">لسه مفيش أسئلة</li>';
    $('guessHints').innerHTML = st.hints.map(h =>
      `<li>💡 من ${escapeHtml(st.sides[h.fromSide].name)}: «${escapeHtml(h.text)}»</li>`).join('');
    $('guessLog').innerHTML = (st.log || []).slice().reverse().map(l => `<li>${escapeHtml(l)}</li>`).join('');
  },

  ask() { const v = $('guessAskInput').value.trim(); if (v) App.action('ask', { text: v }); },
  guess() {
    const v = $('guessGuessInput').value.trim();
    if (v && confirm(`تخمينك النهائي: «${v}»؟ لو غلط هيتحرق تخمين والدور هيروح.`)) App.action('guess', { text: v });
  },
  hint() { const v = $('guessHintInput').value.trim(); if (v) App.action('giveHint', { text: v }); },
  endRound() {
    const st = this.state;
    showModal(`<h3>🏁 إنهاء الراوند</h3>
      <button class="btn go" style="display:block;width:100%;margin:8px 0" onclick="hideModal();App.action('refEndRound',{winner:'A'})">🅰️ ${escapeHtml(st.sides.A.name)} يكسب</button>
      <button class="btn go" style="display:block;width:100%;margin:8px 0" onclick="hideModal();App.action('refEndRound',{winner:'B'})">🅱️ ${escapeHtml(st.sides.B.name)} يكسب</button>
      <button class="btn" style="display:block;width:100%;margin:8px 0" onclick="hideModal();App.action('refEndRound',{winner:null})">من غير فائز</button>
      <button class="btn small" onclick="hideModal()">إلغاء</button>`);
  },
};
