import express from 'express';

/**
 * Express 앱을 만든다.
 * 서버 실행(server.js)과 자동화 테스트가 같은 함수를 사용한다.
 */
export function createApp({ db }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));

  app.get('/api/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  return app;
}
