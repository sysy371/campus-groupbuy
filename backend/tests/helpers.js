import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/auth/password.js';
import { issueToken } from '../src/auth/tokens.js';

const TEST_PASSWORD = 'pass1234';
let testPasswordRecord; // 테스트 회원이 함께 쓰는 { salt, hash }. 파일마다 한 번만 계산한다.

/*
 * 개발 PC(Windows)에서는 테스트 파일 여러 개가 동시에 소켓을 쓰면, 우리 코드와 상관없이
 * listen·connect가 EFAULT로 잠깐씩 실패한다 (node:http만 쓴 스크립트로도 재현됨).
 * 아래 두 함수는 이 오류일 때만 조금씩 더 기다렸다가 다시 시도하고, 다른 오류는 그대로 던진다.
 */
const RETRY_ATTEMPTS = 10;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** 127.0.0.1의 빈 포트에서 서버를 시작한다. (Express 5는 listen 실패를 콜백의 error 인자로 넘긴다.) */
export async function listenOnFreePort(app) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await new Promise((resolve, reject) => {
        const server = app.listen(0, '127.0.0.1', (error) => (error ? reject(error) : resolve(server)));
      });
    } catch (error) {
      if (error.code !== 'EFAULT' || attempt >= RETRY_ATTEMPTS) throw error;
      await wait(20 * attempt);
    }
  }
}

/**
 * fetch로 요청을 보낸다. 접속(connect) 단계에서 실패하면 요청이 서버에 전달되지 않은 것이므로
 * 다시 보내도 같은 요청이 두 번 처리되지 않는다. 그래서 connect EFAULT만 다시 시도한다.
 */
export async function fetchWithRetry(url, options) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetch(url, options);
    } catch (error) {
      const connectFailed = error.cause?.code === 'EFAULT' && error.cause?.syscall === 'connect';
      if (!connectFailed || attempt >= RETRY_ATTEMPTS) throw error;
      await wait(20 * attempt);
    }
  }
}

/**
 * baseUrl의 서버로 API를 호출하는 함수를 만든다. 호출 결과는 { status, headers, body }.
 * body는 JSON으로 보내고, rawBody는 문자열 그대로 보낸다 (깨진 JSON 테스트용).
 */
export function createRequester(baseUrl) {
  return async function request(method, path, { token, body, rawBody } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;

    let payload;
    if (rawBody !== undefined) payload = rawBody;
    else if (body !== undefined) payload = JSON.stringify(body);
    if (payload !== undefined) headers['Content-Type'] = 'application/json';

    const response = await fetchWithRetry(baseUrl + path, { method, headers, body: payload });
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
  };
}

/**
 * 테스트마다 임시 폴더에 새 DB를 만들고, 실제 HTTP 서버를 빈 포트에 띄운다.
 * 테스트가 끝나면 서버를 닫고 임시 폴더를 지운다.
 */
export async function startTestServer(t, { jwtTtlSeconds = 3600, staticDir } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'groupbuy-test-'));
  const dbPath = join(dir, 'test.sqlite');
  const db = openDb(dbPath);
  const jwtSecret = randomBytes(48).toString('hex');
  const app = createApp({ db, jwtSecret, jwtTtlSeconds, staticDir });

  // 정리 작업은 서버를 띄우기 전에 등록한다. 서버 시작이 실패해도 DB를 닫고 임시 폴더를 지운다.
  // 테스트가 추가로 띄운 것(같은 DB를 여는 스레드 서버 등)은 DB 파일을 지우기 전에 먼저 닫아야 한다.
  // Windows는 열려 있는 파일을 지울 수 없기 때문이다. 나중에 추가한 것부터 닫는다.
  let server;
  const extraCleanups = [];
  t.after(async () => {
    for (const cleanup of extraCleanups.reverse()) await cleanup();
    if (server) await new Promise((resolve) => server.close(resolve));
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const addCleanup = (cleanup) => extraCleanups.push(cleanup);

  server = await listenOnFreePort(app);
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const request = createRequester(baseUrl);

  /**
   * 테스트 회원을 만들고 { id, username, token }을 돌려준다.
   * 회원가입·로그인 API는 auth.test.js와 persistence.test.js에서 따로 확인하므로, 여기서는
   * 회원을 DB에 바로 넣고 로그인 API와 같은 함수(issueToken)로 토큰을 만든다.
   * 회원마다 scrypt를 두 번씩 계산하지 않아 테스트가 훨씬 빨라진다.
   * 비밀번호는 TEST_PASSWORD라서 이 회원으로 실제 로그인도 할 수 있다.
   */
  async function createUser(username, name = username) {
    testPasswordRecord ??= await hashPassword(TEST_PASSWORD);
    const inserted = db.prepare('INSERT INTO users (username, name, salt, password_hash) VALUES (?, ?, ?, ?)')
      .run(username, name, testPasswordRecord.salt, testPasswordRecord.hash);
    const id = Number(inserted.lastInsertRowid);
    return { id, username, token: issueToken(id, { secret: jwtSecret, ttlSeconds: jwtTtlSeconds }) };
  }

  return { db, dbPath, jwtSecret, baseUrl, request, createUser, addCleanup };
}

/**
 * 설계 문서 4장의 불변식을 검사한다.
 * 모든 공구에서 reserved_quantity = 본인이 취소하지 않은 참여 수량의 합.
 */
export function assertReservedInvariant(db) {
  const broken = db.prepare(`
    SELECT g.id, g.reserved_quantity,
           COALESCE(SUM(CASE WHEN p.status <> 'CANCELLED' THEN p.quantity END), 0) AS actual
      FROM group_buys g
      LEFT JOIN participations p ON p.group_buy_id = g.id
     GROUP BY g.id
    HAVING g.reserved_quantity <> actual`).all();
  assert.deepEqual(broken, [], '신청 수량과 참여 수량 합이 다른 공구가 있다');
}

// 참여·마감 테스트에서 쓰는 공구: 목표 3개, 최대 5개, 1인 최대 2개
export const GROUP_BUY_INPUT = {
  title: '휴지 30롤',
  description: '도서관 앞 수령',
  unitPrice: 18000,
  targetQuantity: 3,
  maxQuantity: 5,
  maxPerUser: 2
};

/**
 * 테스트 서버에 개설자, 참여자 3명(a, b, c), 공구 하나를 준비하고
 * 참여·수량 변경·참여 취소 요청과 DB 조회를 짧게 부를 수 있는 함수를 함께 돌려준다.
 */
export async function setupGroupBuy(t) {
  const server = await startTestServer(t);
  const { db, request, createUser } = server;
  const owner = await createUser('owner01', '개설자');
  const a = await createUser('member_a', '참여자A');
  const b = await createUser('member_b', '참여자B');
  const c = await createUser('member_c', '참여자C');
  const created = await request('POST', '/api/group-buys', { token: owner.token, body: GROUP_BUY_INPUT });
  const groupBuy = created.body;

  return {
    ...server, owner, a, b, c, groupBuy,
    join: (user, quantity, groupBuyId = groupBuy.id) =>
      request('POST', `/api/group-buys/${groupBuyId}/participations`, { token: user.token, body: { quantity } }),
    changeQuantity: (user, participationId, quantity) =>
      request('PATCH', `/api/participations/${participationId}`, { token: user.token, body: { quantity } }),
    cancelParticipation: (user, participationId) =>
      request('POST', `/api/participations/${participationId}/cancel`, { token: user.token }),
    readGroupBuy: () => db.prepare('SELECT * FROM group_buys WHERE id = ?').get(groupBuy.id),
    readParticipation: (id) => db.prepare('SELECT * FROM participations WHERE id = ?').get(id),
    countParticipations: () =>
      db.prepare('SELECT COUNT(*) AS n FROM participations WHERE group_buy_id = ?').get(groupBuy.id).n
  };
}
