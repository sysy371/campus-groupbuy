import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';

/**
 * 127.0.0.1의 빈 포트에서 서버를 시작한다.
 * 개발 PC(Windows)에서 테스트 파일 여러 개가 동시에 포트를 잡으면, 우리 코드와 상관없이
 * listen EFAULT가 잠깐씩 몰아서 난다 (node:http만으로도 재현됨). 이 오류일 때만
 * 조금씩 더 기다렸다가 다시 시도하고, 다른 오류는 그대로 던진다.
 * (Express 5는 listen 실패를 콜백의 error 인자로 넘긴다.)
 */
async function listenOnFreePort(app, attempts = 10) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await new Promise((resolve, reject) => {
        const server = app.listen(0, '127.0.0.1', (error) => (error ? reject(error) : resolve(server)));
      });
    } catch (error) {
      if (error.code !== 'EFAULT' || attempt >= attempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, 20 * attempt));
    }
  }
}

/**
 * 테스트마다 임시 폴더에 새 DB를 만들고, 실제 HTTP 서버를 빈 포트에 띄운다.
 * 테스트가 끝나면 서버를 닫고 임시 폴더를 지운다.
 */
export async function startTestServer(t, { jwtTtlSeconds = 3600 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'groupbuy-test-'));
  const dbPath = join(dir, 'test.sqlite');
  const db = openDb(dbPath);
  const jwtSecret = randomBytes(48).toString('hex');
  const app = createApp({ db, jwtSecret, jwtTtlSeconds });

  const server = await listenOnFreePort(app);
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  /**
   * API를 호출하고 { status, headers, body }를 돌려준다.
   * body는 JSON으로 보내고, rawBody는 문자열 그대로 보낸다 (깨진 JSON 테스트용).
   */
  async function request(method, path, { token, body, rawBody } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;

    let payload;
    if (rawBody !== undefined) payload = rawBody;
    else if (body !== undefined) payload = JSON.stringify(body);
    if (payload !== undefined) headers['Content-Type'] = 'application/json';

    const response = await fetch(baseUrl + path, { method, headers, body: payload });
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
  }

  /** 회원가입 후 로그인해서 { id, username, token }을 돌려준다. */
  async function createUser(username, name = username) {
    const password = 'pass1234';
    const signup = await request('POST', '/api/auth/signup', { body: { username, password, name } });
    if (signup.status !== 201) throw new Error(`회원가입 실패: ${JSON.stringify(signup.body)}`);
    const login = await request('POST', '/api/auth/login', { body: { username, password } });
    return { id: signup.body.id, username, token: login.body.accessToken };
  }

  return { db, dbPath, jwtSecret, baseUrl, request, createUser };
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
