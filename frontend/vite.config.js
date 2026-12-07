import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 개발 중에는 Vite(5173)가 화면을, Express(3000)가 API를 맡는다. /api 요청은 Express로 넘긴다.
// 배포할 때는 npm run build 결과(dist)를 Express가 같은 주소에서 함께 제공하므로 이 설정이 필요 없다.
export default defineConfig({
  plugins: [react()],
  build: {
    // 개발 PC(Windows, Node 24.11)에서 경로에 한글이 있으면(예: 웹서비스설계) fs.rmSync의
    // 폴더 삭제가 프로세스를 비정상 종료시킨다. Vite가 이전 dist를 지울 때도 이 함수를 써서
    // 빌드가 죽으므로, 지우기는 package.json의 prebuild가 비동기 fs.promises.rm으로 맡는다.
    emptyOutDir: false
  },
  server: {
    proxy: { '/api': 'http://127.0.0.1:3000' }
  }
});
