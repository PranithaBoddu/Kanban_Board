const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-key-at-least-32-characters-long';

const app = require('../app');
const { connectDB, disconnectDB } = require('../config/db');
const {
  sendBoardInvitationEmail,
  setMailTransporterForTests,
} = require('../services/emailService');
const User = require('../models/User');
const Board = require('../models/Board');
const Invitation = require('../models/Invitation');

let mongod;
let sentEmails = [];
let shouldFailMail = false;

before(async () => {
  mongod = await MongoMemoryServer.create();
  await connectDB(mongod.getUri());
  await Promise.all([User.init(), Board.init(), Invitation.init()]);

  setMailTransporterForTests({
    async sendMail(mailOptions) {
      if (shouldFailMail) {
        throw new Error('Simulated SMTP transport error');
      }
      sentEmails.push(mailOptions);
      return { messageId: 'test-message-id' };
    },
  });
});

beforeEach(async () => {
  sentEmails = [];
  shouldFailMail = false;
  await Promise.all([
    Invitation.deleteMany({}),
    Board.deleteMany({}),
    User.deleteMany({}),
  ]);
});

after(async () => {
  setMailTransporterForTests(null);
  await disconnectDB();
  if (mongod) {
    await mongod.stop();
  }
});

async function registerUser(name, email) {
  const res = await request(app).post('/api/auth/register').send({
    name,
    email,
    password: 'password123',
  });
  return { user: res.body.user, token: res.body.token };
}

function extractTokenFromMail(mail) {
  const match = mail.text.match(/\/invite\/([0-9a-fA-F]{64})/);
  return match ? match[1] : null;
}

describe('Email Invitations API', () => {
  it('sends secure 24h invitation, prevents duplicates, and verifies email match on accept', async () => {
    const owner = await registerUser('Owner', 'owner-inv@example.com');
    const invitee = await registerUser('Invitee', 'invitee@example.com');
    const otherUser = await registerUser('Other', 'other@example.com');

    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Design Sprint' });
    const boardId = boardRes.body.board._id;

    // Non-owner cannot send invitations
    const unauthInvite = await request(app)
      .post(`/api/boards/${boardId}/invitations`)
      .set('Authorization', `Bearer ${otherUser.token}`)
      .send({ email: 'invitee@example.com' });
    assert.equal(unauthInvite.statusCode, 403);

    // Owner sends invitation
    const inviteRes = await request(app)
      .post(`/api/boards/${boardId}/invitations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'Invitee@Example.com' });

    assert.equal(inviteRes.statusCode, 201);
    assert.equal(inviteRes.body.invitation.email, 'invitee@example.com');
    assert.equal(inviteRes.body.invitation.tokenHash, undefined);
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].to, 'invitee@example.com');

    const rawToken = extractTokenFromMail(sentEmails[0]);
    assert.ok(rawToken);
    assert.equal(rawToken.length, 64);
    assert.ok(inviteRes.body.inviteUrl.endsWith(`/invite/${rawToken}`));

    // Database stores SHA-256 hash rather than raw token
    const storedInvite = await Invitation.findById(inviteRes.body.invitation._id);
    const expectedHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    assert.equal(storedInvite.tokenHash, expectedHash);

    const ttlHours = (storedInvite.expiresAt - storedInvite.createdAt) / (1000 * 60 * 60);
    assert.ok(ttlHours > 23.9 && ttlHours <= 24.1);

    // Duplicate active pending invitation is blocked
    const dupRes = await request(app)
      .post(`/api/boards/${boardId}/invitations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'invitee@example.com' });
    assert.equal(dupRes.statusCode, 409);

    // Public preview works without auth
    const previewRes = await request(app).get(`/api/invitations/${rawToken}`);
    assert.equal(previewRes.statusCode, 200);
    assert.equal(previewRes.body.invitation.boardTitle, 'Design Sprint');
    assert.equal(previewRes.body.invitation.invitedEmail, 'invitee@example.com');

    // Unauthenticated accept is blocked
    const unauthAccept = await request(app).post(`/api/invitations/${rawToken}/accept`);
    assert.equal(unauthAccept.statusCode, 401);

    // Logged-in user with different email is rejected with 403
    const mismatchAccept = await request(app)
      .post(`/api/invitations/${rawToken}/accept`)
      .set('Authorization', `Bearer ${otherUser.token}`);
    assert.equal(mismatchAccept.statusCode, 403);

    // Logged-in user with matching email accepts and becomes board member
    const acceptRes = await request(app)
      .post(`/api/invitations/${rawToken}/accept`)
      .set('Authorization', `Bearer ${invitee.token}`);
    assert.equal(acceptRes.statusCode, 200);
    assert.equal(acceptRes.body.boardId, boardId);
    assert.ok(
      acceptRes.body.board.members.some((m) => m.email === 'invitee@example.com')
    );

    // Reusing an already accepted token returns 410
    const reuseRes = await request(app).get(`/api/invitations/${rawToken}`);
    assert.equal(reuseRes.statusCode, 410);

    // Inviting an existing member is blocked with 409
    const alreadyMemberInvite = await request(app)
      .post(`/api/boards/${boardId}/invitations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'invitee@example.com' });
    assert.equal(alreadyMemberInvite.statusCode, 409);
  });

  it('rejects expired links, cleans up failed email sends, and allows revoking invites', async () => {
    const owner = await registerUser('Owner Two', 'owner2-inv@example.com');
    const invitee = await registerUser('Invitee Two', 'invitee2@example.com');

    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Release Board' });
    const boardId = boardRes.body.board._id;

    // Failed SMTP send rolls back the invitation record
    shouldFailMail = true;
    const failedSend = await request(app)
      .post(`/api/boards/${boardId}/invitations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'invitee2@example.com' });
    assert.equal(failedSend.statusCode, 502);
    assert.equal(await Invitation.countDocuments({ boardId }), 0);

    // Successful send + manual expiration test
    shouldFailMail = false;
    const inviteRes = await request(app)
      .post(`/api/boards/${boardId}/invitations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'invitee2@example.com' });
    const firstToken = extractTokenFromMail(sentEmails[0]);

    await Invitation.findByIdAndUpdate(inviteRes.body.invitation._id, {
      expiresAt: new Date(Date.now() - 60 * 1000),
    });

    const expiredPreview = await request(app).get(`/api/invitations/${firstToken}`);
    assert.equal(expiredPreview.statusCode, 410);

    const expiredAccept = await request(app)
      .post(`/api/invitations/${firstToken}/accept`)
      .set('Authorization', `Bearer ${invitee.token}`);
    assert.equal(expiredAccept.statusCode, 410);

    // Owner can re-invite after previous invite expired, then revoke it
    const reInviteRes = await request(app)
      .post(`/api/boards/${boardId}/invitations`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'invitee2@example.com' });
    assert.equal(reInviteRes.statusCode, 201);
    const secondToken = extractTokenFromMail(sentEmails[1]);

    const revokeRes = await request(app)
      .delete(`/api/boards/${boardId}/invitations/${reInviteRes.body.invitation._id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    assert.equal(revokeRes.statusCode, 200);

    const revokedPreview = await request(app).get(`/api/invitations/${secondToken}`);
    assert.equal(revokedPreview.statusCode, 410);
  });

  it('sends invitation email over HTTPS when Brevo API credentials are configured', async () => {
    const originalFetch = global.fetch;
    const prevKey = process.env.BREVO_API_KEY;
    const prevSender = process.env.BREVO_SENDER_EMAIL;

    const capturedCalls = [];
    setMailTransporterForTests(null);
    process.env.BREVO_API_KEY = 'test-brevo-key';
    process.env.BREVO_SENDER_EMAIL = 'sender@example.com';

    global.fetch = async (url, options) => {
      capturedCalls.push({ url, options });
      return { ok: true, status: 201 };
    };

    try {
      await sendBoardInvitationEmail({
        toEmail: 'collab@example.com',
        boardTitle: 'Cloud Board',
        inviterName: 'Pranitha',
        inviteUrl: 'https://kanban.pages.dev/invite/abc',
      });

      assert.equal(capturedCalls.length, 1);
      assert.equal(capturedCalls[0].url, 'https://api.brevo.com/v3/smtp/email');
      assert.equal(capturedCalls[0].options.headers['api-key'], 'test-brevo-key');

      const body = JSON.parse(capturedCalls[0].options.body);
      assert.equal(body.sender.email, 'sender@example.com');
      assert.equal(body.to[0].email, 'collab@example.com');
      assert.match(body.htmlContent, /https:\/\/kanban\.pages\.dev\/invite\/abc/);

      global.fetch = async () => ({ ok: false, status: 401 });
      await assert.rejects(
        () =>
          sendBoardInvitationEmail({
            toEmail: 'collab@example.com',
            boardTitle: 'Cloud Board',
            inviterName: 'Pranitha',
            inviteUrl: 'https://kanban.pages.dev/invite/abc',
          }),
        /Brevo/
      );
    } finally {
      global.fetch = originalFetch;
      if (prevKey === undefined) delete process.env.BREVO_API_KEY;
      else process.env.BREVO_API_KEY = prevKey;
      if (prevSender === undefined) delete process.env.BREVO_SENDER_EMAIL;
      else process.env.BREVO_SENDER_EMAIL = prevSender;

      setMailTransporterForTests({
        async sendMail(mailOptions) {
          if (shouldFailMail) {
            throw new Error('Simulated SMTP transport error');
          }
          sentEmails.push(mailOptions);
          return { messageId: 'test-message-id' };
        },
      });
    }
  });

  it('sends unwrapped link via Mailjet API v3.1 with TrackClicks disabled', async () => {
    const originalFetch = global.fetch;
    const prevKey = process.env.MAILJET_API_KEY;
    const prevSecret = process.env.MAILJET_SECRET_KEY;
    const prevSender = process.env.MAILJET_SENDER_EMAIL;

    const capturedCalls = [];
    setMailTransporterForTests(null);
    process.env.MAILJET_API_KEY = 'mj-public-key';
    process.env.MAILJET_SECRET_KEY = 'mj-secret-key';
    process.env.MAILJET_SENDER_EMAIL = 'sender@example.com';

    global.fetch = async (url, options) => {
      capturedCalls.push({ url, options });
      return { ok: true, status: 200 };
    };

    try {
      await sendBoardInvitationEmail({
        toEmail: 'collab@example.com',
        boardTitle: 'Live Board',
        inviterName: 'Pranitha',
        inviteUrl: 'https://kanban-board-6js.pages.dev/invite/xyz123',
      });

      assert.equal(capturedCalls.length, 1);
      assert.equal(capturedCalls[0].url, 'https://api.mailjet.com/v3.1/send');
      const expectedAuth = `Basic ${Buffer.from('mj-public-key:mj-secret-key').toString('base64')}`;
      assert.equal(capturedCalls[0].options.headers.authorization, expectedAuth);

      const body = JSON.parse(capturedCalls[0].options.body);
      const message = body.Messages[0];
      assert.equal(message.From.Email, 'sender@example.com');
      assert.equal(message.To[0].Email, 'collab@example.com');
      assert.equal(message.TrackClicks, 'disabled');
      assert.equal(message.TrackOpens, 'disabled');
      assert.match(message.HTMLPart, /https:\/\/kanban-board-6js\.pages\.dev\/invite\/xyz123/);

      global.fetch = async () => ({ ok: false, status: 401 });
      await assert.rejects(
        () =>
          sendBoardInvitationEmail({
            toEmail: 'collab@example.com',
            boardTitle: 'Live Board',
            inviterName: 'Pranitha',
            inviteUrl: 'https://kanban-board-6js.pages.dev/invite/xyz123',
          }),
        /Mailjet/
      );
    } finally {
      global.fetch = originalFetch;
      if (prevKey === undefined) delete process.env.MAILJET_API_KEY;
      else process.env.MAILJET_API_KEY = prevKey;
      if (prevSecret === undefined) delete process.env.MAILJET_SECRET_KEY;
      else process.env.MAILJET_SECRET_KEY = prevSecret;
      if (prevSender === undefined) delete process.env.MAILJET_SENDER_EMAIL;
      else process.env.MAILJET_SENDER_EMAIL = prevSender;

      setMailTransporterForTests({
        async sendMail(mailOptions) {
          if (shouldFailMail) {
            throw new Error('Simulated SMTP transport error');
          }
          sentEmails.push(mailOptions);
          return { messageId: 'test-message-id' };
        },
      });
    }
  });
});
