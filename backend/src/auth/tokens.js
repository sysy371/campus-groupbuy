import jwt from 'jsonwebtoken';
import { unauthorized } from '../errors.js';

const ISSUER = 'campus-groupbuy';
const AUDIENCE = 'campus-groupbuy-web';

/**
 * 로그인한 사용자에게 줄 JWT를 만든다.
 * 토큰에는 사용자 ID(sub), 만료 시각(exp), 발급자(iss), 사용 대상(aud)만 담는다.
 */
export function issueToken(userId, { secret, ttlSeconds }) {
  return jwt.sign({}, secret, {
    algorithm: 'HS256',
    subject: String(userId),
    issuer: ISSUER,
    audience: AUDIENCE,
    expiresIn: ttlSeconds
  });
}

/**
 * JWT의 서명·만료·발급자·대상을 검증하고 사용자 ID를 돌려준다.
 * 서명을 먼저 검사하므로, 변조된 토큰은 만료 여부와 관계없이 INVALID_TOKEN이다.
 */
export function verifyToken(token, secret) {
  try {
    const payload = jwt.verify(token, secret, { algorithms: ['HS256'], issuer: ISSUER, audience: AUDIENCE });
    if (typeof payload.sub !== 'string' || !/^[1-9]\d*$/.test(payload.sub) || typeof payload.exp !== 'number') {
      throw new Error('필수 클레임이 없거나 형식이 다릅니다.');
    }
    return Number(payload.sub);
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw unauthorized('TOKEN_EXPIRED', '로그인이 만료되었습니다. 다시 로그인해 주세요.');
    }
    throw unauthorized('INVALID_TOKEN', '인증 정보가 올바르지 않습니다. 다시 로그인해 주세요.');
  }
}
