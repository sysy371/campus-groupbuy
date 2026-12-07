import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, transaction, isUniqueViolation } from '../src/db.js';

/**
 * 서비스 코드에 실수가 있어도 DB가 마지막으로 막아 주는 조건들을 확인한다.
 */
function setup() {
  const db = openDb(':memory:');
  db.exec(`
    INSERT INTO users (username, name, salt, password_hash)
      VALUES ('owner', '개설자', 's', 'h'), ('kim', '김참여', 's', 'h');
    INSERT INTO group_buys (owner_id, title, unit_price, target_quantity, max_quantity, max_per_user)
      VALUES (1, '학과 과잠', 30000, 3, 5, 2);
  `);
  return db;
}

test('신청 수량은 최대 수량을 넘을 수 없다', () => {
  const db = setup();

  assert.throws(
    () => db.prepare('UPDATE group_buys SET reserved_quantity = 6 WHERE id = 1').run(),
    /CHECK constraint failed/
  );
  assert.equal(db.prepare('SELECT reserved_quantity FROM group_buys WHERE id = 1').get().reserved_quantity, 0);
});

test('목표 수량이 최대 수량보다 큰 공구는 만들 수 없다', () => {
  const db = setup();

  assert.throws(
    () => db.prepare(`INSERT INTO group_buys (owner_id, title, unit_price, target_quantity, max_quantity, max_per_user)
                      VALUES (1, '잘못된 공구', 1000, 6, 5, 1)`).run(),
    /CHECK constraint failed/
  );
});

test('진행 중인 참여는 한 사람당 하나만 허용하고, 취소 후 재참여는 허용한다', () => {
  const db = setup();
  const join = () => db.prepare('INSERT INTO participations (group_buy_id, user_id, quantity) VALUES (1, 2, 1)').run();

  join();
  assert.throws(join, (error) => isUniqueViolation(error));

  db.prepare("UPDATE participations SET status = 'CANCELLED' WHERE id = 1").run();
  join();
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM participations WHERE status = 'JOINED'").get().n, 1);
});

test('참여 기록이 있는 공구는 DB에서도 삭제할 수 없다', () => {
  const db = setup();
  db.prepare('INSERT INTO participations (group_buy_id, user_id, quantity) VALUES (1, 2, 1)').run();

  assert.throws(() => db.prepare('DELETE FROM group_buys WHERE id = 1').run(), /FOREIGN KEY constraint failed/);
});

test('트랜잭션 중간에 실패하면 앞의 변경도 되돌린다', () => {
  const db = setup();

  assert.throws(() => transaction(db, () => {
    db.prepare("UPDATE group_buys SET title = '바뀐 제목' WHERE id = 1").run();
    throw new Error('중간 실패');
  }), /중간 실패/);

  assert.equal(db.prepare('SELECT title FROM group_buys WHERE id = 1').get().title, '학과 과잠');
});
