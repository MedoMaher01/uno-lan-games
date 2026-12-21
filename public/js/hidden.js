'use strict';
/* «لا تنكشف» UI — everyone answers their own question; one player secretly
   got a different one. Answers reveal together, then discuss + vote.
   The odd question/owner only appear at the reveal (server-enforced). */
const HiddenUI = {
  state: null, timerInt: null,

  onEvents(events) {
    for (const e of events || []) {
      if (e.type === 'hiddenAnswersRevealed') App.toast('👀 الإجابات ظهرت — مين المكشوف؟', 3200);
      if (e.type === 'hiddenReveal') App.toast(e.caught ? '🚨 انكشف!' : '😎 نجا واندمج!', 3600);
      if (e.type === 'hiddenMatchOver') App.toast('🏁 اللعبة خلصت!', 3600);
    }
  },

  onState(st) {
    this.state = st;
    const me = st.you || {};
    const nameOf = id => (st.players.find(p => p.id === id) || {}).name || '';
    const isPlayer = me.role === 'player';
    const revealed = st.phase === 'reveal' || st.phase === 'matchOver';

    // ---- board: scores ----
    $('hiddenBoard').innerHTML = st.players.map(p => `
      <div class="guess-side ${revealed && p.id === st.oddId ? 'active' : ''}">
        <div class="guess-side-name">${revealed && p.id === st.oddId ? '🕵️' : '🧍'} ${escapeHtml(p.name)}${p.id === me.id ? ' (إنت)' : ''}${st.phase === 'answer' && st.answeredIds.includes(p.id) ? ' ✅' : ''}${st.phase === 'vote' && st.votedIds.includes(p.id) ? ' 🗳️' : ''}</div>
        <div class="guess-score">${p.score}</div>
        <div class="guess-side-meta">انكشف ×${p.caught} · نجا ×${p.survived} · صوّت صح ×${p.correctVotes}</div>
      </div>`).join('');
    $('hiddenMeta').textContent = `جولة ${st.round} من ${st.totalRounds} · ${st.categoryLabel} · المكشوف لو نجا +100، واللي يصوت عليه صح +50`;

    // ---- your question (secret) / revealed questions ----
    const q = $('hiddenQuestion');
    if (revealed && st.lastResult) {
      q.innerHTML = `<div class="guess-secret-box">
        <div>❓ سؤال الأغلبية: <b>${escapeHtml(st.majorityQuestion || '')}</b></div>
        <div>🕵️ سؤال المكشوف (${escapeHtml(nameOf(st.oddId))}): <b>${escapeHtml(st.oddQuestion || '')}</b></div>
      </div>`;
    } else if (st.yourQuestion) {
      q.innerHTML = `<div class="guess-secret-box">❓ سؤالك: <b>${escapeHtml(st.yourQuestion)}</b>
        <div class="hint">واحد بس فينا جاه سؤال مختلف… يمكن يكون إنت! جاوب بصدق واندمج 😎</div></div>`;
    } else q.innerHTML = '';

    // ---- status ----
    let status = '';
    if (st.phase === 'matchOver') {
      status = st.matchWinnerId
        ? `👑 ${escapeHtml(nameOf(st.matchWinnerId))} كسب اللعبة بأعلى نقط!`
        : '🤝 تعادل على القمة في النقط';
    } else if (st.phase === 'answer') {
      status = `✍️ كل واحد يجاوب على سؤاله (${st.answeredIds.length}/${st.players.length} جاوبوا) — الإجابات هتظهر مع بعض`;
    } else if (st.phase === 'discuss') {
      status = '💬 ناقشوا الإجابات: مين اللي جاه سؤال مختلف؟';
    } else if (st.phase === 'vote') {
      status = `🗳️ صوّتوا على المكشوف (${st.votedIds.length}/${st.players.length} صوتوا)`;
    } else if (st.phase === 'reveal' && st.lastResult) {
      status = st.lastResult.caught
        ? `🚨 ${escapeHtml(nameOf(st.oddId))} انكشف! اللي صوتوا عليه صح خدوا +50`
        : `😎 ${escapeHtml(nameOf(st.oddId))} نجا واندمج وخد +100`;
    }
    $('hiddenStatus').innerHTML = status;

    // ---- phase timer ----
    clearInterval(this.timerInt);
    const timerEl = $('hiddenTimer');
    if (st.timerEndsAt && (st.phase === 'discuss' || st.phase === 'vote')) {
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

    // ---- actions ----
    const A = [];
    if (st.phase === 'answer' && isPlayer) {
      if (st.yourAnswer == null) {
        A.push(`<div class="guess-input-row"><input id="hiddenAnswerInput" maxlength="120" placeholder="إجابتك باختصار…">
          <button class="btn go" onclick="HiddenUI.answer()">✍️ جاوب</button></div>
          <p class="hint">إجابتك مش هتظهر لحد لحد ما الكل يجاوب 🔒</p>`);
      } else A.push(`<p class="hint">✅ جاوبت: «${escapeHtml(st.yourAnswer)}» — مستنيين الباقيين…</p>`);
    } else if (st.phase === 'discuss' && isPlayer) {
      A.push('<p class="hint">💬 بص على الإجابات تحت وناقشوا بصوت عالي — مين إجابته مش راكبة على سؤال الأغلبية؟</p>');
    } else if (st.phase === 'vote' && isPlayer) {
      if (!st.yourVote) {
        A.push('<p class="hint">مين اللي جاه السؤال المختلف؟ صوتك نهائي 🔒</p>');
        for (const p of st.players.filter(x => x.id !== me.id))
          A.push(`<button class="btn" style="display:block;width:100%;margin:6px 0" onclick="App.action('vote',{targetId:'${p.id}'})">🕵️ ${escapeHtml(p.name)}</button>`);
      } else A.push(`<p class="hint">🗳️ صوّتت على ${escapeHtml(nameOf(st.yourVote))} — مستنيين باقي الأصوات…</p>`);
    }
    if (me.role === 'spectator' && st.phase !== 'matchOver')
      A.push('<p class="hint">👀 إنت مشاهد — الإجابات والتصويت قدامك، والسؤال المختلف هيتكشف في الآخر!</p>');
    if (App.isHost && st.phase !== 'matchOver') {
      if (st.phase === 'reveal')
        A.push(`<button class="big-btn go-btn" onclick="App.action('nextRound')">${st.round >= st.totalRounds ? '🏁 النتيجة النهائية' : '⏭️ الجولة اللي بعدها'}</button>`);
      else {
        if (st.timerEndsAt) A.push(`<button class="btn small" onclick="App.action('pauseTimer')">⏸️ وقّف التايمر</button>`);
        else if (st.timerPausedMs != null) A.push(`<button class="btn small go" onclick="App.action('resumeTimer')">▶️ كمّل التايمر</button>`);
        A.push(`<button class="btn small" onclick="if(confirm('تكمّل المرحلة دي يدوياً؟'))App.action('hostAdvance')">⏭️ كمّل المرحلة (هوست)</button>`);
      }
    }
    if (st.phase === 'matchOver' && App.isHost)
      A.push(`<button class="big-btn go-btn" onclick="App.send({type:'backToLobby'})">↩️ ارجع للوبي</button>`);
    $('hiddenActions').innerHTML = A.join('');
    const ai = $('hiddenAnswerInput');
    if (ai) { ai.onkeydown = e => { if (e.key === 'Enter') HiddenUI.answer(); }; ai.focus(); }

    // ---- report: answers (after reveal-together) + history + log ----
    const ans = st.phase !== 'answer'
      ? st.players.map(p => `<li>${revealed && p.id === st.oddId ? '🕵️' : '🧍'} <b>${escapeHtml(p.name)}</b>: «${escapeHtml(st.answers[p.id] ?? '—')}»${revealed && st.votes ? ` · صوّت على ${escapeHtml(nameOf(st.votes[p.id]) || '—')}` : ''}</li>`)
      : st.players.map(p => `<li>${st.answeredIds.includes(p.id) ? '✅' : '⏳'} ${escapeHtml(p.name)} ${st.answeredIds.includes(p.id) ? 'جاوب' : 'لسه بيجاوب…'}</li>`);
    const hist = (st.history || []).slice().reverse().map(h =>
      `<li>جولة ${h.round} · ${h.caught ? '🚨 انكشف' : '😎 نجا'} <b>${escapeHtml(h.oddName)}</b>` +
      `<br>❓ الأغلبية: «${escapeHtml(h.majorityQuestion)}» · 🕵️ المختلف: «${escapeHtml(h.oddQuestion)}»</li>`);
    $('hiddenReport').innerHTML = [...ans, ...hist].join('')
      || '<li class="dim">لسه أول جولة بتبدأ!</li>';
    $('hiddenLog').innerHTML = (st.log || []).slice().reverse().map(l => `<li>${escapeHtml(l)}</li>`).join('');
  },

  answer() {
    const v = $('hiddenAnswerInput').value.trim();
    if (v) App.action('answer', { text: v });
  },
};
