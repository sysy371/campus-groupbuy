import { useNavigate } from 'react-router';
import { api } from '../api.js';
import { useSubmit } from '../hooks.js';
import GroupBuyForm from '../components/GroupBuyForm.jsx';
import PageTitle from '../components/PageTitle.jsx';

const EMPTY = { title: '', description: '', unitPrice: '', targetQuantity: '', maxQuantity: '', maxPerUser: '' };

/** 공구 개설. 연 사람이 개설자(소유자)가 된다. */
export default function NewGroupBuyPage() {
  const navigate = useNavigate();
  const { pending, error, submit } = useSubmit();

  async function handleSubmit(body) {
    const result = await submit(() => api('/group-buys', { method: 'POST', body }));
    if (result.ok) navigate(`/group-buys/${result.data.id}`);
  }

  return (
    <section className="card form-wide">
      <PageTitle>공구 열기</PageTitle>
      <div className="form-head">
        <h1>공구 열기</h1>
      </div>
      <GroupBuyForm initial={EMPTY} submitLabel={pending ? '여는 중…' : '공구 열기'} pending={pending} error={error} onSubmit={handleSubmit} />
    </section>
  );
}
