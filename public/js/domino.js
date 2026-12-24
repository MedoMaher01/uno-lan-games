'use strict';
/* الدومينو المصري — سلسلة واحدة بطرفين (يمين وشمال) من غير أي تفريعات.
 * الورقة لازم تطابق رقم الطرف اللي بتتلعب عليه. مفيش ورقة تنفع؟
 * اسحب من اللي على جنب، ولو مفيش سحب عدّي الدور. */
const DominoUI = {
  state: null,
  pickedTileId: null, // tile waiting for an end choice (fits both ends)

  // Pip layouts on a 3x3 grid (positions 0-8), classic domino faces.
  PIPS: {
    0: [], 1: [4], 2: [0, 8], 3: [0, 4, 8],
    4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8],
  },
  faceHTML(n) {
    const on = new Set(this.PIPS[n]);
    let cells = '';
    for (let i = 0; i < 9; i++) cells += `<span class="pip${on.has(i) ? ' on' : ''}"></span>`;
    return `<span class="dom-face" aria-label="${n}">${cells}</span>`;
  },
  tileHTML(tile, cls = '') {
    const dbl = tile.a === tile.b ? ' dbl' : '';
    return `<span class="dom-tile${dbl} ${cls}" title="[${tile.a}|${tile.b}]">${this.faceHTML(tile.a)}<span class="dom-sep"></span>${this.faceHTML(tile.b)}</span>`;
  },

  onEvents(events) {
    for (const e of events || []) {
      if (e.type === 'tilePlayed') SoundFX.play();
      if (e.type === 'drew') SoundFX.draw();
      if (e.type === 'passed') SoundFX.tick();
      if (e.type === 'roundEnd' && e.winnerId) SoundFX.uno();
      if (e.type === 'matchEnd') SoundFX.win();
      if (e.type === 'roundStart') SoundFX.deal();
    }
  },

  nameOf(st, id) { return (st.players.find(p => p.id === id) || {}).name || 'لاعب'; },

  onState(st) {
    this.state = st;
    const myTurn = st.phase === 'playing' && st.turnId === App.playerId;
    if (!myTurn) this.pickedTileId = null;

    // --- players row: name, tile count, score; turn player highlighted ---
    $('dominoPlayers').innerHTML = `<div class="dom-players">${st.players.map(p => `
      <div class="dom-player ${st.turnId === p.id ? 'turn' : ''} ${p.removed ? 'removed' : ''}">
        <div class="dom-pname">${st.turnId === p.id ? '🎯 ' : ''}${escapeHtml(p.name)}${p.isBot ? ' 🤖' : ''}${p.id === App.playerId ? ' (إنت)' : ''}${p.removed ? ' 🚪' : ''}</div>
        <div class="dom-pmeta">🁢 ${p.count} ورقة · ${p.totalScore} نقطة${p.roundsWon ? ` · 🏆×${p.roundsWon}` : ''}</div>
      </div>`).join('')}</div>`;

    // --- open ends + boneyard ---
    const modeLabel = st.mode === 'points'
      ? `🏆 مود النقط — الهدف ${st.targetPoints}${st.maxRounds ? ` أو ${st.maxRounds} راوندات أيهما أول` : ''} · راوند ${st.round}`
      : `🔁 راوند ${st.round}/${st.totalRounds}`;
    $('dominoEnds').innerHTML = st.chain.length
      ? `<span class="dom-end">⬅ الشمال: <b>${st.leftEnd}</b></span>
         <span class="dom-mode">${modeLabel} · على جنب: ${st.boneyardCount}</span>
         <span class="dom-end">اليمين: <b>${st.rightEnd}</b> ➡</span>`
      : `<span class="dom-mode">${modeLabel} · على جنب: ${st.boneyardCount} · الطاولة فاضية — ${escapeHtml(this.nameOf(st, st.starterId))} ينزل بأول ورقة</span>`;

    // --- the chain: ONE line, right end and left end only, no branches ---
    $('dominoChain').innerHTML = st.chain.length
      ? st.chain.map(t => this.tileHTML(t, 'chain-tile')).join('')
      : '<div class="dom-empty">🁢 لسه مفيش ورق على الطاولة</div>';
    const wrap = $('dominoChainWrap');
    if (wrap) wrap.scrollLeft = -wrap.scrollWidth; // RTL: keep the newest end in view

    // --- status line ---
    let status = '';
    if (st.phase === 'playing') {
      status = myTurn
        ? (st.legalPlays.length ? '🎯 دورك — اختار ورقة تنفع على طرف من الطرفين'
          : st.canDraw ? '🎯 دورك — مفيش ورقة تنفع، اسحب من اللي على جنب'
          : '🎯 دورك — مفيش ورقة تنفع ومفيش سحب، عدّي الدور')
        : `⏳ دور ${escapeHtml(this.nameOf(st, st.turnId))}…`;
    } else if (st.phase === 'roundOver') {
      const lr = st.lastRound || {};
      status = lr.drawn
        ? '🤝 اللعبة قفلت وتعادل في أقل نقط — الراوند من غير فائز'
        : `${lr.blocked ? '🔒 اللعبة قفلت! ' : ''}🏆 ${escapeHtml(this.nameOf(st, st.winnerId))} كسب الراوند +${lr.gained} نقطة — وهو اللي هيبدأ الراوند الجاي`;
    } else if (st.phase === 'matchOver') {
      status = `👑 ${escapeHtml(this.nameOf(st, st.matchWinnerId))} كسب الجيم كله!`;
    }
    $('dominoStatus').textContent = status;

    // --- actions ABOVE the hand: end picker / round & match controls.
    // The draw/pass button lives alone at the bottom center (خط أحمر —
    // nothing else is ever placed next to it). ---
    let actions = '';
    if (myTurn && this.pickedTileId) {
      const tile = (st.me.hand || []).find(t => t.id === this.pickedTileId);
      if (tile) actions = `<div class="dom-picker">تلعب [${tile.a}|${tile.b}] على أنهي طرف؟
        <button class="btn" onclick="DominoUI.playPicked('left')">⬅ الشمال (${st.leftEnd})</button>
        <button class="btn" onclick="DominoUI.playPicked('right')">اليمين (${st.rightEnd}) ➡</button>
        <button class="btn small" onclick="DominoUI.cancelPick()">إلغاء</button></div>`;
    }
    if (st.phase === 'roundOver' || st.phase === 'matchOver') {
      const lr = st.lastRound || {};
      const rows = st.players.map(p => `<tr><td>${escapeHtml(p.name)}${p.removed ? ' 🚪' : ''}</td>
        <td>${lr.breakdown ? (lr.breakdown[p.id] ?? 0) : 0} نقطة في إيده</td>
        <td><b>${p.totalScore}</b> مجموع</td></tr>`).join('');
      actions = `<div class="dom-result">
        <table class="score-table">${rows}</table>
        ${App.isHost
          ? (st.phase === 'roundOver'
            ? `<button class="big-btn go-btn" onclick="App.action('nextRound')">▶ الراوند اللي بعده</button>`
            : `<button class="btn" onclick="App.send({type:'backToLobby'})">🔄 لعبة جديدة</button>`)
          : '<p class="hint">بانتظار المضيف…</p>'}
      </div>`;
    }
    $('dominoActions').innerHTML = actions;

    // --- my hand: legal tiles raised, others dimmed ---
    const legal = new Map((st.legalPlays || []).map(x => [x.tileId, x.ends]));
    const hand = st.me ? st.me.hand : [];
    $('dominoHand').innerHTML = hand.map(t => {
      const ends = legal.get(t.id);
      const cls = myTurn ? (ends ? 'legal' : 'illegal') : '';
      const picked = this.pickedTileId === t.id ? ' picked' : '';
      return `<span class="dom-hand-tile ${cls}${picked}" data-card-id="${t.id}" ${ends ? `onclick="DominoUI.tapTile('${t.id}')"` : ''}>${this.tileHTML(t)}</span>`;
    }).join('') || '<div class="dom-empty">إيدك فاضية 🎉</div>';

    // --- draw / pass: ALONE at the bottom center, nothing beside it ---
    let drawRow = '';
    if (myTurn && st.canDraw)
      drawRow = `<button class="btn dom-draw-btn" onclick="App.action('drawTile')">🂠 اسحب ورقة (${st.boneyardCount} على جنب)</button>`;
    else if (myTurn && st.canPass)
      drawRow = `<button class="btn danger dom-draw-btn" onclick="App.action('pass')">⏭️ عدّي الدور</button>`;
    $('dominoDrawRow').innerHTML = drawRow;

    $('dominoLog').innerHTML = (st.log || []).map(l => `<li>${escapeHtml(l)}</li>`).join('');
  },

  tapTile(tileId) {
    const st = this.state;
    if (!st || st.turnId !== App.playerId) return;
    const play = (st.legalPlays || []).find(x => x.tileId === tileId);
    if (!play) return;
    // Fits both ends and the ends differ -> ask which end. Otherwise play now.
    if (play.ends.length === 2 && st.leftEnd !== st.rightEnd) {
      this.pickedTileId = tileId;
      this.onState(st);
    } else {
      this.pickedTileId = null;
      App.action('playTile', { tileId, end: play.ends[0] });
    }
  },
  playPicked(end) {
    const tileId = this.pickedTileId;
    this.pickedTileId = null;
    if (tileId) App.action('playTile', { tileId, end });
  },
  cancelPick() {
    this.pickedTileId = null;
    if (this.state) this.onState(this.state);
  },
};
