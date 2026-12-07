import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useApiData, useSubmit } from '../hooks.js';
import { ErrorMessage } from '../components/Message.jsx';
import GroupBuyForm from '../components/GroupBuyForm.jsx';
import PageTitle from '../components/PageTitle.jsx';

/**
 * 공구 수정. 개설자만, 모집 중일 때만 수정할 수 있다.
 * 화면에서도 막지만, 서버가 같은 규칙을 다시 검사한다 (403 FORBIDDEN, 409 INVALID_STATE / FIELDS_LOCKED).
 */
export default function EditGroupBuyPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data: groupBuy, error: loadError } = useApiData(`/group-buys/${id}`);
  const { pending, error, submit } = useSubmit();

  if (!groupBuy) return loadError ? <ErrorMessage error={loadError} /> : <p className="loading-state">불러오는 중…</p>;

  const back = <Link to={`/group-buys/${id}`} className="back-link">← 공구로 돌아가기</Link>;
  if (groupBuy.owner.id !== user.id) {
    return <section className="stack">{back}<p className="message message-error">본인이 연 공구만 수정할 수 있습니다.</p></section>;
  }
  if (groupBuy.status !== 'OPEN') {
    return <section className="stack">{back}<p className="message message-error">모집 중인 공구만 수정할 수 있습니다.</p></section>;
  }

  async function handleSubmit(body) {
    const result = await submit(() => api(`/group-buys/${id}`, { method: 'PATCH', body }));
    if (result.ok) navigate(`/group-buys/${id}`);
  }

  const initial = {
    title: groupBuy.title,
    description: groupBuy.description,
    unitPrice: String(groupBuy.unitPrice),
    targetQuantity: String(groupBuy.targetQuantity),
    maxQuantity: String(groupBuy.maxQuantity),
    maxPerUser: String(groupBuy.maxPerUser)
  };

  return (
    <section className="stack">
      <PageTitle>공구 수정</PageTitle>
      {back}
      <div className="card form-wide">
        <div className="form-head">
          <h1>공구 수정</h1>
        </div>
        <GroupBuyForm initial={initial} fieldsLocked={groupBuy.fieldsLocked} submitLabel={pending ? '저장 중…' : '저장'}
          pending={pending} error={error} onSubmit={handleSubmit} />
      </div>
    </section>
  );
}
