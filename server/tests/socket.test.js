const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const request = require('supertest');
const { io: ioClient } = require('socket.io-client');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-key-at-least-32-characters-long';

const app = require('../app');
const { connectDB, disconnectDB } = require('../config/db');
const { initSocket } = require('../sockets/socketHandler');
const User = require('../models/User');
const Board = require('../models/Board');
const List = require('../models/List');
const Card = require('../models/Card');

let mongod;
let httpServer;
let ioServer;
let baseUrl;

before(async () => {
  mongod = await MongoMemoryServer.create();
  await connectDB(mongod.getUri());
  await Promise.all([User.init(), Board.init(), List.init(), Card.init()]);

  httpServer = http.createServer(app);
  ioServer = initSocket(httpServer);
  app.set('io', ioServer);

  await new Promise((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => {
      const { port } = httpServer.address();
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

beforeEach(async () => {
  await Promise.all([
    Card.deleteMany({}),
    List.deleteMany({}),
    Board.deleteMany({}),
    User.deleteMany({}),
  ]);
});

after(async () => {
  if (ioServer) {
    await ioServer.close();
  }
  if (httpServer) {
    await new Promise((resolve) => httpServer.close(resolve));
  }
  await disconnectDB();
  if (mongod) {
    await mongod.stop();
  }
});

async function registerUser(name, email) {
  const res = await request(baseUrl).post('/api/auth/register').send({
    name,
    email,
    password: 'password123',
  });
  return { user: res.body.user, token: res.body.token };
}

function connectClient(token) {
  return new Promise((resolve, reject) => {
    const client = ioClient(baseUrl, {
      auth: { token },
      transports: ['websocket'],
      forceNew: true,
    });
    client.once('connect', () => resolve(client));
    client.once('connect_error', (err) => reject(err));
  });
}

function waitForEvent(socket, eventName) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for socket event: ${eventName}`));
    }, 3000);

    socket.once(eventName, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

describe('Real-Time Socket.IO Collaboration', () => {
  it('rejects unauthenticated socket connections', async () => {
    await assert.rejects(
      () => connectClient(''),
      /Authentication required/
    );
  });

  it('enforces board-level authorization on room joins and broadcasts live events', async () => {
    const owner = await registerUser('Owner', 'socket-owner@example.com');
    const member = await registerUser('Member', 'socket-member@example.com');
    const stranger = await registerUser('Stranger', 'socket-stranger@example.com');

    const boardRes = await request(baseUrl)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Realtime Board' });
    const boardId = boardRes.body.board._id;

    await request(baseUrl)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'socket-member@example.com' });

    const list1 = (
      await request(baseUrl)
        .post(`/api/boards/${boardId}/lists`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ title: 'To Do' })
    ).body.list;

    const list2 = (
      await request(baseUrl)
        .post(`/api/boards/${boardId}/lists`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ title: 'Done' })
    ).body.list;

    const ownerSocket = await connectClient(owner.token);
    const memberSocket = await connectClient(member.token);
    const strangerSocket = await connectClient(stranger.token);

    try {
      // Stranger cannot join owner's board room
      const strangerJoin = await new Promise((resolve) => {
        strangerSocket.emit('board:join', boardId, resolve);
      });
      assert.equal(strangerJoin.ok, false);
      assert.match(strangerJoin.error, /Access denied/);

      // Member joins board room and receives presence update
      const presencePromise = waitForEvent(memberSocket, 'board:presence');
      const memberJoin = await new Promise((resolve) => {
        memberSocket.emit('board:join', boardId, resolve);
      });
      assert.equal(memberJoin.ok, true);

      const presence = await presencePromise;
      assert.equal(presence.boardId, boardId);
      assert.equal(presence.users.length, 1);
      assert.equal(presence.users[0].email, 'socket-member@example.com');

      // Owner creates a card while passing x-socket-id; member receives card:created
      await new Promise((resolve) => {
        ownerSocket.emit('board:join', boardId, resolve);
      });

      const cardCreatedPromise = waitForEvent(memberSocket, 'card:created');
      const cardRes = await request(baseUrl)
        .post(`/api/boards/${boardId}/cards`)
        .set('Authorization', `Bearer ${owner.token}`)
        .set('x-socket-id', ownerSocket.id)
        .send({ listId: list1._id, title: 'Live Task' });
      assert.equal(cardRes.statusCode, 201);

      const createdPayload = await cardCreatedPromise;
      assert.equal(createdPayload.card.title, 'Live Task');

      // Owner moves card to list2; member receives card:moved
      const cardMovedPromise = waitForEvent(memberSocket, 'card:moved');
      const moveRes = await request(baseUrl)
        .patch(`/api/boards/${boardId}/cards/${cardRes.body.card._id}/move`)
        .set('Authorization', `Bearer ${owner.token}`)
        .set('x-socket-id', ownerSocket.id)
        .send({ targetListId: list2._id, targetPosition: 0 });
      assert.equal(moveRes.statusCode, 200);

      const movedPayload = await cardMovedPromise;
      assert.equal(movedPayload.card.listId, list2._id);
      assert.equal(movedPayload.cards.length, 1);
    } finally {
      ownerSocket.disconnect();
      memberSocket.disconnect();
      strangerSocket.disconnect();
    }
  });
});
