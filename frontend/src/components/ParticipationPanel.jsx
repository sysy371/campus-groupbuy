import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useSubmit } from '../hooks.js';
import { won } from '../format.js';
import { ErrorMessage, SuccessMessage } from './Message.jsx';
import { ParticipationStatusBadge } from './StatusBadge.jsx';
import StatusNote from './StatusNote.jsx';
import { useConfirm } from './ConfirmDialog.jsx';
import campusTicket from '../assets/images/campus-ticket.svg';

// 빈 칸은 보내지 않고(서버가 "값을 입력해 주세요"로 안내), 나머지는 숫자로 바꿔 보낸다.
// "1.5"나 문자는 그대로 보내 서버가 거절 이유를 알려 주게 한다.
const toQuantity = (text) => (text.trim() === '' ? undefined : Number(text));

/**
 * 참여자 쪽 기능: 참여, 수량 변경, 참여 취소, 그리고 끝난 공구에서의 내 참여 결과.
 * myParticipation(내 가장 최근 참여)과 공구 상태로 보여 줄 내용을 고른다.
 */
export default function ParticipationPanel({ groupBuy, onChanged }) {
  const { user } = useAuth();
  const location = useLocation();
  const mine = groupBuy.myParticipation;
  const { pending, error, submit, clearError } = useSubmit();
  const [quantity, setQuantity] = useState(String(mine?.status === 'JOINED' ? mine.quantity : 1));
  const [success, setSuccess] = useState('');
  const [confirm, confirmDialog] = useConfirm();
  const isOpen = groupBuy.status === 'OPEN';

  if (!user && isOpen) {
    return (
      <div className="card panel-card login-prompt">
        <img src={campusTicket} alt="" className="prompt-illustration" width="160" height="92" />
        <p className="panel-text">로그인하면 이 공구에 참여할 수 있어요.</p>
        <Link to="/login" state={{ from: location.pathname }} className="button button-block">로그인하고 참여하기</Link>
      </div>
    );
  }

  // 끝난 공구는 로그인해도 참여할 수 없으므로, 로그인 안내 대신 공구가 어떻게 끝났는지만 알린다.
  if (!user) {
    return (
      <div className="card panel-card stack">
        <h2>참여 안내</h2>
        <StatusNote status={groupBuy.status}>{finishedMessage(groupBuy, null)}</StatusNote>
      </div>
    );
  }

  const joined = mine?.status === 'JOINED';
  const preview = Number.isInteger(Number(quantity)) && Number(quantity) > 0
    ? `합계 ${won(Number(quantity) * groupBuy.unitPrice)}`
    : '';

  async function run(action, makeMessage) {
    setSuccess('');
    const result = await submit(action);
    if (result.ok) {
      setSuccess(makeMessage(result.data));
      onChanged();
    }
  }

  // 참여나 수량 변경으로 최대 수량에 닿으면 서버가 같은 요청 안에서 자동 마감한다.
  const soldOutMessage = (data) => (data.groupBuy.status === 'CLOSED'
    ? '마지막 남은 수량까지 신청되어 공구가 마감되었습니다. 구매가 확정되었어요.'
    : null);

  const join = (event) => {
    event.preventDefault();
    run(
      () => api(`/group-buys/${groupBuy.id}/participations`, { method: 'POST', body: { quantity: toQuantity(quantity) } }),
      (data) => soldOutMessage(data) ?? `${data.participation.quantity}개로 참여했습니다.`
    );
  };

  const changeQuantity = (event) => {
    event.preventDefault();
    run(
      () => api(`/participations/${mine.id}`, { method: 'PATCH', body: { quantity: toQuantity(quantity) } }),
      (data) => soldOutMessage(data) ?? `수량을 ${data.participation.quantity}개로 바꿨습니다.`
    );
  };

  const cancel = async () => {
    const ok = await confirm({
      title: '참여를 취소할까요?',
      message: '모집 중이면 다시 참여할 수 있습니다.',
      confirmLabel: '참여 취소',
      danger: true
    });
    if (!ok) return;
    run(() => api(`/participations/${mine.id}/cancel`, { method: 'POST' }), () => '참여를 취소했습니다.');
  };

  const quantityField = (
    <div className="field">
      <label htmlFor="quantity">수량</label>
      <div className="inline-input">
        <input id="quantity" type="number" inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        <span className="price-preview">{preview}</span>
      </div>
      <p className="hint">1인 최대 {groupBuy.maxPerUser}개 · 남은 수량 {groupBuy.remainingQuantity}개</p>
    </div>
  );

  return (
    <div className="card panel-card stack">
      {confirmDialog}
      <div className="card-head">
        <h2>내 참여</h2>
        {mine && <ParticipationStatusBadge status={mine.status} />}
      </div>
      <SuccessMessage onClose={() => setSuccess('')}>{success}</SuccessMessage>
      <ErrorMessage error={error} onClose={clearError} />

      {isOpen && joined && (
        <form className="form" onSubmit={changeQuantity}>
          <p className="joined-banner">
            <strong>{mine.quantity}개</strong> 참여 중 · {won(mine.quantity * groupBuy.unitPrice)}
          </p>
          {quantityField}
          <div className="button-row">
            <button className="button" disabled={pending}>수량 변경</button>
            <button type="button" className="button button-danger" disabled={pending} onClick={cancel}>참여 취소</button>
          </div>
        </form>
      )}

      {isOpen && !joined && (
        <form className="form" onSubmit={join}>
          {mine?.status === 'CANCELLED' && <p className="panel-note">참여를 취소했어요. 모집 중이라 다시 참여할 수 있습니다.</p>}
          {quantityField}
          <button className="button button-block" disabled={pending}>참여하기</button>
        </form>
      )}

      {!isOpen && <StatusNote status={groupBuy.status}>{finishedMessage(groupBuy, mine)}</StatusNote>}
    </div>
  );
}

// 끝난 공구에 참여하지 않은 사람(비로그인 포함)에게 보여 줄 공구 결과
const ENDED_MESSAGES = {
  CLOSED: '모집이 끝나 구매가 확정된 공구입니다.',
  COMPLETED: '모든 참여자가 물건을 받아 완료된 공구입니다.',
  FAILED: '목표 수량에 못 미쳐 무산된 공구입니다.',
  CANCELLED: '개설자가 취소한 공구입니다.'
};

/** 모집이 끝난 공구에서 내 참여 결과 안내 */
function finishedMessage(groupBuy, mine) {
  const total = mine ? won(mine.quantity * groupBuy.unitPrice) : '';
  switch (mine?.status) {
    case 'CONFIRMED':
      return `구매가 확정되었습니다. 개설자에게 ${mine.quantity}개를 받아 가세요. (${total})`;
    case 'RECEIVED':
      return `${mine.quantity}개를 수령했습니다.`;
    case 'VOIDED':
      return groupBuy.status === 'FAILED'
        ? '목표 수량에 못 미쳐 공구가 무산되었습니다. 참여는 무효 처리되었습니다.'
        : '개설자가 공구를 취소했습니다. 참여는 무효 처리되었습니다.';
    default:
      return ENDED_MESSAGES[groupBuy.status] ?? '모집이 끝난 공구입니다.';
  }
}
