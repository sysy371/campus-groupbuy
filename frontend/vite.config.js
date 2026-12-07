import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 개발 중에는 Vite(5173)가 화면을, Express(3000)가 API를 맡는다. /api 요청은 Express로 넘긴다.
// 배포할 때는 npm run build 결과(dist)를 Express가 같은 주소에서 함께 제공하므로 이 설정이 필요 없다.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { '/api': 'http://127.0.0.1:3000' }
  }
});
