import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';

const schemaSql = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

/** SQL 안에서 현재 시각을 스키마 기본값과 같은 형식(UTC, 밀리초까지)으로 만든다. */
export const SQL_NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

/**
 * SQLite 파일을 열고 테이블을 준비한다. 파일이 없으면 새로 만든다.
 */
export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });

  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON');   // 외래 키 제약은 연결마다 켜야 한다.
  db.exec('PRAGMA busy_timeout = 5000'); // 다른 연결이 쓰는 중이면 최대 5초 기다린다.
  if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  db.exec(schemaSql);
  return db;
}

/**
 * work를 하나의 트랜잭션으로 실행한다.
 * work 안의 모든 변경이 성공하면 COMMIT, 하나라도 실패하면 ROLLBACK 한다.
 *
 * BEGIN IMMEDIATE는 시작할 때 쓰기 잠금을 먼저 잡는다. 그래서 두 요청이
 * 같은 남은 수량을 동시에 읽고 둘 다 성공하는 상황이 생기지 않는다.
 * node:sqlite는 동기 API라서 work도 동기 함수여야 한다.
 *
 * 이미 트랜잭션 안에서 부르면(시연 데이터 넣기처럼 여러 작업을 한 번에 묶을 때) 바깥 트랜잭션에
 * 합류한다. 이때 COMMIT·ROLLBACK은 바깥 트랜잭션이 하므로, 어디서 실패하든 전체가 되돌려진다.
 */
export function transaction(db, work) {
  if (db.isTransaction) return work();

  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    if (result && typeof result.then === 'function') {
      throw new Error('transaction()에는 동기 함수만 전달할 수 있습니다.');
    }
    db.exec('COMMIT');
    return result;
  } catch (error) {
    // 트리거의 RAISE(ROLLBACK)처럼 이미 롤백된 경우에는 ROLLBACK이 실패하므로 무시한다.
    try { db.exec('ROLLBACK'); } catch { /* 이미 롤백됨 */ }
    throw error;
  }
}

/** UNIQUE 제약(유니크 인덱스 포함) 위반인지 확인한다. */
export function isUniqueViolation(error) {
  return error?.errcode === 2067 || /UNIQUE constraint failed/.test(error?.message ?? '');
}
