'use strict';
/* UNO Show 'Em No Mercy — client UI. Cards are crisp inline SVGs generated locally. */
const COLOR_HEX = { red: '#d32f2f', yellow: '#f9a825', green: '#2e7d32', blue: '#1565c0' };
const COLOR_NAME = { red: 'Red', yellow: 'Yellow', green: 'Green', blue: 'Blue' };

function cardLabel(card) {
  switch (card.kind) {
    case 'num': return { big: String(card.value), small: '' };
    case 'skip': return { big: '⊘', small: 'SKIP' };
    case 'reverse': return { big: '⇄', small: 'REVERSE' };
    case 'draw2': return { big: '+2', small: 'DRAW' };
    case 'draw4c': return { big: '+4', small: 'DRAW' };
    case 'skipAll': return { big: '⊘∀', small: 'SKIP EVERYONE' };
    case 'discardAll': return { big: '🗑', small: 'DISCARD ALL' };
    case 'wildRev4': return { big: '⟲+4', small: 'WILD REVERSE' };
    case 'roulette': return { big: '🎯', small: 'COLOR ROULETTE' };
    case 'wild6': return { big: '+6', small: 'WILD DRAW' };
    case 'wild10': return { big: '+10', small: 'WILD DRAW' };
    default: return { big: '?', small: '' };
  }
}
function cardSVG(card, w = 76) {
  const h = Math.round(w * 1.42);
  const wild = !card.color;
  const bg = wild ? '#212121' : COLOR_HEX[card.color];
  const { big, small } = cardLabel(card);
  const bigSize = big.length <= 2 ? 34 : big.length <= 3 ? 27 : 21;
  const wildRing = wild
    ? `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w * 0.34}" ry="${h * 0.3}" fill="none" stroke="#fff" stroke-width="2.5" opacity="0.85" transform="rotate(-20 ${w / 2} ${h / 2})"/>
       <path d="M ${w / 2} ${h * 0.22} A ${w * 0.34} ${h * 0.3} 0 0 1 ${w * 0.78} ${h / 2}" fill="none" stroke="#d32f2f" stroke-width="5"/>
       <path d="M ${w * 0.78} ${h / 2} A ${w * 0.34} ${h * 0.3} 0 0 1 ${w / 2} ${h * 0.78}" fill="none" stroke="#1565c0" stroke-width="5"/>
       <path d="M ${w / 2} ${h * 0.78} A ${w * 0.34} ${h * 0.3} 0 0 1 ${w * 0.22} ${h / 2}" fill="none" stroke="#2e7d32" stroke-width="5"/>
       <path d="M ${w * 0.22} ${h / 2} A ${w * 0.34} ${h * 0.3} 0 0 1 ${w / 2} ${h * 0.22}" fill="none" stroke="#f9a825" stroke-width="5"/>`
    : `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w * 0.33}" ry="${h * 0.31}" fill="rgba(255,255,255,0.22)" transform="rotate(-20 ${w / 2} ${h / 2})"/>`;
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <rect x="1.5" y="1.5" width="${w - 3}" height="${h - 3}" rx="10" fill="${bg}" stroke="#fff" stroke-width="2.5"/>
    ${wildRing}
    <text x="${w / 2}" y="${h / 2 + bigSize * 0.36}" text-anchor="middle" font-size="${bigSize}" font-weight="900" fill="#fff" style="text-shadow:0 2px 3px rgba(0,0,0,.5)">${big}</text>
    ${small ? `<text x="${w / 2}" y="${h - 8}" text-anchor="middle" font-size="8.2" font-weight="800" fill="#fff" opacity="0.95">${small}</text>` : ''}
    <text x="7" y="17" font-size="12" font-weight="900" fill="#fff">${big}</text>
  </svg>`;
}

const UnoUI = {
  state: null, unoArmed: false, lastTopId: null,

  onEvents(events) {
    for (const e of events || []) {
      switch (e.type) {
        case 'play':
          SoundFX.play();
          if (['wild6', 'wild10', 'draw4c', 'wildRev4'].includes(e.card.kind)) SoundFX.slam();
          break;
        case 'drawOne': SoundFX.draw(); break;
        case 'drawStack': SoundFX.draw(); App.toast(`🃏 ${this.nameOf(e.playerId)} سحب +${e.count}`, 2400); break;
        case 'knockout': SoundFX.buzzer(); App.toast(e.beforeCount != null && e.drawnCount
          ? `💀 ${this.nameOf(e.playerId)} مات بـ${e.handCount} ورقة (${e.beforeCount}+${e.drawnCount}) — Mercy Rule!`
          : `💀 ${this.nameOf(e.playerId)} مات بـ${e.handCount} ورقة — Mercy Rule!`, 5000); break;
        case 'drewTurn': if (e.count > 1) App.toast(`🂠 ${this.nameOf(e.playerId)} سحب ${e.count} ورقات لحد ما لقى لعبة`, 2600); break;
        case 'roulette': {
          let i = 0; const iv = setInterval(() => { SoundFX.tick(); if (++i > 7) clearInterval(iv); }, 110);
          App.toast(`🎯 Color Roulette on ${this.nameOf(e.targetId)} — hunting ${COLOR_NAME[e.color]}… drew ${e.revealed.length}`, 3400);
          break;
        }
        case 'swap7': SoundFX.swap(); App.toast(`7️⃣ ${this.nameOf(e.playerId)} swapped hands with ${this.nameOf(e.targetId)}!`, 3000); break;
        case 'rotate0': SoundFX.swap(); App.toast('0️⃣ All hands rotated!', 2600); break;
        case 'discardAll': App.toast(`🗑 ${this.nameOf(e.playerId)} discarded ${e.count} extra ${COLOR_NAME[e.color]} cards!`, 3000); break;
        case 'unoCalled': if (e.playerId !== App.playerId) App.toast(`📢 ${this.nameOf(e.playerId)}: UNO!`, 1800); break;
        case 'unoVulnerable': if (e.playerId !== App.playerId) { SoundFX.uno(); App.toast(`😱 ${this.nameOf(e.playerId)} forgot to call UNO — CATCH them!`, 3400); } break;
        case 'unoCatch': SoundFX.buzzer(); App.toast(`🎣 ${this.nameOf(e.catcherId)} caught ${this.nameOf(e.targetId)}! +2 penalty cards`, 3200); break;
        case 'roundEnd': SoundFX.win(); break;
        case 'reshuffle': App.toast('🔀 Draw pile reshuffled', 1800); break;
        case 'playerRemoved': App.toast(`🚪 ${this.nameOf(e.playerId)} خرج من اللعبة`, 3000); break;
        case 'playerBecameBot': App.toast(`🤖 ${this.nameOf(e.playerId)} فصل — بوت كمّل مكانه`, 3400); break;
        case 'rebound': App.toast('🪃 Wild Reverse +4 rebounded onto its own player!', 3200); break;
      }
    }
  },

  nameOf(id) { const p = (this.state?.players || []).find(p => p.id === id); return p ? p.name : 'Player'; },

  onState(st) {
    this.state = st;
    const me = st.me;
    // player wheel: ALL players always visible; spotlight follows the turn
    this.renderWheel(st);
    // table
    $('discardPile').innerHTML = st.topCard ? cardSVG(st.topCard, 92) : '';
    $('drawCount').textContent = st.drawPileCount;
    const sb = $('stackBadge');
    if (st.pendingStack) { sb.classList.remove('hidden'); $('stackTotal').textContent = '+' + st.pendingStack.total; }
    else sb.classList.add('hidden');
    $('colorIndicator').innerHTML = `Color: <b style="color:${COLOR_HEX[st.currentColor]}">● ${COLOR_NAME[st.currentColor]}</b> ${st.direction === 1 ? '➡' : '⬅'} · Round ${st.round}${st.totalRounds ? '/' + st.totalRounds : ''}${st.deckCopies > 1 || st.mercyLimit !== 25 ? ` · 🎛️ ${st.deckCopies * 168} كارت (خسارة عند ${st.mercyLimit})` : ''}`;
    // status
    const myTurn = st.turnId === App.playerId && st.phase === 'playing';
    let status = '';
    if (st.phase === 'matchOver') status = `👑 ${this.nameOf(st.matchWinnerId)} wins the game!`;
    else if (st.phase === 'roundOver') status = `🏆 ${this.nameOf(st.winnerId)} won round ${st.round}${st.totalRounds ? '/' + st.totalRounds : ''}!`;
    else if (st.awaiting) status = st.awaiting.playerId === App.playerId ? '⚡ Your drawn card must be played — choose!' : `⏳ ${this.nameOf(st.awaiting.playerId)} is choosing…`;
    else if (myTurn) status = st.pendingStack ? `🔥 STACK +${st.pendingStack.total} — stack a draw card ≥ +${st.pendingStack.minValue} or draw it all!` : '👉 Your turn!';
    else status = `⏳ ${this.nameOf(st.turnId)}'s turn…`;
    if (me && me.eliminated) status = '💀 You were knocked out — spectator mode. Watch the chaos!';
    $('unoStatus').textContent = status;
    // actions
    const canAct = myTurn && !st.awaiting;
    $('drawBtn').classList.toggle('hidden', !(canAct && !st.pendingStack));
    $('drawStackBtn').classList.toggle('hidden', !(canAct && st.pendingStack));
    if (canAct && st.pendingStack) $('drawStackBtn').textContent = `Draw +${st.pendingStack.total} cards`;
    const showUno = me && !me.eliminated && st.phase === 'playing' && (me.hand.length === 2 || (me.hand.length === 1 && st.unoVulnerableId === App.playerId));
    $('unoBtn').classList.toggle('hidden', !showUno);
    const showCatch = st.unoVulnerableId && st.unoVulnerableId !== App.playerId && me && !me.eliminated;
    $('catchBtn').classList.toggle('hidden', !showCatch);
    // hand
    const legal = new Set(st.legalCardIds || []);
    const hand = $('unoHand');
    hand.innerHTML = '';
    if (me) for (const card of me.hand) {
      const div = document.createElement('div');
      div.className = 'u-card ' + (myTurn && !st.awaiting ? (legal.has(card.id) ? 'legal' : 'illegal') : '');
      div.dataset.cardId = card.id;
      div.innerHTML = cardSVG(card, 76);
      div.onclick = () => this.tapCard(card, legal.has(card.id), div);
      hand.appendChild(div);
    }
    // my own mercy warning
    const mercyLimit = st.mercyLimit || 25;
    if (me && !me.eliminated && me.hand.length >= mercyLimit - 5 && me.hand.length < mercyLimit) {
      $('unoStatus').textContent += ` ⚠️ You have ${me.hand.length} cards — ${mercyLimit} = KNOCKOUT!`;
    }
    // awaiting choice modal
    if (st.awaiting && st.awaiting.playerId === App.playerId) this.showChoiceModal(st.awaiting);
    else if (!st.awaiting) hideModal();
    // round over overlay
    this.renderOverlay(st);
  },

  /**
   * The reel (البكرة): player chips ride a horizontal reel and the player
   * whose turn it is is ALWAYS in the center, lit by the spotlight. When
   * the turn moves, every chip slides one slot (smooth CSS transition), so
   * the reel visibly rotates around the center; the slide direction follows
   * the play direction and flips on Reverse (next/previous swap sides).
   * Knocked-out players disappear from the reel until the round ends.
   * Removed players (kicked/left) never appear again.
   */
  renderWheel(st) {
    const box = $('unoOpponents');
    const mercyLimit = st.mercyLimit || 25;
    const inRound = st.phase === 'playing';
    const visible = st.players.filter(p => !p.removed && (!inRound || !p.eliminated));
    const centerId = inRound ? st.turnId : (st.winnerId || (visible[0] && visible[0].id));
    const reel = Reel.reelSlots(visible.map(p => p.id), centerId, st.direction);
    const slots = reel.slots;
    const nextId = inRound ? reel.nextId : null;
    const prevId = inRound ? reel.prevId : null;
    // direction dial: flips with Reverse
    let dial = box.querySelector('.wheel-dial');
    if (!dial) {
      dial = document.createElement('div');
      dial.className = 'wheel-dial';
      box.appendChild(dial);
    }
    dial.textContent = st.direction === 1 ? '↻' : '↺';
    dial.title = st.direction === 1 ? 'Direction: clockwise' : 'Direction: counter-clockwise';
    dial.classList.toggle('flipped', st.direction !== 1);

    const seen = new Set();
    visible.forEach(p => {
      seen.add(p.id);
      let chip = box.querySelector(`[data-pid="${p.id}"]`);
      if (!chip) {
        chip = document.createElement('div');
        chip.dataset.pid = p.id;
        // No kick button here: the host can only remove players in the
        // lobby, before the game starts (ممنوع الطرد أثناء اللعب).
        chip.innerHTML = '<div class="opp-name"></div><div class="cnt"></div><div class="opp-badge"></div><div class="opp-score"></div>';
        box.appendChild(chip);
      }
      const { rel, dist } = slots.get(p.id);
      chip.style.setProperty('--rel', rel);
      chip.style.setProperty('--sc', dist === 0 ? 1.16 : dist === 1 ? 1.02 : dist === 2 ? 0.92 : 0.85);
      chip.style.opacity = dist === 0 ? 1 : dist === 1 ? 0.96 : dist === 2 ? 0.68 : dist === 3 ? 0.48 : 0.32;
      chip.style.zIndex = 10 - dist;
      const isTurn = inRound && st.turnId === p.id;
      const isNext = p.id === nextId && !isTurn;
      const isPrev = p.id === prevId && !isTurn;
      const danger = !p.eliminated && p.count >= mercyLimit - 5 && p.count < mercyLimit;
      chip.className = 'opp'
        + (isTurn ? ' spot' : isNext || isPrev ? ' near' : ' far')
        + (p.id === App.playerId ? ' me' : '')
        + (p.eliminated ? ' dead' : '') + (danger ? ' danger' : '');
      chip.querySelector('.opp-name').textContent = p.name + (p.id === App.playerId ? ' (you)' : '');
      chip.querySelector('.cnt').textContent = p.eliminated ? '💀' : '🂠 ' + p.count;
      chip.querySelector('.opp-badge').textContent =
        isTurn ? '🎯 الدور' : isNext && isPrev ? 'التالي · السابق' : isNext ? 'التالي ⏭' : isPrev ? 'السابق ⏮' : danger ? '⚠ MERCY DANGER' : '';
      chip.querySelector('.opp-score').textContent = p.totalScore + ' pts';
    });
    // knocked-out (during the round) and removed players leave the reel
    box.querySelectorAll('[data-pid]').forEach(el => { if (!seen.has(el.dataset.pid)) el.remove(); });
  },

  tapCard(card, isLegal, el) {
    const st = this.state;
    if (!st || st.turnId !== App.playerId || st.awaiting) return;
    if (!isLegal) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); SoundFX.draw(); return; }
    const sendPlay = extra => App.action('play', { cardId: card.id, calledUno: this.unoArmed, ...extra });
    this.unoArmed = false;
    // Colour choice is for WILDS only — ordinary coloured +4 keeps its colour.
    if (['wildRev4', 'roulette', 'wild6', 'wild10'].includes(card.kind)) {
      this.pickColor(color => sendPlay({ chosenColor: color }));
    } else if (card.kind === 'num' && card.value === 7) {
      this.pickTarget('Choose whose hand to swap with', t => sendPlay({ targetId: t }));
    } else sendPlay({});
  },

  pickColor(cb) {
    showModal(`<h3>Choose a color</h3><div class="color-grid">
      ${Object.keys(COLOR_HEX).map(c => `<button class="color-pick" style="background:${COLOR_HEX[c]}" data-c="${c}">${COLOR_NAME[c]}</button>`).join('')}
      </div>`);
    document.querySelectorAll('.color-pick').forEach(b => b.onclick = () => { hideModal(); cb(b.dataset.c); });
  },
  pickTarget(title, cb) {
    const others = this.state.players.filter(p => p.id !== App.playerId && !p.eliminated);
    showModal(`<h3>${title}</h3><div class="target-list">
      ${others.map(p => `<button data-t="${p.id}">${escapeHtml(p.name)} — 🂠 ${p.count} cards</button>`).join('')}
      </div>`);
    document.querySelectorAll('.target-list button').forEach(b => b.onclick = () => { hideModal(); cb(b.dataset.t); });
  },

  showChoiceModal(awaiting) {
    const card = awaiting.card;
    let html = `<h3>⚡ You drew a card you must play!</h3><div style="display:flex;justify-content:center;margin:8px">${cardSVG(card, 84)}</div>`;
    if (awaiting.needsColor) html += `<div class="color-grid">${Object.keys(COLOR_HEX).map(c => `<button class="color-pick" style="background:${COLOR_HEX[c]}" data-c="${c}">${COLOR_NAME[c]}</button>`).join('')}</div>`;
    if (awaiting.needsTarget) {
      const others = this.state.players.filter(p => p.id !== App.playerId && !p.eliminated);
      html += `<div class="target-list">${others.map(p => `<button data-t="${p.id}">${escapeHtml(p.name)} — 🂠 ${p.count} cards</button>`).join('')}</div>`;
    }
    showModal(html);
    let chosenColor = null, targetId = null;
    const maybeSend = () => {
      if (awaiting.needsColor && !chosenColor) return;
      if (awaiting.needsTarget && !targetId) return;
      hideModal();
      App.action('choose', { chosenColor, targetId, calledUno: this.unoArmed });
      this.unoArmed = false;
    };
    document.querySelectorAll('.color-pick').forEach(b => b.onclick = () => { chosenColor = b.dataset.c; document.querySelectorAll('.color-pick').forEach(x => x.style.outline = ''); b.style.outline = '3px solid #fff'; maybeSend(); });
    document.querySelectorAll('.target-list button').forEach(b => b.onclick = () => { targetId = b.dataset.t; maybeSend(); });
  },

  renderOverlay(st) {
    const ov = $('unoOverlay');
    if (st.phase !== 'roundOver' && st.phase !== 'matchOver') { ov.classList.add('hidden'); return; }
    const s = st.lastRoundScores || { gained: 0, breakdown: {}, mercyBonus: 0 };
    const rows = st.players.map(p => `<tr><td>${escapeHtml(p.name)}</td><td>${s.breakdown[p.id] ?? 0} pts left</td><td><b>${p.totalScore}</b> total</td></tr>`).join('');
    const matchDone = st.phase === 'matchOver';
    ov.innerHTML = `<div class="panel">
      <div class="big-emoji">${matchDone ? '👑' : '🏆'}</div>
      <h2>${escapeHtml(this.nameOf(matchDone ? st.matchWinnerId : st.winnerId))} ${matchDone ? (st.mode === 'rounds' ? `wins the game after ${st.totalRounds} rounds! 👑` : 'wins the MATCH!') : `wins round ${st.round}${st.totalRounds ? '/' + st.totalRounds : ''}!`}</h2>
      <p>+${s.gained} points${s.mercyBonus ? ` (incl. ${s.mercyBonus} Mercy knockout bonus)` : ''}</p>
      <table class="score-table">${rows}</table>
      ${App.isHost ? (matchDone
        ? `<button class="btn" onclick="App.send({type:'backToLobby'});setTimeout(()=>App.send({type:'start'}),150)">🔄 Start a new match</button>`
        : `<button class="btn" onclick="App.action('nextRound')">▶ Next Round${st.totalRounds ? ` (${st.round + 1}/${st.totalRounds})` : ''}</button>`) +
      `<button class="btn danger" onclick="App.send({type:'backToLobby'})">Back to Lobby</button>`
      : '<p class="hint">Waiting for the host…</p>'}
    </div>`;
    ov.classList.remove('hidden');
  },
};

document.addEventListener('DOMContentLoaded', () => {
  $('drawBtn').onclick = () => { App.action('draw', { calledUno: UnoUI.unoArmed }); UnoUI.unoArmed = false; };
  $('drawStackBtn').onclick = () => App.action('drawStack');
  $('catchBtn').onclick = () => App.action('catch');
  $('unoBtn').onclick = () => {
    const st = UnoUI.state;
    if (st && st.unoVulnerableId === App.playerId) { App.action('callUno'); return; }
    UnoUI.unoArmed = true; SoundFX.uno();
    App.toast('📢 UNO armed — now play your card!', 1500);
  };
});
