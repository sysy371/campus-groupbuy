import { Router } from 'express';
import { readBody, parseId, stringField, intField } from '../validate.js';
import { badInput } from '../errors.js';
import { GROUP_BUY_STATUSES } from '../services/groupBuys.service.js';

// 공구 입력 항목별 규칙. 개설과 수정이 같은 규칙을 쓴다.
const FIELD_RULES = {
  title: { type: 'string', label: '제목', min: 1, max: 60 },
  description: { type: 'string', label: '설명', min: 0, max: 2000 },
  unitPrice: { type: 'int', label: '가격', min: 0, max: 1_000_000 },
  targetQuantity: { type: 'int', label: '목표 수량', min: 1, max: 1000 },
  maxQuantity: { type: 'int', label: '최대 수량', min: 1, max: 1000 },
  maxPerUser: { type: 'int', label: '1인 최대 수량', min: 1, max: 1000 }
};
const FIELDS = Object.keys(FIELD_RULES);

function readField(body, field, required) {
  const rule = FIELD_RULES[field];
  return rule.type === 'string'
    ? stringField(body, field, { ...rule, required })
    : intField(body, field, { ...rule, required });
}

export function groupBuysRouter({ service, participations, auth }) {
  const router = Router();

  // 공구 목록: 누구나 볼 수 있다. ?status=OPEN 처럼 상태로 거를 수 있다.
  router.get('/', (req, res) => {
    const { status } = req.query;
    if (status !== undefined && !GROUP_BUY_STATUSES.includes(status)) {
      throw badInput(`상태: ${GROUP_BUY_STATUSES.join(', ')} 중 하나여야 합니다.`);
    }
    res.json(service.list({ status }));
  });

  // 공구 상세: 누구나 볼 수 있다. 로그인했으면 이 공구에 대한 내 참여를 함께 돌려준다.
  router.get('/:id', auth.optionalAuth, (req, res) => {
    const id = parseId(req.params.id, '공동구매 ID');
    const groupBuy = service.get(id);
    const myParticipation = req.user ? participations.findMine(req.user, id) : null;
    res.json({ ...groupBuy, myParticipation });
  });

  // 공구 개설: 설명을 뺀 모든 항목이 필수다.
  router.post('/', auth.requireAuth, (req, res) => {
    const body = readBody(req.body, FIELDS);
    const input = {};
    for (const field of FIELDS) input[field] = readField(body, field, field !== 'description');
    input.description ??= '';

    const created = service.create(req.user, input);
    res.status(201).location(`/api/group-buys/${created.id}`).json(created);
  });

  // 공구 수정: 보낸 항목만 바꾼다. 하나도 없으면 400.
  router.patch('/:id', auth.requireAuth, (req, res) => {
    const id = parseId(req.params.id, '공동구매 ID');
    const body = readBody(req.body, FIELDS);
    const changes = {};
    for (const field of FIELDS) {
      const value = readField(body, field, false);
      if (value !== undefined) changes[field] = value;
    }
    if (Object.keys(changes).length === 0) throw badInput('수정할 항목을 하나 이상 보내 주세요.');

    res.json(service.update(req.user, id, changes));
  });

  // 마감: 본문 없음. 결과(CLOSED 또는 FAILED)는 응답의 status로 알 수 있다.
  router.post('/:id/close', auth.requireAuth, (req, res) => {
    const id = parseId(req.params.id, '공동구매 ID');
    readBody(req.body, [], { allowEmpty: true });
    res.json(service.close(req.user, id));
  });

  // 개설 취소: 본문 없음.
  router.post('/:id/cancel', auth.requireAuth, (req, res) => {
    const id = parseId(req.params.id, '공동구매 ID');
    readBody(req.body, [], { allowEmpty: true });
    res.json(service.cancel(req.user, id));
  });

  // 공구 삭제: 성공하면 본문 없이 204.
  router.delete('/:id', auth.requireAuth, (req, res) => {
    service.remove(req.user, parseId(req.params.id, '공동구매 ID'));
    res.status(204).end();
  });

  return router;
}
