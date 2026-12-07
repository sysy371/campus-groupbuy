/**
 * 예상 가능한 실패(입력 오류, 권한 없음, 상태 충돌 등)를 나타내는 오류.
 * 오류 처리 미들웨어가 status와 { code, message }로 응답한다.
 */
export class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
  }
}

export const badInput = (message) =>
  new AppError(400, 'BAD_INPUT', message);

export const unauthorized = (code, message) =>
  new AppError(401, code, message);

export const forbidden = (message = '이 작업을 할 권한이 없습니다.') =>
  new AppError(403, 'FORBIDDEN', message);

export const notFound = (message = '대상을 찾을 수 없습니다.') =>
  new AppError(404, 'NOT_FOUND', message);

export const conflict = (code, message) =>
  new AppError(409, code, message);

export const invalidState = (message = '현재 상태에서는 이 작업을 할 수 없습니다.') =>
  new AppError(409, 'INVALID_STATE', message);

/**
 * Express 오류 처리 미들웨어.
 * - AppError: 지정한 상태 코드와 code로 응답
 * - 깨진 JSON 본문: 400 BAD_INPUT
 * - 그 밖의 오류: 500 INTERNAL_ERROR (트랜잭션 안의 변경은 이미 롤백된 상태)
 */
export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  if (error instanceof AppError) {
    if (error.status === 401) res.set('WWW-Authenticate', 'Bearer');
    return res.status(error.status).json({ code: error.code, message: error.message });
  }

  if (error?.type === 'entity.parse.failed') {
    return res.status(400).json({ code: 'BAD_INPUT', message: '요청 본문이 올바른 JSON 형식이 아닙니다.' });
  }
  if (error?.type === 'entity.too.large') {
    return res.status(400).json({ code: 'BAD_INPUT', message: '요청 본문이 너무 큽니다.' });
  }

  console.error('[INTERNAL_ERROR]', req.method, req.originalUrl, error);
  return res.status(500).json({
    code: 'INTERNAL_ERROR',
    message: '처리 중 오류가 발생했습니다. 변경 내용은 저장되지 않았습니다.'
  });
}
