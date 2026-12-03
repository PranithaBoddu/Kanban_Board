import { Fragment, useState } from 'react';
import CardItem from './CardItem';

export default function Column({
  list,
  cards,
  index,
  totalLists,
  dragDrop,
  onRenameList,
  onMoveList,
  onDeleteList,
  onCreateCard,
  onSelectCard,
}) {
  const [editingTitle, setEditingTitle] = useState(false);
  const [listTitle, setListTitle] = useState(list.title);

  const [addingCard, setAddingCard] = useState(false);
  const [cardTitle, setCardTitle] = useState('');
  const [submittingCard, setSubmittingCard] = useState(false);

  const isColumnDropTarget =
    dragDrop.dropTarget && dragDrop.dropTarget.listId === list._id;
  const activeSlotIndex = isColumnDropTarget ? dragDrop.dropTarget.slotIndex : null;

  async function handleSaveTitle(event) {
    event.preventDefault();
    const trimmed = listTitle.trim();
    if (!trimmed || trimmed === list.title) {
      setListTitle(list.title);
      setEditingTitle(false);
      return;
    }

    await onRenameList(list._id, trimmed);
    setEditingTitle(false);
  }

  async function handleAddCard(event) {
    event.preventDefault();
    if (!cardTitle.trim()) return;

    setSubmittingCard(true);
    try {
      await onCreateCard(list._id, cardTitle.trim());
      setCardTitle('');
      setAddingCard(false);
    } finally {
      setSubmittingCard(false);
    }
  }

  return (
    <section
      className={`kanban-column${isColumnDropTarget ? ' is-drop-target' : ''}`}
      onDragOver={(e) => dragDrop.handleColumnDragOver(e, list._id, cards.length)}
      onDrop={(e) => dragDrop.handleDropOnColumn(e, list._id, cards.length)}
    >
      <div className="column-header">
        {editingTitle ? (
          <form onSubmit={handleSaveTitle} className="column-title-form">
            <input
              type="text"
              value={listTitle}
              onChange={(e) => setListTitle(e.target.value)}
              onBlur={handleSaveTitle}
              maxLength={100}
              autoFocus
            />
          </form>
        ) : (
          <button
            type="button"
            className="column-title-btn"
            onClick={() => {
              setListTitle(list.title);
              setEditingTitle(true);
            }}
            title="Click to rename column"
          >
            <span>{list.title}</span>
            <span className="column-count">{cards.length}</span>
          </button>
        )}

        <div className="column-controls">
          <button
            type="button"
            className="icon-btn"
            disabled={index === 0}
            onClick={() => onMoveList(list._id, index - 1)}
            title="Move column left"
          >
            &larr;
          </button>
          <button
            type="button"
            className="icon-btn"
            disabled={index === totalLists - 1}
            onClick={() => onMoveList(list._id, index + 1)}
            title="Move column right"
          >
            &rarr;
          </button>
          <button
            type="button"
            className="icon-btn icon-btn-danger"
            onClick={() => onDeleteList(list._id, list.title)}
            title="Delete column"
          >
            &times;
          </button>
        </div>
      </div>

      <div className="column-cards">
        {cards.map((card, cardIndex) => (
          <Fragment key={card._id}>
            {activeSlotIndex === cardIndex && <div className="drop-indicator" />}
            <CardItem
              card={card}
              isDragging={dragDrop.draggedCardId === card._id}
              onSelect={onSelectCard}
              onDragStart={dragDrop.handleCardDragStart}
              onDragOver={(e) => dragDrop.handleCardDragOver(e, list._id, cardIndex)}
              onDragEnd={dragDrop.handleDragEnd}
            />
          </Fragment>
        ))}

        {activeSlotIndex === cards.length && <div className="drop-indicator" />}

        {cards.length === 0 && activeSlotIndex === null && (
          <div className="empty-column-hint">Drop cards here</div>
        )}
      </div>

      {addingCard ? (
        <form onSubmit={handleAddCard} className="add-card-form">
          <textarea
            value={cardTitle}
            onChange={(e) => setCardTitle(e.target.value)}
            placeholder="Enter a title for this card..."
            rows={2}
            maxLength={150}
            autoFocus
            required
          />
          <div className="add-card-actions">
            <button type="submit" className="btn btn-primary btn-sm" disabled={submittingCard}>
              {submittingCard ? 'Adding...' : 'Add Card'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setAddingCard(false);
                setCardTitle('');
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          className="add-card-trigger"
          onClick={() => setAddingCard(true)}
        >
          + Add a card
        </button>
      )}
    </section>
  );
}
