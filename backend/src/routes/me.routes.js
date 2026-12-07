import { Router } from 'express';

/** 로그인한 사용자 본인의 정보와 목록. /api/me 아래에 연결한다. */
export function meRouter({ groupBuys, participations, auth }) {
  const router = Router();

  // 내 정보: 토큰으로 확인한 사용자의 공개 정보만 돌려준다.
  router.get('/', auth.requireAuth, (req, res) => {
    res.json(req.user);
  });

  // 내 참여 목록 (공구 정보 포함)
  router.get('/participations', auth.requireAuth, (req, res) => {
    res.json(participations.listMine(req.user));
  });

  // 내가 연 공구 목록
  router.get('/group-buys', auth.requireAuth, (req, res) => {
    res.json(groupBuys.listOwnedBy(req.user));
  });

  return router;
}
