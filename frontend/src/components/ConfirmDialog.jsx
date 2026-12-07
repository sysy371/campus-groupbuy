import { useEffect, useId, useRef, useState } from 'react';

/**
 * 브라우저 기본 확인 창(window.confirm) 대신 쓰는 사이트 안 확인 창.
 *
 *   const [confirm, confirmDialog] = useConfirm();
 *   if (!(await confirm({ title, message, confirmLabel, danger: true }))) return;
 *   ...
 *   return <>{confirmDialog}...</>;
 *
 * <dialog>의 showModal()을 써서 뒤 화면을 막고, Esc·바깥 클릭·돌아가기는 "아니오"로 처리한다.
 * 닫히면 브라우저가 창을 열었던 버튼으로 키보드 포커스를 돌려준다.
 */
export function useConfirm() {
  const [request, setRequest] = useState(null);

  const confirm = (options) => new Promise((resolve) => setRequest({ ...options, resolve }));
  const answer = (ok) => {
    request?.resolve(ok);
    setRequest(null);
  };

  return [confirm, <ConfirmDialog request={request} onAnswer={answer} />];
}

function ConfirmDialog({ request, onAnswer }) {
  const dialogRef = useRef(null);
  const firstFocusRef = useRef(null);
  const titleId = useId();
  const messageId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (request && !dialog.open) {
      dialog.showModal();
      firstFocusRef.current?.focus();
    } else if (!request && dialog.open) {
      dialog.close();
    }
  }, [request]);

  // 되돌릴 수 없는 일은 실수로 Enter를 눌러도 실행되지 않게 "돌아가기"에 먼저 포커스를 둔다.
  const danger = Boolean(request?.danger);

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog"
      aria-labelledby={titleId}
      aria-describedby={messageId}
      // Esc로 브라우저가 창을 닫은 경우. 버튼으로 답해 이미 닫힌 경우에는 request가 비어 있어 아무 일도 없다.
      onClose={() => { if (request) onAnswer(false); }}
      onClick={(event) => { if (event.target === event.currentTarget) onAnswer(false); }}
    >
      {request && (
        <div className="confirm-body">
          <h2 id={titleId} className="confirm-title">{request.title}</h2>
          <p id={messageId} className="confirm-message">{request.message}</p>
          <div className="confirm-actions">
            <button type="button" className="button button-ghost" ref={danger ? firstFocusRef : null} onClick={() => onAnswer(false)}>
              돌아가기
            </button>
            <button
              type="button"
              className={`button confirm-ok${danger ? ' button-danger-solid' : ''}`}
              ref={danger ? null : firstFocusRef}
              onClick={() => onAnswer(true)}
            >
              {request.confirmLabel}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
