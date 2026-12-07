import { Link, useSearchParams } from 'react-router';
import { useAuth } from '../auth.jsx';
import { useApiData } from '../hooks.js';
import { ErrorMessage } from '../components/Message.jsx';
import GroupBuyCard from '../components/GroupBuyCard.jsx';
import EmptyState from '../components/EmptyState.jsx';
import campusHero from '../assets/images/campus-hero.svg';
import stepOpen from '../assets/images/step-open.svg';
import stepJoin from '../assets/images/step-join.svg';
import stepClose from '../assets/images/step-close.svg';
import stepPickup from '../assets/images/step-pickup.svg';
import PageTitle from '../components/PageTitle.jsx';

const STEPS = [
  ['01', '모집', stepOpen, '로그인한 학생이 공구를 엽니다. 개당 가격, 목표 수량, 최대 수량, 1인 최대 수량을 정합니다.'],
  ['02', '참여', stepJoin, '다른 학생이 수량을 정해 참여합니다. 모집 중에는 수량 변경과 참여 취소를 할 수 있습니다.'],
  ['03', '마감', stepClose, '개설자가 마감하면 목표 수량을 채웠을 때 구매 확정, 못 채웠을 때 무산됩니다. 최대 수량에 닿으면 자동으로 마감됩니다.'],
  ['04', '수령', stepPickup, '개설자가 물건을 전달하고 수령 확인을 누릅니다. 모두 받으면 공구가 완료됩니다.']
];

// 상태 필터 (값이 빈 문자열이면 전체)
const FILTERS = [
  ['', '전체'],
  ['OPEN', '모집 중'],
  ['CLOSED', '마감'],
  ['COMPLETED', '완료'],
  ['FAILED', '무산'],
  ['CANCELLED', '개설 취소']
];

/** 공구 목록. 로그인하지 않아도 볼 수 있다. 필터는 주소(?status=)에 남아 새로고침해도 유지된다. */
export default function GroupBuyListPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? '';
  const { data, error, loading } = useApiData(status ? `/group-buys?status=${status}` : '/group-buys');

  return (
    <section>
      <PageTitle />
      <div className="hero-banner">
        <div className="hero-copy">
          <h1>공동구매</h1>
          <p className="muted">필요한 만큼만 모아서 함께 사고, 캠퍼스에서 받아 가세요.</p>
          {user && (
            <div className="hero-actions">
              <Link to="/group-buys/new" className="button">공구 열기</Link>
            </div>
          )}
        </div>
        <img src={campusHero} alt="" className="hero-illustration" width="320" height="176" />
      </div>

      <section className="how-section" aria-labelledby="how-title">
        <h2 id="how-title" className="how-heading">이렇게 진행돼요</h2>
        <ol className="how-grid">
          {STEPS.map(([num, title, image, desc]) => (
            <li key={num} className="how-step">
              <img src={image} alt="" className="how-icon" width="44" height="44" />
              <div className="how-body">
                <p className="how-step-title">
                  <span className="how-step-num">{num}</span>
                  <span>{title}</span>
                </p>
                <p className="how-step-desc">{desc}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <div className="tabs" role="tablist" aria-label="상태 필터">
        {FILTERS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={status === value}
            className={`tab${status === value ? ' tab-active' : ''}`}
            onClick={() => setParams(value ? { status: value } : {})}
          >
            {label}
          </button>
        ))}
      </div>

      <ErrorMessage error={error} />
      {loading && !data && <p className="loading-state">불러오는 중…</p>}
      {data && data.length === 0 && <EmptyState><p>해당하는 공동구매가 없습니다.</p></EmptyState>}
      {data && data.length > 0 && (
        <div className="card-grid">
          {data.map((groupBuy) => <GroupBuyCard key={groupBuy.id} groupBuy={groupBuy} />)}
        </div>
      )}
    </section>
  );
}
