'use strict';
/**
 * The reel (البكرة) math, shared by the player screen and the host screen.
 * Given the visible players in seat order and who is centered (the turn
 * player), each player gets a signed slot distance `rel` from the center:
 * 0 = center spotlight, ±1 = neighbours, farther = dimmer. Seat order is
 * fixed, so when the turn advances every rel shifts by one slot and the
 * CSS transition slides the whole reel; when direction flips (Reverse)
 * next/previous swap sides. Pure logic — unit-tested in tests/reel.test.js.
 */
(function (root) {
  function reelSlots(visibleIds, centerId, direction) {
    const n = visibleIds.length;
    const cIdx = Math.max(0, visibleIds.indexOf(centerId));
    const slots = new Map();
    visibleIds.forEach((id, i) => {
      let rel = n ? (((i - cIdx) % n) + n) % n : 0;
      if (rel > n / 2) rel -= n;
      slots.set(id, { rel, dist: Math.abs(rel) });
    });
    let nextId = null, prevId = null;
    if (n > 1) {
      nextId = visibleIds[(cIdx + direction + n) % n];
      prevId = visibleIds[(cIdx - direction + n) % n];
    }
    return { slots, nextId, prevId, centerId: visibleIds[cIdx] || null };
  }
  root.Reel = { reelSlots };
  if (typeof module !== 'undefined' && module.exports) module.exports = { reelSlots };
})(typeof window !== 'undefined' ? window : globalThis);
