import { useState } from 'react';
import { ErrorMessage } from './Message.jsx';

// 가격·수량 항목. 참여 기록이 생기면 바꿀 수 없다 (서버의 FIELDS_LOCKED 규칙).
const NUMBER_FIELDS = [
  ['unitPrice', '개당 가격 (원)', '0~1,000,000원'],
  ['targetQuantity', '목표 수량', '이만큼 모이면 마감할 때 구매가 확정됩니다. 모자라면 무산됩니다.'],
  ['maxQuantity', '최대 수량', '이만큼 모이면 자동으로 마감됩니다. 목표 수량 이상, 1000개 이하'],
  ['maxPerUser', '1인 최대 수량', '한 사람이 신청할 수 있는 최대 개수 (최대 수량 이하)']
];

const toNumber = (text) => (text.trim() === '' ? undefined : Number(text));

/**
 * 공구 개설·수정 폼. 값은 문자열로 들고 있다가 보낼 때 숫자로 바꾼다.
 * 규칙은 안내 문구로 보여 주고, 실제 검사는 서버가 한다 (실패 이유는 error로 표시).
 */
export default function GroupBuyForm({ initial, fieldsLocked = false, submitLabel, pending, error, onSubmit }) {
  const [form, setForm] = useState(initial);
  const update = (field) => (event) => setForm({ ...form, [field]: event.target.value });

  function handleSubmit(event) {
    event.preventDefault();
    const body = { title: form.title, description: form.description };
    // 잠긴 공구는 제목·설명만 보낸다.
    if (!fieldsLocked) for (const [field] of NUMBER_FIELDS) body[field] = toNumber(form[field]);
    onSubmit(body);
  }

  return (
    <form className="form" onSubmit={handleSubmit}>
      <ErrorMessage error={error} />
      <div className="form-section">
        <h2 className="form-section-title">기본 정보</h2>
        <div className="field">
          <label htmlFor="title">제목</label>
          <input id="title" value={form.title} onChange={update('title')} placeholder="예: 생수 2L 6개 묶음" />
          <p className="hint">1~60자</p>
        </div>
        <div className="field">
          <label htmlFor="description">설명</label>
          <textarea id="description" rows={4} value={form.description} onChange={update('description')}
            placeholder="상품 정보, 수령 장소와 시간 등" />
          <p className="hint">2000자 이하, 생략 가능</p>
        </div>
      </div>

      <div className="form-section">
        <h2 className="form-section-title">가격 및 수량 조건</h2>
        {fieldsLocked && (
          <p className="message message-info">
            참여 기록이 있어 가격과 수량은 바꿀 수 없습니다. 참여자가 본 조건이 그대로 유지되도록 하기 위해서입니다.
          </p>
        )}
        <div className="field-grid">
          {NUMBER_FIELDS.map(([field, label, hint]) => (
            <div className="field" key={field}>
              <label htmlFor={field}>{label}</label>
              <input id={field} type="number" inputMode="numeric" value={form[field]} onChange={update(field)} disabled={fieldsLocked} />
              <p className="hint">{hint}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="form-actions">
        <button className="button" disabled={pending}>{submitLabel}</button>
      </div>
    </form>
  );
}
