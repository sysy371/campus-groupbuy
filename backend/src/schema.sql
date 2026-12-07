-- 캠퍼스 공동구매 스키마
-- 서버가 시작될 때마다 실행되며, 이미 있는 테이블은 그대로 둔다.

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT    NOT NULL UNIQUE,
  name          TEXT    NOT NULL,
  salt          TEXT    NOT NULL,
  password_hash TEXT    NOT NULL,
  created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS group_buys (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id          INTEGER NOT NULL REFERENCES users(id),
  title             TEXT    NOT NULL,
  description       TEXT    NOT NULL DEFAULT '',
  unit_price        INTEGER NOT NULL CHECK (unit_price BETWEEN 0 AND 1000000),
  target_quantity   INTEGER NOT NULL CHECK (target_quantity >= 1),
  max_quantity      INTEGER NOT NULL CHECK (max_quantity BETWEEN target_quantity AND 1000),
  max_per_user      INTEGER NOT NULL CHECK (max_per_user BETWEEN 1 AND max_quantity),
  -- 취소되지 않은 참여 수량의 합. 최대 수량을 넘는 값은 DB가 거부한다 (초과 판매 방지의 마지막 단계).
  reserved_quantity INTEGER NOT NULL DEFAULT 0 CHECK (reserved_quantity BETWEEN 0 AND max_quantity),
  status            TEXT    NOT NULL DEFAULT 'OPEN'
                    CHECK (status IN ('OPEN', 'CLOSED', 'FAILED', 'CANCELLED', 'COMPLETED')),
  created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  closed_at         TEXT
);

CREATE INDEX IF NOT EXISTS idx_group_buys_status ON group_buys (status, id);
CREATE INDEX IF NOT EXISTS idx_group_buys_owner  ON group_buys (owner_id, id);

CREATE TABLE IF NOT EXISTS participations (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  -- 참여 기록이 있는 공구는 물리 삭제할 수 없다 (외래 키가 삭제를 막는다).
  group_buy_id INTEGER NOT NULL REFERENCES group_buys(id),
  user_id      INTEGER NOT NULL REFERENCES users(id),
  quantity     INTEGER NOT NULL CHECK (quantity >= 1),
  status       TEXT    NOT NULL DEFAULT 'JOINED'
               CHECK (status IN ('JOINED', 'CANCELLED', 'CONFIRMED', 'VOIDED', 'RECEIVED')),
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- 진행 중(JOINED)인 참여는 한 사람당 하나만 허용한다. 취소한 뒤 다시 참여하는 것은 허용한다.
CREATE UNIQUE INDEX IF NOT EXISTS uq_participations_active
  ON participations (group_buy_id, user_id) WHERE status = 'JOINED';

CREATE INDEX IF NOT EXISTS idx_participations_group ON participations (group_buy_id, status);
CREATE INDEX IF NOT EXISTS idx_participations_user  ON participations (user_id, id);
