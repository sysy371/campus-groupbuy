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
