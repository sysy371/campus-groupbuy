import { loadConfig } from './config.js';
import { openDb } from './db.js';
import { createApp } from './app.js';

const config = loadConfig();
const db = openDb(config.dbPath);
const app = createApp({
  db,
  jwtSecret: config.jwtSecret,
  jwtTtlSeconds: config.jwtTtlSeconds,
  staticDir: config.staticDir
});
if (!app.locals.servesFrontend) {
  console.warn(`화면 빌드(${config.staticDir})가 없어 API만 제공합니다. 화면까지 보려면 frontend에서 npm run build를 실행하세요.`);
}

const server = app.listen(config.port, config.host, (error) => {
  if (error) {
    console.error('서버를 시작하지 못했습니다:', error.message);
    process.exit(1);
  }
  console.log(`캠퍼스 공동구매 서버 실행 중: http://${config.host}:${config.port}`);
});

// docker stop은 SIGTERM을 보낸다. 받으면 진행 중인 요청을 마치고 종료한다.
function shutdown(signal) {
  console.log(`${signal} 신호를 받아 서버를 종료합니다.`);
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
