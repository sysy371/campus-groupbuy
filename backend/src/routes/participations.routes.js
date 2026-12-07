import { Router } from 'express';
import { readBody, parseId, intField } from '../validate.js';

const QUANTITY_RULE = { label: '수량', min: 1, max: 1000 };

/** 참여 관련 API. /api 아래에 연결한다. */
export function participationsRouter({ service, auth }) {
  const router = Router();

  // 공구 참여: { quantity }
  router.post('/group-buys/:id/participations', auth.requireAuth, (req, res) => {
    const groupBuyId = parseId(req.params.id, '공동구매 ID');
    const body = readBody(req.body, ['quantity']);
    const quantity = intField(body, 'quantity', QUANTITY_RULE);

    const joined = service.join(req.user, groupBuyId, quantity);
    res.status(201).location(`/api/participations/${joined.participation.id}`).json(joined);
  });

  return router;
}
