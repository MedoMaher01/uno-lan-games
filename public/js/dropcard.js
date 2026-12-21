'use strict';
/* Drop a Card UI (نزّل كارت لو عليك — دسوت جانج).
   No secrets: everyone sees the same report the host screen shows. */
const DropCardUI = {
  state: null, timerInt: null,

  onEvents(events) {
    for (const e of events || []) {
      if (e.type === 'dropVoteResult')
        App.toast(e.convincing ? '✅ القصة مقنعة — الكارت رجع!' : '❌ مش مقنعة — الكارت فضل مرمي', 3200);
      if (e.type === 'dropMatchOver') App.toast('🏁 اللعبة خلصت!', 3600);
    }
  },

  onState(st) {
    this.state = st;
    const me = st.you || {};
    const nameOf = id => (st.players.find(p => p.id === id) || {}).name || '';
    const isPlayer = me.role === 'player';
    const isTurn = me.id === st.turnId;
    const isStory = me.id === st.storytellerId;

    // ---- board: cards left = the score ----
    $('dropBoard').innerHTML = st.players.map(p => `
      <div class="guess-side ${p.id === st.turnId && st.phase === 'prompt' ? 'active' : ''} ${p.id === st.storytellerId && (st.phase === 'story' || st.phase === 'vote') ? 'active' : ''}" style="${p.cards <= 0 ? 'opacity:.45' : ''}">
        <div class="guess-side-name">${p.id === st.turnId ? '📣' : p.id === st.storytellerId ? '🎤' : '🧍'} ${escapeHtml(p.name)}${p.id === me.id ? ' (إنت)' : ''}</div>
        <div class="guess-score">🃏 ${p.cards}</div>
        <div class="guess-side-meta">حكى ×${p.stories} · مقنع ×${p.convincing}</div>
      </div>`).join('');
    $('dropMeta').textContent = `جولة ${st.round} · بدأنا بـ${st.startCards} كروت · اللي كروته تخلص اللعبة تخلص، وآخر واحد معاه كروت يكسب`;

    // ---- status ----
    let status = '';
    if (st.phase === 'matchOver') {
      status = st.matchWinnerId
        ? `👑 ${escapeHtml(nameOf(st.matchWinnerId))} آخر واحد فضل معاه كروت — كسب اللعبة!`
        : '🤝 تعادل على القمة في عدد الكروت';
    } else if (st.phase === 'prompt') {
      status = `📣 دور ${escapeHtml(nameOf(st.turnId))} يقول «نزّل كارت لو انت…»`;
    } else if (st.phase === 'claim') {
      status = `📣 «نزّل كارت لو انت ${escapeHtml(st.prompt || '')}» — قرر: أنا ولا مش عليّا؟ القرار مبيتغيرش 🔒`;
    } else if (st.phase === 'story') {
      status = `🎤 ${escapeHtml(nameOf(st.storytellerId))} بيحكي قصته عن «${escapeHtml(st.prompt || '')}»…`;
    } else if (st.phase === 'vote') {
      status = `🗳️ قصة ${escapeHtml(nameOf(st.storytellerId))} مقنعة ولا لأ؟ (✅ ${st.voteCount.yes} · ❌ ${st.voteCount.no})`;
    }
    $('dropStatus').innerHTML = status;

    // ---- phase timer ----
    clearInterval(this.timerInt);
    const timerEl = $('dropTimer');
    if (st.timerEndsAt && (st.phase === 'story' || st.phase === 'vote')) {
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

    // ---- actions by phase/role ----
    const A = [];
    if (st.phase === 'prompt' && isTurn) {
      A.push('<p class="hint">اختار موقف من دول أو اكتب موقفك بنفسك:</p>');
      for (const s of st.suggestions || [])
        A.push(`<button class="btn" style="display:block;width:100%;margin:6px 0;text-align:right" onclick="DropCardUI.pick(this)" data-prompt="${escapeHtml(s)}">نزّل كارت لو انت ${escapeHtml(s)}</button>`);
      A.push(`<div class="guess-input-row"><input id="dropPromptInput" maxlength="200" placeholder="نزّل كارت لو انت… (اكتب موقفك)">
        <button class="btn go" onclick="DropCardUI.custom()">📣 قولها</button></div>`);
    } else if (st.phase === 'claim' && isPlayer && !isTurn) {
      const mine = st.declarations[me.id];
      if (!mine) {
        A.push(`<div class="guess-answer-row">
          <button class="btn danger big-answer" onclick="App.action('declare',{me:true})">🃏 أنا — نزّل كارت</button>
          <button class="btn go big-answer" onclick="App.action('declare',{me:false})">🙅 مش عليّا</button></div>
          <p class="hint">قرارك نهائي في الجولة دي — «مش عليّا» مينفعش تتغير بعدين 🔒</p>`);
      } else {
        A.push(`<p class="hint">${mine === 'me' ? '🃏 قلت «أنا» ونزّلت كارت — جهّز قصتك!' : '🙅 قلت «مش عليّا» — قرارك اتقفل'} · مستنيين الباقيين يقرروا…</p>`);
      }
    } else if (st.phase === 'story' && isStory) {
      A.push(`<p class="hint">احكي قصتك بصوتك للكل، وبعدين اضغط «خلّصت» (تقدر تكتب ملخص صغير اختياري):</p>
        <div class="guess-input-row"><input id="dropStoryInput" maxlength="300" placeholder="ملخص القصة (اختياري)…">
        <button class="btn go" onclick="DropCardUI.finish()">🎤 خلّصت حكايتي</button></div>`);
    } else if (st.phase === 'vote' && isPlayer && !isStory) {
      if (!(me.id in st.votes)) {
        A.push(`<div class="guess-answer-row">
          <button class="btn go big-answer" onclick="App.action('vote',{convincing:true})">✅ مقنعة — يرجع له الكارت</button>
          <button class="btn danger big-answer" onclick="App.action('vote',{convincing:false})">❌ مش مقنعة</button></div>`);
      } else A.push('<p class="hint">🗳️ صوّتت — مستنيين باقي الأصوات…</p>');
    }
    if (me.role === 'spectator' && st.phase !== 'matchOver')
      A.push('<p class="hint">👀 إنت مشاهد — التقرير والتصويت قدامك، استمتع بالقصص!</p>');
    if (App.isHost && st.phase !== 'matchOver' && st.phase !== 'prompt') {
      if (st.timerEndsAt) A.push(`<button class="btn small" onclick="App.action('pauseTimer')">⏸️ وقّف التايمر</button>`);
      else if (st.timerPausedMs != null) A.push(`<button class="btn small go" onclick="App.action('resumeTimer')">▶️ كمّل التايمر</button>`);
      A.push(`<button class="btn small" onclick="if(confirm('تكمّل المرحلة دي يدوياً؟'))App.action('hostAdvance')">⏭️ كمّل المرحلة (هوست)</button>`);
    }
    if (st.phase === 'matchOver' && App.isHost)
      A.push(`<button class="big-btn go-btn" onclick="App.send({type:'backToLobby'})">↩️ ارجع للوبي</button>`);
    $('dropActions').innerHTML = A.join('');
    const pi = $('dropPromptInput');
    if (pi) pi.onkeydown = e => { if (e.key === 'Enter') DropCardUI.custom(); };
    const si = $('dropStoryInput');
    if (si) si.onkeydown = e => { if (e.key === 'Enter') DropCardUI.finish(); };

    // ---- report: declarations + history + log ----
    const decl = Object.entries(st.declarations || {}).map(([id, d]) =>
      `<li>${d === 'me' ? '🃏' : '🙅'} ${escapeHtml(nameOf(id))}: ${d === 'me' ? '«أنا» — نزّل كارت' : '«مش عليّا»'}</li>`);
    const hist = (st.history || []).slice().reverse().map(h =>
      `<li>جولة ${h.round} · 📣 ${escapeHtml(h.turnName)}: «${escapeHtml(h.prompt || '')}»` +
      (h.results.length
        ? h.results.map(r => `<br>${r.convincing ? '✅' : '❌'} ${escapeHtml(r.name)} (${r.yes} أيوه / ${r.no} لأ)`).join('')
        : '<br>😅 محدش قال أنا') + '</li>');
    $('dropReport').innerHTML = [...decl, ...hist].join('')
      || '<li class="dim">لسه مفيش جولات — أول موقف جاي!</li>';
    $('dropLog').innerHTML = (st.log || []).slice().reverse().map(l => `<li>${escapeHtml(l)}</li>`).join('');
  },

  pick(btn) { App.action('setPrompt', { text: btn.dataset.prompt }); },
  custom() { const v = $('dropPromptInput').value.trim(); if (v) App.action('setPrompt', { text: v }); },
  finish() { App.action('finishStory', { text: $('dropStoryInput').value.trim() }); },
};
