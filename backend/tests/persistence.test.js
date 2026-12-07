import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GROUP_BUY_INPUT, createRequester } from './helpers.js';

/*
 * 영속성 테스트.
 * 실제 실행 파일(src/server.js)을 별도 프로세스로 켜서 데이터를 만들고, 프로세스를 강제로 끈 뒤
 * 같은 데이터 폴더로 다시 켰을 때 상태가 그대로인지 확인한다. Docker 볼륨(/app/data)을
 * 유지한 채 컨테이너를 다시 만드는 상황과 같다.
 */

const serverScript = fileURLToPath(new URL('../src/server.js', import.meta.url));

/** 비어 있는 포트 번호를 하나 얻는다. (개발 PC의 EFAULT에 대비해 몇 번 다시 시도한다) */
async function findFreePort() {
  for (let attempt = 1; ; attempt++) {
    const probe = createServer();
    try {
      await new Promise((resolve, reject) => {
        probe.once('error', reject);
        probe.listen(0, '127.0.0.1', resolve);
      });
      const { port } = probe.address();
      await new Promise((resolve) => probe.close(resolve));
      return port;
    } catch (error) {
      if (attempt >= 10) throw error;
    }
  }
}

/** 서버가 "실행 중" 로그를 찍으면 true, 그 전에 종료되면 false. */
function waitForReady(child) {
  return new Promise((resolve) => {
    let output = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      output += chunk;
      if (output.includes('실행 중')) resolve(true);
    });
    child.once('exit', () => resolve(false));
  });
}

/**
 * dataDir를 데이터 폴더로 쓰는 서버 프로세스를 켠다. JWT_SECRET은 주지 않는다.
 * 그사이 다른 테스트가 포트를 가져가는 등 시작에 실패하면 새 포트로 다시 시도한다.
 */
async function startServerProcess(dataDir) {
  let lastError = '';
  for (let attempt = 1; attempt <= 5; attempt++) {
    const port = await findFreePort();
    const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', serverScript], {
      env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), DB_PATH: join(dataDir, 'app.sqlite'), JWT_SECRET: '' },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stderr = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => { stderr += chunk; });

    if (await waitForReady(child)) return { child, request: createRequester(`http://127.0.0.1:${port}`) };
    lastError = stderr;
  }
  throw new Error(`서버 프로세스를 시작하지 못했습니다: ${lastError}`);
}

/** 프로세스를 강제로 끈다 (Windows에서는 즉시 종료). */
async function kill(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit');
  child.kill('SIGKILL');
  await exited;
}

async function signupAndLogin(request, username, name) {
  const password = 'pass1234';
  await request('POST', '/api/auth/signup', { body: { username, password, name } });
  const login = await request('POST', '/api/auth/login', { body: { username, password } });
  return login.body.accessToken;
}

test('서버 프로세스를 강제로 끄고 다시 켜도 공구·참여 상태와 로그인 토큰이 유지된다', async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), 'groupbuy-persist-'));
  let server;
  t.after(async () => {
    if (server) await kill(server.child);
    rmSync(dataDir, { recursive: true, force: true });
  });

  // 1) 처음 실행: 데이터를 만든다.
  server = await startServerProcess(dataDir);
  const ownerToken = await signupAndLogin(server.request, 'owner01', '개설자');
  const memberToken = await signupAndLogin(server.request, 'member_a', '참여자A');
  const created = await server.request('POST', '/api/group-buys', { token: ownerToken, body: GROUP_BUY_INPUT });
  const groupBuyId = created.body.id;
  await server.request('POST', `/api/group-buys/${groupBuyId}/participations`, { token: memberToken, body: { quantity: 2 } });
  const closed = await server.request('POST', `/api/group-buys/${groupBuyId}/close`, { token: ownerToken });
  assert.equal(closed.body.status, 'FAILED'); // 목표 3개 중 2개
  assert.ok(existsSync(join(dataDir, 'jwt-secret')), 'JWT_SECRET이 없으면 서명 키를 데이터 폴더에 저장한다');

  // 2) 강제 종료 후 같은 데이터 폴더로 다시 실행
  await kill(server.child);
  server = await startServerProcess(dataDir);

  // 3) 재시작 전에 받은 토큰이 그대로 통한다 (저장해 둔 서명 키를 다시 읽음).
  const me = await server.request('GET', '/api/me', { token: memberToken });
  assert.equal(me.status, 200);
  assert.equal(me.body.name, '참여자A');

  // 4) 공구와 참여 상태가 그대로 남아 있다.
  const detail = await server.request('GET', `/api/group-buys/${groupBuyId}`, { token: memberToken });
  assert.equal(detail.body.status, 'FAILED');
  assert.equal(detail.body.reservedQuantity, 2);
  assert.equal(detail.body.myParticipation.status, 'VOIDED');
  assert.equal(detail.body.closedAt, closed.body.closedAt);
});
