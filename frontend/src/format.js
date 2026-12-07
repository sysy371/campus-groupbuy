/** 화면에 보여 줄 형식으로 바꾸는 함수와 상태 이름 */

export const won = (amount) => `${amount.toLocaleString('ko-KR')}원`;

export function dateTime(iso) {
  return new Date(iso).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });
}

// 공구 상태 (서버의 status 값 → 화면 이름)
export const GROUP_BUY_STATUS = {
  OPEN: '모집 중',
  CLOSED: '마감 · 수령 대기',
  FAILED: '무산',
  CANCELLED: '개설 취소',
  COMPLETED: '완료'
};

// 참여 상태
export const PARTICIPATION_STATUS = {
  JOINED: '참여 중',
  CANCELLED: '취소함',
  CONFIRMED: '구매 확정',
  VOIDED: '무효',
  RECEIVED: '수령 완료'
};
