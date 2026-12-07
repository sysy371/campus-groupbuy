import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupGroupBuy, assertReservedInvariant } from './helpers.js';

// 공구: 목표 3개, 최대 5개, 1인 최대 2개 (helpers.js의 GROUP_BUY_INPUT)

const statusesOf = (db, groupBuyId) =>
  db.prepare('SELECT status FROM participations WHERE group_buy_id = ? ORDER BY id').all(groupBuyId).map((r) => r.status);

// ── 마감 ──────────────────────────────────────────────

test('목표를 채운 공구를 마감하면 CLOSED가 되고 진행 중인 참여는 모두 CONFIRMED가 된다', async (t) => {
  const { db, request, owner, a, b, c, groupBuy, join, cancelParticipation } = await setupGroupBuy(t);
  await join(a, 2);
  await join(b, 1);
  const cancelled = await join(c, 1);
  await cancelParticipation(c, cancelled.body.participation.id); // 취소한 참여는 그대로 CANCELLED

  const res = await request('POST', `/api/group-buys/${groupBuy.id}/close`, { token: owner.token });

  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'CLOSED');
  assert.equal(res.body.reservedQuantity, 3);
  assert.ok(res.body.closedAt);
  assert.deepEqual(statusesOf(db, groupBuy.id), ['CONFIRMED', 'CONFIRMED', 'CANCELLED']);
  assertReservedInvariant(db);
});

test('목표에 못 미친 공구를 마감하면 FAILED가 되고, 참여는 VOIDED, 신청 수량은 마감 당시 값으로 남는다', async (t) => {
  const { db, request, owner, a, groupBuy, join } = await setupGroupBuy(t);
  await join(a, 2); // 목표 3개 중 2개

  const res = await request('POST', `/api/group-buys/${groupBuy.id}/close`, { token: owner.token });

  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'FAILED');
  assert.equal(res.body.reservedQuantity, 2);
  assert.equal(res.body.participantCount, 1);
  assert.deepEqual(statusesOf(db, groupBuy.id), ['VOIDED']);
  assertReservedInvariant(db);
});

test('참여가 하나도 없는 공구를 마감하면 FAILED다', async (t) => {
  const { request, owner, groupBuy } = await setupGroupBuy(t);

  const res = await request('POST', `/api/group-buys/${groupBuy.id}/close`, { token: owner.token });

  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'FAILED');
});

test('개설자가 아니면 마감할 수 없다 (403), 로그인하지 않으면 401', async (t) => {
  const { db, request, a, groupBuy, join, readGroupBuy } = await setupGroupBuy(t);
  await join(a, 2);

  const byMember = await request('POST', `/api/group-buys/${groupBuy.id}/close`, { token: a.token });
  assert.equal(byMember.status, 403);
  assert.equal(byMember.body.code, 'FORBIDDEN');

  const anonymous = await request('POST', `/api/group-buys/${groupBuy.id}/close`);
  assert.equal(anonymous.status, 401);

  assert.equal(readGroupBuy().status, 'OPEN');
  assert.deepEqual(statusesOf(db, groupBuy.id), ['JOINED']);
});

test('마감을 두 번 하면 두 번째는 409이고 결과는 바뀌지 않는다', async (t) => {
  const { request, owner, a, b, groupBuy, join, readGroupBuy } = await setupGroupBuy(t);
  await join(a, 2);
  await join(b, 1);

  const first = await request('POST', `/api/group-buys/${groupBuy.id}/close`, { token: owner.token });
  const second = await request('POST', `/api/group-buys/${groupBuy.id}/close`, { token: owner.token });

  assert.equal(first.status, 200);
  assert.equal(second.status, 409);
  assert.equal(second.body.code, 'INVALID_STATE');
  assert.equal(readGroupBuy().status, 'CLOSED');
  assert.equal(readGroupBuy().closed_at, first.body.closedAt);
});

test('마감된 공구에는 참여·수량 변경·참여 취소·공구 수정을 할 수 없다', async (t) => {
  const { db, request, owner, a, b, c, groupBuy, join, changeQuantity, cancelParticipation } = await setupGroupBuy(t);
  const joinedA = await join(a, 1);
  await join(b, 2);
  await request('POST', `/api/group-buys/${groupBuy.id}/close`, { token: owner.token });
  const id = joinedA.body.participation.id;

  for (const [name, res] of [
    ['참여', await join(c, 1)],
    ['수량 변경', await changeQuantity(a, id, 2)],
    ['참여 취소', await cancelParticipation(a, id)],
    ['공구 수정', await request('PATCH', `/api/group-buys/${groupBuy.id}`, { token: owner.token, body: { title: '변경' } })]
  ]) {
    assert.equal(res.status, 409, name);
    assert.equal(res.body.code, 'INVALID_STATE', name);
  }
  assert.deepEqual(statusesOf(db, groupBuy.id), ['CONFIRMED', 'CONFIRMED']);
  assertReservedInvariant(db);
});

test('마감 요청에 본문 필드를 보내면 400이다', async (t) => {
  const { request, owner, groupBuy, readGroupBuy } = await setupGroupBuy(t);

  const res = await request('POST', `/api/group-buys/${groupBuy.id}/close`, { token: owner.token, body: { status: 'CLOSED' } });

  assert.equal(res.status, 400);
  assert.equal(readGroupBuy().status, 'OPEN');
});

// ── 개설 취소 ─────────────────────────────────────────

test('개설자가 공구를 취소하면 CANCELLED가 되고 진행 중인 참여는 모두 VOIDED가 된다', async (t) => {
  const { db, request, owner, a, b, groupBuy, join } = await setupGroupBuy(t);
  await join(a, 2);
  await join(b, 2); // 목표를 넘었어도 취소할 수 있다.

  const res = await request('POST', `/api/group-buys/${groupBuy.id}/cancel`, { token: owner.token });

  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'CANCELLED');
  assert.equal(res.body.reservedQuantity, 4);
  assert.ok(res.body.closedAt);
  assert.deepEqual(statusesOf(db, groupBuy.id), ['VOIDED', 'VOIDED']);
  assertReservedInvariant(db);
});

test('참여 기록이 있어 삭제할 수 없는 공구도 개설 취소는 할 수 있다', async (t) => {
  const { request, owner, a, groupBuy, join, readGroupBuy } = await setupGroupBuy(t);
  await join(a, 1);

  const deleted = await request('DELETE', `/api/group-buys/${groupBuy.id}`, { token: owner.token });
  assert.equal(deleted.body.code, 'HAS_PARTICIPATIONS');

  const cancelled = await request('POST', `/api/group-buys/${groupBuy.id}/cancel`, { token: owner.token });
  assert.equal(cancelled.status, 200);
  assert.equal(readGroupBuy().status, 'CANCELLED');
});

test('개설자가 아니면 공구를 취소할 수 없고, 이미 끝난 공구는 취소할 수 없다', async (t) => {
  const { db, request, owner, a, groupBuy, join, readGroupBuy } = await setupGroupBuy(t);
  await join(a, 1);

  const byMember = await request('POST', `/api/group-buys/${groupBuy.id}/cancel`, { token: a.token });
  assert.equal(byMember.status, 403);
  assert.equal(byMember.body.code, 'FORBIDDEN');
  assert.equal(readGroupBuy().status, 'OPEN');

  await request('POST', `/api/group-buys/${groupBuy.id}/close`, { token: owner.token }); // 목표 미달 → FAILED
  const afterClose = await request('POST', `/api/group-buys/${groupBuy.id}/cancel`, { token: owner.token });
  assert.equal(afterClose.status, 409);
  assert.equal(afterClose.body.code, 'INVALID_STATE');
  assert.equal(readGroupBuy().status, 'FAILED');
  assert.deepEqual(statusesOf(db, groupBuy.id), ['VOIDED']);
});

// ── 품절 자동 마감 ────────────────────────────────────

test('마지막 남은 수량을 신청하면 같은 요청 안에서 공구가 CLOSED가 되고 참여 전원이 CONFIRMED가 된다', async (t) => {
  const { db, a, b, c, groupBuy, join } = await setupGroupBuy(t);
  await join(a, 2);
  await join(b, 2);

  const res = await join(c, 1); // 5/5

  assert.equal(res.status, 201);
  assert.equal(res.body.groupBuy.status, 'CLOSED');
  assert.equal(res.body.groupBuy.remainingQuantity, 0);
  assert.ok(res.body.groupBuy.closedAt);
  assert.equal(res.body.participation.status, 'CONFIRMED');
  assert.deepEqual(statusesOf(db, groupBuy.id), ['CONFIRMED', 'CONFIRMED', 'CONFIRMED']);
  assertReservedInvariant(db);
});

test('수량 변경으로 최대 수량에 닿아도 자동 마감된다', async (t) => {
  const { db, a, b, c, groupBuy, join, changeQuantity } = await setupGroupBuy(t);
  await join(a, 2);
  const joinedB = await join(b, 1);
  await join(c, 1); // 4/5

  const res = await changeQuantity(b, joinedB.body.participation.id, 2); // 5/5

  assert.equal(res.status, 200);
  assert.equal(res.body.groupBuy.status, 'CLOSED');
  assert.deepEqual(statusesOf(db, groupBuy.id), ['CONFIRMED', 'CONFIRMED', 'CONFIRMED']);
  assertReservedInvariant(db);
});

test('목표를 넘었어도 품절 전에는 자동 마감하지 않는다', async (t) => {
  const { a, b, join, readGroupBuy } = await setupGroupBuy(t);
  await join(a, 2);
  const res = await join(b, 2); // 4/5, 목표 3 달성

  assert.equal(res.body.groupBuy.status, 'OPEN');
  assert.equal(readGroupBuy().status, 'OPEN');
});

test('자동 마감된 뒤에는 다른 회원이 참여할 수 없다', async (t) => {
  const { createUser, a, b, c, join } = await setupGroupBuy(t);
  await join(a, 2);
  await join(b, 2);
  await join(c, 1);
  const d = await createUser('member_d');

  const res = await join(d, 1);

  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'INVALID_STATE');
});

// ── 수령 확인 ─────────────────────────────────────────

const pickup = (request, user, participationId) =>
  request('POST', `/api/participations/${participationId}/pickup`, { token: user.token });

test('개설자가 확정된 참여를 수령 확인하고, 마지막 참여까지 수령하면 공구가 COMPLETED가 된다', async (t) => {
  const { db, request, owner, a, b, groupBuy, join, readGroupBuy } = await setupGroupBuy(t);
  const joinedA = await join(a, 2);
  const joinedB = await join(b, 1);
  await request('POST', `/api/group-buys/${groupBuy.id}/close`, { token: owner.token });

  const first = await pickup(request, owner, joinedA.body.participation.id);
  assert.equal(first.status, 200);
  assert.equal(first.body.participation.status, 'RECEIVED');
  assert.equal(first.body.groupBuy.status, 'CLOSED'); // 아직 b가 남음

  const last = await pickup(request, owner, joinedB.body.participation.id);
  assert.equal(last.status, 200);
  assert.equal(last.body.groupBuy.status, 'COMPLETED');
  assert.equal(readGroupBuy().status, 'COMPLETED');
  assert.deepEqual(statusesOf(db, groupBuy.id), ['RECEIVED', 'RECEIVED']);
  assertReservedInvariant(db);
});

test('같은 참여를 두 번 수령 확인하면 두 번째는 409다', async (t) => {
  const { request, owner, a, b, groupBuy, join } = await setupGroupBuy(t);
  const joinedA = await join(a, 2);
  await join(b, 1);
  await request('POST', `/api/group-buys/${groupBuy.id}/close`, { token: owner.token });

  const first = await pickup(request, owner, joinedA.body.participation.id);
  const second = await pickup(request, owner, joinedA.body.participation.id);

  assert.equal(first.status, 200);
  assert.equal(second.status, 409);
  assert.equal(second.body.code, 'INVALID_STATE');
});

test('개설자가 아니면 (참여자 본인도) 수령 확인을 할 수 없다', async (t) => {
  const { request, owner, a, b, groupBuy, join, readParticipation } = await setupGroupBuy(t);
  const joinedA = await join(a, 2);
  await join(b, 1);
  await request('POST', `/api/group-buys/${groupBuy.id}/close`, { token: owner.token });
  const id = joinedA.body.participation.id;

  for (const user of [a, b]) {
    const res = await pickup(request, user, id);
    assert.equal(res.status, 403, user.username);
    assert.equal(res.body.code, 'FORBIDDEN', user.username);
  }
  assert.equal(readParticipation(id).status, 'CONFIRMED');
});

test('마감 전이거나 무산된 공구의 참여는 수령 확인할 수 없다', async (t) => {
  const { request, owner, a, groupBuy, join, readParticipation } = await setupGroupBuy(t);
  const joinedA = await join(a, 2);
  const id = joinedA.body.participation.id;

  const beforeClose = await pickup(request, owner, id);
  assert.equal(beforeClose.status, 409);
  assert.equal(beforeClose.body.code, 'INVALID_STATE');

  await request('POST', `/api/group-buys/${groupBuy.id}/close`, { token: owner.token }); // 2/3 → FAILED
  const afterFail = await pickup(request, owner, id);
  assert.equal(afterFail.status, 409);
  assert.equal(readParticipation(id).status, 'VOIDED');

  assert.equal((await pickup(request, owner, 999)).status, 404);
});
