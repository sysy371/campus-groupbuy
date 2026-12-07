import { transaction } from '../db.js';
import { badInput, conflict, forbidden, invalidState, notFound } from '../errors.js';

export const GROUP_BUY_STATUSES = ['OPEN', 'CLOSED', 'FAILED', 'CANCELLED', 'COMPLETED'];

// 참여 기록이 생기면 바꿀 수 없는 항목 (참여자가 보고 신청한 조건)
const LOCKED_FIELDS = ['unitPrice', 'targetQuantity', 'maxQuantity', 'maxPerUser'];

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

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
  const updateGroupBuy = db.prepare(`
    UPDATE group_buys
       SET title = ?, description = ?, unit_price = ?, target_quantity = ?,
           max_quantity = ?, max_per_user = ?, updated_at = ${NOW}
     WHERE id = ?`);
  const deleteGroupBuy = db.prepare('DELETE FROM group_buys WHERE id = ?');

  function getRowOrThrow(id) {
    const row = findById.get(id);
    if (!row) throw notFound('공동구매를 찾을 수 없습니다.');
    return row;
  }

  function assertOwner(row, user, message) {
    if (row.owner_id !== user.id) throw forbidden(message);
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
    },

    /**
     * 공구 수정: 개설자만, OPEN일 때만 가능하다.
     * 참여 기록(취소 포함)이 있으면 제목·설명만 바꿀 수 있다. 잠긴 항목도 값이 같으면 통과시킨다.
     * changes에는 보낸 항목만 들어 있다. 검사부터 저장까지 한 트랜잭션에서 처리해서
     * 검사와 저장 사이에 다른 사람의 참여가 끼어들지 못하게 한다.
     */
    update(user, id, changes) {
      return transaction(db, () => {
        const row = getRowOrThrow(id);
        assertOwner(row, user, '본인이 개설한 공구만 수정할 수 있습니다.');
        if (row.status !== 'OPEN') throw invalidState('진행 중(OPEN)인 공구만 수정할 수 있습니다.');

        const current = toGroupBuyResponse(row);
        const changesLockedField = LOCKED_FIELDS.some(
          (field) => changes[field] !== undefined && changes[field] !== current[field]
        );
        if (row.has_records && changesLockedField) {
          throw conflict('FIELDS_LOCKED', '참여 기록이 있는 공구는 제목과 설명만 수정할 수 있습니다.');
        }

        const next = { ...current, ...changes };
        assertQuantityRelations(next);
        updateGroupBuy.run(
          next.title, next.description, next.unitPrice, next.targetQuantity,
          next.maxQuantity, next.maxPerUser, id
        );
        return toGroupBuyResponse(getRowOrThrow(id));
      });
    },

    /**
     * 공구 삭제: 개설자만, OPEN이고 참여 기록(취소 포함)이 한 건도 없을 때만 지운다.
     * 참여 기록이 있으면 참여자 기록이 사라지지 않도록 삭제 대신 개설 취소를 쓰게 한다.
     */
    remove(user, id) {
      transaction(db, () => {
        const row = getRowOrThrow(id);
        assertOwner(row, user, '본인이 개설한 공구만 삭제할 수 있습니다.');
        if (row.status !== 'OPEN') throw invalidState('진행 중(OPEN)인 공구만 삭제할 수 있습니다.');
        if (row.has_records) {
          throw conflict('HAS_PARTICIPATIONS', '참여 기록이 있는 공구는 삭제할 수 없습니다. 개설 취소를 이용해 주세요.');
        }
        deleteGroupBuy.run(id);
      });
    }
  };
}
