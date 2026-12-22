'use strict';
/* «عامل حالك» UI — secret mission card on every phone except the actor's
   («إنت الممثل» — copy the others!), synced countdown, perform together
   in real life, mission revealed after, discuss + vote. Wrong vote = new
   mission, same actor, up to 4. Mission/actor secrecy is server-enforced. */
const PretendUI = {
  state: null, timerInt: null,

  onEvents(events) {
    for (const e of events || []) {
      if (e.type === 'pretendCountdown') App.toast('⏳ استعدوا… نفّذوا مع بعض عند الصفر!', 2600);
      if (e.type === 'pretendPerform') App.toast('🎬 نفّذوا دلوقتي! بصوا على بعض 👀', 3200);
      if (e.type === 'pretendMissed') App.toast('❌ غلط! الممثل لسه مستخبي — مهمة جديدة', 3400);
      if (e.type === 'pretendReveal') App.toast(e.caught ? '🚨 انكشف الممثل!' : '🎭 الممثل نجا من الـ4 مهمات!', 3600);
      if (e.type === 'pretendMatchOver') App.toast('🏁 اللعبة خلصت!', 3600);
    }
  },

  onState(st) {
    this.state = st;
    const me = st.you || {};
    const nameOf = id => (st.players.find(p => p.id === id) || {}).name || '';
    const isPlayer = me.role === 'player';
    const revealed = st.phase === 'reveal' || st.phase === 'matchOver';

    // ---- board: scores ----
    $('pretendBoard').innerHTML = st.players.map(p => `
      <div class="guess-side ${revealed && p.id === st.actorId ? 'active' : ''}">
        <div class="guess-side-name">${revealed && p.id === st.actorId ? '🎭' : '🧍'} ${escapeHtml(p.name)}${p.id === me.id ? ' (إنت)' : ''}${st.phase === 'card' && st.readyIds.includes(p.id) ? ' ✅' : ''}${st.phase === 'vote' && st.votedIds.includes(p.id) ? ' 🗳️' : ''}</div>
        <div class="guess-score">${p.score}</div>
        <div class="guess-side-meta">انكشف ×${p.caught} · نجا ×${p.survived} · صوّت صح ×${p.correctVotes}</div>
      </div>`).join('');
    $('pretendMeta').textContent =
      `جولة ${st.round} من ${st.totalRounds} · مهمة ${st.missionNumber} من ${st.maxMissions} · ${st.categoryLabel} · الممثل لو نجا الـ4 مهمات +200، واللي يصوت عليه صح +50`;

    // ---- your secret card / revealed mission ----
    const q = $('pretendCard');
    if (revealed && st.lastResult) {
      q.innerHTML = `<div class="guess-secret-box">
        <div>🎭 الممثل كان: <b>${escapeHtml(nameOf(st.actorId))}</b> — ${st.lastResult.caught
          ? `انكشف في المهمة ${st.lastResult.missionsPlayed}` : 'نجا من الـ4 مهمات كلهم (+200)'}</div>
        <div class="hint">المهمات: ${st.lastResult.missions.map(m => `«${escapeHtml(m)}»`).join(' · ')}</div>
      </div>`;
    } else if (st.phase === 'card' || st.phase === 'countdown' || st.phase === 'perform') {
      if (st.youAreActor) {
        q.innerHTML = `<div class="guess-secret-box">🎭 <b>إنت الممثل!</b>
          <div class="hint">متعرفش المهمة — عند العد التنازلي بص على الباقيين وقلّدهم بسرعة من غير ما تبان متأخر 😎</div></div>`;
      } else if (st.yourMission) {
        q.innerHTML = `<div class="guess-secret-box">🃏 مهمتك السرية: <b>${escapeHtml(st.yourMission)}</b>
          <div class="hint">متقولهاش لحد! نفّذها عند الصفر واثبت عليها — واحد فينا ممثل بيقلدنا 🎭</div></div>`;
      } else q.innerHTML = '';
    } else if (st.mission) {
      q.innerHTML = `<div class="guess-secret-box">👀 المهمة كانت: <b>${escapeHtml(st.mission)}</b>
        <div class="hint">مين كان بيقلد ومتأخر سنة؟ 🎭</div></div>`;
    } else q.innerHTML = '';

    // ---- status ----
    let status = '';
    if (st.phase === 'matchOver') {
      status = st.matchWinnerId
        ? `👑 ${escapeHtml(nameOf(st.matchWinnerId))} كسب «عامل حالك» بأعلى نقط!`
        : '🤝 تعادل على القمة في النقط';
    } else if (st.phase === 'card') {
      status = `🃏 كل واحد يبص على بطاقته ويدوس جاهز (${st.readyIds.length}/${st.players.length} جاهزين)`;
    } else if (st.phase === 'countdown') {
      status = '⏳ استعدوا… نفّذوا كلهم في نفس اللحظة عند الصفر!';
    } else if (st.phase === 'perform') {
      status = '🎬 نفّذوا دلوقتي! اثبتوا على وضعكم وبصوا على بعض 👀';
    } else if (st.phase === 'discuss') {
      status = '💬 ناقشوا: مين كان بيقلد الباقيين؟';
    } else if (st.phase === 'vote') {
      status = `🗳️ صوّتوا على الممثل (${st.votedIds.length}/${st.players.length} صوتوا)`;
    } else if (st.phase === 'missed' && st.lastVote) {
      status = st.lastVote.accusedId
        ? `❌ غلط! ${escapeHtml(nameOf(st.lastVote.accusedId))} مش الممثل — مهمة جديدة بنفس الممثل`
        : '🤝 تعادل في التصويت ومحدش اتتهم — مهمة جديدة بنفس الممثل';
    } else if (st.phase === 'reveal' && st.lastResult) {
      status = st.lastResult.caught
        ? `🚨 ${escapeHtml(nameOf(st.actorId))} انكشف! اللي صوتوا عليه صح خدوا +50`
        : `🎭 ${escapeHtml(nameOf(st.actorId))} نجا وخد +200`;
    }
    $('pretendStatus').innerHTML = status;

    // ---- synced countdown / phase timer ----
    clearInterval(this.timerInt);
    const timerEl = $('pretendTimer');
    const timed = ['countdown', 'perform', 'discuss', 'vote'].includes(st.phase);
    if (st.timerEndsAt && timed) {
      const offset = (st.serverNow || Date.now()) - Date.now();
      const big = st.phase === 'countdown' || st.phase === 'perform';
      timerEl.classList.toggle('pretend-countdown', big);
      const tick = () => {
        const left = Math.max(0, st.timerEndsAt - (Date.now() + offset));
        const sec = Math.ceil(left / 1000);
        timerEl.textContent = st.phase === 'countdown' ? String(sec)
          : st.phase === 'perform' ? '🎬'
          : `⏰ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
        timerEl.classList.toggle('hidden', left <= 0 && st.phase !== 'perform');
        if (left <= 0) clearInterval(this.timerInt);
      };
      tick(); this.timerInt = setInterval(tick, 100);
    } else if (st.timerPausedMs != null) {
      const sec = Math.ceil(st.timerPausedMs / 1000);
      timerEl.classList.remove('pretend-countdown');
      timerEl.textContent = `⏸️ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
      timerEl.classList.remove('hidden');
    } else timerEl.classList.add('hidden');

    // ---- actions ----
    const A = [];
    if (st.phase === 'card' && isPlayer) {
      if (!st.youReady)
        A.push(`<button class="big-btn go-btn" onclick="App.action('ready')">✅ شفت بطاقتي — جاهز</button>`);
      else A.push('<p class="hint">✅ إنت جاهز — مستنيين الباقيين… خليك فاكر مهمتك ومتقولهاش!</p>');
    } else if (st.phase === 'discuss' && isPlayer) {
      A.push('<p class="hint">💬 بصوا على بعض وناقشوا بصوت عالي — مين اتأخر أو عمل حاجة مختلفة؟</p>');
    } else if (st.phase === 'vote' && isPlayer) {
      if (!st.yourVote) {
        A.push('<p class="hint">مين الممثل اللي كان بيقلد؟ صوتك نهائي 🔒</p>');
        for (const p of st.players.filter(x => x.id !== me.id))
          A.push(`<button class="btn" style="display:block;width:100%;margin:6px 0" onclick="App.action('vote',{targetId:'${p.id}'})">🎭 ${escapeHtml(p.name)}</button>`);
      } else A.push(`<p class="hint">🗳️ صوّتت على ${escapeHtml(nameOf(st.yourVote))} — مستنيين باقي الأصوات…</p>`);
    } else if (st.phase === 'missed' && isPlayer) {
      A.push('<p class="hint">🎭 الممثل لسه بينا — المهمة اللي جاية هتكشفه!</p>');
    }
    if (me.role === 'spectator' && st.phase !== 'matchOver')
      A.push('<p class="hint">👀 إنت مشاهد — بص على التنفيذ والتصويت، والممثل هيتكشف في آخر الجولة!</p>');
    if (App.isHost && st.phase !== 'matchOver') {
      if (st.phase === 'reveal')
        A.push(`<button class="big-btn go-btn" onclick="App.action('nextRound')">${st.round >= st.totalRounds ? '🏁 النتيجة النهائية' : '⏭️ الجولة اللي بعدها (ممثل جديد)'}</button>`);
      else if (st.phase === 'missed')
        A.push(`<button class="big-btn go-btn" onclick="App.action('hostAdvance')">🃏 المهمة اللي بعدها</button>`);
      else {
        if (st.timerEndsAt && (st.phase === 'discuss' || st.phase === 'vote'))
          A.push(`<button class="btn small" onclick="App.action('pauseTimer')">⏸️ وقّف التايمر</button>`);
        else if (st.timerPausedMs != null)
          A.push(`<button class="btn small go" onclick="App.action('resumeTimer')">▶️ كمّل التايمر</button>`);
        const label = st.phase === 'card' ? '⏭️ ابدأ العد التنازلي (هوست)'
          : st.phase === 'discuss' ? '🗳️ على التصويت (هوست)' : '⏭️ كمّل المرحلة (هوست)';
        A.push(`<button class="btn small" onclick="if(confirm('تكمّل المرحلة دي يدوياً؟'))App.action('hostAdvance')">${label}</button>`);
      }
    }
    if (st.phase === 'matchOver' && App.isHost)
      A.push(`<button class="big-btn go-btn" onclick="App.send({type:'backToLobby'})">↩️ ارجع للوبي</button>`);
    $('pretendActions').innerHTML = A.join('');

    // ---- report: vote tally (between missions) + history + log ----
    let lines = [];
    if (st.lastVote && !revealed) {
      lines = st.players.map(p =>
        `<li>${p.id === st.lastVote.accusedId ? '❌' : '🧍'} <b>${escapeHtml(p.name)}</b> — ${st.lastVote.counts[p.id] || 0} صوت في المهمة ${st.lastVote.missionNumber}</li>`);
    } else if (revealed && st.lastResult) {
      lines = st.players.map(p =>
        `<li>${p.id === st.actorId ? '🎭' : '🧍'} <b>${escapeHtml(p.name)}</b>${st.lastResult.correctVoters.includes(p.id) ? ' · صوّت صح +50 ✅' : ''}</li>`);
    } else {
      lines = st.players.map(p =>
        `<li>${st.phase === 'card' ? (st.readyIds.includes(p.id) ? '✅ جاهز' : '⏳ لسه') : st.phase === 'vote' ? (st.votedIds.includes(p.id) ? '🗳️ صوّت' : '⏳ لسه') : '🧍'} ${escapeHtml(p.name)}</li>`);
    }
    const hist = (st.history || []).slice().reverse().map(h =>
      `<li>جولة ${h.round} · ${h.caught ? '🚨 انكشف' : '🎭 نجا'} <b>${escapeHtml(h.actorName)}</b> (${h.missionsPlayed} مهمات)` +
      `<br>🃏 ${h.missions.map(m => `«${escapeHtml(m)}»`).join(' · ')}</li>`);
    $('pretendReport').innerHTML = [...lines, ...hist].join('')
      || '<li class="dim">لسه أول جولة بتبدأ!</li>';
    $('pretendLog').innerHTML = (st.log || []).slice().reverse().map(l => `<li>${escapeHtml(l)}</li>`).join('');
  },
};
