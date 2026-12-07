import { Link, useSearchParams } from 'react-router';
import { useAuth } from '../auth.jsx';
import { useApiData } from '../hooks.js';
import { ErrorMessage } from '../components/Message.jsx';
import GroupBuyCard from '../components/GroupBuyCard.jsx';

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
      <div className="page-head">
        <div>
          <h1>공동구매</h1>
          <p className="muted">필요한 만큼만 모아서 함께 사고, 캠퍼스에서 받아 가세요.</p>
        </div>
        {user && <Link to="/group-buys/new" className="button">공구 열기</Link>}
      </div>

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
      {loading && !data && <p className="muted">불러오는 중…</p>}
      {data && data.length === 0 && <p className="empty">해당하는 공동구매가 없습니다.</p>}
      {data && data.length > 0 && (
        <div className="card-grid">
          {data.map((groupBuy) => <GroupBuyCard key={groupBuy.id} groupBuy={groupBuy} />)}
        </div>
      )}
    </section>
  );
}
