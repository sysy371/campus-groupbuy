import { Link } from 'react-router';
import { won } from '../format.js';
import { GroupBuyStatusBadge } from './StatusBadge.jsx';
import QuantityProgress from './QuantityProgress.jsx';

/** 목록에 보이는 공구 한 건 */
export default function GroupBuyCard({ groupBuy }) {
  return (
    <Link to={`/group-buys/${groupBuy.id}`} className="card group-buy-card">
      <div className="card-head">
        <h2>{groupBuy.title}</h2>
        <GroupBuyStatusBadge status={groupBuy.status} />
      </div>
      <p className="price"><span className="price-label">개당</span>{won(groupBuy.unitPrice)}</p>
      <QuantityProgress groupBuy={groupBuy} />
      <p className="card-meta">개설자 {groupBuy.owner.name} · 참여 {groupBuy.participantCount}명</p>
    </Link>
  );
}
