import { Link, useSearchParams } from 'react-router';
import { useApiData } from '../hooks.js';
import { dateTime, won } from '../format.js';
import { ErrorMessage } from '../components/Message.jsx';
import { GroupBuyStatusBadge, ParticipationStatusBadge } from '../components/StatusBadge.jsx';
import GroupBuyCard from '../components/GroupBuyCard.jsx';
import EmptyState from '../components/EmptyState.jsx';
import campusBag from '../assets/images/campus-bag.svg';
import PageTitle from '../components/PageTitle.jsx';

const TABS = [
  ['joined', '내 참여'],
  ['owned', '내가 연 공구']
];

/** 내 공구함: 내가 참여한 공구와 내가 연 공구. 보고 있는 탭은 주소(?tab=)에 남는다. */
export default function MyPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'owned' ? 'owned' : 'joined';

  return (
    <section>
      <PageTitle>내 공구함</PageTitle>
      <div className="page-head">
        <div>
          <h1>내 공구함</h1>
          <p className="muted">참여한 공구의 진행 상황과 내가 연 공구를 한곳에서 확인합니다.</p>
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="내 공구함">
        {TABS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            className={`tab${tab === value ? ' tab-active' : ''}`}
            onClick={() => setParams(value === 'joined' ? {} : { tab: value })}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'joined' ? <MyParticipations /> : <MyGroupBuys />}
    </section>
  );
}

function MyParticipations() {
  const { data, error, loading } = useApiData('/me/participations');

  return (
    <>
      <ErrorMessage error={error} />
      {loading && !data && <p className="loading-state">불러오는 중…</p>}
      {data && data.length === 0 && (
        <EmptyState image={campusBag}><p>아직 참여한 공구가 없습니다. <Link to="/">공구 목록</Link>에서 골라 보세요.</p></EmptyState>
      )}
      {data && data.length > 0 && (
        <ul className="my-list">
          {data.map(({ participation, groupBuy }) => (
            <li key={participation.id} className="card my-item">
              <div className="card-head">
                <Link to={`/group-buys/${groupBuy.id}`} className="my-item-title">{groupBuy.title}</Link>
                <ParticipationStatusBadge status={participation.status} />
              </div>
              <p className="my-item-line">
                <span className="my-item-summary">
                  {participation.quantity}개 · {won(participation.quantity * groupBuy.unitPrice)}
                </span>
                <span className="muted">· 신청 {dateTime(participation.createdAt)}</span>
              </p>
              <p className="my-item-line muted">
                <span>공구 상태</span>
                <GroupBuyStatusBadge status={groupBuy.status} />
                <span>· 개설자 {groupBuy.owner.name}</span>
              </p>
              <p className="my-item-guide">{participationGuide(participation, groupBuy)}</p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function MyGroupBuys() {
  const { data, error, loading } = useApiData('/me/group-buys');

  return (
    <>
      <ErrorMessage error={error} />
      {loading && !data && <p className="loading-state">불러오는 중…</p>}
      {data && data.length === 0 && (
        <EmptyState><p>아직 연 공구가 없습니다. <Link to="/group-buys/new">공구 열기</Link></p></EmptyState>
      )}
      {data && data.length > 0 && (
        <div className="card-grid">
          {data.map((groupBuy) => <GroupBuyCard key={groupBuy.id} groupBuy={groupBuy} />)}
        </div>
      )}
    </>
  );
}

/** 참여 상태에 따라 참여자가 다음에 할 일 */
function participationGuide(participation, groupBuy) {
  switch (participation.status) {
    case 'JOINED':
      return '모집 중입니다. 상세 화면에서 수량을 바꾸거나 참여를 취소할 수 있습니다.';
    case 'CONFIRMED':
      return '구매가 확정되었습니다. 개설자에게 물건을 받아 가세요.';
    case 'RECEIVED':
      return '물건을 받았습니다.';
    case 'VOIDED':
      return groupBuy.status === 'FAILED'
        ? '목표 수량에 못 미쳐 공구가 무산되었습니다.'
        : '개설자가 공구를 취소했습니다.';
    case 'CANCELLED':
      return '참여를 취소했습니다.';
    default:
      return '';
  }
}
