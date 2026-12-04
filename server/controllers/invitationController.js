const crypto = require('crypto');
const Board = require('../models/Board');
const User = require('../models/User');
const Invitation = require('../models/Invitation');
const env = require('../config/env');
const { AppError } = require('../middleware/errorMiddleware');
const { emitBoardEvent } = require('../sockets/socketHandler');
const { sendBoardInvitationEmail } = require('../services/emailService');

const INVITE_TTL_MS = 24 * 60 * 60 * 1000;

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function formatInvitationSummary(invitation) {
  return {
    _id: invitation._id,
    email: invitation.email,
    status: invitation.status,
    expiresAt: invitation.expiresAt,
    createdAt: invitation.createdAt,
  };
}

/**
 * Creates a 24-hour invitation token, persists its hash, and emails the join link (owner only).
 */
async function createInvitation(req, res, next) {
  const email = req.body.email.toLowerCase();

  // Prevent inviting someone who is already the owner or a board member
  const existingUser = await User.findOne({ email });
  if (existingUser) {
    const existingUserId = existingUser._id.toString();
    const isAlreadyMember =
      req.board.ownerId.toString() === existingUserId ||
      req.board.members.some((id) => id.toString() === existingUserId);

    if (isAlreadyMember) {
      return next(new AppError('This user is already a member of the board', 409));
    }
  }

  // Prevent duplicate active pending invitations; replace expired ones cleanly
  const existingPending = await Invitation.findOne({
    boardId: req.board._id,
    email,
    status: 'pending',
  });

  if (existingPending) {
    if (existingPending.expiresAt > new Date()) {
      return next(
        new AppError('An active invitation has already been sent to this email', 409)
      );
    }
    await existingPending.deleteOne();
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);

  const invitation = await Invitation.create({
    boardId: req.board._id,
    invitedBy: req.user._id,
    email,
    tokenHash,
    expiresAt,
  });

  const inviteUrl = `${env.clientUrl}/invite/${rawToken}`;

  try {
    await sendBoardInvitationEmail({
      toEmail: email,
      boardTitle: req.board.title,
      inviterName: req.user.name,
      inviteUrl,
    });
  } catch (err) {
    await invitation.deleteOne();
    return next(err);
  }

  return res.status(201).json({
    status: 'ok',
    message: `Invitation email sent to ${email}`,
    inviteUrl,
    invitation: formatInvitationSummary(invitation),
  });
}

/**
 * Lists active (unexpired) pending invitations for a board (owner only).
 */
async function getBoardInvitations(req, res) {
  const invitations = await Invitation.find({
    boardId: req.board._id,
    status: 'pending',
    expiresAt: { $gt: new Date() },
  })
    .select('_id email status expiresAt createdAt')
    .sort({ createdAt: -1 });

  return res.status(200).json({
    status: 'ok',
    invitations,
  });
}

/**
 * Revokes a pending invitation (owner only).
 */
async function revokeInvitation(req, res, next) {
  const { invitationId } = req.params;

  const invitation = await Invitation.findOne({
    _id: invitationId,
    boardId: req.board._id,
    status: 'pending',
  });

  if (!invitation) {
    return next(new AppError('Pending invitation not found', 404));
  }

  invitation.status = 'revoked';
  await invitation.save();

  return res.status(200).json({
    status: 'ok',
    message: 'Invitation cancelled',
  });
}

/**
 * Returns public preview details for an invitation token (before login/register).
 */
async function getInvitationByToken(req, res, next) {
  const tokenHash = hashToken(req.params.token);

  const invitation = await Invitation.findOne({ tokenHash })
    .populate('boardId', 'title')
    .populate('invitedBy', 'name');

  if (!invitation || !invitation.boardId) {
    return next(new AppError('Invitation link is invalid or no longer exists', 404));
  }

  if (invitation.status === 'accepted') {
    return next(new AppError('This invitation has already been accepted', 410));
  }

  if (invitation.status === 'revoked') {
    return next(new AppError('This invitation has been cancelled by the board owner', 410));
  }

  if (invitation.expiresAt <= new Date()) {
    return next(new AppError('This invitation link has expired', 410));
  }

  return res.status(200).json({
    status: 'ok',
    invitation: {
      boardTitle: invitation.boardId.title,
      inviterName: invitation.invitedBy?.name || 'A board owner',
      invitedEmail: invitation.email,
      expiresAt: invitation.expiresAt,
    },
  });
}

/**
 * Accepts a pending invitation after verifying the logged-in user's email matches.
 */
async function acceptInvitation(req, res, next) {
  const tokenHash = hashToken(req.params.token);

  const invitation = await Invitation.findOne({ tokenHash });

  if (!invitation) {
    return next(new AppError('Invitation link is invalid or no longer exists', 404));
  }

  if (invitation.status === 'accepted') {
    return next(new AppError('This invitation has already been accepted', 410));
  }

  if (invitation.status === 'revoked') {
    return next(new AppError('This invitation has been cancelled by the board owner', 410));
  }

  if (invitation.expiresAt <= new Date()) {
    return next(new AppError('This invitation link has expired', 410));
  }

  if (req.user.email.toLowerCase() !== invitation.email.toLowerCase()) {
    return next(
      new AppError(
        `This invitation was sent to ${invitation.email}. Please sign in with that email address.`,
        403
      )
    );
  }

  const board = await Board.findByIdAndUpdate(
    invitation.boardId,
    { $addToSet: { members: req.user._id } },
    { returnDocument: 'after' }
  ).populate([
    { path: 'ownerId', select: 'name email' },
    { path: 'members', select: 'name email' },
  ]);

  if (!board) {
    return next(new AppError('The invited board no longer exists', 404));
  }

  invitation.status = 'accepted';
  invitation.acceptedAt = new Date();
  await invitation.save();

  emitBoardEvent(req, board._id, 'board:updated', { board });

  return res.status(200).json({
    status: 'ok',
    message: `You have joined "${board.title}"`,
    boardId: board._id,
    board,
  });
}

module.exports = {
  createInvitation,
  getBoardInvitations,
  revokeInvitation,
  getInvitationByToken,
  acceptInvitation,
};
