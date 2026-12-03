const express = require('express');
const { z } = require('zod');
const {
  createInvitation,
  getBoardInvitations,
  revokeInvitation,
  getInvitationByToken,
  acceptInvitation,
} = require('../controllers/invitationController');
const { protect } = require('../middleware/authMiddleware');
const { requireBoardAccess, requireBoardOwner } = require('../middleware/boardAuthMiddleware');
const { objectIdSchema, validateBody, validateParams } = require('../middleware/validateMiddleware');

const boardInvitationRouter = express.Router({ mergeParams: true });
const publicInvitationRouter = express.Router();

const boardParamsSchema = z.object({
  boardId: objectIdSchema,
});

const invitationIdParamsSchema = z.object({
  boardId: objectIdSchema,
  invitationId: objectIdSchema,
});

const tokenParamsSchema = z.object({
  token: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, 'Invalid invitation token format'),
});

const createInvitationSchema = z.object({
  email: z
    .string({ required_error: 'Email is required' })
    .trim()
    .email('Please provide a valid email address')
    .toLowerCase(),
});

// Owner-only board invitation management routes
boardInvitationRouter.use(
  protect,
  validateParams(boardParamsSchema),
  requireBoardAccess,
  requireBoardOwner
);

boardInvitationRouter.get('/', getBoardInvitations);
boardInvitationRouter.post('/', validateBody(createInvitationSchema), createInvitation);
boardInvitationRouter.delete(
  '/:invitationId',
  validateParams(invitationIdParamsSchema),
  revokeInvitation
);

// Recipient invitation routes
publicInvitationRouter.get('/:token', validateParams(tokenParamsSchema), getInvitationByToken);
publicInvitationRouter.post(
  '/:token/accept',
  protect,
  validateParams(tokenParamsSchema),
  acceptInvitation
);

module.exports = {
  boardInvitationRouter,
  publicInvitationRouter,
};
