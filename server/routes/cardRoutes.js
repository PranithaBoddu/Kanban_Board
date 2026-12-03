const express = require('express');
const { z } = require('zod');
const {
  getCards,
  createCard,
  updateCard,
  moveCard,
  deleteCard,
} = require('../controllers/cardController');
const { protect } = require('../middleware/authMiddleware');
const { requireBoardAccess } = require('../middleware/boardAuthMiddleware');
const { objectIdSchema, validateBody, validateParams } = require('../middleware/validateMiddleware');

const router = express.Router({ mergeParams: true });

const boardParamsSchema = z.object({
  boardId: objectIdSchema,
});

const cardParamsSchema = z.object({
  boardId: objectIdSchema,
  cardId: objectIdSchema,
});

const priorityEnum = z.enum(['low', 'medium', 'high']);

const nullableDueDateSchema = z
  .union([
    z.string().datetime({ message: 'dueDate must be a valid ISO date string' }),
    z.null(),
  ])
  .optional();

const createCardSchema = z.object({
  listId: objectIdSchema,
  title: z
    .string({ required_error: 'Card title is required' })
    .trim()
    .min(1, 'Card title cannot be empty')
    .max(150, 'Card title cannot exceed 150 characters'),
  description: z
    .string()
    .trim()
    .max(2000, 'Description cannot exceed 2000 characters')
    .optional(),
  priority: priorityEnum.optional(),
  dueDate: nullableDueDateSchema,
  assigneeId: objectIdSchema.nullable().optional(),
});

const updateCardSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Card title cannot be empty')
      .max(150, 'Card title cannot exceed 150 characters')
      .optional(),
    description: z
      .string()
      .trim()
      .max(2000, 'Description cannot exceed 2000 characters')
      .optional(),
    priority: priorityEnum.optional(),
    dueDate: nullableDueDateSchema,
    assigneeId: objectIdSchema.nullable().optional(),
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.description !== undefined ||
      data.priority !== undefined ||
      data.dueDate !== undefined ||
      data.assigneeId !== undefined,
    { message: 'Provide at least one field to update' }
  );

const moveCardSchema = z.object({
  targetListId: objectIdSchema,
  targetPosition: z
    .number({ required_error: 'targetPosition is required', invalid_type_error: 'targetPosition must be a number' })
    .int('targetPosition must be an integer')
    .min(0, 'targetPosition cannot be negative'),
});

router.use(protect, validateParams(boardParamsSchema), requireBoardAccess);

router.get('/', getCards);
router.post('/', validateBody(createCardSchema), createCard);
router.patch('/:cardId/move', validateParams(cardParamsSchema), validateBody(moveCardSchema), moveCard);
router.patch('/:cardId', validateParams(cardParamsSchema), validateBody(updateCardSchema), updateCard);
router.delete('/:cardId', validateParams(cardParamsSchema), deleteCard);

module.exports = router;
