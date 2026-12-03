const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const app = require('../app');

test('GET /api/health returns 200 and ok status', async () => {
  const res = await request(app).get('/api/health');

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.status, 'ok');
  assert.equal(res.body.message, 'Kanban Board API is running');
  assert.ok(res.body.timestamp);
});

test('Unknown routes return 404 JSON from centralized error handler', async () => {
  const res = await request(app).get('/api/does-not-exist');

  assert.equal(res.statusCode, 404);
  assert.equal(res.body.status, 'error');
  assert.match(res.body.message, /Route not found/);
});
