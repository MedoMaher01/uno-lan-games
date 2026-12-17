'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { reelSlots } = require('../public/js/reel.js');

const ids = ['a', 'b', 'c', 'd', 'e'];

test('reel: turn player is always centered (rel 0), neighbours at ±1', () => {
  const { slots, nextId, prevId } = reelSlots(ids, 'c', 1);
  assert.equal(slots.get('c').rel, 0);
  assert.equal(slots.get('d').rel, 1);
  assert.equal(slots.get('b').rel, -1);
  assert.equal(nextId, 'd');
  assert.equal(prevId, 'b');
});

test('reel: advancing the turn shifts every chip by exactly one slot (smooth slide)', () => {
  const before = reelSlots(ids, 'c', 1).slots;
  const after = reelSlots(ids, 'd', 1).slots;
  for (const id of ['b', 'c', 'd', 'e']) {
    assert.equal(after.get(id).rel, before.get(id).rel - 1, id + ' slid one slot');
  }
  assert.equal(after.get('d').rel, 0, 'new turn player centered');
});

test('reel: Reverse swaps next/previous sides', () => {
  const fwd = reelSlots(ids, 'c', 1);
  const rev = reelSlots(ids, 'c', -1);
  assert.equal(rev.nextId, fwd.prevId);
  assert.equal(rev.prevId, fwd.nextId);
  assert.equal(rev.slots.get('c').rel, 0, 'center stays centered');
});

test('reel: wrap-around — last player centered, first is next at +1', () => {
  const { slots, nextId, prevId } = reelSlots(ids, 'e', 1);
  assert.equal(slots.get('e').rel, 0);
  assert.equal(slots.get('a').rel, 1);
  assert.equal(slots.get('d').rel, -1);
  assert.equal(nextId, 'a');
  assert.equal(prevId, 'd');
});

test('reel: 2 players — the other is both next and previous', () => {
  const { slots, nextId, prevId } = reelSlots(['x', 'y'], 'x', 1);
  assert.equal(slots.get('x').rel, 0);
  assert.equal(Math.abs(slots.get('y').rel), 1);
  assert.equal(nextId, 'y');
  assert.equal(prevId, 'y');
});

test('reel: 15 players — distances wrap at half the ring', () => {
  const many = Array.from({ length: 15 }, (_, i) => 'p' + i);
  const { slots } = reelSlots(many, 'p0', 1);
  assert.equal(slots.get('p1').rel, 1);
  assert.equal(slots.get('p14').rel, -1);
  assert.equal(Math.max(...[...slots.values()].map(s => s.dist)), 7);
});
