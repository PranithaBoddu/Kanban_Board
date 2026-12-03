const express = require('express');
const { z } = require('zod');
const {
  getBoards,
  createBoard,
  getBoardById,
  updateBoard,
  deleteBoard,
  addBoardMember,
  removeBoardMember,
} = require('../controllers/boardController');
const { protect } = require('../middleware/authMiddleware');
const { requireBoardAccess, requireBoardOwner } = require('../middleware/boardAuthMiddleware');
const { objectIdSchema, validateBody, validateParams } = require('../middleware/validateMiddleware');

const router = express.Router();

const boardIdParamsSchema = z.object({
  boardId: objectIdSchema,
});

const memberParamsSchema = z.object({
  boardId: objectIdSchema,
  memberId: objectIdSchema,
});

const createBoardSchema = z.object({
  title: z
    .string({ required_error: 'Board title is required' })
    .trim()
    .min(1, 'Board title cannot be empty')
    .max(100, 'Board title cannot exceed 100 characters'),
  description: z
    .string()
    .trim()
    .max(500, 'Description cannot exceed 500 characters')
    .optional(),
});

const updateBoardSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Board title cannot be empty')
      .max(100, 'Board title cannot exceed 100 characters')
      .optional(),
    description: z
      .string()
      .trim()
      .max(500, 'Description cannot exceed 500 characters')
      .optional(),
  })
  .refine((data) => data.title !== undefined || data.description !== undefined, {
    message: 'Provide at least one field (title or description) to update',
  });

const addMemberSchema = z.object({
  email: z
    .string({ required_error: 'Member email is required' })
    .trim()
    .email('Please provide a valid email address')
    .toLowerCase(),
});

// All board endpoints require authentication
router.use(protect);

router.get('/', getBoards);
router.post('/', validateBody(createBoardSchema), createBoard);

router.get('/:boardId', validateParams(boardIdParamsSchema), requireBoardAccess, getBoardById);
router.patch(
  '/:boardId',
  validateParams(boardIdParamsSchema),
  requireBoardAccess,
  requireBoardOwner,
  validateBody(updateBoardSchema),
  updateBoard
);
router.delete(
  '/:boardId',
  validateParams(boardIdParamsSchema),
  requireBoardAccess,
  requireBoardOwner,
  deleteBoard
);

router.post(
  '/:boardId/members',
  validateParams(boardIdParamsSchema),
  requireBoardAccess,
  requireBoardOwner,
  validateBody(addMemberSchema),
  addBoardMember
);
router.delete(
  '/:boardId/members/:memberId',
  validateParams(memberParamsSchema),
  requireBoardAccess,
  requireBoardOwner,
  removeBoardMember
);

module.exports = router;
