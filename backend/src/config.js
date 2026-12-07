import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { PASSWORD_LENGTH, hasLetterAndDigit } from './auth/password.js';

const backendRoot = fileURLToPath(new URL('..', import.meta.url));
const MIN_SECRET_LENGTH = 32;

/**
 * 환경변수를 읽어 서버 설정을 만든다.
 * 모든 값에 기본값이 있어서 환경변수 없이도 실행된다.
 */
export function loadConfig(env = process.env) {
  const dbPath = resolve(env.DB_PATH || resolve(backendRoot, 'data', 'app.sqlite'));

  const config = {
    host: env.HOST || '127.0.0.1',
    port: parseInteger(env.PORT ?? '3000', 'PORT', { min: 1, max: 65535 }),
    dbPath,
    // 빌드한 화면 폴더. 기본값은 저장소 구조(backend 옆 frontend/dist)이고, Docker 이미지도 같은 구조로 만든다.
    staticDir: resolve(env.STATIC_DIR || resolve(backendRoot, '..', 'frontend', 'dist')),
    jwtTtlSeconds: parseInteger(env.JWT_TTL_SECONDS ?? '3600', 'JWT_TTL_SECONDS', { min: 1, max: 86400 }),
    demoPassword: loadDemoPassword(env.DEMO_PASSWORD)
  };
  // 서명 키는 파일을 만들 수 있으므로, 다른 값 검사를 모두 통과한 뒤에 읽는다.
  config.jwtSecret = loadJwtSecret(env.JWT_SECRET, dirname(dbPath));
  return config;
}

function parseInteger(raw, name, { min, max }) {
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || value < min || value > max) {
    throw new Error(`${name} 값이 올바르지 않습니다: ${raw} (${min}~${max})`);
  }
  return value;
}

/**
 * 시연 계정 비밀번호. 있으면 빈 DB에 시연 데이터를 넣는다 (seed.js).
 * 비밀번호를 저장소에 두지 않으려고 환경변수로만 받고, 회원가입과 같은 규칙을 지키게 한다.
 */
function loadDemoPassword(raw) {
  if (raw === undefined || raw === '') return null;
  const { min, max } = PASSWORD_LENGTH;
  if (raw.length < min || raw.length > max || !hasLetterAndDigit(raw)) {
    throw new Error(`DEMO_PASSWORD는 ${min}~${max}자이고 영문과 숫자를 모두 포함해야 합니다.`);
  }
  return raw;
}

/**
 * JWT 서명 키를 정한다.
 * 1) JWT_SECRET 환경변수가 있으면 그 값을 쓴다.
 * 2) 없으면 DB 폴더의 jwt-secret 파일을 쓴다. 파일도 없으면 무작위 키를 만들어 저장한다.
 * 키를 저장소에 넣지 않으면서도, 추가 설정 없이 실행할 수 있게 하기 위한 방식이다.
 */
function loadJwtSecret(fromEnv, dataDir) {
  if (fromEnv !== undefined && fromEnv !== '') {
    if (fromEnv.length < MIN_SECRET_LENGTH) {
      throw new Error(`JWT_SECRET은 ${MIN_SECRET_LENGTH}자 이상이어야 합니다.`);
    }
    return fromEnv;
  }

  const secretPath = resolve(dataDir, 'jwt-secret');
  if (existsSync(secretPath)) {
    const saved = readFileSync(secretPath, 'utf8').trim();
    if (saved.length < MIN_SECRET_LENGTH) {
      throw new Error(`${secretPath}의 키가 너무 짧습니다. 파일을 지우고 다시 실행하세요.`);
    }
    return saved;
  }

  mkdirSync(dataDir, { recursive: true });
  const generated = randomBytes(48).toString('hex');
  writeFileSync(secretPath, generated, { mode: 0o600 });
  console.log(`JWT_SECRET이 없어 새 서명 키를 만들었습니다: ${secretPath}`);
  return generated;
}
