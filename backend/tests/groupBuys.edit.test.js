import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';

const validInput = () => ({
  title: '생수 2L 6개 묶음',
  description: '학생회관 앞에서 수령',
  unitPrice: 4500,
  targetQuantity: 5,
  maxQuantity: 10,
  maxPerUser: 3
});

/** 개설자, 다른 회원, 공구 하나를 준비한다. */
async function setup(t) {
  const server = await startTestServer(t);
  const owner = await server.createUser('owner01', '개설자');
  const other = await server.createUser('other01', '다른회원');
  const created = await server.request('POST', '/api/group-buys', { token: owner.token, body: validInput() });
  return { ...server, owner, other, groupBuy: created.body };
}

/** 참여 API가 아직 없으므로 참여 기록을 DB에 직접 넣는다. 취소된 기록은 신청 수량에 영향이 없다. */
function insertCancelledParticipation(db, groupBuyId, userId) {
  db.prepare("INSERT INTO participations (group_buy_id, user_id, quantity, status) VALUES (?, ?, 1, 'CANCELLED')")
    .run(groupBuyId, userId);
}

const readRow = (db, id) => db.prepare('SELECT * FROM group_buys WHERE id = ?').get(id);

// ── 수정 ──────────────────────────────────────────────

test('개설자는 참여 기록이 없는 공구의 모든 항목을 수정할 수 있다', async (t) => {
  const { request, owner, groupBuy } = await setup(t);
  const changes = {
    title: '생수 500ml 20개',
    description: '',
    unitPrice: 9000,
    targetQuantity: 2,
    maxQuantity: 4,
    maxPerUser: 2
  };

  const res = await request('PATCH', `/api/group-buys/${groupBuy.id}`, { token: owner.token, body: changes });

  assert.equal(res.status, 200);
  for (const [field, value] of Object.entries(changes)) assert.equal(res.body[field], value, field);
  assert.equal(res.body.remainingQuantity, 4);
  assert.ok(res.body.updatedAt >= groupBuy.updatedAt);
});

test('보낸 항목만 바뀌고 나머지는 그대로다', async (t) => {
  const { request, owner, groupBuy } = await setup(t);

  const res = await request('PATCH', `/api/group-buys/${groupBuy.id}`, { token: owner.token, body: { title: '제목만 변경' } });

  assert.equal(res.status, 200);
  assert.equal(res.body.title, '제목만 변경');
  assert.equal(res.body.description, groupBuy.description);
  assert.equal(res.body.unitPrice, groupBuy.unitPrice);
  assert.equal(res.body.maxQuantity, groupBuy.maxQuantity);
});

test('개설자가 아니면 수정할 수 없다 (403), 로그인하지 않으면 401', async (t) => {
  const { db, request, other, groupBuy } = await setup(t);

  const byOther = await request('PATCH', `/api/group-buys/${groupBuy.id}`, { token: other.token, body: { title: '남의 공구' } });
  assert.equal(byOther.status, 403);
  assert.equal(byOther.body.code, 'FORBIDDEN');

  const anonymous = await request('PATCH', `/api/group-buys/${groupBuy.id}`, { body: { title: '익명' } });
  assert.equal(anonymous.status, 401);

  assert.equal(readRow(db, groupBuy.id).title, groupBuy.title);
});

test('수정 입력 오류는 400, 없는 공구는 404다', async (t) => {
  const { request, owner, groupBuy } = await setup(t);
  const path = `/api/group-buys/${groupBuy.id}`;

  for (const [name, body] of [
    ['빈 본문', {}],
    ['서버가 정하는 상태', { status: 'CLOSED' }],
    ['서버가 정하는 예약 수량', { title: '제목', reservedQuantity: 0 }],
    ['빈 제목', { title: ' ' }],
    ['문자열 가격', { unitPrice: '9000' }],
    // 기존 최대 수량 10과 합쳐서 판단한다.
    ['목표 > 기존 최대', { targetQuantity: 11 }],
    ['1인 최대 > 새 최대', { maxQuantity: 5, maxPerUser: 6 }],
    ['기존 1인 최대 3 > 새 최대 2', { maxQuantity: 2, targetQuantity: 1 }]
  ]) {
    const res = await request('PATCH', path, { token: owner.token, body });
    assert.equal(res.status, 400, name);
    assert.equal(res.body.code, 'BAD_INPUT', name);
  }

  const missing = await request('PATCH', '/api/group-buys/999', { token: owner.token, body: { title: '없음' } });
  assert.equal(missing.status, 404);
});

test('참여 기록이 있으면 (취소된 기록뿐이어도) 가격·수량은 바꿀 수 없다', async (t) => {
  const { db, request, owner, other, groupBuy } = await setup(t);
  insertCancelledParticipation(db, groupBuy.id, other.id);
  const path = `/api/group-buys/${groupBuy.id}`;

  const detail = await request('GET', path);
  assert.equal(detail.body.fieldsLocked, true);

  for (const body of [{ unitPrice: 1000 }, { targetQuantity: 3 }, { maxQuantity: 20 }, { maxPerUser: 1 }, { title: '같이 보냄', unitPrice: 1 }]) {
    const res = await request('PATCH', path, { token: owner.token, body });
    assert.equal(res.status, 409, JSON.stringify(body));
    assert.equal(res.body.code, 'FIELDS_LOCKED', JSON.stringify(body));
  }
  const row = readRow(db, groupBuy.id);
  assert.equal(row.unit_price, 4500);
  assert.equal(row.title, groupBuy.title); // 같이 보낸 제목도 저장되지 않는다.

  // 제목·설명은 바꿀 수 있고, 잠긴 항목도 값이 같으면 통과한다 (폼이 모든 항목을 보내는 경우).
  const res = await request('PATCH', path, {
    token: owner.token,
    body: { ...validInput(), title: '제목 변경', description: '수령 장소 변경' }
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.title, '제목 변경');
  assert.equal(res.body.description, '수령 장소 변경');
});

test('진행 중(OPEN)이 아닌 공구는 수정할 수 없다', async (t) => {
  const { db, request, owner, groupBuy } = await setup(t);
  db.prepare("UPDATE group_buys SET status = 'CANCELLED' WHERE id = ?").run(groupBuy.id);

  const res = await request('PATCH', `/api/group-buys/${groupBuy.id}`, { token: owner.token, body: { title: '변경' } });

  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'INVALID_STATE');
});

// ── 삭제 ──────────────────────────────────────────────

test('개설자는 참여 기록이 없는 공구를 삭제할 수 있다 (204)', async (t) => {
  const { db, request, owner, groupBuy } = await setup(t);

  const res = await request('DELETE', `/api/group-buys/${groupBuy.id}`, { token: owner.token });

  assert.equal(res.status, 204);
  assert.equal(res.body, null);
  assert.equal(readRow(db, groupBuy.id), undefined);
  assert.equal((await request('GET', `/api/group-buys/${groupBuy.id}`)).status, 404);
});

test('개설자가 아니면 삭제할 수 없다 (403), 로그인하지 않으면 401', async (t) => {
  const { db, request, other, groupBuy } = await setup(t);

  const byOther = await request('DELETE', `/api/group-buys/${groupBuy.id}`, { token: other.token });
  assert.equal(byOther.status, 403);
  assert.equal(byOther.body.code, 'FORBIDDEN');

  const anonymous = await request('DELETE', `/api/group-buys/${groupBuy.id}`);
  assert.equal(anonymous.status, 401);

  assert.ok(readRow(db, groupBuy.id));
});

test('참여 기록이 있으면 (취소된 기록뿐이어도) 삭제할 수 없다', async (t) => {
  const { db, request, owner, other, groupBuy } = await setup(t);
  insertCancelledParticipation(db, groupBuy.id, other.id);

  const res = await request('DELETE', `/api/group-buys/${groupBuy.id}`, { token: owner.token });

  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'HAS_PARTICIPATIONS');
  assert.ok(readRow(db, groupBuy.id));
});

test('진행 중(OPEN)이 아닌 공구는 삭제할 수 없고, 없는 공구는 404다', async (t) => {
  const { db, request, owner, groupBuy } = await setup(t);
  db.prepare("UPDATE group_buys SET status = 'FAILED' WHERE id = ?").run(groupBuy.id);

  const res = await request('DELETE', `/api/group-buys/${groupBuy.id}`, { token: owner.token });
  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'INVALID_STATE');
  assert.ok(readRow(db, groupBuy.id));

  const missing = await request('DELETE', '/api/group-buys/999', { token: owner.token });
  assert.equal(missing.status, 404);
});
