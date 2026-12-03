import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveTargetPosition,
  applyOptimisticCardMove,
} from '../src/utils/reorderCards.js';

const sampleCards = [
  { _id: 'c1', listId: 'l1', position: 0, title: 'One' },
  { _id: 'c2', listId: 'l1', position: 1, title: 'Two' },
  { _id: 'c3', listId: 'l1', position: 2, title: 'Three' },
  { _id: 'c4', listId: 'l2', position: 0, title: 'Four' },
];

describe('reorderCards helpers', () => {
  it('resolves same-list forward and backward slots accurately', () => {
    // Dragging c1 (index 0) after c2 (raw slot 2) -> targetPosition 1
    assert.equal(resolveTargetPosition(sampleCards, 'c1', 'l1', 2), 1);

    // Dragging c1 (index 0) before c2 (raw slot 1) -> no-op position 0
    assert.equal(resolveTargetPosition(sampleCards, 'c1', 'l1', 1), 0);

    // Dragging c3 (index 2) before c1 (raw slot 0) -> targetPosition 0
    assert.equal(resolveTargetPosition(sampleCards, 'c3', 'l1', 0), 0);

    // Dragging c1 to another list at slot 1 -> targetPosition 1
    assert.equal(resolveTargetPosition(sampleCards, 'c1', 'l2', 1), 1);
  });

  it('re-indexes cards cleanly when reordering within the same list', () => {
    const movedForward = applyOptimisticCardMove(sampleCards, 'c1', 'l1', 2);
    const l1Order = movedForward
      .filter((c) => c.listId === 'l1')
      .sort((a, b) => a.position - b.position)
      .map((c) => [c._id, c.position]);

    assert.deepEqual(l1Order, [
      ['c2', 0],
      ['c3', 1],
      ['c1', 2],
    ]);
  });

  it('re-indexes both source and target lists on cross-list move', () => {
    const movedAcross = applyOptimisticCardMove(sampleCards, 'c1', 'l2', 0);

    const l1Order = movedAcross
      .filter((c) => c.listId === 'l1')
      .sort((a, b) => a.position - b.position)
      .map((c) => [c._id, c.position]);
    const l2Order = movedAcross
      .filter((c) => c.listId === 'l2')
      .sort((a, b) => a.position - b.position)
      .map((c) => [c._id, c.position]);

    assert.deepEqual(l1Order, [
      ['c2', 0],
      ['c3', 1],
    ]);
    assert.deepEqual(l2Order, [
      ['c1', 0],
      ['c4', 1],
    ]);
  });
});
