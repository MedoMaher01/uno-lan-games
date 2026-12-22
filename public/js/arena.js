'use strict';
/* «الكل ضد الكل» UI — same question on every phone at once, one short typed
   answer, speed points. The correct answer is server-secret until reveal. */
const ArenaUI = {
  state: null, timerInt: null, focusedRound: 0,

  onEvents(events) {
    for (const e of events || []) {
      if (e.type === 'arenaReveal') App.toast('✅ اتكشفت الإجابة — شوف الترتيب!', 3200);
      if (e.type === 'arenaMatchOver') App.toast('🏁 خلصت الأسئلة!', 3600);
    }
  },

  onState(st) {
    // Preserve a half-typed answer across re-renders (someone else
    // answering must never wipe your typing in a speed race).
    const oldInput = $('arenaAnswerInput');
    const draft = oldInput ? oldInput.value : '';
    const hadFocus = oldInput && document.activeElement === oldInput;

    this.state = st;
    const me = st.you || {};
    const nameOf = id => (st.players.find(p => p.id === id) || {}).name || '';
    const isPlayer = me.role === 'player';
    const revealed = st.phase === 'reveal' || st.phase === 'matchOver';
    const medal = i => ['🥇', '🥈', '🥉'][i] || `${i + 1}.`;

    // Live ranking board (sorted by score from the server).
    $('arenaBoard').innerHTML = st.players.map((p, i) => `
      <div class="guess-side ${p.id === me.id ? 'active' : ''}">
        <div class="guess-side-name">${medal(i)} ${escapeHtml(p.name)}${p.id === me.id ? ' (إنت)' : ''}${st.phase === 'answer' && st.answeredIds.includes(p.id) ? ' ✅' : ''}</div>
        <div class="guess-score">${p.score}</div>
        <div class="guess-side-meta">✅ صح ×${p.correct} · ⚡ أسرع ×${p.fastest}</div>
      </div>`).join('');
    $('arenaMeta').textContent =
      `سؤال ${st.round} من ${st.totalRounds} · ${st.categoryLabel} · أول إجابة صح +1000 وبيقل بالترتيب والوقت`;

    let q = `<div class="guess-secret-box">❓ <b>${escapeHtml(st.question || '')}</b>`;
    if (revealed && st.answer)
      q += `<div style="font-size:24px;font-weight:900;margin-top:6px">✅ الإجابة: ${escapeHtml(st.answer)}</div>`;
    else if (st.phase === 'answer')
      q += `<div class="hint">اكتب إجابة قصيرة بسرعة — أول صح +1000، وكل مركز بعده أقل بـ75 وكل ثانية تأخير عن الأول أقل بـ5 (أقل حاجة 100)</div>`;
    q += '</div>';
    $('arenaQuestion').innerHTML = q;

    let status = '';
    if (st.phase === 'matchOver') status = st.matchWinnerId
      ? `👑 ${escapeHtml(nameOf(st.matchWinnerId))} كسب الكل ضد الكل بأعلى نقط!` : '🤝 تعادل على القمة في النقط';
    else if (st.phase === 'answer') status =
      `⚔️ الكل ضد الكل — جاوبوا! (${st.answeredIds.length}/${st.players.length} جاوبوا)`;
    else if (st.phase === 'reveal' && st.lastResult) {
      const first = st.lastResult.rows.find(r => r.rank === 1);
      status = first
        ? `⚡ أسرع إجابة صح: ${escapeHtml(first.name)} (+1000)`
        : '🤷 محدش جاوبها صح المرة دي';
    }
    $('arenaStatus').innerHTML = status;

    clearInterval(this.timerInt);
    const timerEl = $('arenaTimer');
    if (st.timerEndsAt && st.phase === 'answer') {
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
    if (st.phase === 'answer' && isPlayer) {
      if (st.yourAnswer == null) {
        A.push(`<div class="guess-input-row"><input id="arenaAnswerInput" maxlength="80" placeholder="إجابتك القصيرة…" autocomplete="off">
          <button class="btn go" onclick="ArenaUI.answer()">⚡ جاوب</button></div>
          <p class="hint">إجابة واحدة بس ومقفولة 🔒 — السرعة بتفرق!</p>`);
      } else A.push(`<p class="hint">✅ جاوبت: «${escapeHtml(st.yourAnswer)}» — مستنيين الباقيين أو التايمر…</p>`);
    }
    if (me.role === 'spectator' && st.phase !== 'matchOver')
      A.push('<p class="hint">👀 إنت مشاهد — السؤال والترتيب قدامك!</p>');
    if (App.isHost && st.phase !== 'matchOver') {
      if (st.phase === 'reveal')
        A.push(`<button class="big-btn go-btn" onclick="App.action('nextRound')">${st.round >= st.totalRounds ? '🏁 النتيجة النهائية' : '⏭️ السؤال اللي بعده'}</button>`);
      else {
        if (st.timerEndsAt) A.push(`<button class="btn small" onclick="App.action('pauseTimer')">⏸️ وقّف التايمر</button>`);
        else if (st.timerPausedMs != null) A.push(`<button class="btn small go" onclick="App.action('resumeTimer')">▶️ كمّل التايمر</button>`);
        A.push(`<button class="btn small" onclick="if(confirm('تكشف الإجابة دلوقتي؟'))App.action('hostAdvance')">⏭️ اكشف الإجابة (هوست)</button>`);
      }
    }
    if (st.phase === 'matchOver' && App.isHost)
      A.push(`<button class="big-btn go-btn" onclick="App.send({type:'backToLobby'})">↩️ ارجع للوبي</button>`);
    $('arenaActions').innerHTML = A.join('');
    const ai = $('arenaAnswerInput');
    if (ai) {
      ai.value = draft;
      ai.onkeydown = e => { if (e.key === 'Enter') ArenaUI.answer(); };
      if (hadFocus || this.focusedRound !== st.round) { ai.focus(); this.focusedRound = st.round; }
    }

    // Report: reveal rows with rank/time/points (+ host accept), else who answered.
    let lines = [];
    if (revealed && st.lastResult) {
      lines = st.lastResult.rows.map(r => {
        const time = r.elapsedMs != null ? ` · ⏱️ ${(r.elapsedMs / 1000).toFixed(1)}ث` : '';
        const accept = App.isHost && st.phase === 'reveal' && !r.correct && r.text
          ? ` <button class="btn small" onclick="App.action('hostAccept',{targetId:'${r.playerId}'})">✅ احسبها صح (هوست)</button>` : '';
        return `<li>${r.correct ? (r.rank === 1 ? '⚡' : '✅') : r.text ? '❌' : '🤐'} <b>${escapeHtml(r.name)}</b>: «${escapeHtml(r.text || '—')}»` +
          (r.correct ? ` — مركز ${r.rank} · <b>+${r.points}</b>${r.accepted ? ' (بقرار الهوست)' : ''}` : '') +
          `${time}${accept}</li>`;
      });
    } else {
      lines = st.players.map(p =>
        `<li>${st.answeredIds.includes(p.id) ? '✅ جاوب' : '⏳ لسه'} ${escapeHtml(p.name)}</li>`);
    }
    const hist = (st.history || []).slice().reverse().map(h =>
      `<li>سؤال ${h.round} (${escapeHtml(h.categoryLabel)}) · «${escapeHtml(h.question)}»<br>✅ «${escapeHtml(h.answer)}»` +
      (h.firstName ? ` · ⚡ الأسرع: <b>${escapeHtml(h.firstName)}</b>` : ' · محدش جاوب صح') +
      ` · صح: ${h.correctCount}</li>`);
    $('arenaReport').innerHTML = [...lines, ...hist].join('') || '<li class="dim">لسه أول سؤال بيبدأ!</li>';
    $('arenaLog').innerHTML = (st.log || []).slice().reverse().map(l => `<li>${escapeHtml(l)}</li>`).join('');
  },

  answer() {
    const v = $('arenaAnswerInput').value.trim();
    if (v) App.action('answer', { text: v });
  },
};
