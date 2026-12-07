import { SQL_NOW } from '../db.js';

// 공구가 끝날 때 진행 중(JOINED)이던 참여가 바뀌는 상태
const PARTICIPATION_OUTCOME = {
  CLOSED: 'CONFIRMED', // 마감(목표 달성, 품절 자동 마감 포함) → 구매 확정
  FAILED: 'VOIDED',    // 목표 미달 무산 → 무효
  CANCELLED: 'VOIDED'  // 개설 취소 → 무효
};

/**
 * OPEN 공구를 끝내면서 진행 중인 참여를 한꺼번에 정리하는 함수를 만든다.
 * 공구 상태와 참여 상태가 함께 바뀌어야 하므로 반드시 transaction() 안에서 호출한다.
 * 신청 수량(reserved_quantity)은 그대로 둔다. VOIDED도 신청 수량에 포함되므로
 * 무산·취소된 공구에도 끝날 당시의 신청 수량이 남는다.
 */
export function createSettle(db) {
  const finishGroupBuy = db.prepare(`
    UPDATE group_buys
       SET status = ?, closed_at = ${SQL_NOW}, updated_at = ${SQL_NOW}
     WHERE id = ? AND status = 'OPEN'`);
  const settleJoined = db.prepare(`
    UPDATE participations
       SET status = ?, updated_at = ${SQL_NOW}
     WHERE group_buy_id = ? AND status = 'JOINED'`);

  return function settle(groupBuyId, status) {
    const finished = finishGroupBuy.run(status, groupBuyId);
    // 호출하는 쪽에서 OPEN인지 먼저 확인하므로, 여기서 실패하면 코드 오류다 (500, 롤백).
    if (finished.changes !== 1) throw new Error(`OPEN이 아닌 공구(${groupBuyId})를 끝내려고 했습니다.`);
    settleJoined.run(PARTICIPATION_OUTCOME[status], groupBuyId);
  };
}
