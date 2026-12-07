import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';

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

  const server = await new Promise((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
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
