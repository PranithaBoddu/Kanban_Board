const Card = require('../models/Card');
const List = require('../models/List');
const { AppError } = require('../middleware/errorMiddleware');
const { objectIdSchema } = require('../middleware/validateMiddleware');
const { emitBoardEvent } = require('../sockets/socketHandler');

function ensureAssigneeIsBoardMember(board, assigneeId) {
  if (!assigneeId) return;

  const targetId = assigneeId.toString();
  const isOwner = board.ownerId.toString() === targetId;
  const isMember = board.members.some((memberId) => memberId.toString() === targetId);

  if (!isOwner && !isMember) {
    throw new AppError('Assignee must be a member of this board', 400);
  }
}

async function reindexCards(cards, listIdOverride = null) {
  if (cards.length === 0) return;

  const ops = cards.map((card, index) => {
    const updateFields = { position: index };
    if (listIdOverride) {
      updateFields.listId = listIdOverride;
    }

    return {
      updateOne: {
        filter: { _id: card._id },
        update: { $set: updateFields },
      },
    };
  });

  await Card.bulkWrite(ops);
}

/**
 * Returns all cards on a board (optionally filtered by listId), ordered by position.
 */
async function getCards(req, res, next) {
  const filter = { boardId: req.board._id };

  if (req.query.listId !== undefined) {
    const parsed = objectIdSchema.safeParse(req.query.listId);
    if (!parsed.success) {
      return next(new AppError('Invalid listId query parameter', 400));
    }
    filter.listId = parsed.data;
  }

  const cards = await Card.find(filter)
    .sort({ listId: 1, position: 1, createdAt: 1 })
    .populate('assigneeId', 'name email');

  return res.status(200).json({
    status: 'ok',
    cards,
  });
}

/**
 * Creates a new card at the end of the target list on this board.
 */
async function createCard(req, res, next) {
  const { listId, title, description, priority, dueDate, assigneeId } = req.body;

  const list = await List.findOne({ _id: listId, boardId: req.board._id });
  if (!list) {
    return next(new AppError('Target list not found on this board', 404));
  }

  ensureAssigneeIsBoardMember(req.board, assigneeId);

  const position = await Card.countDocuments({ listId: list._id });

  const card = await Card.create({
    title,
    description: description ?? '',
    listId: list._id,
    boardId: req.board._id,
    position,
    priority: priority ?? 'medium',
    dueDate: dueDate ?? null,
    assigneeId: assigneeId ?? null,
  });

  await card.populate('assigneeId', 'name email');
  emitBoardEvent(req, req.board._id, 'card:created', { card });

  return res.status(201).json({
    status: 'ok',
    card,
  });
}

/**
 * Updates a card's details (title, description, priority, dueDate, assignee).
 */
async function updateCard(req, res, next) {
  const { cardId } = req.params;
  const { title, description, priority, dueDate, assigneeId } = req.body;

  const card = await Card.findOne({ _id: cardId, boardId: req.board._id });
  if (!card) {
    return next(new AppError('Card not found on this board', 404));
  }

  if (assigneeId !== undefined) {
    ensureAssigneeIsBoardMember(req.board, assigneeId);
    card.assigneeId = assigneeId;
  }

  if (title !== undefined) card.title = title;
  if (description !== undefined) card.description = description;
  if (priority !== undefined) card.priority = priority;
  if (dueDate !== undefined) card.dueDate = dueDate;

  await card.save();
  await card.populate('assigneeId', 'name email');
  emitBoardEvent(req, req.board._id, 'card:updated', { card });

  return res.status(200).json({
    status: 'ok',
    card,
  });
}

/**
 * Moves a card within its current list or across lists and re-indexes positions cleanly.
 */
async function moveCard(req, res, next) {
  const { cardId } = req.params;
  const { targetListId, targetPosition } = req.body;

  const card = await Card.findOne({ _id: cardId, boardId: req.board._id });
  if (!card) {
    return next(new AppError('Card not found on this board', 404));
  }

  const targetList = await List.findOne({ _id: targetListId, boardId: req.board._id });
  if (!targetList) {
    return next(new AppError('Target list not found on this board', 404));
  }

  const sourceListId = card.listId.toString();

  if (sourceListId === targetListId) {
    const cards = await Card.find({ listId: sourceListId }).sort({
      position: 1,
      createdAt: 1,
    });
    const currentIndex = cards.findIndex((c) => c._id.toString() === cardId);
    const [movedCard] = cards.splice(currentIndex, 1);
    const clampedIndex = Math.max(0, Math.min(targetPosition, cards.length));
    cards.splice(clampedIndex, 0, movedCard);

    await reindexCards(cards);
  } else {
    const sourceCards = await Card.find({
      listId: sourceListId,
      _id: { $ne: card._id },
    }).sort({ position: 1, createdAt: 1 });

    const targetCards = await Card.find({ listId: targetListId }).sort({
      position: 1,
      createdAt: 1,
    });

    const clampedIndex = Math.max(0, Math.min(targetPosition, targetCards.length));
    targetCards.splice(clampedIndex, 0, card);

    await reindexCards(sourceCards);
    await reindexCards(targetCards, targetList._id);
  }

  const [updatedCard, syncedCards] = await Promise.all([
    Card.findById(card._id).populate('assigneeId', 'name email'),
    Card.find({ boardId: req.board._id })
      .sort({ listId: 1, position: 1, createdAt: 1 })
      .populate('assigneeId', 'name email'),
  ]);

  emitBoardEvent(req, req.board._id, 'card:moved', {
    card: updatedCard,
    cards: syncedCards,
  });

  return res.status(200).json({
    status: 'ok',
    card: updatedCard,
  });
}

/**
 * Deletes a card and re-indexes remaining cards in its list.
 */
async function deleteCard(req, res, next) {
  const { cardId } = req.params;

  const card = await Card.findOne({ _id: cardId, boardId: req.board._id });
  if (!card) {
    return next(new AppError('Card not found on this board', 404));
  }

  const { listId } = card;
  await card.deleteOne();

  const remainingCards = await Card.find({ listId }).sort({
    position: 1,
    createdAt: 1,
  });
  await reindexCards(remainingCards);

  const syncedCards = await Card.find({ boardId: req.board._id })
    .sort({ listId: 1, position: 1, createdAt: 1 })
    .populate('assigneeId', 'name email');

  emitBoardEvent(req, req.board._id, 'card:deleted', {
    cardId,
    cards: syncedCards,
  });

  return res.status(200).json({
    status: 'ok',
    message: 'Card deleted successfully',
  });
}

module.exports = {
  getCards,
  createCard,
  updateCard,
  moveCard,
  deleteCard,
};
