const List = require('../models/List');
const Card = require('../models/Card');
const { AppError } = require('../middleware/errorMiddleware');
const { emitBoardEvent } = require('../sockets/socketHandler');

async function reindexLists(lists) {
  if (lists.length === 0) return;

  const ops = lists.map((list, index) => ({
    updateOne: {
      filter: { _id: list._id },
      update: { $set: { position: index } },
    },
  }));

  await List.bulkWrite(ops);
}

/**
 * Returns all lists for a board ordered by position.
 */
async function getLists(req, res) {
  const lists = await List.find({ boardId: req.board._id }).sort({
    position: 1,
    createdAt: 1,
  });

  return res.status(200).json({
    status: 'ok',
    lists,
  });
}

/**
 * Creates a new list (column) at the end of a board.
 */
async function createList(req, res) {
  const { title } = req.body;
  const position = await List.countDocuments({ boardId: req.board._id });

  const list = await List.create({
    title,
    boardId: req.board._id,
    position,
  });

  emitBoardEvent(req, req.board._id, 'list:created', { list });

  return res.status(201).json({
    status: 'ok',
    list,
  });
}

/**
 * Updates a list's title and/or position within the board.
 */
async function updateList(req, res, next) {
  const { listId } = req.params;
  const { title, position } = req.body;

  const list = await List.findOne({ _id: listId, boardId: req.board._id });
  if (!list) {
    return next(new AppError('List not found on this board', 404));
  }

  if (title !== undefined) {
    list.title = title;
    await list.save();
  }

  if (position !== undefined) {
    const lists = await List.find({ boardId: req.board._id }).sort({
      position: 1,
      createdAt: 1,
    });
    const currentIndex = lists.findIndex((item) => item._id.toString() === listId);
    const [movedList] = lists.splice(currentIndex, 1);
    const clampedIndex = Math.max(0, Math.min(position, lists.length));
    lists.splice(clampedIndex, 0, movedList);

    await reindexLists(lists);
    list.position = clampedIndex;

    const updatedLists = await List.find({ boardId: req.board._id }).sort({
      position: 1,
      createdAt: 1,
    });
    emitBoardEvent(req, req.board._id, 'lists:reordered', { lists: updatedLists });
  } else {
    emitBoardEvent(req, req.board._id, 'list:updated', { list });
  }

  return res.status(200).json({
    status: 'ok',
    list,
  });
}

/**
 * Deletes a list, removes all cards inside it, and re-indexes remaining lists.
 */
async function deleteList(req, res, next) {
  const { listId } = req.params;

  const list = await List.findOne({ _id: listId, boardId: req.board._id });
  if (!list) {
    return next(new AppError('List not found on this board', 404));
  }

  await Card.deleteMany({ listId: list._id, boardId: req.board._id });
  await list.deleteOne();

  const remainingLists = await List.find({ boardId: req.board._id }).sort({
    position: 1,
    createdAt: 1,
  });
  await reindexLists(remainingLists);

  const syncedLists = await List.find({ boardId: req.board._id }).sort({
    position: 1,
    createdAt: 1,
  });
  emitBoardEvent(req, req.board._id, 'list:deleted', {
    listId,
    lists: syncedLists,
  });

  return res.status(200).json({
    status: 'ok',
    message: 'List deleted successfully',
  });
}

module.exports = {
  getLists,
  createList,
  updateList,
  deleteList,
};
