import express from 'express';
import { errorHandler, notFound } from './errors.js';
import { createAuthMiddleware } from './auth/middleware.js';
import { createGroupBuyService } from './services/groupBuys.service.js';
import { createParticipationService } from './services/participations.service.js';
import { authRouter } from './routes/auth.routes.js';
import { meRouter } from './routes/me.routes.js';
import { groupBuysRouter } from './routes/groupBuys.routes.js';
import { participationsRouter } from './routes/participations.routes.js';
import { serveFrontend } from './frontend.js';

/**
 * Express 앱을 만든다.
 * 서버 실행(server.js)과 자동화 테스트가 같은 함수를 사용한다.
 * staticDir를 주면 그 폴더의 빌드한 화면도 함께 제공한다.
 */
export function createApp({ db, jwtSecret, jwtTtlSeconds = 3600, staticDir }) {
  if (!jwtSecret) throw new Error('createApp에는 jwtSecret이 필요합니다.');

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));

  // 업무 규칙(서비스)과 인증 미들웨어
  const auth = createAuthMiddleware({ db, secret: jwtSecret });
  const groupBuys = createGroupBuyService(db);
  const participations = createParticipationService(db, { groupBuys });

  app.get('/api/health', (req, res) => {
    db.prepare('SELECT 1').get(); // DB 연결까지 확인한다.
    res.json({ status: 'ok' });
  });

  app.use('/api/auth', authRouter({ db, jwtSecret, jwtTtlSeconds }));
  app.use('/api/me', meRouter({ groupBuys, participations, auth }));
  app.use('/api/group-buys', groupBuysRouter({ service: groupBuys, participations, auth }));
  app.use('/api', participationsRouter({ service: participations, auth }));

  // 위에서 처리하지 않은 /api 요청은 JSON 404로 응답한다.
  app.use('/api', () => {
    throw notFound('요청한 API가 없습니다.');
  });

  // 빌드한 화면을 제공하고, 화면도 API도 아닌 요청은 JSON 404로 응답한다.
  app.locals.servesFrontend = staticDir ? serveFrontend(app, staticDir) : false;
  app.use(() => {
    throw notFound('요청한 주소가 없습니다.');
  });

  app.use(errorHandler);
  return app;
}
