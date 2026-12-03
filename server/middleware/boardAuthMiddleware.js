const Board = require('../models/Board');
const { AppError } = require('./errorMiddleware');

/**
 * Verifies that the requested board exists and that the authenticated user
 * is either the board owner or one of its members.
 */
async function requireBoardAccess(req, res, next) {
  const board = await Board.findById(req.params.boardId);

  if (!board) {
    return next(new AppError('Board not found', 404));
  }

  const userId = req.user._id.toString();
  const isOwner = board.ownerId.toString() === userId;
  const isMember = board.members.some((memberId) => memberId.toString() === userId);

  if (!isOwner && !isMember) {
    return next(new AppError('Access denied: you are not a member of this board', 403));
  }

  req.board = board;
  req.isBoardOwner = isOwner;
  return next();
}

/**
 * Restricts destructive or administrative board actions to the board owner.
 */
function requireBoardOwner(req, res, next) {
  if (!req.isBoardOwner) {
    return next(new AppError('Only the board owner can perform this action', 403));
  }

  return next();
}

module.exports = {
  requireBoardAccess,
  requireBoardOwner,
};
