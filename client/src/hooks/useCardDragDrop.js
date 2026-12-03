import { useState } from 'react';
import { resolveTargetPosition } from '../utils/reorderCards';

/**
 * Manages HTML5 drag-and-drop state for moving cards within and across columns.
 */
export function useCardDragDrop({ cards, onMoveCard }) {
  const [draggedCardId, setDraggedCardId] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);

  function resetDragState() {
    setDraggedCardId(null);
    setDropTarget(null);
  }

  function handleCardDragStart(event, card) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', card._id);
    setDraggedCardId(card._id);
  }

  function handleCardDragOver(event, listId, cardIndex) {
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';

    const rect = event.currentTarget.getBoundingClientRect();
    const isBottomHalf = event.clientY - rect.top > rect.height / 2;
    const slotIndex = isBottomHalf ? cardIndex + 1 : cardIndex;

    setDropTarget((prev) => {
      if (prev && prev.listId === listId && prev.slotIndex === slotIndex) {
        return prev;
      }
      return { listId, slotIndex };
    });
  }

  function handleColumnDragOver(event, listId, cardCount) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';

    setDropTarget((prev) => {
      if (prev && prev.listId === listId && prev.slotIndex === cardCount) {
        return prev;
      }
      return { listId, slotIndex: cardCount };
    });
  }

  async function handleDropOnColumn(event, listId, fallbackSlotIndex) {
    event.preventDefault();
    event.stopPropagation();

    const activeCardId = draggedCardId || event.dataTransfer.getData('text/plain');
    const rawSlot =
      dropTarget && dropTarget.listId === listId
        ? dropTarget.slotIndex
        : fallbackSlotIndex;

    resetDragState();

    if (!activeCardId) return;

    const draggedCard = cards.find((c) => c._id === activeCardId);
    if (!draggedCard) return;

    const targetPosition = resolveTargetPosition(cards, activeCardId, listId, rawSlot);
    if (targetPosition === null) return;

    const isSameSpot =
      draggedCard.listId === listId && draggedCard.position === targetPosition;
    if (isSameSpot) return;

    await onMoveCard(activeCardId, listId, targetPosition);
  }

  return {
    draggedCardId,
    dropTarget,
    handleCardDragStart,
    handleCardDragOver,
    handleColumnDragOver,
    handleDropOnColumn,
    handleDragEnd: resetDragState,
  };
}
