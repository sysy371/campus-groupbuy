import { test } from 'node:test';
import assert from 'node:assert/strict';
import { issueToken } from '../src/auth/tokens.js';
import { startTestServer } from './helpers.js';

const countUsers = (db) => db.prepare('SELECT COUNT(*) AS n FROM users').get().n;

test('회원가입: 비밀번호는 원문이 아니라 salt와 해시로 저장된다', async (t) => {
  const { request, db } = await startTestServer(t);

  const res = await request('POST', '/api/auth/signup', {
    body: { username: 'kim_01', password: 'pass1234', name: ' 김참여 ' }
  });

  assert.equal(res.status, 201);
  assert.deepEqual(res.body, { id: 1, username: 'kim_01', name: '김참여' });
  const saved = db.prepare('SELECT * FROM users WHERE id = 1').get();
  assert.notEqual(saved.password_hash, 'pass1234');
  assert.equal(saved.salt.length, 32);
  assert.equal(saved.password_hash.length, 128);
});

test('회원가입: 같은 아이디로 두 번 요청하면 두 번째는 409이고 사용자는 한 명만 남는다', async (t) => {
  const { request, db } = await startTestServer(t);
  const body = { username: 'kim_01', password: 'pass1234', name: '김참여' };

  const first = await request('POST', '/api/auth/signup', { body });
  const second = await request('POST', '/api/auth/signup', { body });

  assert.equal(first.status, 201);
  assert.equal(second.status, 409);
  assert.equal(second.body.code, 'USERNAME_TAKEN');
  assert.equal(countUsers(db), 1);
});

test('회원가입: 형식이 틀리거나 허용하지 않은 필드가 있으면 400이고 저장하지 않는다', async (t) => {
  const { request, db } = await startTestServer(t);
  const cases = [
    { username: 'ab', password: 'pass1234', name: '짧은아이디' },
    { username: 'Kim01', password: 'pass1234', name: '대문자' },
    { username: 'kim_01', password: 'password', name: '숫자없음' },
    { username: 'kim_01', password: 'pass1234', name: '   ' },
    { username: 'kim_01', password: 'pass1234', name: '추가필드', role: 'ADMIN' },
    { username: 'kim_01', password: 12345678, name: '숫자타입' }
  ];

  for (const body of cases) {
    const res = await request('POST', '/api/auth/signup', { body });
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.equal(res.body.code, 'BAD_INPUT');
  }
  assert.equal(countUsers(db), 0);
});

test('로그인: 올바른 계정이면 토큰과 사용자 정보를 돌려준다', async (t) => {
  const { request } = await startTestServer(t);
  await request('POST', '/api/auth/signup', { body: { username: 'kim_01', password: 'pass1234', name: '김참여' } });

  const res = await request('POST', '/api/auth/login', { body: { username: 'kim_01', password: 'pass1234' } });

  assert.equal(res.status, 200);
  assert.equal(typeof res.body.accessToken, 'string');
  assert.equal(res.body.expiresIn, 3600);
  assert.deepEqual(res.body.user, { id: 1, username: 'kim_01', name: '김참여' });
  const payload = JSON.parse(Buffer.from(res.body.accessToken.split('.')[1], 'base64url').toString());
  assert.equal(payload.sub, '1');
  assert.equal(payload.password_hash, undefined);
});

test('로그인: 틀린 비밀번호와 없는 아이디는 같은 401 INVALID_CREDENTIALS로 응답한다', async (t) => {
  const { request } = await startTestServer(t);
  await request('POST', '/api/auth/signup', { body: { username: 'kim_01', password: 'pass1234', name: '김참여' } });

  const wrongPassword = await request('POST', '/api/auth/login', { body: { username: 'kim_01', password: 'wrong999' } });
  const noUser = await request('POST', '/api/auth/login', { body: { username: 'nobody', password: 'pass1234' } });

  for (const res of [wrongPassword, noUser]) {
    assert.equal(res.status, 401);
    assert.equal(res.body.code, 'INVALID_CREDENTIALS');
    assert.equal(res.body.accessToken, undefined);
  }
});

test('내 정보: 유효한 토큰이면 공개 정보만 돌려준다', async (t) => {
  const { request, createUser } = await startTestServer(t);
  const kim = await createUser('kim_01', '김참여');

  const res = await request('GET', '/api/me', { token: kim.token });

  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { id: kim.id, username: 'kim_01', name: '김참여' });
});

test('내 정보: 토큰이 없거나 Bearer 형식이 아니면 401 TOKEN_REQUIRED', async (t) => {
  const { request, baseUrl } = await startTestServer(t);

  const noToken = await request('GET', '/api/me');
  assert.equal(noToken.status, 401);
  assert.equal(noToken.body.code, 'TOKEN_REQUIRED');
  assert.equal(noToken.headers.get('www-authenticate'), 'Bearer');

  for (const header of ['Token abc', 'Bearer', 'Bearer a b']) {
    const res = await fetch(`${baseUrl}/api/me`, { headers: { Authorization: header } });
    assert.equal(res.status, 401, header);
    assert.equal((await res.json()).code, 'TOKEN_REQUIRED');
  }
});

test('내 정보: 변조·다른 키·서명 없는 토큰은 401 INVALID_TOKEN', async (t) => {
  const { request, createUser } = await startTestServer(t);
  const kim = await createUser('kim_01');

  const [header, payload, signature] = kim.token.split('.');
  const tamperedSignature = `${header}.${payload}.${signature.slice(0, -2)}${signature.endsWith('AA') ? 'BB' : 'AA'}`;
  const otherKey = issueToken(kim.id, { secret: 'another-secret-that-is-long-enough-0000', ttlSeconds: 60 });
  const noneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const unsigned = `${noneHeader}.${payload}.`;

  for (const token of [tamperedSignature, otherKey, unsigned, 'not-a-jwt']) {
    const res = await request('GET', '/api/me', { token });
    assert.equal(res.status, 401, token);
    assert.equal(res.body.code, 'INVALID_TOKEN');
  }
});

test('내 정보: 만료된 토큰은 401 TOKEN_EXPIRED', async (t) => {
  const { request, createUser, jwtSecret } = await startTestServer(t);
  const kim = await createUser('kim_01');
  const expired = issueToken(kim.id, { secret: jwtSecret, ttlSeconds: -10 });

  const res = await request('GET', '/api/me', { token: expired });

  assert.equal(res.status, 401);
  assert.equal(res.body.code, 'TOKEN_EXPIRED');
});

test('내 정보: 서명은 맞지만 존재하지 않는 사용자의 토큰은 401 INVALID_TOKEN', async (t) => {
  const { request, jwtSecret } = await startTestServer(t);
  const ghost = issueToken(999, { secret: jwtSecret, ttlSeconds: 60 });

  const res = await request('GET', '/api/me', { token: ghost });

  assert.equal(res.status, 401);
  assert.equal(res.body.code, 'INVALID_TOKEN');
});
