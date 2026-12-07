import express from 'express';
import { errorHandler, notFound } from './errors.js';
import { authRouter } from './routes/auth.routes.js';

/**
 * Express 앱을 만든다.
 * 서버 실행(server.js)과 자동화 테스트가 같은 함수를 사용한다.
 */
export function createApp({ db, jwtSecret, jwtTtlSeconds = 3600 }) {
  if (!jwtSecret) throw new Error('createApp에는 jwtSecret이 필요합니다.');

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));

  app.get('/api/health', (req, res) => {
    db.prepare('SELECT 1').get(); // DB 연결까지 확인한다.
    res.json({ status: 'ok' });
  });

  app.use('/api/auth', authRouter({ db, jwtSecret, jwtTtlSeconds }));

  // 위에서 처리하지 않은 /api 요청은 JSON 404로 응답한다.
  app.use('/api', () => {
    throw notFound('요청한 API가 없습니다.');
  });

  app.use(errorHandler);
  return app;
}
