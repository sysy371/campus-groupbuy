import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupGroupBuy, assertReservedInvariant } from './helpers.js';

/*
 * 처리 도중 오류 테스트.
 * 트리거로 특정 저장(UPDATE)을 실패하게 만든 뒤, 같은 요청에서 먼저 바뀐 데이터까지
 * 모두 되돌려졌는지(롤백) 확인한다. 실패 원인이 사라지면 같은 요청이 정상 처리되는 것도 확인한다.
 */

/** table의 status가 failingStatus로 바뀌려 하면 저장을 실패시키는 트리거를 만든다. */
function injectFailure(db, table, failingStatus) {
  db.exec(`
    CREATE TRIGGER inject_failure BEFORE UPDATE OF status ON ${table}
    WHEN NEW.status = '${failingStatus}'
    BEGIN SELECT RAISE(ABORT, '테스트용 저장 실패'); END`);
  return () => db.exec('DROP TRIGGER inject_failure');
}

const statusesOf = (db, groupBuyId) =>
  db.prepare('SELECT status FROM participations WHERE group_buy_id = ? ORDER BY id').all(groupBuyId).map((r) => r.status);

/** 500 응답은 서버 로그(console.error)를 남기므로, 테스트 출력이 지저분해지지 않게 가로챈다. */
const silenceServerLog = (t) => t.mock.method(console, 'error', () => {});

function assertInternalError(res) {
  assert.equal(res.status, 500);
  assert.equal(res.body.code, 'INTERNAL_ERROR');
  assert.match(res.body.message, /저장되지 않았습니다/);
}

test('마감 도중 참여 확정이 실패하면 공구 상태 변경도 되돌린다', async (t) => {
  silenceServerLog(t);
  const { db, request, owner, a, b, groupBuy, join, readGroupBuy } = await setupGroupBuy(t);
  await join(a, 2);
  await join(b, 1);
  const removeFailure = injectFailure(db, 'participations', 'CONFIRMED');

  const failed = await request('POST', `/api/group-buys/${groupBuy.id}/close`, { token: owner.token });

  assertInternalError(failed);
  assert.equal(readGroupBuy().status, 'OPEN');      // 먼저 바뀐 공구 상태도 원래대로
  assert.equal(readGroupBuy().closed_at, null);
  assert.deepEqual(statusesOf(db, groupBuy.id), ['JOINED', 'JOINED']);
  assertReservedInvariant(db);

  removeFailure();
  const retried = await request('POST', `/api/group-buys/${groupBuy.id}/close`, { token: owner.token });
  assert.equal(retried.status, 200);
  assert.equal(retried.body.status, 'CLOSED');
});

test('품절 자동 마감 도중 실패하면 마지막 참여와 신청 수량 증가도 되돌린다', async (t) => {
  silenceServerLog(t);
  const { db, a, b, c, groupBuy, join, readGroupBuy, countParticipations } = await setupGroupBuy(t);
  await join(a, 2);
  await join(b, 2);
  const removeFailure = injectFailure(db, 'participations', 'CONFIRMED');

  const failed = await join(c, 1); // 5/5가 되어 자동 마감하려다 실패

  assertInternalError(failed);
  assert.equal(readGroupBuy().status, 'OPEN');
  assert.equal(readGroupBuy().reserved_quantity, 4); // 늘어났던 신청 수량도 원래대로
  assert.equal(countParticipations(), 2);            // 추가됐던 c의 참여도 없음
  assertReservedInvariant(db);

  removeFailure();
  const retried = await join(c, 1);
  assert.equal(retried.status, 201);
  assert.equal(retried.body.groupBuy.status, 'CLOSED');
  assert.deepEqual(statusesOf(db, groupBuy.id), ['CONFIRMED', 'CONFIRMED', 'CONFIRMED']);
});

test('개설 취소나 무산 마감 도중 참여 무효 처리가 실패하면 공구 상태도 되돌린다', async (t) => {
  silenceServerLog(t);
  const { db, request, owner, a, groupBuy, join, readGroupBuy } = await setupGroupBuy(t);
  await join(a, 2); // 목표 3개 미달 → 마감하면 FAILED
  const removeFailure = injectFailure(db, 'participations', 'VOIDED');

  for (const action of ['cancel', 'close']) {
    const res = await request('POST', `/api/group-buys/${groupBuy.id}/${action}`, { token: owner.token });
    assertInternalError(res);
    assert.equal(readGroupBuy().status, 'OPEN', action);
    assert.deepEqual(statusesOf(db, groupBuy.id), ['JOINED'], action);
  }
  assertReservedInvariant(db);

  removeFailure();
  const retried = await request('POST', `/api/group-buys/${groupBuy.id}/cancel`, { token: owner.token });
  assert.equal(retried.body.status, 'CANCELLED');
});

test('마지막 수령 확인 도중 공구 완료 처리가 실패하면 수령 기록도 되돌린다', async (t) => {
  silenceServerLog(t);
  const { db, request, owner, a, b, groupBuy, join, readGroupBuy, readParticipation } = await setupGroupBuy(t);
  const joinedA = await join(a, 2);
  const joinedB = await join(b, 1);
  await request('POST', `/api/group-buys/${groupBuy.id}/close`, { token: owner.token });
  const pickup = (participation) =>
    request('POST', `/api/participations/${participation.id}/pickup`, { token: owner.token });

  await pickup(joinedA.body.participation);
  const removeFailure = injectFailure(db, 'group_buys', 'COMPLETED');

  const failed = await pickup(joinedB.body.participation);

  assertInternalError(failed);
  assert.equal(readParticipation(joinedB.body.participation.id).status, 'CONFIRMED');
  assert.equal(readGroupBuy().status, 'CLOSED');

  removeFailure();
  const retried = await pickup(joinedB.body.participation);
  assert.equal(retried.body.groupBuy.status, 'COMPLETED');
});
