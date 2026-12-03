/**
 * Computes the final 0-based targetPosition expected by the backend move endpoint
 * given a raw insertion slot index inside targetListId (prior to removing the dragged card).
 */
export function resolveTargetPosition(cards, cardId, targetListId, rawSlotIndex) {
  const draggedCard = cards.find((c) => c._id === cardId);
  if (!draggedCard) return null;

  const targetCards = cards
    .filter((c) => c.listId === targetListId)
    .sort((a, b) => a.position - b.position);

  const clampedSlot = Math.max(0, Math.min(rawSlotIndex, targetCards.length));

  if (draggedCard.listId !== targetListId) {
    return clampedSlot;
  }

  const currentIndex = targetCards.findIndex((c) => c._id === cardId);
  if (currentIndex === -1) return clampedSlot;

  // Removing the dragged card shifts subsequent items left by 1
  return currentIndex < clampedSlot ? clampedSlot - 1 : clampedSlot;
}

/**
 * Returns a new cards array with the card moved to (targetListId, targetPosition)
 * and positions re-indexed cleanly (0..n-1) in all affected lists.
 */
export function applyOptimisticCardMove(cards, cardId, targetListId, targetPosition) {
  const draggedCard = cards.find((c) => c._id === cardId);
  if (!draggedCard) return cards;

  const sourceListId = draggedCard.listId;
  const unaffected = cards.filter(
    (c) => c.listId !== sourceListId && c.listId !== targetListId
  );

  if (sourceListId === targetListId) {
    const listCards = cards
      .filter((c) => c.listId === sourceListId && c._id !== cardId)
      .sort((a, b) => a.position - b.position);

    const clamped = Math.max(0, Math.min(targetPosition, listCards.length));
    listCards.splice(clamped, 0, { ...draggedCard });

    const reindexed = listCards.map((c, index) => ({ ...c, position: index }));
    return [...unaffected, ...reindexed];
  }

  const sourceCards = cards
    .filter((c) => c.listId === sourceListId && c._id !== cardId)
    .sort((a, b) => a.position - b.position)
    .map((c, index) => ({ ...c, position: index }));

  const targetCards = cards
    .filter((c) => c.listId === targetListId)
    .sort((a, b) => a.position - b.position);

  const clamped = Math.max(0, Math.min(targetPosition, targetCards.length));
  targetCards.splice(clamped, 0, { ...draggedCard, listId: targetListId });

  const reindexedTarget = targetCards.map((c, index) => ({
    ...c,
    listId: targetListId,
    position: index,
  }));

  return [...unaffected, ...sourceCards, ...reindexedTarget];
}
