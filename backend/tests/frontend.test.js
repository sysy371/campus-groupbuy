import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fetchWithRetry, startTestServer } from './helpers.js';

const INDEX_HTML = '<!doctype html><html><body><div id="root"></div><!-- test-index --></body></html>';
const ASSET_JS = 'console.log("asset");';

/** 빌드 결과(frontend/dist)와 같은 모양의 임시 폴더를 만들고 그 폴더를 제공하는 서버를 띄운다. */
async function startWithFrontend(t) {
  const staticDir = mkdtempSync(join(tmpdir(), 'groupbuy-static-'));
  t.after(() => rmSync(staticDir, { recursive: true, force: true }));
  mkdirSync(join(staticDir, 'assets'));
  writeFileSync(join(staticDir, 'index.html'), INDEX_HTML);
  writeFileSync(join(staticDir, 'assets', 'index-abc123.js'), ASSET_JS);

  const server = await startTestServer(t, { staticDir });
  const get = async (path, options) => {
    const response = await fetchWithRetry(server.baseUrl + path, options);
    return { status: response.status, headers: response.headers, text: await response.text() };
  };
  return { ...server, get };
}

test('첫 화면(/)은 빌드한 index.html을 주고, 매번 새 버전인지 확인하게 한다', async (t) => {
  const { get } = await startWithFrontend(t);

  const res = await get('/');

  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/html/);
  assert.match(res.text, /test-index/);
  assert.equal(res.headers.get('cache-control'), 'no-cache');
});

test('화면 주소로 바로 들어오거나 새로고침해도 index.html을 준다', async (t) => {
  const { get } = await startWithFrontend(t);

  for (const path of ['/group-buys/12', '/group-buys/new', '/me?tab=owned', '/login']) {
    const res = await get(path);
    assert.equal(res.status, 200, path);
    assert.match(res.text, /test-index/, path);
    assert.equal(res.headers.get('cache-control'), 'no-cache', path);
  }
});

test('빌드 파일(assets)은 그대로 주고 오래 캐시하게 한다', async (t) => {
  const { get } = await startWithFrontend(t);

  const res = await get('/assets/index-abc123.js');

  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /javascript/);
  assert.equal(res.text, ASSET_JS);
  assert.match(res.headers.get('cache-control'), /immutable/);
});

test('없는 파일은 화면 대신 JSON 404로 응답한다', async (t) => {
  const { get } = await startWithFrontend(t);

  for (const path of ['/assets/missing.js', '/favicon.ico']) {
    const res = await get(path);
    assert.equal(res.status, 404, path);
    assert.equal(JSON.parse(res.text).code, 'NOT_FOUND', path);
  }
});

test('화면을 함께 제공해도 /api 요청은 API가 처리한다', async (t) => {
  const { request } = await startWithFrontend(t);

  const health = await request('GET', '/api/health');
  assert.equal(health.status, 200);
  assert.deepEqual(health.body, { status: 'ok' });

  // 없는 API에 화면(index.html)을 주면 클라이언트가 JSON을 읽다가 실패한다. JSON 404여야 한다.
  const missing = await request('GET', '/api/no-such-api');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.code, 'NOT_FOUND');
});

test('GET이 아닌 요청은 화면 주소라도 JSON 404로 응답한다', async (t) => {
  const { request } = await startWithFrontend(t);

  const res = await request('POST', '/group-buys', { body: {} });

  assert.equal(res.status, 404);
  assert.equal(res.body.code, 'NOT_FOUND');
});

test('화면 빌드가 없으면 API만 제공하고, 그 밖의 주소는 JSON 404로 응답한다', async (t) => {
  const emptyDir = mkdtempSync(join(tmpdir(), 'groupbuy-static-'));
  t.after(() => rmSync(emptyDir, { recursive: true, force: true }));
  const { request } = await startTestServer(t, { staticDir: emptyDir });

  assert.equal((await request('GET', '/api/health')).status, 200);
  const res = await request('GET', '/');
  assert.equal(res.status, 404);
  assert.equal(res.body.code, 'NOT_FOUND');
});
