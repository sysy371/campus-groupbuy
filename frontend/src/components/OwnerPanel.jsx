import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api.js';
import { useApiData, useSubmit } from '../hooks.js';
import { dateTime, won } from '../format.js';
import { ErrorMessage, SuccessMessage } from './Message.jsx';
import { ParticipationStatusBadge } from './StatusBadge.jsx';
import StatusNote from './StatusNote.jsx';
import { useConfirm } from './ConfirmDialog.jsx';

/**
 * 개설자 쪽 기능: 수정·마감·개설 취소·삭제, 참여자 목록과 수령 확인.
 * 이 패널은 개설자에게만 보이지만, 같은 권한 검사를 서버가 다시 한다.
 */
export default function OwnerPanel({ groupBuy, onChanged }) {
  const navigate = useNavigate();
  const participants = useApiData(`/group-buys/${groupBuy.id}/participations`);
  const { pending, error, submit, clearError } = useSubmit();
  const [success, setSuccess] = useState('');
  const [confirm, confirmDialog] = useConfirm();
  const path = `/group-buys/${groupBuy.id}`;
  const reached = groupBuy.reservedQuantity >= groupBuy.targetQuantity;

  async function run(action, makeMessage) {
    setSuccess('');
    const result = await submit(action);
    if (result.ok) {
      setSuccess(makeMessage(result.data));
      onChanged();
      participants.reload();
    }
  }

  async function close() {
    const ok = await confirm({
      title: '공구를 마감할까요?',
      message: reached
        ? `지금 마감하면 참여 ${groupBuy.participantCount}명의 구매가 확정됩니다.`
        : `목표 수량(${groupBuy.targetQuantity}개)에 못 미쳐, 지금 마감하면 공구가 무산되고 모든 참여가 무효가 됩니다.`,
      confirmLabel: '마감하기',
      danger: !reached
    });
    if (!ok) return;
    run(() => api(`${path}/close`, { method: 'POST' }), (data) => (data.status === 'CLOSED'
      ? '마감했습니다. 참여자에게 물건을 전달하고 수령 확인을 눌러 주세요.'
      : '목표 수량에 못 미쳐 공구가 무산되었습니다.'));
  }

  async function cancelGroupBuy() {
    const ok = await confirm({
      title: '공구를 취소할까요?',
      message: '진행 중인 참여가 모두 무효가 되며 되돌릴 수 없습니다.',
      confirmLabel: '개설 취소',
      danger: true
    });
    if (!ok) return;
    run(() => api(`${path}/cancel`, { method: 'POST' }), () => '공구를 취소했습니다.');
  }

  async function remove() {
    const ok = await confirm({
      title: '공구를 삭제할까요?',
      message: '삭제하면 목록에서 사라집니다.',
      confirmLabel: '삭제',
      danger: true
    });
    if (!ok) return;
    setSuccess('');
    const result = await submit(() => api(path, { method: 'DELETE' }));
    if (result.ok) navigate('/', { replace: true });
  }

  function pickup(participation) {
    run(() => api(`/participations/${participation.id}/pickup`, { method: 'POST' }), (data) => (
      data.groupBuy.status === 'COMPLETED'
        ? `${participation.user.name}님 수령을 확인했습니다. 모든 참여자가 수령해 공구가 완료되었습니다.`
        : `${participation.user.name}님 수령을 확인했습니다.`
    ));
  }

  return (
    <>
      {confirmDialog}
      <div className="card panel-card stack">
        <h2>개설자 메뉴</h2>
        <SuccessMessage onClose={() => setSuccess('')}>{success}</SuccessMessage>
        <ErrorMessage error={error} onClose={clearError} />
        <StatusNote status={groupBuy.status}>{ownerGuide(groupBuy, reached)}</StatusNote>

        {groupBuy.status === 'OPEN' && (
          <>
            <div className="button-row">
              <Link to={`${path}/edit`} className="button button-ghost">공구 수정</Link>
              <button type="button" className="button" disabled={pending} onClick={close}>마감하기</button>
              <button type="button" className="button button-danger" disabled={pending} onClick={cancelGroupBuy}>개설 취소</button>
              {!groupBuy.fieldsLocked && (
                <button type="button" className="button button-danger" disabled={pending} onClick={remove}>삭제</button>
              )}
            </div>
            {groupBuy.fieldsLocked && (
              <p className="hint">참여 기록이 있어 가격·수량을 바꾸거나 삭제할 수 없습니다. 공구를 끝내려면 개설 취소를 이용하세요.</p>
            )}
          </>
        )}
      </div>

      <div className="card panel-card stack">
        <h2>참여자 목록</h2>
        <ErrorMessage error={participants.error} />
        {participants.data && participants.data.length === 0 && <p className="muted panel-text">아직 참여자가 없습니다.</p>}
        {participants.data && participants.data.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>이름</th><th>수량</th><th>금액</th><th>상태</th><th>신청</th><th /></tr>
              </thead>
              <tbody>
                {participants.data.map((p) => (
                  <tr key={p.id} className={p.status === 'CANCELLED' ? 'row-dim' : ''}>
                    <td className="cell-name">{p.user.name}</td>
                    <td>{p.quantity}개</td>
                    <td>{won(p.quantity * groupBuy.unitPrice)}</td>
                    <td><ParticipationStatusBadge status={p.status} /></td>
                    <td className="muted">{dateTime(p.createdAt)}</td>
                    <td className="cell-action">
                      {groupBuy.status === 'CLOSED' && p.status === 'CONFIRMED' && (
                        <button type="button" className="button button-small" disabled={pending} onClick={() => pickup(p)}>수령 확인</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

/** 공구 상태에 따라 개설자가 다음에 할 일 */
function ownerGuide(groupBuy, reached) {
  switch (groupBuy.status) {
    case 'OPEN':
      return reached
        ? '목표 수량을 채웠습니다. 마감하면 구매가 확정됩니다. 최대 수량까지 모이면 자동으로 마감됩니다.'
        : `목표까지 ${groupBuy.targetQuantity - groupBuy.reservedQuantity}개 남았습니다. 지금 마감하면 공구가 무산됩니다.`;
    case 'CLOSED':
      return '구매가 확정되었습니다. 참여자에게 물건을 전달한 뒤 수령 확인을 눌러 주세요. 모두 수령하면 공구가 완료됩니다.';
    case 'COMPLETED':
      return '모든 참여자가 수령해 공구가 완료되었습니다.';
    case 'FAILED':
      return '목표 수량에 못 미쳐 무산된 공구입니다.';
    case 'CANCELLED':
      return '취소한 공구입니다.';
    default:
      return '';
  }
}
