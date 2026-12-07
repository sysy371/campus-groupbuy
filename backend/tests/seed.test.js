import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { seedDemoData, DEMO_USERS } from '../src/seed.js';
import { loadConfig } from '../src/config.js';
import { startTestServer, assertReservedInvariant } from './helpers.js';

const DEMO_PASSWORD = 'demoPass123';

const count = (db, table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
const statuses = (db, table) =>
  new Set(db.prepare(`SELECT DISTINCT status FROM ${table}`).all().map((row) => row.status));

test('빈 DB에 시연 데이터를 넣으면 모든 상태의 공구·참여가 생기고 불변식을 지킨다', async (t) => {
  const { db } = await startTestServer(t);

  const seeded = await seedDemoData(db, { password: DEMO_PASSWORD });

  assert.deepEqual(seeded, { usernames: ['demo1', 'demo2', 'demo3', 'demo4'], groupBuyCount: 7 });
  assert.equal(count(db, 'users'), DEMO_USERS.length);
  assert.deepEqual(statuses(db, 'group_buys'), new Set(['OPEN', 'CLOSED', 'COMPLETED', 'FAILED', 'CANCELLED']));
  assert.deepEqual(statuses(db, 'participations'), new Set(['JOINED', 'CANCELLED', 'CONFIRMED', 'VOIDED', 'RECEIVED']));
  assertReservedInvariant(db);
});

test('시연 계정은 DEMO_PASSWORD로 로그인하고, 자기 참여 목록을 볼 수 있다', async (t) => {
  const { db, request } = await startTestServer(t);
  await seedDemoData(db, { password: DEMO_PASSWORD });

  const login = await request('POST', '/api/auth/login', { body: { username: 'demo2', password: DEMO_PASSWORD } });
  assert.equal(login.status, 200);
  assert.equal(login.body.user.name, '이준호');

  const mine = await request('GET', '/api/me/participations', { token: login.body.accessToken });
  assert.equal(mine.status, 200);
  const byTitle = Object.fromEntries(mine.body.map(({ participation, groupBuy }) => [groupBuy.title, participation.status]));
  assert.deepEqual(byTitle, {
    'A4 복사용지 500매': 'CONFIRMED',
    '원두 커피 1kg (콜롬비아)': 'VOIDED',
    '생수 2L 24병 (한 병 단위)': 'RECEIVED'
  });

  const wrong = await request('POST', '/api/auth/login', { body: { username: 'demo2', password: 'wrongPass123' } });
  assert.equal(wrong.status, 401);
});

test('회원이 이미 있으면 시연 데이터를 넣지 않는다 (다시 실행해도 겹치지 않는다)', async (t) => {
  const { db, createUser } = await startTestServer(t);
  await createUser('someone');

  assert.equal(await seedDemoData(db, { password: DEMO_PASSWORD }), null);
  assert.equal(count(db, 'users'), 1);
  assert.equal(count(db, 'group_buys'), 0);
});

test('시연 데이터를 넣는 도중 실패하면 계정·공구·참여가 하나도 남지 않는다', async (t) => {
  const { db } = await startTestServer(t);
  // 공구 하나를 개설 취소하는 단계(여섯 번째 단계쯤)에서 저장이 실패하게 만든다.
  db.exec(`
    CREATE TRIGGER inject_failure BEFORE UPDATE OF status ON group_buys
    WHEN NEW.status = 'CANCELLED'
    BEGIN SELECT RAISE(ABORT, '테스트용 저장 실패'); END`);

  await assert.rejects(seedDemoData(db, { password: DEMO_PASSWORD }), /테스트용 저장 실패/);
  assert.equal(db.isTransaction, false);
  for (const table of ['users', 'group_buys', 'participations']) assert.equal(count(db, table), 0, table);

  // 실패 원인이 사라지면 처음부터 다시 넣을 수 있다.
  db.exec('DROP TRIGGER inject_failure');
  const seeded = await seedDemoData(db, { password: DEMO_PASSWORD });
  assert.equal(seeded.groupBuyCount, 7);
  assertReservedInvariant(db);
});

test('DEMO_PASSWORD는 회원가입과 같은 비밀번호 규칙을 지켜야 한다', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'groupbuy-config-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const env = { DB_PATH: join(dir, 'app.sqlite'), JWT_SECRET: 'x'.repeat(48) };

  assert.equal(loadConfig(env).demoPassword, null);
  assert.equal(loadConfig({ ...env, DEMO_PASSWORD: '' }).demoPassword, null);
  assert.equal(loadConfig({ ...env, DEMO_PASSWORD }).demoPassword, DEMO_PASSWORD);
  for (const weak of ['short1', 'onlyletters', '12345678', 'a1'.repeat(33)]) {
    assert.throws(() => loadConfig({ ...env, DEMO_PASSWORD: weak }), /DEMO_PASSWORD/, weak);
  }

  // 설정이 잘못되었으면 서명 키 파일도 만들지 않는다.
  assert.throws(() => loadConfig({ DB_PATH: env.DB_PATH, DEMO_PASSWORD: 'short1' }), /DEMO_PASSWORD/);
  assert.equal(existsSync(join(dir, 'jwt-secret')), false);
});
