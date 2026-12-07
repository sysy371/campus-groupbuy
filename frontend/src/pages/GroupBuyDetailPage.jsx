import { Link, useParams } from 'react-router';
import { useAuth } from '../auth.jsx';
import { useApiData } from '../hooks.js';
import { dateTime, won } from '../format.js';
import { ErrorMessage } from '../components/Message.jsx';
import { GroupBuyStatusBadge } from '../components/StatusBadge.jsx';
import QuantityProgress from '../components/QuantityProgress.jsx';
import ParticipationPanel from '../components/ParticipationPanel.jsx';

/**
 * 공구 상세. 누구나 볼 수 있고, 로그인하면 서버가 내 참여(myParticipation)를 함께 보내 준다.
 * 로그인한 사용자가 바뀌면 다시 불러온다.
 */
export default function GroupBuyDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { data: groupBuy, error, reload } = useApiData(`/group-buys/${id}`, user?.id ?? null);

  if (!groupBuy) {
    if (!error) return <p className="muted">불러오는 중…</p>;
    return (
      <section className="stack">
        <ErrorMessage error={error} />
        <Link to="/">공구 목록으로</Link>
      </section>
    );
  }

  const isOwner = user?.id === groupBuy.owner.id;

  return (
    <section className="stack">
      <Link to="/" className="back-link">← 공구 목록</Link>

      <article className="card stack">
        <div className="card-head">
          <h1>{groupBuy.title}</h1>
          <GroupBuyStatusBadge status={groupBuy.status} />
        </div>
        <p className="price">개당 {won(groupBuy.unitPrice)}</p>
        <QuantityProgress groupBuy={groupBuy} />
        <ul className="facts">
          <li>1인 최대 {groupBuy.maxPerUser}개</li>
          <li>참여 {groupBuy.participantCount}명</li>
          <li>개설자 {groupBuy.owner.name}</li>
          <li>개설 {dateTime(groupBuy.createdAt)}</li>
          {groupBuy.closedAt && <li>종료 {dateTime(groupBuy.closedAt)}</li>}
        </ul>
        {groupBuy.description && <p className="description">{groupBuy.description}</p>}
      </article>

      {isOwner
        ? (
          <div className="card stack">
            <p className="panel-text">내가 연 공구입니다.</p>
            {groupBuy.status === 'OPEN' && <Link to={`/group-buys/${groupBuy.id}/edit`} className="button button-ghost">공구 수정</Link>}
          </div>
        )
        : <ParticipationPanel groupBuy={groupBuy} onChanged={reload} />}
    </section>
  );
}
