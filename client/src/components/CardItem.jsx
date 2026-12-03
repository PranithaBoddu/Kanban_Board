export default function CardItem({
  card,
  isDragging,
  onSelect,
  onDragStart,
  onDragOver,
  onDragEnd,
}) {
  const formattedDueDate = card.dueDate
    ? new Date(card.dueDate).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
      })
    : null;

  return (
    <article
      className={`kanban-card${isDragging ? ' is-dragging' : ''}`}
      draggable
      onDragStart={(e) => onDragStart(e, card)}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onClick={() => onSelect(card)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(card);
        }
      }}
    >
      <div className="kanban-card-top">
        <span className={`priority-pill priority-${card.priority || 'medium'}`}>
          {card.priority || 'medium'}
        </span>
        {formattedDueDate && <span className="due-pill">{formattedDueDate}</span>}
      </div>

      <h3 className="kanban-card-title">{card.title}</h3>

      {card.description && (
        <p className="kanban-card-desc">{card.description}</p>
      )}

      {card.assigneeId && (
        <div className="kanban-card-footer">
          <span className="assignee-chip">
            {card.assigneeId.name || card.assigneeId.email}
          </span>
        </div>
      )}
    </article>
  );
}
