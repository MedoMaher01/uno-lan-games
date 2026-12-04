'use strict';
/* لعبة المافيا — ستايل محمد عدنان. التطبيق هو الراوي: الأدوار سرية على كل هاتف. */
const MafiaUI = {
  state: null, roleRevealed: false, discussEndsAt: 0, timerIv: null, picked: null,

  onEvents(events) {
    for (const e of events || []) {
      if (e.type === 'nightStart') SoundFX.night();
      if (e.type === 'dawn') SoundFX.dawn();
      if (e.type === 'gameOver') SoundFX.win();
      if (e.type === 'detectiveCheck' && e.playerId === App.playerId) {
        const name = (this.state?.players.find(p => p.id === e.targetId) || {}).name || '';
        App.toast(e.result === 'mafia' ? `🕵️ نتيجة التحقيق: «${name}» مافيا!` : `🕵️ نتيجة التحقيق: «${name}» بريء`, 4200);
      }
    }
  },

  phaseTitle(st) {
    switch (st.phase) {
      case 'roleReveal': return '🤫 الأدوار السرية';
      case 'nightMafia': return `🌙 الليلة ${st.night} — المافيا تستيقظ`;
      case 'nightDoctor': return `🌙 الليلة ${st.night} — الدكتور يستيقظ`;
      case 'nightDetective': return `🌙 الليلة ${st.night} — المحقق يستيقظ`;
      case 'dawn': return '☀️ طلع الصباح';
      case 'discussion': return '🗣️ وقت النقاش — تكلموا واتهموا!';
      case 'voting': return '🗳️ وقت التصويت';
      case 'gameOver': return st.winner === 'town' ? '🎉 فاز المواطنون!' : '😈 فازت المافيا!';
      default: return st.phase;
    }
  },

  onState(st) {
    this.state = st;
    const me = st.me;
    const ph = $('mafiaPhase');
    ph.textContent = this.phaseTitle(st);
    ph.classList.toggle('day', ['dawn', 'discussion', 'voting'].includes(st.phase));

    let html = '';
    // --- my secret role card ---
    if (me) {
      const teamClass = me.team === 'mafia' ? 'mafia-team' : '';
      if (this.roleRevealed) {
        html += `<div class="role-card ${teamClass}" id="roleCard">
          <div>دورك السري ${me.alive ? '' : '(أنت ميت — تتفرج فقط 👻)'}</div>
          <div class="role-name">${me.role === 'mafia' ? '🔫' : me.role === 'godfather' ? '🎩' : me.role === 'doctor' ? '💉' : me.role === 'detective' ? '🕵️' : '🧑‍🌾'} ${me.roleAr}</div>
          <div class="role-desc">${me.roleDesc}</div>
          ${me.teammates && me.teammates.length ? `<div class="role-desc">فريقك: ${me.teammates.map(t => `${escapeHtml(t.name)} (${t.roleAr})`).join('، ')}</div>` : ''}
          ${me.detectiveLog && me.detectiveLog.length ? `<div class="role-desc">📓 سجل تحقيقاتك: ${me.detectiveLog.map(l => `ليلة ${l.night}: ${(st.players.find(p => p.id === l.targetId) || {}).name} — ${l.result === 'mafia' ? 'مافيا' : 'بريء'}`).join(' | ')}</div>` : ''}
          <div class="role-desc">👆 اضغط للإخفاء</div></div>`;
      } else {
        html += `<div class="role-card" id="roleCard"><div class="role-name">🙈 دورك سري</div><div class="role-desc">اضغط هنا لرؤية دورك — تأكد أن لا أحد ينظر إلى هاتفك!</div></div>`;
      }
    }

    // --- dawn report ---
    if (st.dawnReport && ['dawn', 'discussion', 'voting'].includes(st.phase)) {
      const killed = st.dawnReport.killedId ? st.players.find(p => p.id === st.dawnReport.killedId) : null;
      html += `<div class="dawn-banner">${killed ? `☀️ وُجد <b>${escapeHtml(killed.name)}</b> مقتولاً هذا الصباح! كان دوره: <b>${killed.roleAr}</b>` : '☀️ ليلة هادئة — لم يمت أحد! الدكتور أنقذ الضحية 🎉'}</div>`;
    }
    if (st.voteResult && st.phase.startsWith('night')) {
      html += `<div class="dawn-banner">${st.voteResult.eliminatedId ? `⚖️ أقصت المدينة <b>${escapeHtml((st.players.find(p => p.id === st.voteResult.eliminatedId) || {}).name)}</b>` : '🤝 تعادل في الأصوات — لم يخرج أحد.'}</div>`;
    }

    // --- phase-specific actions ---
    const myTurnToAct = me && me.alive && st.pendingActors.includes(App.playerId);
    if (st.phase === 'roleReveal') {
      html += `<p style="text-align:center">كل لاعب يرى دوره سراً على هاتفه. ${App.isHost ? 'عندما يجهز الجميع، ابدأ الليلة الأولى:' : 'بانتظار المضيف لبدء الليلة الأولى…'}</p>`;
      if (App.isHost) html += `<button class="big-btn go-btn" onclick="App.action('begin')">🌙 ابدأ الليلة الأولى</button>`;
    } else if (st.phase.startsWith('night')) {
      if (myTurnToAct) {
        const what = st.phase === 'nightMafia' ? 'اختر ضحية الليلة (يظهر لفريق المافيا فقط من صوّت)' : st.phase === 'nightDoctor' ? 'اختر من تحميه الليلة' : 'اختر من تحقق معه الليلة';
        html += `<p style="text-align:center;font-weight:700">${what}:</p>`;
      } else if (me && me.alive) {
        html += `<p style="text-align:center">🤫 ليس دورك الآن… أغمض عينيك وانتظر دورك.</p>`;
      }
    } else if (st.phase === 'discussion') {
      html += `<div class="timer-big">⏱️ <span id="discussTimer">${st.discussionSeconds}</span></div>
               <p style="text-align:center">ناقشوا بصوت عالٍ: من المافيا؟ ${App.isHost ? '' : ''}</p>`;
      if (App.isHost) html += `<button class="big-btn go-btn" onclick="App.action('startVoting')">🗳️ ابدأ التصويت الآن</button>`;
      this.startDiscussTimer(st.discussionSeconds);
    } else if (st.phase === 'voting') {
      html += me && me.alive
        ? `<p style="text-align:center;font-weight:700">صوّت لإقصاء من تظنه مافيا (أو امتنع):</p>
           <div class="target-list"><button onclick="MafiaUI.vote(null)">🤐 امتناع عن التصويت</button></div>`
        : `<p style="text-align:center">التصويت جارٍ…</p>`;
    } else if (st.phase === 'gameOver') {
      html += `<div style="text-align:center"><div class="big-emoji">${st.winner === 'town' ? '🎉' : '😈'}</div>
        <h2>${st.winner === 'town' ? 'فاز المواطنون! تم القضاء على كل المافيا' : 'فازت المافيا وسيطرت على المدينة!'}</h2>
        ${App.isHost ? `<button class="btn" onclick="App.send({type:'backToLobby'})">🔄 لعبة جديدة</button>` : ''}</div>`;
    }
    $('mafiaMain').innerHTML = html;

    const rc = $('roleCard');
    if (rc) rc.onclick = () => { this.roleRevealed = !this.roleRevealed; this.onState(this.state); };

    // --- players grid (targets are pickable during my night action / voting) ---
    const pickable = new Set();
    if (myTurnToAct) for (const p of st.players) if (p.alive && p.id !== App.playerId) pickable.add(p.id);
    if (st.phase === 'voting' && me && me.alive) for (const p of st.players) if (p.alive && p.id !== App.playerId) pickable.add(p.id);
    $('mafiaPlayers').innerHTML = `<div class="mafia-players">${st.players.map(p => `
      <div class="m-player ${p.alive ? '' : 'dead'} ${pickable.has(p.id) ? 'pickable' : ''} ${this.picked === p.id ? 'picked' : ''}"
           ${pickable.has(p.id) ? `onclick="MafiaUI.pick('${p.id}')"` : ''}>
        ${p.alive ? '🧍' : '⚰️'} ${escapeHtml(p.name)}
        ${p.id === App.playerId ? '<span class="prole">أنت</span>' : ''}
        ${p.roleAr ? `<span class="prole">${p.roleAr}</span>` : ''}
        ${st.phase === 'voting' && p.hasVoted ? '<span class="prole">✔ صوّت</span>' : ''}
        ${st.phase === 'nightMafia' && p.mafiaVoted ? '<span class="prole">🔫 صوّت</span>' : ''}
      </div>`).join('')}</div>`;

    $('mafiaLog').innerHTML = st.log.map(l => `<li>${escapeHtml(l)}</li>`).join('');
  },

  pick(targetId) {
    const st = this.state;
    this.picked = targetId;
    if (st.phase.startsWith('night')) App.action('nightAction', { targetId });
    else if (st.phase === 'voting') App.action('vote', { targetId });
    this.onState(this.state);
  },
  vote(targetId) { App.action('vote', { targetId }); },

  startDiscussTimer(seconds) {
    clearInterval(this.timerIv);
    let left = seconds;
    this.timerIv = setInterval(() => {
      left--;
      const el = $('discussTimer');
      if (el) el.textContent = Math.max(0, left);
      if (left <= 0) clearInterval(this.timerIv);
    }, 1000);
  },
};
