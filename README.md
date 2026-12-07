# 캠퍼스 공동구매

학생이 과잠·굿즈·교재 공동구매를 열면, 다른 학생들이 수량을 정해 참여하고, 개설자가 마감과 수령 확인까지 관리하는 웹서비스입니다.

웹서비스설계 Term Project (개인)

> 개발 중입니다. 화면, Docker 실행 방법, 배포 정보는 구현과 함께 채웁니다.

## 문서

- [설계 문서](docs/design.md): 서비스 정의, 구현 범위, 권한, ERD, 상태 전이, 업무 규칙, 트랜잭션, API 목록, 테스트 계획, 배포 조건
- [API 명세](docs/api.md): 요청·응답 형식과 오류 코드

## 기술 스택

| 구분 | 기술 |
|---|---|
| 화면 | React, Vite |
| 서버 | Node.js 24, Express 5 |
| DB | SQLite (Node.js 내장 `node:sqlite`) |
| 인증 | JWT (jsonwebtoken), 비밀번호 scrypt 해시 |
| 테스트 | Node.js 내장 테스트 러너 (`node:test`) |
| 배포 | Docker, JCloud |

## 백엔드 실행

Node.js **24.x**가 필요합니다. SQLite는 Node.js에 내장된 모듈을 사용하므로 별도 DB 서버가 필요 없습니다.

```bash
cd backend
npm ci
npm start
```

- 기본 주소는 `http://127.0.0.1:3000`이며, `http://127.0.0.1:3000/api/health`가 `{"status":"ok"}`를 돌려주면 정상입니다.
- 첫 실행 때 `backend/data/app.sqlite`와 JWT 서명 키 파일 `backend/data/jwt-secret`이 자동으로 만들어집니다. 두 파일은 저장소에 올라가지 않습니다.
- DB를 초기화하려면 서버를 끄고 `backend/data/` 폴더를 지운 뒤 다시 실행합니다.
- Windows PowerShell에서 실행 정책 때문에 `npm`이 막히면 `npm.cmd`를 사용합니다.

### 환경변수

모두 선택 사항이며, 지정하지 않으면 기본값으로 실행됩니다.

| 변수 | 기본값 | 설명 |
|---|---|---|
| `HOST` | `127.0.0.1` | 서버가 접속을 받을 주소. Docker에서는 `0.0.0.0` |
| `PORT` | `3000` | 서버 포트 |
| `DB_PATH` | `backend/data/app.sqlite` | SQLite 파일 경로 |
| `JWT_SECRET` | (자동 생성) | JWT 서명 키, 32자 이상. 지정하지 않으면 DB 폴더의 `jwt-secret` 파일을 만들어 사용 |
| `JWT_TTL_SECONDS` | `3600` | 로그인 토큰 유효 시간(초) |

## 테스트

```bash
cd backend
npm test
```

테스트마다 임시 폴더에 새 DB를 만들고 실제 HTTP 서버를 띄워 API를 호출합니다. 실행 중인 서버나 `backend/data/`의 DB에는 영향을 주지 않습니다.

## 폴더 구조

```text
.
├── backend/
│   ├── src/
│   │   ├── server.js       서버 실행 (환경변수 읽기, DB 열기, 포트 대기)
│   │   ├── app.js          Express 앱 구성 (라우터, 오류 처리)
│   │   ├── config.js       환경변수와 JWT 서명 키 처리
│   │   ├── db.js           SQLite 연결, 트랜잭션 함수
│   │   ├── schema.sql      테이블과 제약 조건
│   │   ├── errors.js       오류 형식과 오류 처리 미들웨어
│   │   ├── validate.js     요청 본문·ID 검사
│   │   ├── auth/           비밀번호 해시, JWT 발급·검증, 인증 미들웨어
│   │   ├── routes/         API 라우터 (요청 형식 검사 후 서비스 호출)
│   │   └── services/       업무 규칙과 트랜잭션 (권한·상태·수량 검사, 저장)
│   └── tests/              자동화 테스트
├── frontend/               React 화면 (예정)
└── docs/                   설계 문서, API 명세
```
