const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-key-at-least-32-characters-long';

const app = require('../app');
const { connectDB, disconnectDB } = require('../config/db');
const User = require('../models/User');
const Board = require('../models/Board');

let mongod;

before(async () => {
  mongod = await MongoMemoryServer.create();
  await connectDB(mongod.getUri());
  await User.init();
  await Board.init();
});

beforeEach(async () => {
  await Board.deleteMany({});
  await User.deleteMany({});
});

after(async () => {
  await disconnectDB();
  if (mongod) {
    await mongod.stop();
  }
});

describe('Auth & Validation API', () => {
  it('rejects invalid registration input with 400 and field errors', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'A',
      email: 'not-an-email',
      password: '123',
    });

    assert.equal(res.statusCode, 400);
    assert.equal(res.body.status, 'error');
    assert.equal(res.body.message, 'Validation failed');
    assert.ok(Array.isArray(res.body.errors));
    assert.ok(res.body.errors.length >= 3);
  });

  it('registers a user, hashes password with bcrypt, and prevents duplicate emails', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Alice',
      email: 'Alice@Example.com',
      password: 'password123',
    });

    assert.equal(res.statusCode, 201);
    assert.equal(res.body.status, 'ok');
    assert.ok(res.body.token);
    assert.equal(res.body.user.email, 'alice@example.com');
    assert.equal(res.body.user.passwordHash, undefined);

    const savedUser = await User.findById(res.body.user.id).select('+passwordHash');
    assert.ok(savedUser.passwordHash.startsWith('$2'));
    assert.notEqual(savedUser.passwordHash, 'password123');

    const duplicate = await request(app).post('/api/auth/register').send({
      name: 'Alice Two',
      email: 'alice@example.com',
      password: 'password123',
    });
    assert.equal(duplicate.statusCode, 409);
  });

  it('logs in with valid credentials, rejects wrong password, and protects /api/auth/me', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Bob',
      email: 'bob@example.com',
      password: 'secret123',
    });

    const badLogin = await request(app).post('/api/auth/login').send({
      email: 'bob@example.com',
      password: 'wrong-password',
    });
    assert.equal(badLogin.statusCode, 401);

    const goodLogin = await request(app).post('/api/auth/login').send({
      email: 'bob@example.com',
      password: 'secret123',
    });
    assert.equal(goodLogin.statusCode, 200);
    assert.ok(goodLogin.body.token);

    const unauthMe = await request(app).get('/api/auth/me');
    assert.equal(unauthMe.statusCode, 401);

    const authMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${goodLogin.body.token}`);
    assert.equal(authMe.statusCode, 200);
    assert.equal(authMe.body.user.email, 'bob@example.com');
  });
});

describe('Board CRUD & Board-Level Authorization API', () => {
  async function createUserAndToken(name, email) {
    const res = await request(app).post('/api/auth/register').send({
      name,
      email,
      password: 'password123',
    });
    return { user: res.body.user, token: res.body.token };
  }

  it('enforces auth, validates board IDs, and isolates boards by owner/members', async () => {
    const owner = await createUserAndToken('Owner', 'owner@example.com');
    const member = await createUserAndToken('Member', 'member@example.com');
    const stranger = await createUserAndToken('Stranger', 'stranger@example.com');

    // Unauthenticated access blocked
    const unauth = await request(app).get('/api/boards');
    assert.equal(unauth.statusCode, 401);

    // Owner creates a board
    const createRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Sprint 1', description: 'Initial project board' });

    assert.equal(createRes.statusCode, 201);
    const boardId = createRes.body.board._id;

    // Invalid ObjectId returns 400
    const badIdRes = await request(app)
      .get('/api/boards/invalid-id-123')
      .set('Authorization', `Bearer ${owner.token}`);
    assert.equal(badIdRes.statusCode, 400);

    // Stranger cannot view, update, or delete owner's board
    const strangerGet = await request(app)
      .get(`/api/boards/${boardId}`)
      .set('Authorization', `Bearer ${stranger.token}`);
    assert.equal(strangerGet.statusCode, 403);

    const strangerList = await request(app)
      .get('/api/boards')
      .set('Authorization', `Bearer ${stranger.token}`);
    assert.equal(strangerList.statusCode, 200);
    assert.equal(strangerList.body.boards.length, 0);

    // Owner invites member by email
    const addMemberRes = await request(app)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'member@example.com' });
    assert.equal(addMemberRes.statusCode, 200);
    assert.equal(addMemberRes.body.board.members.length, 2);

    // Invited member can read the board and sees it in GET /api/boards
    const memberGet = await request(app)
      .get(`/api/boards/${boardId}`)
      .set('Authorization', `Bearer ${member.token}`);
    assert.equal(memberGet.statusCode, 200);

    const memberList = await request(app)
      .get('/api/boards')
      .set('Authorization', `Bearer ${member.token}`);
    assert.equal(memberList.body.boards.length, 1);

    // Non-owner member cannot rename or delete the board
    const memberPatch = await request(app)
      .patch(`/api/boards/${boardId}`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ title: 'Hijacked Title' });
    assert.equal(memberPatch.statusCode, 403);

    const memberDelete = await request(app)
      .delete(`/api/boards/${boardId}`)
      .set('Authorization', `Bearer ${member.token}`);
    assert.equal(memberDelete.statusCode, 403);

    // Owner can update, remove member, and delete board
    const ownerPatch = await request(app)
      .patch(`/api/boards/${boardId}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Sprint 1 Updated' });
    assert.equal(ownerPatch.statusCode, 200);
    assert.equal(ownerPatch.body.board.title, 'Sprint 1 Updated');

    const removeRes = await request(app)
      .delete(`/api/boards/${boardId}/members/${member.user.id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    assert.equal(removeRes.statusCode, 200);
    assert.equal(removeRes.body.board.members.length, 1);

    const deleteRes = await request(app)
      .delete(`/api/boards/${boardId}`)
      .set('Authorization', `Bearer ${owner.token}`);
    assert.equal(deleteRes.statusCode, 200);
  });
});
