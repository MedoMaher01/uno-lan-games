'use strict';
/* Manual hand ordering for UNO / Basra / Domino / Shayeb / Ashk.
 * The order is local to this device + player name + game. It never goes
 * to the server, so it cannot affect another player's hand. New cards are
 * appended, played cards disappear, and the saved order survives renders
 * and reconnects. Edit mode is entered from the topbar button that sits
 * between the sound button and Leave; nothing is added near any draw pile. */
(function (root) {
  const HANDS = {
    uno: { container: 'unoHand', item: ':scope > .u-card' },
    domino: { container: 'dominoHand', item: ':scope > .dom-hand-tile' },
    basra: { container: 'basraHand', item: '.eg-hand-item' },
    shayeb: { container: 'shayebHand', item: '.eg-hand > .eg-card' },
    ashak: { container: 'ashakHand', item: '.eg-hand > .eg-card, .eg-hand > .dom-tile' },
  };

  function mergeOrder(saved, current) {
    const currentSet = new Set(current);
    const out = [];
    for (const id of saved || []) {
      if (currentSet.has(id) && !out.includes(id)) out.push(id);
    }
    for (const id of current || []) {
      if (!out.includes(id)) out.push(id);
    }
    return out;
  }

  function moveId(order, id, dir) {
    const out = [...(order || [])];
    const i = out.indexOf(id);
    const j = i + (dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= out.length) return out;
    [out[i], out[j]] = [out[j], out[i]];
    return out;
  }

  const HandOrder = {
    editing: false,
    applying: false,
    drag: null,
    mergeOrder,
    moveId,

    game() {
      if (root.App && HANDS[root.App.game] && root.App._screen === root.App.game) return root.App.game;
      for (const game of Object.keys(HANDS)) {
        const screen = document.getElementById('screen-' + game);
        if (screen && !screen.classList.contains('hidden')) return game;
      }
      return null;
    },
    config(game = this.game()) { return game ? HANDS[game] : null; },
    container(game = this.game()) {
      const cfg = this.config(game);
      return cfg ? document.getElementById(cfg.container) : null;
    },
    items(game = this.game()) {
      const cfg = this.config(game);
      const box = this.container(game);
      if (!cfg || !box) return [];
      return [...box.querySelectorAll(cfg.item)].filter(el => el.dataset.cardId);
    },
    storageKey(game) {
      let who = '';
      try {
        who = sessionStorage.getItem('lanGamesName') || (root.App && root.App.playerId) || 'me';
      } catch { who = 'me'; }
      return `lanGamesHandOrder:v1:${game}:${who}`;
    },
    load(game) {
      try {
        const parsed = JSON.parse(localStorage.getItem(this.storageKey(game)) || '[]');
        return Array.isArray(parsed) ? parsed.map(String) : [];
      } catch { return []; }
    },
    save(game, order) {
      try { localStorage.setItem(this.storageKey(game), JSON.stringify(order)); } catch {}
    },
    currentOrder(game = this.game()) {
      return this.items(game).map(el => el.dataset.cardId);
    },
    apply(game = this.game()) {
      if (!game || this.applying) return;
      const items = this.items(game);
      if (!items.length) { this.decorate(game); return; }
      const byId = new Map(items.map(el => [el.dataset.cardId, el]));
      const desired = mergeOrder(this.load(game), items.map(el => el.dataset.cardId));
      const current = items.map(el => el.dataset.cardId);
      this.save(game, desired);
      if (desired.join('\u0000') !== current.join('\u0000')) {
        this.applying = true;
        try {
          // All hand items share one parent in every renderer. Appending in
          // desired order moves existing nodes without recreating them, so
          // their original click handlers stay intact outside edit mode.
          const parent = items[0].parentElement;
          for (const id of desired) parent.appendChild(byId.get(id));
        } finally {
          this.applying = false;
        }
      }
      this.decorate(game);
    },
    decorate(game = this.game()) {
      if (!game) return;
      const items = this.items(game);
      const rtl = this.container(game) && getComputedStyle(this.container(game)).direction === 'rtl';
      items.forEach((el, index) => {
        el.classList.toggle('hand-order-item', this.editing);
        el.dataset.handIndex = String(index);
        let tools = el.querySelector(':scope > .hand-order-tools');
        if (!this.editing) {
          if (tools) tools.remove();
          return;
        }
        if (!tools) {
          tools = document.createElement('span');
          tools.className = 'hand-order-tools';
          tools.innerHTML =
            `<button type="button" class="hand-order-arrow" data-hand-move="-1" title="قدّم الكارت" aria-label="قدّم الكارت">${rtl ? '▶' : '◀'}</button>` +
            `<button type="button" class="hand-order-arrow" data-hand-move="1" title="أخّر الكارت" aria-label="أخّر الكارت">${rtl ? '◀' : '▶'}</button>`;
          el.appendChild(tools);
        }
        const buttons = tools.querySelectorAll('[data-hand-move]');
        if (buttons[0]) buttons[0].disabled = index === 0;
        if (buttons[1]) buttons[1].disabled = index === items.length - 1;
      });
      document.body.classList.toggle('hand-editing', this.editing && !!game);
    },
    setEditing(on) {
      this.editing = !!on && !!this.game();
      const btn = document.getElementById('handEditBtn');
      if (btn) {
        btn.classList.toggle('on', this.editing);
        btn.textContent = this.editing ? '✅ خلص الترتيب' : '↕️ ترتيب الإيد';
        btn.title = this.editing
          ? 'خلص ترتيب الإيد / Done ordering hand'
          : 'رتّب إيدك يدوياً / Reorder your hand';
        btn.setAttribute('aria-pressed', this.editing ? 'true' : 'false');
      }
      if (this.game()) this.apply(this.game());
      else document.body.classList.remove('hand-editing');
    },
    syncButton(screen) {
      const btn = document.getElementById('handEditBtn');
      if (!btn) return;
      const show = !!HANDS[screen];
      btn.classList.toggle('hidden', !show);
      if (!show && this.editing) this.setEditing(false);
      if (show) this.apply(screen);
    },
    move(id, dir, game = this.game()) {
      if (!game) return;
      const order = moveId(mergeOrder(this.load(game), this.currentOrder(game)), id, dir);
      this.save(game, order);
      this.apply(game);
    },
    saveDomOrder(game = this.game()) {
      if (!game) return;
      this.save(game, this.currentOrder(game));
      this.decorate(game);
    },
    itemFromEvent(ev, game) {
      const cfg = this.config(game);
      const box = this.container(game);
      if (!cfg || !box || !ev.target.closest) return null;
      const el = ev.target.closest(cfg.item.replace(':scope > ', ''));
      return el && box.contains(el) && el.dataset.cardId ? el : null;
    },
    bindContainer(game) {
      const box = this.container(game);
      if (!box || box.dataset.handOrderBound) return;
      box.dataset.handOrderBound = '1';

      // Capture phase: in edit mode a tap/drag must never play/select a card.
      box.addEventListener('click', ev => {
        if (!this.editing || this.game() !== game) return;
        ev.preventDefault();
        ev.stopPropagation();
        const arrow = ev.target.closest && ev.target.closest('[data-hand-move]');
        const item = this.itemFromEvent(ev, game);
        if (arrow && item && !arrow.disabled) this.move(item.dataset.cardId, +arrow.dataset.handMove, game);
      }, true);

      box.addEventListener('pointerdown', ev => {
        if (!this.editing || this.game() !== game) return;
        if (ev.target.closest && ev.target.closest('[data-hand-move]')) return;
        const item = this.itemFromEvent(ev, game);
        if (!item) return;
        ev.preventDefault();
        ev.stopPropagation();
        this.drag = { game, item, pointerId: ev.pointerId, x: ev.clientX, y: ev.clientY, moved: false };
        item.classList.add('hand-order-dragging');
        try { item.setPointerCapture(ev.pointerId); } catch {}
      }, true);

      box.addEventListener('pointermove', ev => {
        const drag = this.drag;
        if (!drag || drag.game !== game || drag.pointerId !== ev.pointerId) return;
        ev.preventDefault();
        ev.stopPropagation();
        if (Math.abs(ev.clientX - drag.x) + Math.abs(ev.clientY - drag.y) > 6) drag.moved = true;
        if (!drag.moved) return;
        const under = document.elementFromPoint(ev.clientX, ev.clientY);
        if (!under || !under.closest) return;
        const cfg = this.config(game);
        const target = under.closest(cfg.item.replace(':scope > ', ''));
        if (!target || target === drag.item || !box.contains(target) || !target.dataset.cardId) return;
        const rect = target.getBoundingClientRect();
        const rtl = getComputedStyle(box).direction === 'rtl';
        const horizontal = rect.width >= rect.height * 0.55;
        const afterVisual = horizontal
          ? ev.clientX > rect.left + rect.width / 2
          : ev.clientY > rect.top + rect.height / 2;
        const afterDom = horizontal && rtl ? !afterVisual : afterVisual;
        const parent = target.parentElement;
        this.applying = true;
        try {
          if (afterDom) parent.insertBefore(drag.item, target.nextSibling);
          else parent.insertBefore(drag.item, target);
        } finally { this.applying = false; }
        this.decorate(game);
      }, true);

      const finish = ev => {
        const drag = this.drag;
        if (!drag || drag.game !== game || drag.pointerId !== ev.pointerId) return;
        ev.preventDefault();
        ev.stopPropagation();
        drag.item.classList.remove('hand-order-dragging');
        this.drag = null;
        this.saveDomOrder(game);
      };
      box.addEventListener('pointerup', finish, true);
      box.addEventListener('pointercancel', finish, true);

      const observer = new MutationObserver(() => {
        if (!this.applying && this.game() === game) this.apply(game);
      });
      observer.observe(box, { childList: true, subtree: true });
    },
    init() {
      const btn = document.getElementById('handEditBtn');
      if (btn) btn.onclick = () => this.setEditing(!this.editing);
      for (const game of Object.keys(HANDS)) this.bindContainer(game);
      this.syncButton(this.game() || 'home');
    },
  };

  root.HandOrder = HandOrder;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { HandOrder, mergeOrder, moveId, HANDS };
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => HandOrder.init());
    else HandOrder.init();
  }
})(typeof window !== 'undefined' ? window : globalThis);
