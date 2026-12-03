const Board = require('../models/Board');
const List = require('../models/List');
const Card = require('../models/Card');
const Invitation = require('../models/Invitation');
const User = require('../models/User');
const { AppError } = require('../middleware/errorMiddleware');
const { emitBoardEvent } = require('../sockets/socketHandler');

async function populateBoard(board) {
  await board.populate([
    { path: 'ownerId', select: 'name email' },
    { path: 'members', select: 'name email' },
  ]);
  return board;
}

/**
 * Lists all boards where the authenticated user is the owner or a member.
 */
async function getBoards(req, res) {
  const boards = await Board.find({
    $or: [{ ownerId: req.user._id }, { members: req.user._id }],
  })
    .sort({ updatedAt: -1 })
    .populate('ownerId', 'name email')
    .populate('members', 'name email');

  return res.status(200).json({
    status: 'ok',
    boards,
  });
}

/**
 * Creates a new board owned by the authenticated user.
 */
async function createBoard(req, res) {
  const { title, description } = req.body;

  const board = await Board.create({
    title,
    description: description ?? '',
    ownerId: req.user._id,
    members: [req.user._id],
  });

  await populateBoard(board);

  return res.status(201).json({
    status: 'ok',
    board,
  });
}

/**
 * Returns details for a single board after authorization passes.
 */
async function getBoardById(req, res) {
  await populateBoard(req.board);

  return res.status(200).json({
    status: 'ok',
    board: req.board,
  });
}

/**
 * Updates a board's title or description (owner only).
 */
async function updateBoard(req, res) {
  const { title, description } = req.body;

  if (title !== undefined) req.board.title = title;
  if (description !== undefined) req.board.description = description;

  await req.board.save();
  await populateBoard(req.board);
  emitBoardEvent(req, req.board._id, 'board:updated', { board: req.board });

  return res.status(200).json({
    status: 'ok',
    board: req.board,
  });
}

/**
 * Deletes a board and all of its lists and cards (owner only).
 */
async function deleteBoard(req, res) {
  const boardId = req.board._id;
  await Card.deleteMany({ boardId });
  await List.deleteMany({ boardId });
  await Invitation.deleteMany({ boardId });
  await req.board.deleteOne();
  emitBoardEvent(req, boardId, 'board:deleted', { boardId: boardId.toString() });

  return res.status(200).json({
    status: 'ok',
    message: 'Board deleted successfully',
  });
}

/**
 * Adds an existing user to a board's members list by email (owner only).
 */
async function addBoardMember(req, res, next) {
  const { email } = req.body;
  const userToAdd = await User.findOne({ email: email.toLowerCase() });

  if (!userToAdd) {
    return next(new AppError('No user found with that email address', 404));
  }

  const alreadyMember = req.board.members.some(
    (memberId) => memberId.toString() === userToAdd._id.toString()
  );

  if (!alreadyMember) {
    req.board.members.push(userToAdd._id);
    await req.board.save();
  }

  await populateBoard(req.board);
  emitBoardEvent(req, req.board._id, 'board:updated', { board: req.board });

  return res.status(200).json({
    status: 'ok',
    board: req.board,
  });
}

/**
 * Removes a member from a board (owner only; owner cannot remove themselves).
 */
async function removeBoardMember(req, res, next) {
  const { memberId } = req.params;

  if (req.board.ownerId.toString() === memberId) {
    return next(new AppError('Board owner cannot be removed from the board', 400));
  }

  req.board.members = req.board.members.filter(
    (id) => id.toString() !== memberId
  );
  await req.board.save();
  await populateBoard(req.board);
  emitBoardEvent(req, req.board._id, 'board:updated', { board: req.board });

  return res.status(200).json({
    status: 'ok',
    board: req.board,
  });
}

module.exports = {
  getBoards,
  createBoard,
  getBoardById,
  updateBoard,
  deleteBoard,
  addBoardMember,
  removeBoardMember,
};
