/** 서버가 보낸 실패 이유를 보여 준다. error가 없으면 아무것도 그리지 않는다. */
export function ErrorMessage({ error, onClose }) {
  if (!error) return null;
  return (
    <div className="message message-error" role="alert">
      {error.message}
      {onClose && <button type="button" className="message-close" onClick={onClose} aria-label="닫기">×</button>}
    </div>
  );
}

/** 처리 결과 안내 */
export function SuccessMessage({ children, onClose }) {
  if (!children) return null;
  return (
    <div className="message message-success" role="status">
      {children}
      {onClose && <button type="button" className="message-close" onClick={onClose} aria-label="닫기">×</button>}
    </div>
  );
}
