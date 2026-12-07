import { SQL_NOW, transaction } from '../db.js';
import { AppError, conflict, invalidState, notFound } from '../errors.js';

/** 참여 행(+ 참여자 이름)을 API 응답 형식으로 바꾼다. */
export function toParticipationResponse(row) {
  return {
    id: row.id,
    groupBuyId: row.group_buy_id,
    user: { id: row.user_id, name: row.user_name },
    quantity: row.quantity,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

/**
 * 참여 관련 업무 규칙. 공구 응답을 함께 돌려주기 위해 공구 서비스를 받는다.
 * 수량이 바뀌는 작업은 모두 transaction() 안에서 처리한다.
 */
export function createParticipationService(db, { groupBuys }) {
  const findGroupBuy = db.prepare('SELECT * FROM group_buys WHERE id = ?');
  const findParticipation = db.prepare(`
    SELECT p.*, u.name AS user_name
      FROM participations p
      JOIN users u ON u.id = p.user_id
     WHERE p.id = ?`);
  const findJoined = db.prepare(
    "SELECT id FROM participations WHERE group_buy_id = ? AND user_id = ? AND status = 'JOINED'"
  );
  const insertParticipation = db.prepare(
    'INSERT INTO participations (group_buy_id, user_id, quantity) VALUES (?, ?, ?)'
  );
  // 신청 수량은 이 조건부 UPDATE로만 늘린다. 최대 수량을 넘게 되면 한 행도 바뀌지 않는다.
  const reserveQuantity = db.prepare(`
    UPDATE group_buys
       SET reserved_quantity = reserved_quantity + ?, updated_at = ${SQL_NOW}
     WHERE id = ? AND status = 'OPEN' AND reserved_quantity + ? <= max_quantity`);

  function getGroupBuyRowOrThrow(id) {
    const row = findGroupBuy.get(id);
    if (!row) throw notFound('공동구매를 찾을 수 없습니다.');
    return row;
  }

  function assertPerUserLimit(groupBuy, quantity) {
    if (quantity > groupBuy.max_per_user) {
      throw conflict('PER_USER_LIMIT_EXCEEDED', `한 사람당 최대 ${groupBuy.max_per_user}개까지 신청할 수 있습니다.`);
    }
  }

  /** 신청 수량을 delta만큼 바꾼다. 남은 수량이 부족하면 409 NOT_ENOUGH_STOCK. */
  function reserve(groupBuy, delta) {
    const result = reserveQuantity.run(delta, groupBuy.id, delta);
    if (result.changes === 0) {
      const remaining = groupBuy.max_quantity - groupBuy.reserved_quantity;
      throw conflict('NOT_ENOUGH_STOCK', `남은 수량이 부족합니다. (남은 수량 ${remaining}개)`);
    }
  }

  /** 변경이 끝난 참여와 공구를 함께 돌려준다. 화면이 남은 수량·상태를 바로 갱신할 수 있다. */
  function result(participationId) {
    const participation = toParticipationResponse(findParticipation.get(participationId));
    return { participation, groupBuy: groupBuys.get(participation.groupBuyId) };
  }

  return {
    /**
     * 공구 참여: 개설자 본인은 참여할 수 없고, 한 공구에 진행 중인 참여는 한 사람당 하나다.
     * 검사 → 신청 수량 증가 → 참여 추가를 한 트랜잭션으로 묶는다.
     */
    join(user, groupBuyId, quantity) {
      return transaction(db, () => {
        const groupBuy = getGroupBuyRowOrThrow(groupBuyId);
        if (groupBuy.owner_id === user.id) {
          throw new AppError(403, 'OWNER_CANNOT_JOIN', '본인이 개설한 공구에는 참여할 수 없습니다.');
        }
        if (groupBuy.status !== 'OPEN') throw invalidState('모집 중(OPEN)인 공구에만 참여할 수 있습니다.');
        if (findJoined.get(groupBuyId, user.id)) {
          throw conflict('ALREADY_JOINED', '이미 참여 중인 공구입니다. 수량은 내 참여에서 바꿀 수 있습니다.');
        }
        assertPerUserLimit(groupBuy, quantity);

        reserve(groupBuy, quantity);
        const inserted = insertParticipation.run(groupBuyId, user.id, quantity);
        return result(Number(inserted.lastInsertRowid));
      });
    }
  };
}
