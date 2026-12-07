import { Router } from 'express';
import { readBody, parseId, intField } from '../validate.js';

const QUANTITY_RULE = { label: '수량', min: 1, max: 1000 };

/** 참여 관련 API. /api 아래에 연결한다. */
export function participationsRouter({ service, auth }) {
  const router = Router();

  // 참여자 목록 — 그 공구의 개설자만
  router.get('/group-buys/:id/participations', auth.requireAuth, (req, res) => {
    const groupBuyId = parseId(req.params.id, '공동구매 ID');
    res.json(service.listForGroupBuy(req.user, groupBuyId));
  });

  // 공구 참여: { quantity }
  router.post('/group-buys/:id/participations', auth.requireAuth, (req, res) => {
    const groupBuyId = parseId(req.params.id, '공동구매 ID');
    const body = readBody(req.body, ['quantity']);
    const quantity = intField(body, 'quantity', QUANTITY_RULE);

    const joined = service.join(req.user, groupBuyId, quantity);
    res.status(201).location(`/api/participations/${joined.participation.id}`).json(joined);
  });

  // 수량 변경: { quantity } — 참여자 본인만
  router.patch('/participations/:id', auth.requireAuth, (req, res) => {
    const participationId = parseId(req.params.id, '참여 ID');
    const body = readBody(req.body, ['quantity']);
    const quantity = intField(body, 'quantity', QUANTITY_RULE);

    res.json(service.changeQuantity(req.user, participationId, quantity));
  });

  // 참여 취소: 본문 없음 — 참여자 본인만
  router.post('/participations/:id/cancel', auth.requireAuth, (req, res) => {
    const participationId = parseId(req.params.id, '참여 ID');
    readBody(req.body, [], { allowEmpty: true });

    res.json(service.cancel(req.user, participationId));
  });

  // 수령 확인: 본문 없음 — 그 공구의 개설자만
  router.post('/participations/:id/pickup', auth.requireAuth, (req, res) => {
    const participationId = parseId(req.params.id, '참여 ID');
    readBody(req.body, [], { allowEmpty: true });

    res.json(service.pickup(req.user, participationId));
  });

  return router;
}
