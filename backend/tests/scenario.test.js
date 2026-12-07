import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupGroupBuy, assertReservedInvariant } from './helpers.js';

// 설계 문서 9장의 대표 시나리오: 개설 → 3명 참여 → 마감(목표 달성) → 수령 확인 → 완료
test('정상 처리: 개설부터 모든 참여자 수령까지 한 번에 진행한다', async (t) => {
  const { db, request, owner, a, b, c, groupBuy, join, changeQuantity } = await setupGroupBuy(t);
  const path = `/api/group-buys/${groupBuy.id}`;
  assert.equal(groupBuy.status, 'OPEN');

  // 1) 세 명이 참여하고, 한 명은 수량을 바꾼다. (목표 3, 최대 5)
  const joinedA = await join(a, 1);
  const joinedB = await join(b, 1);
  const joinedC = await join(c, 1);
  await changeQuantity(a, joinedA.body.participation.id, 2);
  let detail = await request('GET', path, { token: a.token });
  assert.equal(detail.body.status, 'OPEN');
  assert.equal(detail.body.reservedQuantity, 4);
  assert.equal(detail.body.participantCount, 3);
  assert.equal(detail.body.myParticipation.quantity, 2);

  // 2) 개설자가 참여자 목록을 확인하고 마감한다.
  const participants = await request('GET', `${path}/participations`, { token: owner.token });
  assert.deepEqual(participants.body.map((p) => [p.user.name, p.quantity]), [['참여자A', 2], ['참여자B', 1], ['참여자C', 1]]);
  const closed = await request('POST', `${path}/close`, { token: owner.token });
  assert.equal(closed.body.status, 'CLOSED');

  // 3) 참여자는 내 참여에서 구매 확정을 확인한다.
  const mine = await request('GET', '/api/me/participations', { token: a.token });
  assert.equal(mine.body[0].participation.status, 'CONFIRMED');

  // 4) 개설자가 세 명 모두 수령 확인하면 공구가 완료된다.
  for (const joined of [joinedA, joinedB, joinedC]) {
    const res = await request('POST', `/api/participations/${joined.body.participation.id}/pickup`, { token: owner.token });
    assert.equal(res.status, 200);
  }
  detail = await request('GET', path);
  assert.equal(detail.body.status, 'COMPLETED');
  assert.equal(detail.body.reservedQuantity, 4);

  const completed = await request('GET', '/api/group-buys?status=COMPLETED');
  assert.deepEqual(completed.body.map((g) => g.id), [groupBuy.id]);
  const statuses = db.prepare('SELECT status FROM participations WHERE group_buy_id = ?').all(groupBuy.id);
  assert.deepEqual(statuses.map((s) => s.status), ['RECEIVED', 'RECEIVED', 'RECEIVED']);
  assertReservedInvariant(db);
});
