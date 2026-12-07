import express from 'express';
import { existsSync } from 'node:fs';
import { extname, join, sep } from 'node:path';

/**
 * 빌드한 React 화면(frontend/dist)을 API와 같은 서버·같은 주소에서 제공한다.
 * 화면이 API를 상대 경로(/api/...)로 부르므로, 배포한 주소 그대로 API가 호출된다.
 * index.html이 없으면(화면을 빌드하지 않았으면) 아무것도 하지 않고 false를 돌려준다.
 */
export function serveFrontend(app, staticDir) {
  const indexPath = join(staticDir, 'index.html');
  if (!existsSync(indexPath)) return false;

  // 빌드 파일 이름에 내용 해시가 붙는 assets/는 오래 캐시하고, 나머지는 매번 새 버전인지 확인하게 한다.
  const assetsDir = join(staticDir, 'assets') + sep;
  app.use(express.static(staticDir, {
    setHeaders(res, filePath) {
      res.set('Cache-Control', filePath.startsWith(assetsDir) ? 'public, max-age=31536000, immutable' : 'no-cache');
    }
  }));

  // /group-buys/3 같은 화면 주소로 바로 들어오거나 새로고침하면 index.html을 주고, 화면 라우터가 처리한다.
  // 확장자가 있는 주소(없는 .js, .png 등)는 화면을 주지 않고 404로 넘긴다.
  app.use((req, res, next) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || extname(req.path)) return next();
    res.set('Cache-Control', 'no-cache');
    res.sendFile(indexPath, (error) => {
      if (error) next(error);
    });
  });
  return true;
}
