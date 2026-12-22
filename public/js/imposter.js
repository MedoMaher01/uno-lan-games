'use strict';
/* «الرسام الدخيل» UI — secret word on your phone (imposter sees «؟»),
   one shared canvas: only the current drawer can draw, their segments are
   sent to the server and appear live on every phone + the host screen.
   Ink is limited per turn (server-enforced); the bar shows what's left. */
const ImposterUI = {
  state: null, timerInt: null,
  drawing: false, pending: [], pendingStart: false, lastSent: null,
  flushTimer: null, localInkLeft: null,

  canvas() { return $('imposterCanvas'); },

  ensureCanvas() {
    const cv = this.canvas();
    if (!cv || cv._bound) return;
    cv._bound = true;
    const pos = e => {
      const r = cv.getBoundingClientRect();
      return [Math.round((e.clientX - r.left) / r.width * cv.width),
              Math.round((e.clientY - r.top) / r.height * cv.height)];
    };
    cv.addEventListener('pointerdown', e => {
      if (!this.canDraw()) return;
      e.preventDefault();
      cv.setPointerCapture(e.pointerId);
      this.drawing = true;
      this.pendingStart = true;
      this.lastSent = null;
      this.pending = [pos(e)];
      this.drawSegment(this.myColor(), this.pending);
      this.scheduleFlush();
    });
    cv.addEventListener('pointermove', e => {
      if (!this.drawing || !this.canDraw()) return;
      e.preventDefault();
      const pt = pos(e);
      const last = this.pending[this.pending.length - 1] || this.lastSent;
      if (last && Math.hypot(pt[0] - last[0], pt[1] - last[1]) < 4) return;
      // Local ink estimate: stop drawing when the bar is empty (server
      // truncates authoritatively and ends the turn).
      if (last && this.localInkLeft != null) {
        this.localInkLeft -= Math.hypot(pt[0] - last[0], pt[1] - last[1]);
        this.renderInk(this.localInkLeft);
        if (this.localInkLeft <= 0) { this.pending.push(pt); this.flush(); this.drawing = false; return; }
      }
      this.drawSegment(this.myColor(), [last, pt].filter(Boolean));
      this.pending.push(pt);
      if (this.pending.length >= 24) this.flush();
      else this.scheduleFlush();
    });
    const up = () => { if (this.drawing) { this.drawing = false; this.flush(); } };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
  },

  canDraw() {
    const st = this.state;
    return !!(st && st.phase === 'draw' && st.you && st.turnId === st.you.id);
  },
  myColor() { return (this.state && this.state.you && this.state.you.color) || '#fff'; },

  scheduleFlush() {
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => { this.flushTimer = null; this.flush(); }, 60);
  },
  flush() {
    if (!this.pending.length) return;
    const points = this.pending;
    this.pending = [];
    App.action('stroke', { points, start: this.pendingStart });
    this.pendingStart = false;
    this.lastSent = points[points.length - 1];
    // Next batch continues from here so the line (and its ink) is continuous.
    if (this.drawing) this.pending = [this.lastSent];
  },

  drawSegment(color, points) {
    const cv = this.canvas();
    if (!cv || !points || !points.length) return;
    const ctx = cv.getContext('2d');
    ctx.strokeStyle = color; ctx.fillStyle = color;
    ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (points.length === 1) {
      ctx.beginPath(); ctx.arc(points[0][0], points[0][1], 3.5, 0, Math.PI * 2); ctx.fill();
      return;
    }
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
    ctx.stroke();
  },
  redrawAll(st) {
    const cv = this.canvas();
    if (!cv) return;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#fffdf5';
    ctx.fillRect(0, 0, cv.width, cv.height);
    for (const seg of st.strokes || []) this.drawSegment(seg.color, seg.points);
    // Keep my unflushed local line visible across a state redraw.
    if (this.drawing && this.pending.length > 1) this.drawSegment(this.myColor(), this.pending);
  },
  renderInk(left) {
    const st = this.state;
    const total = (st && st.inkTotal) || 1100;
    const pct = Math.max(0, Math.min(100, left / total * 100));
    const bar = $('imposterInkBar'), label = $('imposterInkLabel');
    if (bar) { bar.style.width = pct + '%'; bar.style.background = pct < 25 ? '#e53935' : '#43a047'; }
    if (label) label.textContent = st && st.phase === 'draw'
      ? `🖋️ الحبر الباقي في الدور: ${Math.round(pct)}%` : '';
    const wrap = $('imposterInkWrap');
    if (wrap) wrap.classList.toggle('hidden', !(st && st.phase === 'draw'));
  },

  onEvents(events) {
    for (const e of events || []) {
      if (e.type === 'imposterStroke') {
        // My own segment is already drawn locally; everyone else draws it now.
        if (!this.state || !this.state.you || e.playerId !== this.state.you.id)
          this.drawSegment(e.color, e.points);
        this.localInkLeft = e.inkLeft;
        this.renderInk(e.inkLeft);
      }
      if (e.type === 'imposterTurn') App.toast('🎨 دور رسام جديد!', 1800);
      if (e.type === 'imposterVoteStart') App.toast('🗳️ خلص الرسم — صوّتوا على الدخيل!', 3400);
      if (e.type === 'imposterCaught') App.toast('🚨 اتكشف الدخيل! له تخمين أخير للكلمة 🎯', 3800);
      if (e.type === 'imposterReveal') App.toast(e.caught
        ? (e.guessCorrect ? '🎯 الدخيل قال الكلمة صح وخد +100!' : '🚨 الدخيل اتكشف وخمّن غلط!')
        : '😎 الدخيل نجا وخد +100!', 3800);
      if (e.type === 'imposterMatchOver') App.toast('🏁 اللعبة خلصت!', 3600);
    }
  },

  onState(st) {
    this.state = st;
    this.ensureCanvas();
    const me = st.you || {};
    const nameOf = id => (st.players.find(p => p.id === id) || {}).name || '';
    const revealed = st.phase === 'reveal' || st.phase === 'matchOver';
    if (!this.drawing) this.localInkLeft = st.inkLeft;
    this.redrawAll(st);
    this.renderInk(st.inkLeft);

    $('imposterBoard').innerHTML = st.players.map(p => `
      <div class="guess-side ${p.id === st.turnId ? 'active' : ''}">
        <div class="guess-side-name"><span style="display:inline-block;width:14px;height:14px;border-radius:50%;background:${p.color};vertical-align:-2px"></span>
          ${revealed && p.id === st.imposterId ? '🕵️' : '🎨'} ${escapeHtml(p.name)}${p.id === me.id ? ' (إنت)' : ''}${p.id === st.turnId ? ' ✏️' : ''}${st.phase === 'vote' && st.votedIds.includes(p.id) ? ' 🗳️' : ''}</div>
        <div class="guess-score">${p.score}</div>
        <div class="guess-side-meta">انكشف ×${p.caught} · نجا ×${p.survived} · صوّت صح ×${p.correctVotes} · خمّن الكلمة ×${p.wordGuesses}</div>
      </div>`).join('');
    $('imposterMeta').textContent = `جولة ${st.round} من ${st.totalRounds} · التصنيف: ${st.roundCategoryLabel}${st.phase === 'draw' ? ` · جولة رسم ${st.cycle} من 2 · بيرسم دلوقتي: ${nameOf(st.turnId)}` : ''}`;

    // Your secret word — the imposter sees «؟» instead.
    let q = '';
    if (st.yourWord && st.phase !== 'matchOver')
      q = `<div class="guess-secret-box">🎨 الكلمة السرية: <b>${escapeHtml(st.yourWord)}</b><br>
        <span class="hint">ارسم بحبر قليل ومن غير تفاصيل واضحة — الدخيل ميعرفهاش وبيحاول يندمج، ولو رسمت بوضوح هيعرفها ويخمنها لو اتكشف!</span></div>`;
    else if (st.isImposter && st.phase !== 'matchOver')
      q = `<div class="guess-secret-box">🕵️ إنت <b>الرسام الدخيل</b>! الكلمة: <b>؟</b><br>
        <span class="hint">التصنيف بس هو اللي تعرفه: ${escapeHtml(st.roundCategoryLabel)} — ارسم خطوط عامة تندمج بيها، وحاول تستنتج الكلمة من رسم الباقيين عشان لو اتكشفت تخمنها وتاخد +100 🎯</span></div>`;
    else if (me.role === 'spectator' && st.phase !== 'matchOver')
      q = '<div class="guess-secret-box">👀 إنت مشاهد — الكلمة هتظهر لك في آخر الجولة بس 🤐</div>';
    $('imposterQuestion').innerHTML = q;

    let status = '';
    if (st.phase === 'matchOver') status = st.matchWinnerId
      ? `👑 ${escapeHtml(nameOf(st.matchWinnerId))} كسب اللعبة بأعلى نقط!` : '🤝 تعادل على القمة في النقط';
    else if (st.phase === 'draw') status = this.canDraw()
      ? '✏️ دورك! ارسم على اللوحة بصوبعك — حبرك قليل، وخلّص بدري لو عايز تخدعهم'
      : `🎨 ${escapeHtml(nameOf(st.turnId))} بيرسم دلوقتي (جولة رسم ${st.cycle} من 2)… راقب خطوطه`;
    else if (st.phase === 'vote') status = `🗳️ صوّتوا على الرسام الدخيل (${st.votedIds.length}/${st.players.length})`;
    else if (st.phase === 'finalGuess') status = st.isImposter
      ? '🚨 اتكشفت! فرصتك الأخيرة: اكتب الكلمة السرية واكسب +100 🎯'
      : `🚨 ${escapeHtml(nameOf(st.imposterId))} اتكشف إنه الدخيل — بيخمن الكلمة دلوقتي…`;
    else if (st.phase === 'reveal' && st.lastResult) status = st.lastResult.caught
      ? (st.lastResult.guessCorrect || st.lastResult.guessAccepted
        ? `🎯 ${escapeHtml(nameOf(st.imposterId))} اتكشف بس قال الكلمة «${escapeHtml(st.word)}» صح وخد +100!`
        : `🚨 ${escapeHtml(nameOf(st.imposterId))} اتكشف وخمّن «${escapeHtml(st.lastResult.finalGuess || '—')}» غلط — الكلمة كانت «${escapeHtml(st.word)}»`)
      : `😎 ${escapeHtml(nameOf(st.imposterId))} نجا! كان الدخيل والكلمة «${escapeHtml(st.word)}» — خد +100`;
    $('imposterStatus').innerHTML = status;

    clearInterval(this.timerInt);
    const timerEl = $('imposterTimer');
    if (st.timerEndsAt && (st.phase === 'draw' || st.phase === 'vote')) {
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
    if (st.phase === 'draw' && this.canDraw())
      A.push(`<button class="big-btn go-btn" onclick="App.action('endTurn')">✅ خلصت رسم — الدور اللي بعده</button>`);
    if (st.phase === 'vote' && me.role === 'player') {
      if (st.yourVote) A.push(`<p class="hint">🗳️ صوّتت على <b>${escapeHtml(nameOf(st.yourVote))}</b> — مستنيين باقي الأصوات…</p>`);
      else {
        A.push('<p class="hint">مين الرسام الدخيل اللي مكنش عارف الكلمة؟</p>');
        for (const p of st.players.filter(x => x.id !== me.id))
          A.push(`<button class="btn" style="display:block;width:100%;margin:6px 0" onclick="if(confirm('تصوت إن ${escapeHtml(p.name)} هو الدخيل؟'))App.action('vote',{targetId:'${p.id}'})">🕵️ ${escapeHtml(p.name)}</button>`);
      }
    }
    if (st.phase === 'finalGuess' && st.isImposter)
      A.push(`<div class="guess-input-row"><input id="imposterGuessInput" type="text" maxlength="60" placeholder="الكلمة السرية هي…؟" autocomplete="off">
        <button class="btn" onclick="App.action('guessWord',{text:document.getElementById('imposterGuessInput').value})">🎯 خمّن</button></div>`);
    if (me.role === 'spectator' && st.phase !== 'matchOver')
      A.push('<p class="hint">👀 إنت مشاهد — راقب اللوحة، والدخيل والكلمة هيتكشفوا في آخر الجولة!</p>');
    if (App.isHost && st.phase !== 'matchOver') {
      if (st.phase === 'reveal') {
        if (st.lastResult && st.lastResult.caught && !st.lastResult.guessCorrect
          && !st.lastResult.guessAccepted && st.lastResult.finalGuess)
          A.push(`<button class="btn small" onclick="App.action('hostAcceptGuess')">✅ احسب تخمين الدخيل صح (+100)</button>`);
        A.push(`<button class="big-btn go-btn" onclick="App.action('nextRound')">${st.round >= st.totalRounds ? '🏁 النتيجة النهائية' : '⏭️ الجولة اللي بعدها'}</button>`);
      } else {
        if (st.timerEndsAt) A.push(`<button class="btn small" onclick="App.action('pauseTimer')">⏸️ وقّف التايمر</button>`);
        else if (st.timerPausedMs != null) A.push(`<button class="btn small go" onclick="App.action('resumeTimer')">▶️ كمّل التايمر</button>`);
        A.push(`<button class="btn small" onclick="if(confirm('تكمّل المرحلة دي؟'))App.action('hostAdvance')">⏭️ كمّل المرحلة (هوست)</button>`);
      }
    }
    if (st.phase === 'matchOver' && App.isHost)
      A.push(`<button class="big-btn go-btn" onclick="App.send({type:'backToLobby'})">↩️ ارجع للوبي</button>`);
    $('imposterActions').innerHTML = A.join('');

    const votes = revealed && st.votes
      ? st.players.filter(p => st.votes[p.id]).map(p =>
        `<li>${st.votes[p.id] === st.imposterId ? '✅' : '❌'} <b>${escapeHtml(p.name)}</b> صوّت على <b>${escapeHtml(nameOf(st.votes[p.id]))}</b>${st.votes[p.id] === st.imposterId ? ' (+50)' : ''}</li>`)
      : [];
    const hist = (st.history || []).slice().reverse().map(h =>
      `<li>جولة ${h.round} · ${h.caught ? '🚨 انكشف' : '😎 نجا'} <b>${escapeHtml(h.imposterName)}</b> · الكلمة «${escapeHtml(h.word)}» (${escapeHtml(h.categoryLabel)})${h.finalGuess ? ` · تخمينه «${escapeHtml(h.finalGuess)}» ${h.guessCorrect || h.guessAccepted ? '✅' : '❌'}` : ''}</li>`);
    $('imposterReport').innerHTML = [...votes, ...hist].join('') || '<li class="dim">لسه مفيش نتائج — ارسموا وراقبوا بعض 🎨</li>';
    $('imposterLog').innerHTML = (st.log || []).slice().reverse().map(l => `<li>${escapeHtml(l)}</li>`).join('');
  },
};
