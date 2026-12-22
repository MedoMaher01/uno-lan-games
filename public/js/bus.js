'use strict';
/* «أتوبيس كومبليت» UI — fill fields for the letter, first to finish stops
   the round; review table with objections + host/referee judgement. */
const BusUI = {
  state: null, timerInt: null, draftRound: null,

  onEvents(events) {
    for (const e of events || []) {
      if (e.type === 'busStopped') App.toast('🚌 أتوبيس كومبليت! الجولة وقفت على الكل', 3400);
      if (e.type === 'busReview') App.toast('👀 وقت المراجعة والاعتراضات', 3000);
      if (e.type === 'busReveal') App.toast('🏁 النقط اتحسبت!', 3200);
      if (e.type === 'busMatchOver') App.toast('🏁 اللعبة خلصت!', 3600);
    }
  },

  collect() {
    const out = {};
    for (const f of this.state.fields) {
      const el = $('busField_' + f.id);
      out[f.id] = el ? el.value.trim() : '';
    }
    return out;
  },
  saveDraft() { App.action('submit', { answers: this.collect() }); },
  stop() {
    const answers = this.collect();
    const missing = this.state.fields.filter(f => !answers[f.id]).length;
    const msg = missing
      ? `لسه ناقصك ${missing} خانة — لو وقفت دلوقتي هتخسر 5 نقط عن كل خانة ناقصة/غلط. توقف برضه؟ 🚌`
      : 'توقف الجولة على الكل؟ 🚌';
    if (confirm(msg)) App.action('stop', { answers });
  },

  onState(st) {
    const prevPhase = this.state && this.state.phase;
    const prevRound = this.state && this.state.round;
    this.state = st;
    const me = st.you || {};
    const nameOf = id => (st.players.find(p => p.id === id) || {}).name || '';
    const isPlayer = me.role === 'player';

    $('busBoard').innerHTML = st.players.map(p => `
      <div class="guess-side ${p.id === st.stopperId && st.phase !== 'writing' ? 'active' : ''}">
        <div class="guess-side-name">🧍 ${escapeHtml(p.name)}${p.id === me.id ? ' (إنت)' : ''}${st.phase === 'writing' && st.submittedIds.includes(p.id) ? ' ✍️' : ''}${p.id === st.stopperId && st.phase !== 'writing' ? ' 🚌' : ''}</div>
        <div class="guess-score">${p.score}</div>
        <div class="guess-side-meta">🏆 جولات ×${p.roundWins} · 🚌 وقّف ×${p.stops}</div>
      </div>`).join('');
    $('busMeta').textContent = `جولة ${st.round} من ${st.totalRounds} · فريدة 10 · مكررة 5 · فاضية/غلط 0`;

    $('busQuestion').innerHTML = st.phase === 'matchOver' ? '' :
      `<div class="guess-secret-box"><div class="bus-letter">«${escapeHtml(st.letter)}»</div>
       <div class="hint">كل خانة لازم تبدأ بحرف «${escapeHtml(st.letter)}»</div></div>`;

    let status = '';
    if (st.phase === 'matchOver') status = st.matchWinnerId
      ? `👑 ${escapeHtml(nameOf(st.matchWinnerId))} كسب اللعبة بأعلى نقط!` : '🤝 تعادل على القمة في النقط';
    else if (st.phase === 'writing') status = '✍️ املا الخانات بسرعة — أول واحد يخلص يدوس أتوبيس كومبليت ويوقف الجولة على الكل!';
    else if (st.phase === 'review') status = '👀 راجعوا الإجابات — اعترض على المشكوك فيه (أغلبية الاعتراضات ترفض الإجابة)، والهوست/الحكم يحسم';
    else if (st.phase === 'reveal') status = '🏁 النقط اتحسبت — فريدة 10، مكررة 5، غلط 0';
    $('busStatus').innerHTML = status;

    clearInterval(this.timerInt);
    const timerEl = $('busTimer');
    if (st.timerEndsAt && st.phase === 'writing') {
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
    if (st.phase === 'writing' && isPlayer) {
      // Preserve in-progress typing across state broadcasts: only rebuild
      // the inputs when the round changes.
      const existing = {};
      for (const f of st.fields) { const el = $('busField_' + f.id); if (el) existing[f.id] = el.value; }
      for (const f of st.fields) {
        const val = (prevRound === st.round && existing[f.id] != null) ? existing[f.id] : (st.yourAnswers[f.id] || '');
        A.push(`<label style="display:block;margin:8px 0;font-weight:800">${escapeHtml(f.label)}
          <input id="busField_${f.id}" maxlength="40" value="${escapeHtml(val)}" placeholder="بحرف ${escapeHtml(st.letter)}…"
            style="display:block;width:100%;font-size:20px;padding:12px;border-radius:12px;margin-top:4px" autocomplete="off"></label>`);
      }
      A.push(`<button class="big-btn bus-btn" onclick="BusUI.stop()">🚌 أتوبيس كومبليت!</button>`);
      A.push(`<button class="btn small" onclick="BusUI.saveDraft()">💾 احفظ إجاباتي (عشان التايمر)</button>`);
      A.push('<p class="hint">اللي يوقف الجولة وهو ناقص خانة يخسر 5 نقط عن كل خانة ناقصة/غلط ⚠️</p>');
    }
    if (me.role === 'spectator' && st.phase !== 'matchOver')
      A.push('<p class="hint">👀 إنت مشاهد — الجدول هيظهر في المراجعة!</p>');
    if (App.isHost && st.phase !== 'matchOver') {
      if (st.phase === 'reveal')
        A.push(`<button class="big-btn go-btn" onclick="App.action('nextRound')">${st.round >= st.totalRounds ? '🏁 النتيجة النهائية' : '⏭️ الجولة اللي بعدها'}</button>`);
      else {
        if (st.timerEndsAt) A.push(`<button class="btn small" onclick="App.action('pauseTimer')">⏸️ وقّف التايمر</button>`);
        else if (st.timerPausedMs != null) A.push(`<button class="btn small go" onclick="App.action('resumeTimer')">▶️ كمّل التايمر</button>`);
        A.push(`<button class="btn small" onclick="if(confirm('تكمّل المرحلة دي؟'))App.action('hostAdvance')">${st.phase === 'review' ? '🧮 احسب النقط (هوست)' : '⏭️ وقّف الكتابة (هوست)'}</button>`);
      }
    }
    if (st.phase === 'matchOver' && App.isHost)
      A.push(`<button class="big-btn go-btn" onclick="App.send({type:'backToLobby'})">↩️ ارجع للوبي</button>`);
    // Don't clobber typing on every broadcast during writing.
    if (!(st.phase === 'writing' && isPlayer && prevPhase === 'writing' && prevRound === st.round && $('busField_' + st.fields[0].id)))
      $('busActions').innerHTML = A.join('');

    // review / reveal table
    let table = '';
    if (['review', 'reveal', 'matchOver'].includes(st.phase) && Object.keys(st.answers).length) {
      const canJudge = App.isHost || me.role === 'referee';
      table = '<div style="overflow-x:auto"><table class="bus-table"><tr><th>اللاعب</th>' +
        st.fields.map(f => `<th>${escapeHtml(f.label)}</th>`).join('') +
        (st.breakdown ? '<th>الجولة</th>' : '') + '</tr>' +
        st.players.map(p => {
          const cells = st.fields.map(f => {
            const text = (st.answers[p.id] || {})[f.id] || '';
            const valid = st.validity[p.id] && st.validity[p.id][f.id];
            const objectors = ((st.objections[p.id] || {})[f.id] || []);
            const judged = st.judged[p.id] && f.id in st.judged[p.id];
            const pts = st.breakdown && st.breakdown[p.id] ? st.breakdown[p.id][f.id] : null;
            let cell = `${valid ? '✅' : '❌'} ${escapeHtml(text || '—')}${pts != null ? ` <b>(${pts})</b>` : ''}`;
            if (objectors.length) cell += `<br><small>🚩 اعتراض ×${objectors.length}</small>`;
            if (judged) cell += `<br><small>⚖️ حكم: ${st.judged[p.id][f.id] ? 'صح' : 'غلط'}</small>`;
            if (st.phase === 'review' && isPlayer && p.id !== me.id && text)
              cell += `<br><button class="btn small" onclick="App.action('object',{targetId:'${p.id}',field:'${f.id}'})">🚩 اعترض</button>`;
            if (st.phase === 'review' && canJudge && text)
              cell += `<br><button class="btn small go" onclick="App.action('judge',{targetId:'${p.id}',field:'${f.id}',valid:true})">⚖️ صح</button>
                       <button class="btn small danger" onclick="App.action('judge',{targetId:'${p.id}',field:'${f.id}',valid:false})">⚖️ غلط</button>`;
            return `<td>${cell}</td>`;
          }).join('');
          const total = st.breakdown && st.breakdown[p.id]
            ? `<td><b>${st.breakdown[p.id].total}</b>${st.breakdown[p.id].penalty ? `<br><small>خصم ${st.breakdown[p.id].penalty}</small>` : ''}</td>` : '';
          return `<tr><td><b>${escapeHtml(p.name)}</b>${p.id === st.stopperId ? ' 🚌' : ''}</td>${cells}${total}</tr>`;
        }).join('') + '</table></div>';
    }
    const hist = (st.history || []).slice().reverse().map(h =>
      `<li>جولة ${h.round} · حرف «${escapeHtml(h.letter)}»${h.stopperName ? ` · وقّفها ${escapeHtml(h.stopperName)} 🚌` : ''}<br>` +
      h.totals.map(t => `${escapeHtml(t.name)}: ${t.total}`).join(' · ') + '</li>');
    $('busReport').innerHTML = (table ? `<li style="list-style:none">${table}</li>` : '') + hist.join('')
      || '<li class="dim">لسه أول جولة بتبدأ!</li>';
    $('busLog').innerHTML = (st.log || []).slice().reverse().map(l => `<li>${escapeHtml(l)}</li>`).join('');
  },
};
