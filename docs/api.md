# API 명세

- 기본 주소: `/api`
- 요청·응답 본문: JSON (`Content-Type: application/json`)
- 인증이 필요한 API: `Authorization: Bearer <accessToken>` 헤더
- 실패 응답: `{ "code": "...", "message": "..." }` — 전체 오류 코드는 [설계 문서 8장](design.md#오류-응답) 참고
- 401 응답에는 `WWW-Authenticate: Bearer` 헤더가 붙는다.
- 본문에 허용하지 않은 필드가 있으면 400 `BAD_INPUT`으로 거부한다.

## 상태 확인

### `GET /api/health`

서버와 DB 연결을 확인한다. Docker 헬스체크에 사용한다.

```json
200 { "status": "ok" }
```

## 인증

### `POST /api/auth/signup` — 회원가입

| 필드 | 규칙 |
|---|---|
| `username` | 4~20자, 영소문자·숫자·`_` |
| `password` | 8~64자, 영문과 숫자를 모두 포함 |
| `name` | 앞뒤 공백 제거 후 1~20자 |

```json
요청 { "username": "kim_01", "password": "pass1234", "name": "김참여" }
201  { "id": 1, "username": "kim_01", "name": "김참여" }
```

| 실패 | code |
|---|---|
| 400 | `BAD_INPUT` — 형식 오류, 허용하지 않은 필드 |
| 409 | `USERNAME_TAKEN` — 이미 있는 아이디 |

### `POST /api/auth/login` — 로그인

```json
요청 { "username": "kim_01", "password": "pass1234" }
200  {
       "accessToken": "eyJhbGciOiJIUzI1NiIs...",
       "tokenType": "Bearer",
       "expiresIn": 3600,
       "user": { "id": 1, "username": "kim_01", "name": "김참여" }
     }
```

토큰은 HS256으로 서명하며 `sub`(사용자 ID), `exp`, `iss`, `aud`를 담는다. 유효 시간은 `JWT_TTL_SECONDS`(기본 3600초)로 정한다.

| 실패 | code |
|---|---|
| 400 | `BAD_INPUT` |
| 401 | `INVALID_CREDENTIALS` — 아이디가 없거나 비밀번호가 틀림 (두 경우를 구분하지 않음) |

### `GET /api/me` — 내 정보

```json
200 { "id": 1, "username": "kim_01", "name": "김참여" }
```

| 실패 | code |
|---|---|
| 401 | `TOKEN_REQUIRED` — 토큰 없음, `Bearer <토큰>` 형식이 아님 |
| 401 | `INVALID_TOKEN` — 서명 불일치, 서명 없음, 클레임 오류, 존재하지 않는 사용자 |
| 401 | `TOKEN_EXPIRED` — 서명은 맞지만 만료됨 |
