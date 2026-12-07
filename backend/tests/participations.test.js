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

// ── 수량 변경 ─────────────────────────────────────────

const changeQuantity = (request, user, participationId, quantity) =>
  request('PATCH', `/api/participations/${participationId}`, { token: user.token, body: { quantity } });

test('참여자는 수량을 늘리거나 줄일 수 있고, 신청 수량이 같이 바뀐다', async (t) => {
  const { db, request, a, b, join, readGroupBuy } = await setup(t);
  const joined = await join(a, 1);
  await join(b, 1);
  const id = joined.body.participation.id;

  const up = await changeQuantity(request, a, id, 2);
  assert.equal(up.status, 200);
  assert.equal(up.body.participation.quantity, 2);
  assert.equal(up.body.groupBuy.reservedQuantity, 3);

  const down = await changeQuantity(request, a, id, 1);
  assert.equal(down.status, 200);
  assert.equal(down.body.participation.quantity, 1);
  assert.equal(readGroupBuy().reserved_quantity, 2);

  const same = await changeQuantity(request, a, id, 1);
  assert.equal(same.status, 200);
  assert.equal(readGroupBuy().reserved_quantity, 2);
  assertReservedInvariant(db);
});

test('다른 사람의 참여는 수량을 바꿀 수 없다 (개설자 포함)', async (t) => {
  const { db, request, owner, a, b, join } = await setup(t);
  const joined = await join(a, 1);
  const id = joined.body.participation.id;

  for (const user of [b, owner]) {
    const res = await changeQuantity(request, user, id, 2);
    assert.equal(res.status, 403, user.username);
    assert.equal(res.body.code, 'FORBIDDEN', user.username);
  }
  assert.equal(db.prepare('SELECT quantity FROM participations WHERE id = ?').get(id).quantity, 1);
});

test('수량 변경도 1인 최대와 남은 수량을 넘을 수 없다', async (t) => {
  const { db, request, owner, a, b, join } = await setup(t);
  // 최대 4개, 1인 최대 3개인 공구에 a 1개, b 2개 → 남은 수량 1개
  const other = await request('POST', '/api/group-buys', {
    token: owner.token,
    body: { ...groupBuyInput, targetQuantity: 2, maxQuantity: 4, maxPerUser: 3 }
  });
  const joined = await join(a, 1, other.body.id);
  await join(b, 2, other.body.id);
  const id = joined.body.participation.id;

  const overLimit = await changeQuantity(request, a, id, 4);
  assert.equal(overLimit.status, 409);
  assert.equal(overLimit.body.code, 'PER_USER_LIMIT_EXCEEDED');

  const overStock = await changeQuantity(request, a, id, 3); // 2개를 늘려야 하지만 1개만 남음
  assert.equal(overStock.status, 409);
  assert.equal(overStock.body.code, 'NOT_ENOUGH_STOCK');

  assert.equal(db.prepare('SELECT quantity FROM participations WHERE id = ?').get(id).quantity, 1);
  assertReservedInvariant(db);
});

test('수량 변경 입력 오류는 400, 없는 참여는 404, 진행 중이 아닌 참여는 409다', async (t) => {
  const { db, request, a, join } = await setup(t);
  const joined = await join(a, 1);
  const id = joined.body.participation.id;

  for (const body of [{}, { quantity: 0 }, { quantity: '2' }, { quantity: 2, status: 'JOINED' }]) {
    const res = await request('PATCH', `/api/participations/${id}`, { token: a.token, body });
    assert.equal(res.status, 400, JSON.stringify(body));
  }
  assert.equal((await changeQuantity(request, a, 'abc', 1)).status, 400);
  assert.equal((await changeQuantity(request, a, 999, 1)).status, 404);

  db.prepare("UPDATE participations SET status = 'CANCELLED' WHERE id = ?").run(id);
  db.prepare('UPDATE group_buys SET reserved_quantity = 0').run();
  const cancelled = await changeQuantity(request, a, id, 2);
  assert.equal(cancelled.status, 409);
  assert.equal(cancelled.body.code, 'INVALID_STATE');
  assertReservedInvariant(db);
});

// ── 참여 취소 ─────────────────────────────────────────

const cancelParticipation = (request, user, participationId) =>
  request('POST', `/api/participations/${participationId}/cancel`, { token: user.token });

test('참여자는 참여를 취소할 수 있고, 신청 수량이 그만큼 줄어든다', async (t) => {
  const { db, request, a, b, join } = await setup(t);
  const joined = await join(a, 2);
  await join(b, 1);

  const res = await cancelParticipation(request, a, joined.body.participation.id);

  assert.equal(res.status, 200);
  assert.equal(res.body.participation.status, 'CANCELLED');
  assert.equal(res.body.groupBuy.reservedQuantity, 1);
  assert.equal(res.body.groupBuy.participantCount, 1);
  assertReservedInvariant(db);
});

test('같은 참여를 두 번 취소하면 두 번째는 409이고 수량은 한 번만 줄어든다', async (t) => {
  const { db, request, a, join, readGroupBuy } = await setup(t);
  const joined = await join(a, 2);
  const id = joined.body.participation.id;

  const first = await cancelParticipation(request, a, id);
  const second = await cancelParticipation(request, a, id);

  assert.equal(first.status, 200);
  assert.equal(second.status, 409);
  assert.equal(second.body.code, 'INVALID_STATE');
  assert.equal(readGroupBuy().reserved_quantity, 0);
  assertReservedInvariant(db);
});

test('다른 사람의 참여는 취소할 수 없다 (개설자 포함)', async (t) => {
  const { db, request, owner, a, b, join } = await setup(t);
  const joined = await join(a, 1);
  const id = joined.body.participation.id;

  for (const user of [b, owner]) {
    const res = await cancelParticipation(request, user, id);
    assert.equal(res.status, 403, user.username);
    assert.equal(res.body.code, 'FORBIDDEN', user.username);
  }
  assert.equal(db.prepare('SELECT status FROM participations WHERE id = ?').get(id).status, 'JOINED');

  const anonymous = await request('POST', `/api/participations/${id}/cancel`);
  assert.equal(anonymous.status, 401);
});

test('취소한 뒤 다시 참여할 수 있고, 모두 취소해도 가격·수량 잠금은 유지된다', async (t) => {
  const { db, request, a, groupBuy, join, countParticipations } = await setup(t);
  const first = await join(a, 1);
  await cancelParticipation(request, a, first.body.participation.id);

  const detail = await request('GET', `/api/group-buys/${groupBuy.id}`);
  assert.equal(detail.body.reservedQuantity, 0);
  assert.equal(detail.body.fieldsLocked, true);

  const again = await join(a, 2);
  assert.equal(again.status, 201);
  assert.notEqual(again.body.participation.id, first.body.participation.id);
  assert.equal(again.body.groupBuy.reservedQuantity, 2);
  assert.equal(countParticipations(), 2);
  assertReservedInvariant(db);
});

test('취소 요청에 본문 필드를 보내면 400이다', async (t) => {
  const { request, a, join } = await setup(t);
  const joined = await join(a, 1);

  const res = await request('POST', `/api/participations/${joined.body.participation.id}/cancel`, {
    token: a.token,
    body: { status: 'CANCELLED' }
  });

  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'BAD_INPUT');
});
