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
const List = require('../models/List');
const Card = require('../models/Card');

let mongod;

before(async () => {
  mongod = await MongoMemoryServer.create();
  await connectDB(mongod.getUri());
  await Promise.all([User.init(), Board.init(), List.init(), Card.init()]);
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

describe('Lists & Cards REST API', () => {
  it('supports list CRUD, reordering, board-level authorization, and cascade delete', async () => {
    const owner = await registerUser('Owner', 'owner@example.com');
    const member = await registerUser('Member', 'member@example.com');
    const stranger = await registerUser('Stranger', 'stranger@example.com');

    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Product Roadmap' });
    const boardId = boardRes.body.board._id;

    await request(app)
      .post(`/api/boards/${boardId}/members`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ email: 'member@example.com' });

    // Stranger cannot create or view lists
    const strangerListRes = await request(app)
      .get(`/api/boards/${boardId}/lists`)
      .set('Authorization', `Bearer ${stranger.token}`);
    assert.equal(strangerListRes.statusCode, 403);

    // Owner creates 3 lists: To Do (0), In Progress (1), Done (2)
    const todoRes = await request(app)
      .post(`/api/boards/${boardId}/lists`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'To Do' });
    assert.equal(todoRes.statusCode, 201);
    assert.equal(todoRes.body.list.position, 0);

    // Collaborator member can also create lists
    const progressRes = await request(app)
      .post(`/api/boards/${boardId}/lists`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ title: 'In Progress' });
    assert.equal(progressRes.statusCode, 201);
    assert.equal(progressRes.body.list.position, 1);

    const doneRes = await request(app)
      .post(`/api/boards/${boardId}/lists`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Done' });
    assert.equal(doneRes.statusCode, 201);
    assert.equal(doneRes.body.list.position, 2);

    // Move "Done" from index 2 to index 0
    const reorderRes = await request(app)
      .patch(`/api/boards/${boardId}/lists/${doneRes.body.list._id}`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ position: 0, title: 'Completed' });
    assert.equal(reorderRes.statusCode, 200);
    assert.equal(reorderRes.body.list.title, 'Completed');

    const listsRes = await request(app)
      .get(`/api/boards/${boardId}/lists`)
      .set('Authorization', `Bearer ${owner.token}`);
    assert.deepEqual(
      listsRes.body.lists.map((l) => [l.title, l.position]),
      [
        ['Completed', 0],
        ['To Do', 1],
        ['In Progress', 2],
      ]
    );

    // Add a card to "To Do", then delete "To Do" and verify cascade cleanup + re-indexing
    await request(app)
      .post(`/api/boards/${boardId}/cards`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ listId: todoRes.body.list._id, title: 'Task inside To Do' });

    const delListRes = await request(app)
      .delete(`/api/boards/${boardId}/lists/${todoRes.body.list._id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    assert.equal(delListRes.statusCode, 200);

    const remainingCards = await Card.find({ boardId });
    assert.equal(remainingCards.length, 0);

    const remainingLists = await request(app)
      .get(`/api/boards/${boardId}/lists`)
      .set('Authorization', `Bearer ${owner.token}`);
    assert.deepEqual(
      remainingLists.body.lists.map((l) => [l.title, l.position]),
      [
        ['Completed', 0],
        ['In Progress', 1],
      ]
    );
  });

  it('supports card CRUD, validation, same-list reordering, and cross-list moves', async () => {
    const owner = await registerUser('Owner', 'owner2@example.com');
    const stranger = await registerUser('Stranger', 'stranger2@example.com');

    const boardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Engineering Board' });
    const boardId = boardRes.body.board._id;

    const otherBoardRes = await request(app)
      .post('/api/boards')
      .set('Authorization', `Bearer ${stranger.token}`)
      .send({ title: 'Other Board' });
    const otherListRes = await request(app)
      .post(`/api/boards/${otherBoardRes.body.board._id}/lists`)
      .set('Authorization', `Bearer ${stranger.token}`)
      .send({ title: 'Foreign List' });

    const listARes = await request(app)
      .post(`/api/boards/${boardId}/lists`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Backlog' });
    const listBRes = await request(app)
      .post(`/api/boards/${boardId}/lists`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Doing' });

    const listAId = listARes.body.list._id;
    const listBId = listBRes.body.list._id;

    // Cannot create card in a list belonging to another board
    const crossBoardRes = await request(app)
      .post(`/api/boards/${boardId}/cards`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ listId: otherListRes.body.list._id, title: 'Sneaky Card' });
    assert.equal(crossBoardRes.statusCode, 404);

    // Cannot assign card to a non-member
    const badAssigneeRes = await request(app)
      .post(`/api/boards/${boardId}/cards`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({
        listId: listAId,
        title: 'Task 1',
        assigneeId: stranger.user.id,
      });
    assert.equal(badAssigneeRes.statusCode, 400);

    // Create 3 cards in List A
    const c1 = (
      await request(app)
        .post(`/api/boards/${boardId}/cards`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ listId: listAId, title: 'Card 1', priority: 'high' })
    ).body.card;
    const c2 = (
      await request(app)
        .post(`/api/boards/${boardId}/cards`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ listId: listAId, title: 'Card 2' })
    ).body.card;
    const c3 = (
      await request(app)
        .post(`/api/boards/${boardId}/cards`)
        .set('Authorization', `Bearer ${owner.token}`)
        .send({ listId: listAId, title: 'Card 3', assigneeId: owner.user.id })
    ).body.card;

    assert.equal(c1.position, 0);
    assert.equal(c2.position, 1);
    assert.equal(c3.position, 2);

    // Reorder within List A: move Card 3 to index 0 -> [Card 3, Card 1, Card 2]
    const sameMove = await request(app)
      .patch(`/api/boards/${boardId}/cards/${c3._id}/move`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ targetListId: listAId, targetPosition: 0 });
    assert.equal(sameMove.statusCode, 200);

    let listACards = (
      await request(app)
        .get(`/api/boards/${boardId}/cards?listId=${listAId}`)
        .set('Authorization', `Bearer ${owner.token}`)
    ).body.cards;
    assert.deepEqual(
      listACards.map((c) => [c.title, c.position]),
      [
        ['Card 3', 0],
        ['Card 1', 1],
        ['Card 2', 2],
      ]
    );

    // Move Card 1 across to List B at position 0
    const crossMove = await request(app)
      .patch(`/api/boards/${boardId}/cards/${c1._id}/move`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ targetListId: listBId, targetPosition: 0 });
    assert.equal(crossMove.statusCode, 200);
    assert.equal(crossMove.body.card.listId, listBId);
    assert.equal(crossMove.body.card.position, 0);

    listACards = (
      await request(app)
        .get(`/api/boards/${boardId}/cards?listId=${listAId}`)
        .set('Authorization', `Bearer ${owner.token}`)
    ).body.cards;
    assert.deepEqual(
      listACards.map((c) => [c.title, c.position]),
      [
        ['Card 3', 0],
        ['Card 2', 1],
      ]
    );

    // Update Card 1 details
    const updateCardRes = await request(app)
      .patch(`/api/boards/${boardId}/cards/${c1._id}`)
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ title: 'Card 1 Edited', description: 'Updated notes', priority: 'low' });
    assert.equal(updateCardRes.statusCode, 200);
    assert.equal(updateCardRes.body.card.title, 'Card 1 Edited');
    assert.equal(updateCardRes.body.card.priority, 'low');

    // Delete Card 3 from List A -> Card 2 re-indexes to 0
    const delCardRes = await request(app)
      .delete(`/api/boards/${boardId}/cards/${c3._id}`)
      .set('Authorization', `Bearer ${owner.token}`);
    assert.equal(delCardRes.statusCode, 200);

    listACards = (
      await request(app)
        .get(`/api/boards/${boardId}/cards?listId=${listAId}`)
        .set('Authorization', `Bearer ${owner.token}`)
    ).body.cards;
    assert.deepEqual(
      listACards.map((c) => [c.title, c.position]),
      [['Card 2', 0]]
    );

    // Deleting the board removes remaining lists and cards
    const delBoardRes = await request(app)
      .delete(`/api/boards/${boardId}`)
      .set('Authorization', `Bearer ${owner.token}`);
    assert.equal(delBoardRes.statusCode, 200);
    assert.equal(await List.countDocuments({ boardId }), 0);
    assert.equal(await Card.countDocuments({ boardId }), 0);
  });
});
