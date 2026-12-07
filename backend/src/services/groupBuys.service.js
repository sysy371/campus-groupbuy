import { badInput, notFound } from '../errors.js';

export const GROUP_BUY_STATUSES = ['OPEN', 'CLOSED', 'FAILED', 'CANCELLED', 'COMPLETED'];

// 취소되지 않고 수량을 차지하는 참여 상태 (참여자 수 계산용)
const ACTIVE_PARTICIPATION = "('JOINED', 'CONFIRMED', 'RECEIVED')";

/** DB 행을 API 응답 형식으로 바꾼다. */
export function toGroupBuyResponse(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    unitPrice: row.unit_price,
    targetQuantity: row.target_quantity,
    maxQuantity: row.max_quantity,
    maxPerUser: row.max_per_user,
    reservedQuantity: row.reserved_quantity,
    remainingQuantity: row.max_quantity - row.reserved_quantity,
    participantCount: row.participant_count,
    // 참여 기록(취소 포함)이 한 건이라도 있으면 가격·수량 수정과 삭제를 막는다.
    fieldsLocked: Boolean(row.has_records),
    status: row.status,
    owner: { id: row.owner_id, name: row.owner_name },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    closedAt: row.closed_at
  };
}

export function createGroupBuyService(db) {
  const selectWithSummary = `
    SELECT g.*,
           u.name AS owner_name,
           (SELECT COUNT(*) FROM participations p
             WHERE p.group_buy_id = g.id AND p.status IN ${ACTIVE_PARTICIPATION}) AS participant_count,
           EXISTS (SELECT 1 FROM participations p WHERE p.group_buy_id = g.id) AS has_records
      FROM group_buys g
      JOIN users u ON u.id = g.owner_id`;

  const findById = db.prepare(`${selectWithSummary} WHERE g.id = ?`);
  const listAll = db.prepare(`${selectWithSummary} ORDER BY g.id DESC`);
  const listByStatus = db.prepare(`${selectWithSummary} WHERE g.status = ? ORDER BY g.id DESC`);
  const insertGroupBuy = db.prepare(`
    INSERT INTO group_buys (owner_id, title, description, unit_price, target_quantity, max_quantity, max_per_user)
    VALUES (?, ?, ?, ?, ?, ?, ?)`);

  function getRowOrThrow(id) {
    const row = findById.get(id);
    if (!row) throw notFound('공동구매를 찾을 수 없습니다.');
    return row;
  }

  /** 수량 항목끼리의 관계를 검사한다. (각 값의 범위는 라우터에서 먼저 검사) */
  function assertQuantityRelations({ targetQuantity, maxQuantity, maxPerUser }) {
    if (targetQuantity > maxQuantity) throw badInput('목표 수량은 최대 수량보다 클 수 없습니다.');
    if (maxPerUser > maxQuantity) throw badInput('1인 최대 수량은 최대 수량보다 클 수 없습니다.');
  }

  return {
    /** 공구 목록: 최신 개설 순. status를 주면 그 상태만 보여 준다. */
    list({ status } = {}) {
      const rows = status ? listByStatus.all(status) : listAll.all();
      return rows.map(toGroupBuyResponse);
    },

    get(id) {
      return toGroupBuyResponse(getRowOrThrow(id));
    },

    /** 공구 개설: 로그인한 회원이면 누구나 열 수 있고, 연 사람이 개설자(소유자)가 된다. */
    create(user, input) {
      assertQuantityRelations(input);
      const result = insertGroupBuy.run(
        user.id, input.title, input.description, input.unitPrice,
        input.targetQuantity, input.maxQuantity, input.maxPerUser
      );
      return toGroupBuyResponse(getRowOrThrow(Number(result.lastInsertRowid)));
    }
  };
}
