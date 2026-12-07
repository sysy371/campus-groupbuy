import { SQL_NOW, transaction } from '../db.js';
import { AppError, conflict, forbidden, invalidState, notFound } from '../errors.js';
import { createSettle } from './settlement.js';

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
  const listByGroupBuy = db.prepare(`
    SELECT p.*, u.name AS user_name
      FROM participations p
      JOIN users u ON u.id = p.user_id
     WHERE p.group_buy_id = ?
     ORDER BY p.id`);
  const listByUser = db.prepare(`
    SELECT p.*, u.name AS user_name
      FROM participations p
      JOIN users u ON u.id = p.user_id
     WHERE p.user_id = ?
     ORDER BY p.id DESC`);
  const findLatestOfUser = db.prepare(`
    SELECT p.*, u.name AS user_name
      FROM participations p
      JOIN users u ON u.id = p.user_id
     WHERE p.group_buy_id = ? AND p.user_id = ?
     ORDER BY p.id DESC
     LIMIT 1`);
  const findJoined = db.prepare(
    "SELECT id FROM participations WHERE group_buy_id = ? AND user_id = ? AND status = 'JOINED'"
  );
  const insertParticipation = db.prepare(
    'INSERT INTO participations (group_buy_id, user_id, quantity) VALUES (?, ?, ?)'
  );
  // 신청 수량은 이 조건부 UPDATE로만 바꾼다. 최대 수량을 넘게 되면 한 행도 바뀌지 않는다.
  const adjustReservedQuantity = db.prepare(`
    UPDATE group_buys
       SET reserved_quantity = reserved_quantity + ?, updated_at = ${SQL_NOW}
     WHERE id = ? AND status = 'OPEN' AND reserved_quantity + ? <= max_quantity`);
  const updateQuantity = db.prepare(
    `UPDATE participations SET quantity = ?, updated_at = ${SQL_NOW} WHERE id = ?`
  );
  const updateStatus = db.prepare(
    `UPDATE participations SET status = ?, updated_at = ${SQL_NOW} WHERE id = ?`
  );
  const settle = createSettle(db);
  const countConfirmed = db.prepare(
    "SELECT COUNT(*) AS n FROM participations WHERE group_buy_id = ? AND status = 'CONFIRMED'"
  );
  const completeGroupBuy = db.prepare(
    `UPDATE group_buys SET status = 'COMPLETED', updated_at = ${SQL_NOW} WHERE id = ? AND status = 'CLOSED'`
  );

  function getGroupBuyRowOrThrow(id) {
    const row = findGroupBuy.get(id);
    if (!row) throw notFound('공동구매를 찾을 수 없습니다.');
    return row;
  }

  function getParticipationRowOrThrow(id) {
    const row = findParticipation.get(id);
    if (!row) throw notFound('참여를 찾을 수 없습니다.');
    return row;
  }

  /**
   * 참여자 본인이 바꿀 수 있는 참여인지 확인하고, 그 참여의 공구를 돌려준다.
   * 공구가 OPEN이고 참여가 JOINED일 때만 수량 변경·취소를 허용한다.
   */
  function getOwnJoinedParticipation(user, participationId, action) {
    const participation = getParticipationRowOrThrow(participationId);
    if (participation.user_id !== user.id) throw forbidden(`본인의 참여만 ${action}할 수 있습니다.`);
    const groupBuy = findGroupBuy.get(participation.group_buy_id);
    if (participation.status !== 'JOINED' || groupBuy.status !== 'OPEN') {
      throw invalidState(`모집 중인 공구의 진행 중인 참여만 ${action}할 수 있습니다.`);
    }
    return { participation, groupBuy };
  }

  function assertPerUserLimit(groupBuy, quantity) {
    if (quantity > groupBuy.max_per_user) {
      throw conflict('PER_USER_LIMIT_EXCEEDED', `한 사람당 최대 ${groupBuy.max_per_user}개까지 신청할 수 있습니다.`);
    }
  }

  /** 신청 수량을 delta만큼 바꾼다 (음수면 줄인다). 남은 수량이 부족하면 409 NOT_ENOUGH_STOCK. */
  function adjustReserved(groupBuy, delta) {
    const result = adjustReservedQuantity.run(delta, groupBuy.id, delta);
    if (result.changes === 0) {
      const remaining = groupBuy.max_quantity - groupBuy.reserved_quantity;
      throw conflict('NOT_ENOUGH_STOCK', `남은 수량이 부족합니다. (남은 수량 ${remaining}개)`);
    }
  }

  /**
   * 품절 자동 마감: 신청 수량이 최대 수량에 닿으면 같은 트랜잭션 안에서 바로 마감한다.
   * 최대 수량 ≥ 목표 수량이므로 품절이면 항상 목표 달성이다 → CLOSED, 참여 전원 CONFIRMED.
   */
  function closeIfSoldOut(groupBuyId) {
    const groupBuy = findGroupBuy.get(groupBuyId);
    if (groupBuy.reserved_quantity === groupBuy.max_quantity) settle(groupBuyId, 'CLOSED');
  }

  /** 변경이 끝난 참여와 공구를 함께 돌려준다. 화면이 남은 수량·상태를 바로 갱신할 수 있다. */
  function result(participationId) {
    const participation = toParticipationResponse(findParticipation.get(participationId));
    return { participation, groupBuy: groupBuys.get(participation.groupBuyId) };
  }

  return {
    /**
     * 참여자 목록: 그 공구의 개설자만 볼 수 있다 (참여자 이름·수량은 다른 회원에게 공개하지 않는다).
     * 수령 확인을 위해 취소·무효를 포함한 모든 참여를 신청 순서대로 돌려준다.
     */
    listForGroupBuy(user, groupBuyId) {
      const groupBuy = getGroupBuyRowOrThrow(groupBuyId);
      if (groupBuy.owner_id !== user.id) throw forbidden('본인이 개설한 공구의 참여자만 볼 수 있습니다.');
      return listByGroupBuy.all(groupBuyId).map(toParticipationResponse);
    },

    /**
     * 이 공구에 대한 내 가장 최근 참여 (없으면 null).
     * 취소 후 다시 참여했다면 새 참여가 나온다. 화면은 이 값으로 참여·수량 변경·취소 버튼을 고른다.
     */
    findMine(user, groupBuyId) {
      const row = findLatestOfUser.get(groupBuyId, user.id);
      return row ? toParticipationResponse(row) : null;
    },

    /** 내 참여: 취소한 참여까지 최신 순으로, 각 참여의 공구 정보와 함께 돌려준다. */
    listMine(user) {
      return listByUser.all(user.id).map((row) => ({
        participation: toParticipationResponse(row),
        groupBuy: groupBuys.get(row.group_buy_id)
      }));
    },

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

        adjustReserved(groupBuy, quantity);
        const inserted = insertParticipation.run(groupBuyId, user.id, quantity);
        closeIfSoldOut(groupBuyId);
        return result(Number(inserted.lastInsertRowid));
      });
    },

    /**
     * 수량 변경: 참여자 본인만. 늘린 만큼 남은 수량이 있어야 하고, 1인 최대를 넘을 수 없다.
     * 같은 수량이면 아무것도 바꾸지 않는다.
     */
    changeQuantity(user, participationId, quantity) {
      return transaction(db, () => {
        const { participation, groupBuy } = getOwnJoinedParticipation(user, participationId, '수량 변경');
        assertPerUserLimit(groupBuy, quantity);

        const delta = quantity - participation.quantity;
        if (delta !== 0) {
          adjustReserved(groupBuy, delta);
          updateQuantity.run(quantity, participationId);
          closeIfSoldOut(groupBuy.id);
        }
        return result(participationId);
      });
    },

    /**
     * 참여 취소: 참여자 본인만. 참여를 CANCELLED로 바꾸고 그 수량만큼 신청 수량을 줄인다.
     * 기록은 지우지 않으므로 공구의 가격·수량 잠금은 그대로 유지된다. 다시 참여할 수는 있다.
     */
    cancel(user, participationId) {
      return transaction(db, () => {
        const { participation, groupBuy } = getOwnJoinedParticipation(user, participationId, '취소');
        updateStatus.run('CANCELLED', participationId);
        adjustReserved(groupBuy, -participation.quantity);
        return result(participationId);
      });
    },

    /**
     * 수령 확인: 그 공구의 개설자만. 마감(CLOSED)된 공구의 확정(CONFIRMED) 참여를 RECEIVED로 바꾼다.
     * 마지막 확정 참여까지 수령하면 같은 트랜잭션에서 공구를 COMPLETED로 바꾼다.
     */
    pickup(user, participationId) {
      return transaction(db, () => {
        const participation = getParticipationRowOrThrow(participationId);
        const groupBuy = findGroupBuy.get(participation.group_buy_id);
        if (groupBuy.owner_id !== user.id) {
          throw forbidden('본인이 개설한 공구의 참여만 수령 확인할 수 있습니다.');
        }
        if (groupBuy.status !== 'CLOSED' || participation.status !== 'CONFIRMED') {
          throw invalidState('마감된 공구의 확정된 참여만 수령 확인할 수 있습니다.');
        }

        updateStatus.run('RECEIVED', participationId);
        if (countConfirmed.get(groupBuy.id).n === 0) completeGroupBuy.run(groupBuy.id);
        return result(participationId);
      });
    }
  };
}
