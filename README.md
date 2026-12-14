# 캠퍼스 공동구매

학생이 과잠·굿즈·교재 공동구매를 열면, 다른 학생들이 수량을 정해 참여하고, 개설자가 마감과 수령 확인까지 관리하는 웹서비스입니다.

웹서비스설계 Term Project (개인)

> 배포 주소: http://s.jedutools.io:44136 (JCloud). 채점용 계정 비밀번호는 LMS에 제출합니다. 확인할 순서는 [기능 확인 순서](#기능-확인-순서)에 있습니다. 아래 방법으로 직접 실행할 때는 시연 계정 비밀번호를 실행하는 사람이 정합니다.

## 주요 기능

- 회원가입·로그인 (비밀번호는 scrypt 해시로만 저장, JWT 토큰 인증)
- 공구 목록·상세 (로그인 없이 볼 수 있음, 상태별 필터)
- 공구 개설·수정·삭제: 개설자만, 모집 중일 때만. 참여 기록이 생기면 가격·수량 수정과 삭제를 막고 개설 취소만 허용
- 참여·수량 변경·참여 취소: 1인 최대 수량, 남은 수량, 중복 참여 검사
- 마감: 목표 수량을 채웠으면 구매 확정, 못 채웠으면 무산. 최대 수량에 닿으면 자동 마감
- 수령 확인: 모든 참여자가 받으면 공구 완료
- 내 공구함: 내 참여와 내가 연 공구

권한·상태·수량 검사는 화면에서 버튼을 숨기는 것과 별개로 서버가 모두 다시 검사합니다.

## 문서

- [설계 문서](docs/design.md): 서비스 정의, 구현 범위, 권한, ERD, 상태 전이, 업무 규칙, 트랜잭션, API 목록, 테스트 계획, 배포 조건
- [API 명세](docs/api.md): 요청·응답 형식과 오류 코드
- [구현 보고서 (PDF)](docs/report.pdf): 서비스 범위, 설계, 설계 결정, 검증 결과, 기여와 자료 활용 ([Word 원본](docs/report.docx))

## 기술 스택

| 구분 | 기술 |
|---|---|
| 화면 | React 19, React Router, Vite |
| 서버 | Node.js 24, Express 5 |
| DB | SQLite (Node.js 내장 `node:sqlite`) |
| 인증 | JWT (jsonwebtoken), 비밀번호 scrypt 해시 |
| 테스트 | Node.js 내장 테스트 러너 (`node:test`) |
| 배포 | Docker, JCloud |

## Docker로 실행

화면과 API가 컨테이너 하나에서 함께 실행됩니다. Docker만 있으면 되고, Node.js를 따로 설치할 필요가 없습니다.

```bash
docker build -t campus-groupbuy .
docker run -d --name campus-groupbuy -p 3000:3000 \
  -v campus-groupbuy-data:/app/data \
  -e DEMO_PASSWORD=<비밀번호> \
  campus-groupbuy
```

- `<비밀번호>`는 꺾쇠까지 지우고, 시연 계정에 쓸 비밀번호를 직접 정해 넣습니다 (8~64자, 영문과 숫자 포함). 규칙에 맞지 않으면 서버가 이유를 출력하고 종료합니다.
- Windows PowerShell에서는 줄 끝의 `\`가 동작하지 않으므로 한 줄로 입력합니다.
  `docker run -d --name campus-groupbuy -p 3000:3000 -v campus-groupbuy-data:/app/data -e DEMO_PASSWORD=<비밀번호> campus-groupbuy`
- 브라우저에서 `http://localhost:3000`을 엽니다. `http://localhost:3000/api/health`가 `{"status":"ok"}`이면 정상입니다.
- 페이지가 열리지 않으면 `docker ps -a`로 컨테이너가 `Up`인지 보고, `Exited`이면 `docker logs campus-groupbuy`에서 이유를 확인합니다. 설정을 고쳐 다시 실행할 때는 같은 이름의 컨테이너가 남아 있으면 실행되지 않으므로 먼저 `docker rm -f campus-groupbuy`로 지웁니다.
- `demo1`~`demo4` 계정에 위에서 정한 비밀번호로 로그인할 수 있습니다 ([시연 데이터](#시연-데이터)). `-e DEMO_PASSWORD=...`를 빼면 빈 DB로 시작하고, 회원가입해서 사용합니다.
- DB와 JWT 서명 키는 `campus-groupbuy-data` 볼륨에 저장되어, 컨테이너를 멈추거나 지웠다가 다시 만들어도 유지됩니다.
- 서버 로그: `docker logs campus-groupbuy`, 중지·재시작: `docker stop campus-groupbuy` / `docker start campus-groupbuy`
- 처음 상태로 되돌리기: `docker rm -f campus-groupbuy` 후 `docker volume rm campus-groupbuy-data`, 그리고 `docker run`을 다시 실행합니다.
- 환경변수를 여러 개 넣을 때는 `.env.example`을 `.env`로 복사해 채운 뒤 `docker run --env-file .env ...`를 사용할 수 있습니다.
- 이미지와 같은 환경에서 자동화 테스트 실행: `docker build --target test .`

## JCloud 배포

JCloud 인스턴스(Ubuntu 24.04)에서 저장소를 받아 위와 같은 이미지를 빌드하고 실행합니다.

```bash
# 1) Docker 설치 (buildx가 있어야 테스트 단계를 건너뛰고 실행 이미지만 빌드합니다)
sudo apt-get update
sudo apt-get install -y docker.io docker-buildx

# 2) 저장소 받기와 이미지 빌드
git clone https://github.com/sysy371/campus-groupbuy.git
cd campus-groupbuy
sudo docker build -t campus-groupbuy .

# 3) 실행 (--restart unless-stopped: 서버가 재부팅돼도 컨테이너가 다시 켜짐)
sudo docker run -d --name campus-groupbuy --restart unless-stopped \
  -p 3000:3000 -v campus-groupbuy-data:/app/data \
  -e DEMO_PASSWORD=<비밀번호> \
  campus-groupbuy
```

- JCloud는 인스턴스의 포트를 바깥 포트로 연결합니다(포트 포워딩). 이 인스턴스는 서버 3000번이 바깥 44136번에 연결되어 있어 `http://s.jedutools.io:44136`으로 접속합니다.
- 확인: `sudo docker ps`의 상태에 `(healthy)`가 붙고, `http://s.jedutools.io:44136/api/health`가 `{"status":"ok"}`이면 정상입니다.
- 코드를 고친 뒤 다시 배포: `git pull` → `sudo docker build -t campus-groupbuy .` → `sudo docker rm -f campus-groupbuy` → 3)의 `docker run`. DB는 볼륨에 남아 그대로 유지됩니다.

## 로컬에서 실행 (개발)

Node.js **24.x**가 필요합니다. SQLite는 Node.js에 내장된 모듈을 사용하므로 별도 DB 서버가 필요 없습니다.

```bash
# 1) 화면 빌드
cd frontend
npm ci
npm run build

# 2) 서버 실행: API와 빌드한 화면을 함께 제공
cd ../backend
npm ci
npm start
```

- `http://127.0.0.1:3000`에서 화면과 API가 함께 열립니다.
- 첫 실행 때 `backend/data/app.sqlite`와 JWT 서명 키 파일 `backend/data/jwt-secret`이 자동으로 만들어집니다. 두 파일은 저장소에 올라가지 않습니다.
- `npm start`는 저장소 최상위에 `.env`가 있으면 읽습니다. 시연 데이터를 넣으려면 `.env.example`을 `.env`로 복사하고 `DEMO_PASSWORD`를 채웁니다.
- 화면을 고치면서 개발할 때는 서버를 켠 채로 `frontend`에서 `npm run dev`를 실행하고 `http://localhost:5173`을 엽니다. 화면의 `/api` 요청은 3000번 서버로 전달됩니다.
- Windows PowerShell에서 실행 정책 때문에 `npm`이 막히면 `npm.cmd`를 사용합니다.

화면은 API를 상대 경로(`/api/...`)로 호출합니다. 그래서 배포한 서버에서도 브라우저가 `localhost`가 아니라 그 서버 주소의 API를 부릅니다.

## 환경변수

모두 선택 사항이며, 지정하지 않으면 기본값으로 실행됩니다. 항목과 설명은 [.env.example](.env.example)에도 있습니다.

| 변수 | 기본값 | 설명 |
|---|---|---|
| `HOST` | `127.0.0.1` (Docker: `0.0.0.0`) | 서버가 접속을 받을 주소 |
| `PORT` | `3000` | 서버 포트 |
| `DB_PATH` | `backend/data/app.sqlite` (Docker: `/app/data/app.sqlite`) | SQLite 파일 경로 |
| `JWT_SECRET` | (자동 생성) | JWT 서명 키, 32자 이상. 지정하지 않으면 DB 폴더의 `jwt-secret` 파일을 만들어 사용 |
| `JWT_TTL_SECONDS` | `3600` | 로그인 토큰 유효 시간(초) |
| `DEMO_PASSWORD` | (없음) | 지정하면 DB에 회원이 한 명도 없을 때 시연 계정 `demo1`\~`demo4`와 공구 7건을 넣습니다. 시연 계정 비밀번호로 쓰이며 회원가입과 같은 규칙(8\~64자, 영문·숫자 포함)을 지켜야 합니다 |
| `STATIC_DIR` | `frontend/dist` | 서버가 함께 제공할 화면 빌드 폴더. 폴더에 `index.html`이 없으면 API만 제공합니다 |

## DB 초기화와 시연 데이터

- 테이블은 서버가 시작할 때 자동으로 만들어집니다 (`backend/src/schema.sql`). 따로 실행할 초기화 명령은 없습니다.
- DB를 비우려면 서버를 끄고 DB 폴더(로컬은 `backend/data/`, Docker는 볼륨)를 지운 뒤 다시 실행합니다.
- `DEMO_PASSWORD`를 지정하고 빈 DB로 시작하면 시연 데이터가 들어갑니다. 회원이 이미 있으면 넣지 않으므로 다시 실행해도 데이터가 겹치지 않습니다.

### 시연 데이터

| 계정 | 이름 | 이 계정으로 볼 수 있는 것 |
|---|---|---|
| `demo1` | 김민지 | 개설자 화면: 모집 중 공구 마감, 수령 대기 공구의 수령 확인 |
| `demo2` | 이준호 | 참여자 화면: 모집 중 공구 참여, 내 공구함의 여러 참여 상태 |
| `demo3` | 박서연 | 참여 기록이 없는 공구의 수정·삭제 |
| `demo4` | 최도윤 | 무산된 공구의 개설자 |

| 공구 | 상태 | 개설자 | 참여 |
|---|---|---|---|
| 라면 5개입 묶음 | 모집 중 (목표 10개 중 3개) | demo1 | demo4 3개 |
| 두루마리 휴지 30롤 | 모집 중 (목표 달성) | demo2 | demo1 2개, demo3 2개, demo4 참여 후 취소 |
| AA 건전지 20개입 | 모집 중 (참여 없음) | demo3 | 없음 |
| A4 복사용지 500매 | 마감 · 수령 대기 | demo1 | demo2 5개, demo3 4개(수령 완료), demo4 3개 |
| 학과 후드티 공동 주문 | 개설 취소 | demo1 | demo3 1개 (무효) |
| 원두 커피 1kg (콜롬비아) | 무산 | demo4 | demo2 1개 (무효) |
| 생수 2L 24병 (한 병 단위) | 완료 | demo3 | demo1 12개, demo2 12개 (모두 수령) |

시연 데이터는 상태를 직접 바꾸지 않고, 화면에서 쓰는 것과 같은 서비스 함수(참여·마감·취소·수령)를 차례로 불러 만듭니다.

### 기능 확인 순서

위 시연 데이터가 처음 들어간 상태를 기준으로 합니다. JCloud 배포 주소의 계정 비밀번호는 LMS에 제출했습니다.

1. 로그인하지 않고 공구 목록과 상세를 봅니다. 모집 중, 마감·수령 대기, 완료, 무산, 개설 취소 상태가 함께 있습니다.
2. `demo2`로 로그인해 "라면 5개입 묶음"에 참여합니다.
   - 5개를 신청하면 1인 최대 4개를 넘어 거절됩니다.
   - 3개를 신청하면 참여되고, 공구 전체 신청 수량이 3개에서 6개로 늘어납니다. 같은 화면에서 수량 변경과 참여 취소도 할 수 있습니다.
3. `demo2`로 주소창에 `/group-buys/6/edit`를 직접 입력하면, 남의 공구라서 수정 화면 대신 안내만 나옵니다.
4. `demo2`가 개설한 "두루마리 휴지 30롤"(목표 달성)에서 마감하기를 누르면 구매가 확정되고, 참여가 모두 확정 상태로 바뀝니다.
5. `demo1`로 로그인해 "A4 복사용지 500매"(마감·수령 대기)에서 남은 참여자의 수령 확인을 누릅니다. 마지막 수령을 확인하면 공구가 완료됩니다.
6. `demo1`로 "라면 5개입 묶음"을 마감하면, 목표(10개)에 못 미쳐 무산된다는 확인 창이 나옵니다. 확인하면 무산되고 참여가 모두 무효가 됩니다.
7. `demo3`으로 참여 기록이 없는 "AA 건전지 20개입"의 수정·삭제를 확인합니다. 참여 기록이 있는 공구는 가격·수량 수정과 삭제가 막힙니다.
8. 각 계정의 "내 공구함"에서 참여한 공구의 결과(구매 확정, 무효, 수령 완료 등)를 확인합니다.

참여·마감·삭제·수령 확인을 실행하면 공구 상태와 수량이 바뀝니다. 처음 상태로 되돌리려면 [DB 초기화와 시연 데이터](#db-초기화와-시연-데이터)의 방법으로 DB를 비우고 다시 실행합니다.

### DB 내용 확인

화면이나 API를 거치지 않고 DB에 저장된 값을 그대로 보여 주는 읽기 전용 명령입니다. 마감·취소 같은 작업 전후에 실행하면 공구(`group_buys`)와 참여(`participations`)의 상태가 함께 바뀌었는지, 신청 수량(`reserved_quantity`)이 취소되지 않은 참여 수량의 합과 같은지 확인할 수 있습니다.

```bash
# 로컬 (backend 폴더에서)
npm run db:show       # 공구 전체 요약
npm run db:show 6     # 6번 공구와 그 참여 기록

# Docker (실행 중인 컨테이너 안에서)
docker exec campus-groupbuy node scripts/show-db.js
docker exec campus-groupbuy node scripts/show-db.js 6
```

## 테스트

```bash
cd backend
npm ci
npm test
```

테스트마다 임시 폴더에 새 DB를 만들고 실제 HTTP 서버를 띄워 API를 호출합니다. 실행 중인 서버나 `backend/data/`의 DB에는 영향을 주지 않습니다. Docker 이미지와 같은 환경에서는 `docker build --target test .`로 실행합니다.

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
│   │   ├── server.js       서버 실행 (환경변수 읽기, DB 열기, 시연 데이터, 포트 대기)
│   │   ├── app.js          Express 앱 구성 (라우터, 화면 제공, 오류 처리)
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
│   ├── scripts/            DB 내용 확인 명령 (show-db.js, 읽기 전용)
│   └── tests/              자동화 테스트
├── frontend/
│   ├── src/
│   │   ├── main.jsx        시작점 (라우터, 로그인 상태)
│   │   ├── App.jsx         화면 주소와 페이지 연결
│   │   ├── api.js          API 호출, 로그인 토큰 저장
│   │   ├── auth.jsx        로그인 상태 (로그인·회원가입·로그아웃, 토큰 만료 처리)
│   │   ├── hooks.js        데이터 불러오기, 중복 제출 방지
│   │   ├── pages/          화면 (목록, 상세, 개설·수정, 내 공구함, 로그인·회원가입)
│   │   ├── components/     공통 화면 요소 (참여 패널, 개설자 메뉴, 확인 창, 상태 배지 등)
│   │   └── assets/         글꼴(Pretendard, SIL OFL 1.1 — 라이선스 파일 포함)과 화면 그림(SVG)
│   ├── public/             사이트 로고 (favicon.svg)
│   └── vite.config.js      빌드 설정, 개발 서버의 /api 전달
├── Dockerfile              화면 빌드 + 서버 실행 이미지
├── .env.example            환경변수 항목과 설명
└── docs/                   설계 문서, API 명세
```
