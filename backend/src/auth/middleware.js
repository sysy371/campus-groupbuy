import { unauthorized } from '../errors.js';
import { verifyToken } from './tokens.js';

/**
 * 요청의 Authorization 헤더로 사용자를 확인하는 미들웨어를 만든다.
 * - requireAuth: 로그인이 필요한 API. 토큰이 없으면 401.
 * - optionalAuth: 로그인하지 않아도 되는 API. 토큰이 있으면 사용자를 확인한다.
 * 확인된 사용자는 req.user에 담긴다. 요청 본문의 사용자 정보는 신뢰하지 않는다.
 */
export function createAuthMiddleware({ db, secret }) {
  const findUser = db.prepare('SELECT id, username, name FROM users WHERE id = ?');

  function authenticate(req) {
    const header = req.get('Authorization');
    if (header === undefined) return null;

    const match = /^Bearer ([^\s]+)$/.exec(header);
    if (!match) throw unauthorized('TOKEN_REQUIRED', '로그인이 필요합니다.');

    const userId = verifyToken(match[1], secret);
    const user = findUser.get(userId);
    // 서명은 맞지만 사용자가 없는 경우 (예: DB를 초기화한 뒤 예전 토큰 사용)
    if (!user) throw unauthorized('INVALID_TOKEN', '인증 정보가 올바르지 않습니다. 다시 로그인해 주세요.');
    return { id: user.id, username: user.username, name: user.name };
  }

  return {
    requireAuth(req, res, next) {
      const user = authenticate(req);
      if (!user) throw unauthorized('TOKEN_REQUIRED', '로그인이 필요합니다.');
      req.user = user;
      next();
    },
    optionalAuth(req, res, next) {
      req.user = authenticate(req);
      next();
    }
  };
}
