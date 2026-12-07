/**
 * 신청 수량 막대. 막대 전체 길이가 최대 수량이고, 세로선이 목표 수량 위치다.
 * 목표를 넘으면 마감 때 구매가 확정되고, 최대에 닿으면 자동 마감된다.
 * 남은 수량은 아직 참여할 수 있는(모집 중인) 공구에만 보여 준다.
 */
export default function QuantityProgress({ groupBuy }) {
  const { reservedQuantity, targetQuantity, maxQuantity, remainingQuantity, status } = groupBuy;
  const filled = Math.min(100, (reservedQuantity / maxQuantity) * 100);
  const target = (targetQuantity / maxQuantity) * 100;
  const reached = reservedQuantity >= targetQuantity;

  return (
    <div className="progress">
      <div
        className="progress-track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={maxQuantity}
        aria-valuenow={reservedQuantity}
        aria-label="신청 수량"
      >
        <div className={`progress-fill${reached ? ' progress-fill-reached' : ''}`} style={{ width: `${filled}%` }} />
        <div className="progress-target" style={{ left: `${target}%` }} title={`목표 ${targetQuantity}개`} />
      </div>
      <p className="progress-text">
        <span className="progress-summary">
          <strong>{reservedQuantity}개</strong> 신청 · 목표 {targetQuantity}개 · 최대 {maxQuantity}개
        </span>
        {status === 'OPEN' && (
          <span className={`progress-remaining${reached ? ' progress-remaining-reached' : ''}`}>
            남은 수량 {remainingQuantity}개
          </span>
        )}
      </p>
    </div>
  );
}
