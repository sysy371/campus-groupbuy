import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { Worker } from 'node:worker_threads';
import { GROUP_BUY_INPUT, startTestServer, createRequester, assertReservedInvariant } from './helpers.js';

/*
 * 동시 요청 테스트.
 * 한 서버 안에서는 요청이 하나씩 처리되므로, 같은 DB 파일을 각자의 연결로 여는 서버 3개를
 * 별도 스레드에 더 띄워 요청을 나눠 보낸다. 서로 다른 연결이 같은 공구의 남은 수량을
 * 동시에 차지하려 할 때도 BEGIN IMMEDIATE와 조건부 UPDATE가 초과 판매를 막는지 확인한다.
 */

/** 같은 DB와 서명 키를 쓰는 서버를 별도 스레드에 띄우고, 그 서버로 보내는 요청 함수를 돌려준다. */
async function startWorkerServer({ dbPath, jwtSecret }) {
  const worker = new Worker(new URL('./support/serverWorker.js', import.meta.url), { workerData: { dbPath, jwtSecret } });
  worker.unref(); // 정리 도중 문제가 생겨도 스레드 때문에 테스트 프로세스가 멈추지 않게 한다.
  const [{ port }] = await once(worker, 'message');
  return {
    request: createRequester(`http://127.0.0.1:${port}`),
    async stop() {
      worker.postMessage('close');
      await once(worker, 'exit');
    }
  };
}

/** 서버 4개(테스트 서버 + 스레드 3개)를 준비한다. 끝나면 스레드 서버를 먼저 닫고 DB를 지운다. */
async function setupServers(t) {
  const main = await startTestServer(t);
  const workers = await Promise.all([1, 2, 3].map(() => startWorkerServer(main)));
  main.addCleanup(() => Promise.all(workers.map((w) => w.stop())));
  return { main, requesters: [main.request, ...workers.map((w) => w.request)] };
}

test('여러 연결에서 동시에 참여해도 최대 수량을 넘지 않고, 품절 순간 자동 마감된다', async (t) => {
  const { main, requesters } = await setupServers(t);
  const owner = await main.createUser('owner01');
  const created = await main.request('POST', '/api/group-buys', {
    token: owner.token,
    body: { ...GROUP_BUY_INPUT, targetQuantity: 5, maxQuantity: 10, maxPerUser: 2 }
  });
  const groupBuyId = created.body.id;
  const members = [];
  for (let i = 1; i <= 12; i++) members.push(await main.createUser(`member_${i}`));

  // 12명 × 2개 = 24개를 동시에 신청 (최대 10개)
  const results = await Promise.all(members.map((member, i) =>
    requesters[i % requesters.length]('POST', `/api/group-buys/${groupBuyId}/participations`, {
      token: member.token,
      body: { quantity: 2 }
    })
  ));

  const succeeded = results.filter((r) => r.status === 201);
  const rejected = results.filter((r) => r.status === 409);
  assert.equal(succeeded.length + rejected.length, members.length, '201과 409 말고 다른 응답(500 등)이 없어야 한다');
  assert.equal(succeeded.length, 5);
  for (const r of rejected) assert.ok(['NOT_ENOUGH_STOCK', 'INVALID_STATE'].includes(r.body.code), r.body.code);

  const row = main.db.prepare('SELECT reserved_quantity, status FROM group_buys WHERE id = ?').get(groupBuyId);
  assert.equal(row.reserved_quantity, 10);
  assert.equal(row.status, 'CLOSED');
  const statuses = main.db.prepare('SELECT status FROM participations WHERE group_buy_id = ?').all(groupBuyId);
  assert.deepEqual(statuses.map((s) => s.status), Array(5).fill('CONFIRMED'));
  assertReservedInvariant(main.db);
});

test('같은 사람이 같은 참여를 여러 연결로 동시에 보내도 한 번만 처리된다', async (t) => {
  const { main, requesters } = await setupServers(t);
  const owner = await main.createUser('owner01');
  const member = await main.createUser('member_1');
  const created = await main.request('POST', '/api/group-buys', { token: owner.token, body: GROUP_BUY_INPUT });

  const results = await Promise.all(requesters.map((request) =>
    request('POST', `/api/group-buys/${created.body.id}/participations`, { token: member.token, body: { quantity: 1 } })
  ));

  assert.equal(results.filter((r) => r.status === 201).length, 1);
  assert.deepEqual(results.filter((r) => r.status !== 201).map((r) => r.body.code), Array(3).fill('ALREADY_JOINED'));
  const row = main.db.prepare('SELECT reserved_quantity FROM group_buys WHERE id = ?').get(created.body.id);
  assert.equal(row.reserved_quantity, 1);
  assertReservedInvariant(main.db);
});
