import { GROUP_BUY_STATUS, PARTICIPATION_STATUS } from '../format.js';

/** 공구 상태 표시. 색은 styles.css의 .badge-상태 클래스로 정한다. */
export function GroupBuyStatusBadge({ status }) {
  return <span className={`badge badge-${status.toLowerCase()}`}>{GROUP_BUY_STATUS[status] ?? status}</span>;
}

/** 참여 상태 표시 */
export function ParticipationStatusBadge({ status }) {
  return <span className={`badge badge-p-${status.toLowerCase()}`}>{PARTICIPATION_STATUS[status] ?? status}</span>;
}
