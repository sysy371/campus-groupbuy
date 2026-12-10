# 캠퍼스 공동구매: React 화면과 Express API를 한 컨테이너에서 실행한다.
#
#   docker build -t campus-groupbuy .
#   docker run -d -p 3000:3000 -v campus-groupbuy-data:/app/data campus-groupbuy
#
# 같은 Node.js 이미지로 화면을 빌드하고, 서버를 실행하고, (선택) 테스트를 돌린다.
ARG NODE_IMAGE=node:24.23.0-alpine

# 1) React 화면 빌드 → /app/frontend/dist
FROM ${NODE_IMAGE} AS frontend-build
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# 2) 서버 실행에 필요한 의존성만 설치 (개발용 패키지 없음)
FROM ${NODE_IMAGE} AS backend-deps
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev

# 3) (선택) 실행 이미지와 같은 환경에서 자동화 테스트: docker build --target test .
#    기본 빌드는 마지막 단계만 만들기 때문에 이 단계는 실행되지 않는다.
FROM ${NODE_IMAGE} AS test
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci
COPY backend/ ./
RUN npm test

# 4) 실행 이미지
FROM ${NODE_IMAGE}
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DB_PATH=/app/data/app.sqlite

WORKDIR /app/backend
COPY --from=backend-deps /app/backend/node_modules ./node_modules
COPY backend/package.json ./
COPY backend/src ./src
# DB 내용 확인 명령: docker exec <컨테이너 이름> node scripts/show-db.js [공구 번호]
COPY backend/scripts ./scripts
# 서버는 기본으로 backend 옆의 frontend/dist를 화면으로 제공한다 (STATIC_DIR).
COPY --from=frontend-build /app/frontend/dist /app/frontend/dist

# DB 파일과 JWT 서명 키는 /app/data에 생긴다. 볼륨으로 연결하면 컨테이너를 새로 만들어도 유지된다.
# 코드는 root 소유(읽기 전용)로 두고, 서버는 쓰기 권한이 /app/data에만 있는 node 사용자로 실행한다.
RUN mkdir -p /app/data && chown node:node /app/data
VOLUME /app/data
USER node

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + process.env.PORT + '/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"

# npm을 거치지 않고 node로 바로 실행해야 docker stop의 SIGTERM을 서버가 직접 받아 정상 종료한다.
CMD ["node", "--disable-warning=ExperimentalWarning", "src/server.js"]
