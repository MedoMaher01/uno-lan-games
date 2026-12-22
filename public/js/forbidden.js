'use strict';
/* «ممنوع تجاوب متلي» UI — same challenge + forbidden answer on every phone
   at once, one locked answer, unique +100 / fastest unique +50 bonus /
   duplicate +25 / forbidden or wrong 0. Answers stay secret until reveal. */
const ForbiddenUI = {
  state: null, timerInt: null, focusedRound: 0,

  onEvents(events) {
    for (const e of events || []) {
      if (e.type === 'forbiddenReveal') App.toast('👀 اتكشفت الإجابات — مين كرر ومين وقع في الممنوعة؟', 3200);
      if (e.type === 'forbiddenMatchOver') App.toast('🏁 خلصت التحديات!', 3600);
    }
  },

  onState(st) {
    // Preserve a half-typed answer across re-renders (someone else
    // answering must never wipe your typing in a speed race).
    const oldInput = $('forbiddenAnswerInput');
    const draft = oldInput ? oldInput.value : '';
    const hadFocus = oldInput && document.activeElement === oldInput;

    this.state = st;
    const me = st.you || {};
    const nameOf = id => (st.players.find(p => p.id === id) || {}).name || '';
    const isPlayer = me.role === 'player';
    const revealed = st.phase === 'reveal' || st.phase === 'matchOver';
    const medal = i => ['🥇', '🥈', '🥉'][i] || `${i + 1}.`;

    // Live ranking board (sorted by score from the server).
    $('forbiddenBoard').innerHTML = st.players.map((p, i) => `
      <div class="guess-side ${p.id === me.id ? 'active' : ''}">
        <div class="guess-side-name">${medal(i)} ${escapeHtml(p.name)}${p.id === me.id ? ' (إنت)' : ''}${st.phase === 'answer' && st.answeredIds.includes(p.id) ? ' ✅' : ''}</div>
        <div class="guess-score">${p.score}</div>
        <div class="guess-side-meta">🌟 فريدة ×${p.unique} · 👥 مكررة ×${p.duplicates} · 🚫 ممنوعة ×${p.forbiddenHits}</div>
      </div>`).join('');
    $('forbiddenMeta').textContent =
      `تحدي ${st.round} من ${st.totalRounds} · فريدة +100 · أسرع فريدة +50 بونص · مكررة +25 · الممنوعة أو الغلط صفر`;

    $('forbiddenQuestion').innerHTML =
      `<div class="guess-secret-box">🎯 <b>${escapeHtml(st.prompt || '')}</b>` +
      `<div style="font-size:24px;font-weight:900;margin-top:6px;color:#ff5252">🚫 ممنوع تقول: «${escapeHtml(st.forbidden || '')}»</div>` +
      (st.phase === 'answer'
        ? '<div class="hint">جاوب إجابة صحيحة من التصنيف — بس مختلفة عن الممنوعة وعن إجابات غيرك!</div>' : '') +
      '</div>';

    let status = '';
    if (st.phase === 'matchOver') status = st.matchWinnerId
      ? `👑 ${escapeHtml(nameOf(st.matchWinnerId))} كسب «ممنوع تجاوب متلي» بأعلى نقط!` : '🤝 تعادل على القمة في النقط';
    else if (st.phase === 'answer') status =
      `🚫 ممنوع تجاوب متلي — جاوبوا! (${st.answeredIds.length}/${st.players.length} جاوبوا)`;
    else if (st.phase === 'reveal' && st.lastResult) {
      const fastest = st.lastResult.rows.find(r => r.fastestUnique);
      const fell = st.lastResult.rows.filter(r => r.status === 'forbidden');
      status = (fastest ? `⚡ أسرع إجابة فريدة: ${escapeHtml(fastest.name)} (+${fastest.points})` : '🤷 مفيش إجابة فريدة المرة دي') +
        (fell.length ? ` · 🚫 وقعوا في الممنوعة: ${fell.map(r => escapeHtml(r.name)).join('، ')}` : '');
    }
    $('forbiddenStatus').innerHTML = status;

    clearInterval(this.timerInt);
    const timerEl = $('forbiddenTimer');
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
        A.push(`<div class="guess-input-row"><input id="forbiddenAnswerInput" maxlength="80" placeholder="إجابتك المختلفة…" autocomplete="off">
          <button class="btn go" onclick="ForbiddenUI.answer()">🚫 جاوب</button></div>
          <p class="hint">إجابة واحدة بس ومقفولة 🔒 — فكّر في إجابة محدش هيقولها!</p>`);
      } else A.push(`<p class="hint">✅ جاوبت: «${escapeHtml(st.yourAnswer)}» — مستنيين الباقيين أو التايمر…</p>`);
    }
    if (me.role === 'spectator' && st.phase !== 'matchOver')
      A.push('<p class="hint">👀 إنت مشاهد — التحدي والترتيب قدامك!</p>');
    if (App.isHost && st.phase !== 'matchOver') {
      if (st.phase === 'reveal')
        A.push(`<button class="big-btn go-btn" onclick="App.action('nextRound')">${st.round >= st.totalRounds ? '🏁 النتيجة النهائية' : '⏭️ التحدي اللي بعده'}</button>`);
      else {
        if (st.timerEndsAt) A.push(`<button class="btn small" onclick="App.action('pauseTimer')">⏸️ وقّف التايمر</button>`);
        else if (st.timerPausedMs != null) A.push(`<button class="btn small go" onclick="App.action('resumeTimer')">▶️ كمّل التايمر</button>`);
        A.push(`<button class="btn small" onclick="if(confirm('تكشف الإجابات دلوقتي؟'))App.action('hostAdvance')">⏭️ اكشف الإجابات (هوست)</button>`);
      }
    }
    if (st.phase === 'matchOver' && App.isHost)
      A.push(`<button class="big-btn go-btn" onclick="App.send({type:'backToLobby'})">↩️ ارجع للوبي</button>`);
    $('forbiddenActions').innerHTML = A.join('');
    const ai = $('forbiddenAnswerInput');
    if (ai) {
      ai.value = draft;
      ai.onkeydown = e => { if (e.key === 'Enter') ForbiddenUI.answer(); };
      if (hadFocus || this.focusedRound !== st.round) { ai.focus(); this.focusedRound = st.round; }
    }

    // Report: reveal rows with verdicts (+ host accept for near misses),
    // else who has answered so far.
    let lines = [];
    if (revealed && st.lastResult) {
      lines = st.lastResult.rows.map(r => {
        const time = r.elapsedMs != null ? ` · ⏱️ ${(r.elapsedMs / 1000).toFixed(1)}ث` : '';
        const verdict = r.unique ? (r.fastestUnique ? '⚡ فريدة وأسرع' : '🌟 فريدة')
          : r.status === 'correct' ? `👥 مكررة مع ${r.duplicateWith.map(escapeHtml).join('، ')}`
          : r.status === 'forbidden' ? '🚫 الممنوعة!'
          : r.text ? '❌ غلط' : '🤐 مجاوبش';
        const icon = r.unique ? (r.fastestUnique ? '⚡' : '🌟')
          : r.status === 'correct' ? '👥' : r.status === 'forbidden' ? '🚫' : r.text ? '❌' : '🤐';
        const accept = App.isHost && st.phase === 'reveal' && r.status === 'wrong' && r.text
          ? ` <button class="btn small" onclick="App.action('hostAccept',{targetId:'${r.playerId}'})">✅ احسبها صح (هوست)</button>` : '';
        return `<li>${icon} <b>${escapeHtml(r.name)}</b>: «${escapeHtml(r.text || '—')}» — ${verdict}` +
          (r.points ? ` · <b>+${r.points}</b>` : ' · 0') +
          (r.accepted ? ' (بقرار الهوست)' : '') + `${time}${accept}</li>`;
      });
    } else {
      lines = st.players.map(p =>
        `<li>${st.answeredIds.includes(p.id) ? '✅ جاوب' : '⏳ لسه'} ${escapeHtml(p.name)}</li>`);
    }
    const hist = (st.history || []).slice().reverse().map(h =>
      `<li>تحدي ${h.round} · «${escapeHtml(h.prompt)}» (ممنوع: «${escapeHtml(h.forbidden)}»)` +
      ` · 🌟 فريدة: ${h.uniqueCount} · 👥 مكررة: ${h.duplicateCount} · 🚫 ممنوعة: ${h.forbiddenCount}` +
      (h.fastestName ? ` · ⚡ الأسرع: <b>${escapeHtml(h.fastestName)}</b>` : '') + '</li>');
    $('forbiddenReport').innerHTML = [...lines, ...hist].join('') || '<li class="dim">لسه أول تحدي بيبدأ!</li>';
    $('forbiddenLog').innerHTML = (st.log || []).slice().reverse().map(l => `<li>${escapeHtml(l)}</li>`).join('');
  },

  answer() {
    const v = $('forbiddenAnswerInput').value.trim();
    if (v) App.action('answer', { text: v });
  },
};
