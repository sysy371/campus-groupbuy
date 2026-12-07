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
| `DEMO_PASSWORD` | (없음) | 지정하면 DB에 회원이 한 명도 없을 때 시연 계정 `demo1`~`demo4`와 공구 7건을 넣습니다. 시연 계정 비밀번호로 쓰이며 회원가입과 같은 규칙(8~64자, 영문·숫자 포함)을 지켜야 합니다 |
| `STATIC_DIR` | `frontend/dist` | 서버가 함께 제공할 화면 빌드 폴더. 폴더에 `index.html`이 없으면 API만 제공합니다 |

## 테스트

```bash
cd backend
npm test
```

테스트마다 임시 폴더에 새 DB를 만들고 실제 HTTP 서버를 띄워 API를 호출합니다. 실행 중인 서버나 `backend/data/`의 DB에는 영향을 주지 않습니다.

| 파일 | 확인하는 내용 |
|---|---|
| `auth.test.js` | 회원가입·로그인, 비밀번호 해시 저장, 토큰 없음·변조·만료 |
| `groupBuys.test.js`, `groupBuys.edit.test.js` | 공구 개설·조회·수정·삭제, 개설자 권한, 참여 기록이 있을 때 잠금·삭제 거부 |
| `participations.test.js` | 참여·수량 변경·취소, 중복 참여, 1인 최대·남은 수량, 참여자 목록 권한 |
| `lifecycle.test.js` | 마감(확정/무산), 개설 취소, 품절 자동 마감, 수령 확인과 완료 |
| `me.test.js` | 내 참여·내가 연 공구, 상세의 내 참여 |
| `rollback.test.js` | 트리거로 저장을 실패시켰을 때 같은 요청의 변경이 모두 롤백되는지 |
| `concurrency.test.js` | 같은 DB를 여는 서버 여러 개로 동시에 참여해도 최대 수량을 넘지 않는지 |
| `persistence.test.js` | 서버 프로세스를 강제 종료 후 다시 켜도 데이터와 로그인 토큰이 유지되는지 |
| `scenario.test.js` | 개설부터 수령 완료까지 대표 시나리오 |
| `seed.test.js` | 시연 데이터가 모든 상태를 포함하고 불변식을 지키는지, 도중 실패 시 전부 되돌리는지, `DEMO_PASSWORD` 규칙 |
| `frontend.test.js` | 빌드한 화면 제공, 화면 주소 새로고침, 없는 파일·API의 JSON 404 |
| `schema.test.js`, `basic.test.js` | DB 제약 조건, 상태 확인·404·깨진 JSON |

참여·마감 테스트는 끝날 때마다 `신청 수량 = 취소하지 않은 참여 수량의 합` 불변식을 함께 검사합니다.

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
│   │   ├── frontend.js     빌드한 React 화면 제공
│   │   ├── seed.js         시연 데이터 (DEMO_PASSWORD가 있을 때)
│   │   ├── auth/           비밀번호 해시, JWT 발급·검증, 인증 미들웨어
│   │   ├── routes/         API 라우터 (요청 형식 검사 후 서비스 호출)
│   │   └── services/       업무 규칙과 트랜잭션 (권한·상태·수량 검사, 저장)
│   └── tests/              자동화 테스트
├── frontend/               React 화면 (예정)
└── docs/                   설계 문서, API 명세
```
