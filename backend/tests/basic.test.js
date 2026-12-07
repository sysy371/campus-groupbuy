import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';

test('상태 확인 API는 200과 status: ok를 돌려준다', async (t) => {
  const { request } = await startTestServer(t);

  const res = await request('GET', '/api/health');

  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { status: 'ok' });
});

test('없는 API는 JSON 404 NOT_FOUND로 응답한다', async (t) => {
  const { request } = await startTestServer(t);

  const res = await request('GET', '/api/no-such-api');

  assert.equal(res.status, 404);
  assert.equal(res.body.code, 'NOT_FOUND');
});

test('깨진 JSON 본문은 400 BAD_INPUT으로 거부한다', async (t) => {
  const { request } = await startTestServer(t);

  const res = await request('POST', '/api/auth/login', { rawBody: '{"username": ' });

  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'BAD_INPUT');
});
