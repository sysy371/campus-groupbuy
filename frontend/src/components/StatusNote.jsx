import statusCompleted from '../assets/images/status-completed.svg';
import statusFailed from '../assets/images/status-failed.svg';
import statusCancelled from '../assets/images/status-cancelled.svg';

const ENDED_IMAGES = {
  COMPLETED: statusCompleted,
  FAILED: statusFailed,
  CANCELLED: statusCancelled
};

/**
 * 공구 상태 안내 문구.
 * 완료·무산·개설 취소 상태에는 기존 안내 문구 옆에 상태별 작은 그림을 함께 보여 준다.
 */
export default function StatusNote({ status, children }) {
  const image = ENDED_IMAGES[status];
  if (!image) return <p className="panel-note">{children}</p>;

  return (
    <div className="status-note">
      <img src={image} alt="" className="status-note-image" width="52" height="52" />
      <p className="panel-text">{children}</p>
    </div>
  );
}
