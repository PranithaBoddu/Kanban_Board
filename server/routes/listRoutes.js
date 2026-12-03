const express = require('express');
const { z } = require('zod');
const {
  getLists,
  createList,
  updateList,
  deleteList,
} = require('../controllers/listController');
const { protect } = require('../middleware/authMiddleware');
const { requireBoardAccess } = require('../middleware/boardAuthMiddleware');
const { objectIdSchema, validateBody, validateParams } = require('../middleware/validateMiddleware');

const router = express.Router({ mergeParams: true });

const boardParamsSchema = z.object({
  boardId: objectIdSchema,
});

const listParamsSchema = z.object({
  boardId: objectIdSchema,
  listId: objectIdSchema,
});

const createListSchema = z.object({
  title: z
    .string({ required_error: 'List title is required' })
    .trim()
    .min(1, 'List title cannot be empty')
    .max(100, 'List title cannot exceed 100 characters'),
});

const updateListSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'List title cannot be empty')
      .max(100, 'List title cannot exceed 100 characters')
      .optional(),
    position: z
      .number({ invalid_type_error: 'Position must be a number' })
      .int('Position must be an integer')
      .min(0, 'Position cannot be negative')
      .optional(),
  })
  .refine((data) => data.title !== undefined || data.position !== undefined, {
    message: 'Provide at least one field (title or position) to update',
  });

router.use(protect, validateParams(boardParamsSchema), requireBoardAccess);

router.get('/', getLists);
router.post('/', validateBody(createListSchema), createList);
router.patch('/:listId', validateParams(listParamsSchema), validateBody(updateListSchema), updateList);
router.delete('/:listId', validateParams(listParamsSchema), deleteList);

module.exports = router;
