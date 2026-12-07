import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';

const validInput = () => ({
  title: '  생수 2L 6개 묶음  ',
  description: '학생회관 앞에서 수령',
  unitPrice: 4500,
  targetQuantity: 5,
  maxQuantity: 10,
  maxPerUser: 3
});

const countGroupBuys = (db) => db.prepare('SELECT COUNT(*) AS n FROM group_buys').get().n;

test('로그인한 회원은 공구를 개설하고, 개설자가 소유자가 된다', async (t) => {
  const { request, createUser } = await startTestServer(t);
  const owner = await createUser('owner01', '개설자');

  const res = await request('POST', '/api/group-buys', { token: owner.token, body: validInput() });

  assert.equal(res.status, 201);
  assert.equal(res.headers.get('location'), `/api/group-buys/${res.body.id}`);
  assert.equal(res.body.title, '생수 2L 6개 묶음'); // 앞뒤 공백 제거
  assert.equal(res.body.status, 'OPEN');
  assert.equal(res.body.reservedQuantity, 0);
  assert.equal(res.body.remainingQuantity, 10);
  assert.equal(res.body.participantCount, 0);
  assert.equal(res.body.fieldsLocked, false);
  assert.deepEqual(res.body.owner, { id: owner.id, name: '개설자' });
  assert.equal(res.body.closedAt, null);
});

test('설명은 생략할 수 있고, 생략하면 빈 문자열로 저장한다', async (t) => {
  const { request, createUser } = await startTestServer(t);
  const owner = await createUser('owner01');
  const { description, ...withoutDescription } = validInput();

  const res = await request('POST', '/api/group-buys', { token: owner.token, body: withoutDescription });

  assert.equal(res.status, 201);
  assert.equal(res.body.description, '');
});

test('로그인하지 않으면 공구를 개설할 수 없다', async (t) => {
  const { db, request } = await startTestServer(t);

  const res = await request('POST', '/api/group-buys', { body: validInput() });

  assert.equal(res.status, 401);
  assert.equal(res.body.code, 'TOKEN_REQUIRED');
  assert.equal(countGroupBuys(db), 0);
});

test('잘못된 개설 입력은 400으로 거부하고 아무것도 저장하지 않는다', async (t) => {
  const { db, request, createUser } = await startTestServer(t);
  const owner = await createUser('owner01');

  const cases = [
    ['제목 없음', { ...validInput(), title: undefined }],
    ['공백뿐인 제목', { ...validInput(), title: '   ' }],
    ['61자 제목', { ...validInput(), title: '가'.repeat(61) }],
    ['문자열 가격', { ...validInput(), unitPrice: '4500' }],
    ['소수 수량', { ...validInput(), targetQuantity: 1.5 }],
    ['음수 가격', { ...validInput(), unitPrice: -1 }],
    ['0개 목표', { ...validInput(), targetQuantity: 0 }],
    ['목표 > 최대', { ...validInput(), targetQuantity: 11, maxQuantity: 10 }],
    ['1인 최대 > 최대', { ...validInput(), maxPerUser: 11, maxQuantity: 10 }],
    ['서버가 정하는 상태', { ...validInput(), status: 'CLOSED' }],
    ['서버가 정하는 예약 수량', { ...validInput(), reservedQuantity: 3 }],
    ['서버가 정하는 개설자', { ...validInput(), ownerId: 999 }]
  ];

  for (const [name, body] of cases) {
    const res = await request('POST', '/api/group-buys', { token: owner.token, body });
    assert.equal(res.status, 400, name);
    assert.equal(res.body.code, 'BAD_INPUT', name);
  }

  const arrayBody = await request('POST', '/api/group-buys', { token: owner.token, body: [validInput()] });
  assert.equal(arrayBody.status, 400);

  assert.equal(countGroupBuys(db), 0);
});

test('공구 상세는 로그인 없이 볼 수 있다', async (t) => {
  const { request, createUser } = await startTestServer(t);
  const owner = await createUser('owner01', '개설자');
  const created = await request('POST', '/api/group-buys', { token: owner.token, body: validInput() });

  const res = await request('GET', `/api/group-buys/${created.body.id}`);

  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { ...created.body, myParticipation: null });
});

test('공구 목록은 로그인 없이 최신 개설 순으로 볼 수 있다', async (t) => {
  const { request, createUser } = await startTestServer(t);

  const empty = await request('GET', '/api/group-buys');
  assert.equal(empty.status, 200);
  assert.deepEqual(empty.body, []);

  const owner = await createUser('owner01');
  for (const title of ['첫 공구', '둘째 공구', '셋째 공구']) {
    await request('POST', '/api/group-buys', { token: owner.token, body: { ...validInput(), title } });
  }

  const res = await request('GET', '/api/group-buys');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.map((g) => g.title), ['셋째 공구', '둘째 공구', '첫 공구']);
});

test('공구 목록은 status로 거를 수 있고, 모르는 상태는 400이다', async (t) => {
  const { db, request, createUser } = await startTestServer(t);
  const owner = await createUser('owner01');
  const open = await request('POST', '/api/group-buys', { token: owner.token, body: { ...validInput(), title: '진행 중' } });
  const cancelled = await request('POST', '/api/group-buys', { token: owner.token, body: { ...validInput(), title: '취소됨' } });
  // 취소 API는 아직 없으므로 DB에서 상태만 바꿔 둔다.
  db.prepare("UPDATE group_buys SET status = 'CANCELLED' WHERE id = ?").run(cancelled.body.id);

  const openList = await request('GET', '/api/group-buys?status=OPEN');
  assert.deepEqual(openList.body.map((g) => g.id), [open.body.id]);

  const cancelledList = await request('GET', '/api/group-buys?status=CANCELLED');
  assert.deepEqual(cancelledList.body.map((g) => g.id), [cancelled.body.id]);

  for (const query of ['status=open', 'status=DONE', 'status=OPEN&status=CLOSED', 'status=']) {
    const res = await request('GET', `/api/group-buys?${query}`);
    assert.equal(res.status, 400, query);
    assert.equal(res.body.code, 'BAD_INPUT', query);
  }
});

test('참여자 수는 신청 수량과 같은 기준으로, 본인이 취소한 참여만 빼고 센다', async (t) => {
  const { db, request, createUser } = await startTestServer(t);
  const owner = await createUser('owner01');
  const [a, b, c] = [await createUser('member_a'), await createUser('member_b'), await createUser('member_c')];
  const created = await request('POST', '/api/group-buys', { token: owner.token, body: validInput() });
  const id = created.body.id;

  // 무산된 공구: a(1개)·b(2개)는 VOIDED, c는 무산 전에 직접 취소했다.
  const insert = db.prepare('INSERT INTO participations (group_buy_id, user_id, quantity, status) VALUES (?, ?, ?, ?)');
  insert.run(id, a.id, 1, 'VOIDED');
  insert.run(id, b.id, 2, 'VOIDED');
  insert.run(id, c.id, 1, 'CANCELLED');
  db.prepare("UPDATE group_buys SET status = 'FAILED', reserved_quantity = 3 WHERE id = ?").run(id);

  const res = await request('GET', `/api/group-buys/${id}`);

  assert.equal(res.body.status, 'FAILED');
  assert.equal(res.body.reservedQuantity, 3);
  assert.equal(res.body.participantCount, 2);
});

test('없는 공구는 404, 형식이 틀린 ID는 400이다', async (t) => {
  const { request } = await startTestServer(t);

  const missing = await request('GET', '/api/group-buys/999');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.code, 'NOT_FOUND');

  for (const badId of ['abc', '0', '1.5', '-1']) {
    const res = await request('GET', `/api/group-buys/${badId}`);
    assert.equal(res.status, 400, badId);
    assert.equal(res.body.code, 'BAD_INPUT', badId);
  }
});
