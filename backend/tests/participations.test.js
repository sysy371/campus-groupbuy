import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, assertReservedInvariant } from './helpers.js';

// 목표 3개, 최대 5개, 1인 최대 2개
const groupBuyInput = {
  title: '휴지 30롤',
  description: '도서관 앞 수령',
  unitPrice: 18000,
  targetQuantity: 3,
  maxQuantity: 5,
  maxPerUser: 2
};

/** 개설자, 참여자 3명, 공구 하나를 준비한다. */
async function setup(t) {
  const server = await startTestServer(t);
  const owner = await server.createUser('owner01', '개설자');
  const a = await server.createUser('member_a', '참여자A');
  const b = await server.createUser('member_b', '참여자B');
  const c = await server.createUser('member_c', '참여자C');
  const created = await server.request('POST', '/api/group-buys', { token: owner.token, body: groupBuyInput });

  const join = (user, quantity, groupBuyId = created.body.id) =>
    server.request('POST', `/api/group-buys/${groupBuyId}/participations`, { token: user.token, body: { quantity } });
  const readGroupBuy = () => server.db.prepare('SELECT * FROM group_buys WHERE id = ?').get(created.body.id);
  const countParticipations = () =>
    server.db.prepare('SELECT COUNT(*) AS n FROM participations WHERE group_buy_id = ?').get(created.body.id).n;

  return { ...server, owner, a, b, c, groupBuy: created.body, join, readGroupBuy, countParticipations };
}

// ── 참여 ──────────────────────────────────────────────

test('회원은 공구에 참여할 수 있고, 신청 수량이 그만큼 늘어난다', async (t) => {
  const { db, a, groupBuy, join } = await setup(t);

  const res = await join(a, 2);

  assert.equal(res.status, 201);
  assert.equal(res.headers.get('location'), `/api/participations/${res.body.participation.id}`);
  assert.equal(res.body.participation.groupBuyId, groupBuy.id);
  assert.deepEqual(res.body.participation.user, { id: a.id, name: '참여자A' });
  assert.equal(res.body.participation.quantity, 2);
  assert.equal(res.body.participation.status, 'JOINED');

  assert.equal(res.body.groupBuy.status, 'OPEN');
  assert.equal(res.body.groupBuy.reservedQuantity, 2);
  assert.equal(res.body.groupBuy.remainingQuantity, 3);
  assert.equal(res.body.groupBuy.participantCount, 1);
  assert.equal(res.body.groupBuy.fieldsLocked, true);
  assertReservedInvariant(db);
});

test('개설자는 본인 공구에 참여할 수 없다', async (t) => {
  const { owner, join, readGroupBuy, countParticipations } = await setup(t);

  const res = await join(owner, 1);

  assert.equal(res.status, 403);
  assert.equal(res.body.code, 'OWNER_CANNOT_JOIN');
  assert.equal(readGroupBuy().reserved_quantity, 0);
  assert.equal(countParticipations(), 0);
});

test('로그인하지 않으면 참여할 수 없다', async (t) => {
  const { request, groupBuy, countParticipations } = await setup(t);

  const res = await request('POST', `/api/group-buys/${groupBuy.id}/participations`, { body: { quantity: 1 } });

  assert.equal(res.status, 401);
  assert.equal(res.body.code, 'TOKEN_REQUIRED');
  assert.equal(countParticipations(), 0);
});

test('같은 공구에 두 번 참여하면 두 번째는 409이고 수량은 한 번만 반영된다', async (t) => {
  const { db, a, join, readGroupBuy, countParticipations } = await setup(t);

  const first = await join(a, 1);
  const second = await join(a, 1);

  assert.equal(first.status, 201);
  assert.equal(second.status, 409);
  assert.equal(second.body.code, 'ALREADY_JOINED');
  assert.equal(readGroupBuy().reserved_quantity, 1);
  assert.equal(countParticipations(), 1);
  assertReservedInvariant(db);
});

test('1인 최대 수량을 넘게 신청할 수 없다', async (t) => {
  const { a, join, readGroupBuy } = await setup(t);

  const res = await join(a, 3); // 1인 최대 2개

  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'PER_USER_LIMIT_EXCEEDED');
  assert.equal(readGroupBuy().reserved_quantity, 0);
});

test('남은 수량보다 많이 신청하면 409이고 아무것도 바뀌지 않는다', async (t) => {
  const { db, a, b, c, join, readGroupBuy, countParticipations } = await setup(t);
  await join(a, 2);
  await join(b, 2); // 남은 수량 1개

  const res = await join(c, 2);

  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'NOT_ENOUGH_STOCK');
  assert.equal(readGroupBuy().reserved_quantity, 4);
  assert.equal(countParticipations(), 2);
  assertReservedInvariant(db);
});

test('참여 입력 오류는 400, 없는 공구는 404다', async (t) => {
  const { request, a, groupBuy, countParticipations } = await setup(t);
  const path = `/api/group-buys/${groupBuy.id}/participations`;

  for (const [name, body] of [
    ['수량 없음', {}],
    ['0개', { quantity: 0 }],
    ['음수', { quantity: -1 }],
    ['문자열', { quantity: '2' }],
    ['소수', { quantity: 1.5 }],
    ['서버가 정하는 참여자', { quantity: 1, userId: 999 }],
    ['서버가 정하는 상태', { quantity: 1, status: 'CONFIRMED' }]
  ]) {
    const res = await request('POST', path, { token: a.token, body });
    assert.equal(res.status, 400, name);
    assert.equal(res.body.code, 'BAD_INPUT', name);
  }
  assert.equal(countParticipations(), 0);

  const badId = await request('POST', '/api/group-buys/abc/participations', { token: a.token, body: { quantity: 1 } });
  assert.equal(badId.status, 400);
  const missing = await request('POST', '/api/group-buys/999/participations', { token: a.token, body: { quantity: 1 } });
  assert.equal(missing.status, 404);
});

test('모집 중(OPEN)이 아닌 공구에는 참여할 수 없다', async (t) => {
  const { db, a, groupBuy, join, countParticipations } = await setup(t);
  db.prepare("UPDATE group_buys SET status = 'CANCELLED' WHERE id = ?").run(groupBuy.id);

  const res = await join(a, 1);

  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'INVALID_STATE');
  assert.equal(countParticipations(), 0);
});
