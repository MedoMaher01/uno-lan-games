'use strict';
/* «غمزة» UI — secret role on your phone; killer winks in real life,
   victim announces death; accuse from phones. Roles secret until reveal. */
const WinkUI = {
  state: null, timerInt: null,

  onEvents(events) {
    for (const e of events || []) {
      if (e.type === 'winkDeath') App.toast('💀 حد مات! الغمزة وصلته…', 3200);
      if (e.type === 'winkAccuse') App.toast(e.correct ? '🚨 اتكشف القاتل!' : '❌ اتهام غلط — صاحب الاتهام طلع!', 3400);
      if (e.type === 'winkCheck') App.toast(e.isKiller ? '🕵️ الفحص: ده القاتل! 😈' : '🕵️ الفحص: بريء ✅', 4200);
      if (e.type === 'winkReveal') App.toast(e.winner === 'innocents' ? '🎉 الأبرياء كسبوا!' : '😈 القاتل كسب!', 3800);
      if (e.type === 'winkMatchOver') App.toast('🏁 اللعبة خلصت!', 3600);
    }
  },

  onState(st) {
    this.state = st;
    const me = st.you || {};
    const nameOf = id => (st.players.find(p => p.id === id) || {}).name || '';
    const revealed = st.phase === 'reveal' || st.phase === 'matchOver';
    const roleIcon = r => r === 'killer' ? '😈' : r === 'detective' ? '🕵️' : '🧍';

    $('winkBoard').innerHTML = st.players.map(p => `
      <div class="guess-side ${p.alive && st.phase === 'playing' ? 'active' : ''}" style="${p.alive ? '' : 'opacity:.45'}">
        <div class="guess-side-name">${p.alive ? (revealed ? roleIcon(p.gameRole) : '🧍') : '💀'} ${escapeHtml(p.name)}${p.id === me.id ? ' (إنت)' : ''}</div>
        <div class="guess-score">${p.score}</div>
        <div class="guess-side-meta">${p.alive ? 'حي' : 'ميت'} · 🏆 ×${p.wins} · 🚨 كشف ×${p.catches}</div>
      </div>`).join('');
    $('winkMeta').textContent = `جولة ${st.round} من ${st.totalRounds} · ${st.killerCount === 1 ? 'قاتل غمّاز واحد' : st.killerCount + ' قتلة غمّازين'}${st.detective ? ' · في محقق 🕵️' : ''} · أحياء: ${st.aliveCount}`;

    // your secret role
    let q = '';
    if (st.yourRole && st.phase !== 'matchOver') {
      if (st.yourRole === 'killer') q = `<div class="guess-secret-box">😈 إنت <b>القاتل الغمّاز</b>!<br>
        <span class="hint">اغمز بعينك في الحقيقة لضحية من غير ما حد يلاحظ — هي هتستنى ثواني وتموت مسرحياً وتعلن موتها من تلفونها.${st.fellowKillers.length ? ' شركاؤك: ' + st.fellowKillers.map(escapeHtml).join(' و') : ''}</span></div>`;
      else if (st.yourRole === 'detective') q = `<div class="guess-secret-box">🕵️ إنت <b>المحقق</b>!<br>
        <span class="hint">راقب العيون، وتقدر تفحص لاعب واحد في السر مرة واحدة في الجولة.${st.checkResult ? ` نتيجة فحصك: <b>${escapeHtml(nameOf(st.checkResult.targetId))}</b> ${st.checkResult.isKiller ? 'هو القاتل 😈' : 'بريء ✅'}` : ''}</span></div>`;
      else q = `<div class="guess-secret-box">🧍 إنت <b>بريء</b><br>
        <span class="hint">راقب مين بيغمز لمين… ولو وصلتك الغمزة استنى ثواني وموت مسرحياً واعلن موتك من تلفونك 💀</span></div>`;
      if (!st.youAlive && st.phase === 'playing') q += '<p class="hint">💀 إنت ميت في الجولة دي — اتفرج وسكوتك ذهب 🤐</p>';
    } else if (me.role === 'referee') q = '<div class="guess-secret-box">⚖️ إنت الحكم — راقب الغمزات واعلن موت اللي نسي يعلن</div>';
    $('winkQuestion').innerHTML = q;

    let status = '';
    if (st.phase === 'matchOver') status = st.matchWinnerId
      ? `👑 ${escapeHtml(nameOf(st.matchWinnerId))} كسب اللعبة بأعلى نقط!` : '🤝 تعادل على القمة في النقط';
    else if (st.phase === 'playing') status = `😉 القاتل بيغمز… الأحياء ${st.aliveCount} — راقبوا واتهموا بحذر (الاتهام الغلط بيطلّعك إنت!)`;
    else if (st.phase === 'reveal' && st.lastResult) status = st.lastResult.winner === 'innocents'
      ? `🎉 الأبرياء كسبوا! القاتل كان ${st.lastResult.killerIds.map(id => escapeHtml(nameOf(id))).join(' و')}`
      : `😈 القاتل كسب! كان ${st.lastResult.killerIds.map(id => escapeHtml(nameOf(id))).join(' و')}`;
    $('winkStatus').innerHTML = status;

    clearInterval(this.timerInt);
    const timerEl = $('winkTimer');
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
    } else if (st.timerPausedMs != null) {
      const sec = Math.ceil(st.timerPausedMs / 1000);
      timerEl.textContent = `⏸️ ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
      timerEl.classList.remove('hidden');
    } else timerEl.classList.add('hidden');

    const A = [];
    if (st.phase === 'playing') {
      if (st.yourRole && st.youAlive) {
        A.push(`<button class="big-btn" style="background:linear-gradient(135deg,#37474f,#000)" onclick="if(confirm('وصلتك الغمزة بجد؟ هتعلن موتك 💀'))App.action('die')">💀 وصلتني الغمزة — أنا مت</button>`);
        A.push('<p class="hint">اتهم القاتل — بس خلي بالك: اتهام صح يطلّع القاتل، اتهام غلط يطلّعك إنت!</p>');
        for (const p of st.players.filter(x => x.alive && x.id !== me.id))
          A.push(`<button class="btn" style="display:block;width:100%;margin:6px 0" onclick="if(confirm('تتهم ${escapeHtml(p.name)} إنه القاتل الغمّاز؟'))App.action('accuse',{targetId:'${p.id}'})">🚨 أتهم ${escapeHtml(p.name)}</button>`);
        if (st.canCheck) {
          A.push('<p class="hint">🕵️ فحص المحقق السري (مرة واحدة):</p>');
          for (const p of st.players.filter(x => x.id !== me.id))
            A.push(`<button class="btn small" style="margin:3px" onclick="App.action('pick',{key:'${p.id}'})">🔍 افحص ${escapeHtml(p.name)}</button>`);
        }
      }
      if (App.isHost || me.role === 'referee') {
        A.push('<p class="hint">⚖️ إعلان موت (هوست/حكم) للي نسي يعلن:</p>');
        for (const p of st.players.filter(x => x.alive))
          A.push(`<button class="btn small danger" style="margin:3px" onclick="if(confirm('تعلن موت ${escapeHtml(p.name)}؟'))App.action('hostDie',{targetId:'${p.id}'})">💀 ${escapeHtml(p.name)}</button>`);
      }
    }
    if (me.role === 'spectator' && st.phase !== 'matchOver')
      A.push('<p class="hint">👀 إنت مشاهد — راقب الغمزات، والأدوار هتتكشف في آخر الجولة!</p>');
    if (App.isHost && st.phase !== 'matchOver') {
      if (st.phase === 'reveal')
        A.push(`<button class="big-btn go-btn" onclick="App.action('nextRound')">${st.round >= st.totalRounds ? '🏁 النتيجة النهائية' : '⏭️ الجولة اللي بعدها'}</button>`);
      else {
        if (st.timerEndsAt) A.push(`<button class="btn small" onclick="App.action('pauseTimer')">⏸️ وقّف التايمر</button>`);
        else if (st.timerPausedMs != null) A.push(`<button class="btn small go" onclick="App.action('resumeTimer')">▶️ كمّل التايمر</button>`);
        A.push(`<button class="btn small" onclick="if(confirm('تنهي الجولة؟ القاتل هيتحسب ناجي'))App.action('hostAdvance')">⏭️ إنهاء الجولة (هوست)</button>`);
      }
    }
    if (st.phase === 'matchOver' && App.isHost)
      A.push(`<button class="big-btn go-btn" onclick="App.send({type:'backToLobby'})">↩️ ارجع للوبي</button>`);
    $('winkActions').innerHTML = A.join('');

    const acc = st.accusations.map(a =>
      `<li>${a.correct ? '🚨' : '❌'} <b>${escapeHtml(a.accuserName)}</b> اتهم <b>${escapeHtml(a.targetName)}</b> — ${a.correct ? 'صح! القاتل طلع' : 'غلط! صاحب الاتهام طلع'}</li>`);
    const deaths = st.deaths.map(d => `<li>💀 ${escapeHtml(d.name)} مات${d.cause === 'accuse' ? ' (اتهام)' : d.cause === 'host' ? ' (إعلان هوست/حكم)' : ' (غمزة)'}</li>`);
    const hist = (st.history || []).slice().reverse().map(h =>
      `<li>جولة ${h.round} · ${h.winner === 'innocents' ? '🎉 الأبرياء كسبوا' : '😈 القاتل كسب'} · القاتل: <b>${h.killerNames.map(escapeHtml).join(' و')}</b>${h.detectiveName ? ` · المحقق: ${escapeHtml(h.detectiveName)}` : ''}</li>`);
    $('winkReport').innerHTML = [...acc, ...deaths, ...hist].join('') || '<li class="dim">لسه محدش مات… راقبوا العيون 😉</li>';
    $('winkLog').innerHTML = (st.log || []).slice().reverse().map(l => `<li>${escapeHtml(l)}</li>`).join('');
  },
};
