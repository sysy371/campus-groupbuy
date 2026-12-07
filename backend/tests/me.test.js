import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GROUP_BUY_INPUT, setupGroupBuy } from './helpers.js';

test('내 참여 목록은 취소한 참여까지 최신 순으로, 공구 정보와 함께 보여 준다', async (t) => {
  const { request, owner, a, b, groupBuy, join, cancelParticipation } = await setupGroupBuy(t);
  const second = await request('POST', '/api/group-buys', { token: owner.token, body: { ...GROUP_BUY_INPUT, title: '두 번째 공구' } });
  const first = await join(a, 1);
  await cancelParticipation(a, first.body.participation.id);
  await join(a, 2, second.body.id);
  await join(b, 1); // 다른 사람의 참여는 보이지 않는다.

  const res = await request('GET', '/api/me/participations', { token: a.token });

  assert.equal(res.status, 200);
  assert.deepEqual(
    res.body.map(({ participation, groupBuy: g }) => [g.title, participation.quantity, participation.status]),
    [['두 번째 공구', 2, 'JOINED'], [groupBuy.title, 1, 'CANCELLED']]
  );
  assert.equal(res.body[0].groupBuy.unitPrice, GROUP_BUY_INPUT.unitPrice);
});

test('내가 연 공구 목록은 내 공구만 상태와 상관없이 최신 순으로 보여 준다', async (t) => {
  const { request, owner, a, groupBuy } = await setupGroupBuy(t);
  const second = await request('POST', '/api/group-buys', { token: owner.token, body: { ...GROUP_BUY_INPUT, title: '두 번째 공구' } });
  await request('POST', `/api/group-buys/${groupBuy.id}/cancel`, { token: owner.token });
  await request('POST', '/api/group-buys', { token: a.token, body: { ...GROUP_BUY_INPUT, title: '다른 사람 공구' } });

  const res = await request('GET', '/api/me/group-buys', { token: owner.token });

  assert.equal(res.status, 200);
  assert.deepEqual(res.body.map((g) => [g.id, g.status]), [[second.body.id, 'OPEN'], [groupBuy.id, 'CANCELLED']]);
});

test('내 목록은 로그인해야 볼 수 있고, 아무것도 없으면 빈 배열이다', async (t) => {
  const { request, c } = await setupGroupBuy(t);

  for (const path of ['/api/me/participations', '/api/me/group-buys']) {
    assert.equal((await request('GET', path)).status, 401, path);
    const empty = await request('GET', path, { token: c.token });
    assert.equal(empty.status, 200, path);
    assert.deepEqual(empty.body, [], path);
  }
});

test('공구 상세에는 로그인한 사용자의 가장 최근 참여가 함께 나온다', async (t) => {
  const { request, a, b, groupBuy, join, cancelParticipation } = await setupGroupBuy(t);
  const path = `/api/group-buys/${groupBuy.id}`;
  const first = await join(a, 1);

  const joined = await request('GET', path, { token: a.token });
  assert.equal(joined.body.myParticipation.id, first.body.participation.id);
  assert.equal(joined.body.myParticipation.status, 'JOINED');

  await cancelParticipation(a, first.body.participation.id);
  const cancelled = await request('GET', path, { token: a.token });
  assert.equal(cancelled.body.myParticipation.status, 'CANCELLED');

  const again = await join(a, 2);
  const rejoined = await request('GET', path, { token: a.token });
  assert.equal(rejoined.body.myParticipation.id, again.body.participation.id);
  assert.equal(rejoined.body.myParticipation.quantity, 2);

  // 참여하지 않은 회원과 로그인하지 않은 사용자는 null
  assert.equal((await request('GET', path, { token: b.token })).body.myParticipation, null);
  assert.equal((await request('GET', path)).body.myParticipation, null);
});

test('공구 상세에 잘못된 토큰을 보내면 401이다 (화면이 로그아웃 처리할 수 있게)', async (t) => {
  const { request, groupBuy } = await setupGroupBuy(t);

  const res = await request('GET', `/api/group-buys/${groupBuy.id}`, { token: 'not-a-jwt' });

  assert.equal(res.status, 401);
  assert.equal(res.body.code, 'INVALID_TOKEN');
});
