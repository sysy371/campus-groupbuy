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

## 공동구매

### 공구 응답 형식

목록·상세·개설·수정 API가 같은 형식으로 돌려준다.

```json
{
  "id": 3,
  "title": "생수 2L 6개 묶음",
  "description": "학생회관 앞에서 수령",
  "unitPrice": 4500,
  "targetQuantity": 5,
  "maxQuantity": 10,
  "maxPerUser": 3,
  "reservedQuantity": 0,
  "remainingQuantity": 10,
  "participantCount": 0,
  "fieldsLocked": false,
  "status": "OPEN",
  "owner": { "id": 1, "name": "김개설" },
  "createdAt": "2026-12-07T05:10:23.412Z",
  "updatedAt": "2026-12-07T05:10:23.412Z",
  "closedAt": null
}
```

| 필드 | 의미 |
|---|---|
| `reservedQuantity` | 취소되지 않은 참여 수량의 합 |
| `remainingQuantity` | `maxQuantity − reservedQuantity` |
| `participantCount` | 취소되지 않은 참여 건수 |
| `fieldsLocked` | 참여 기록(취소 포함)이 있어 가격·수량을 바꿀 수 없고 삭제도 할 수 없음 |
| `status` | `OPEN`, `CLOSED`, `FAILED`, `CANCELLED`, `COMPLETED` |

### 입력 항목 규칙

| 필드 | 규칙 |
|---|---|
| `title` | 앞뒤 공백 제거 후 1~60자 |
| `description` | 앞뒤 공백 제거 후 0~2000자. 개설 때 생략하면 빈 문자열 |
| `unitPrice` | 정수 0~1,000,000 (원) |
| `targetQuantity` | 정수 1~1000, `maxQuantity` 이하 |
| `maxQuantity` | 정수 1~1000 |
| `maxPerUser` | 정수 1~1000, `maxQuantity` 이하 |

숫자는 JSON 숫자로 보내야 한다. `"4500"` 같은 문자열과 `1.5` 같은 소수는 400이다. `status`, `ownerId`, `reservedQuantity`처럼 서버가 정하는 값을 보내면 허용하지 않은 필드로 400이다.

### `GET /api/group-buys` — 목록

로그인 없이 볼 수 있다. 최신 개설 순으로 배열을 돌려준다.

| 쿼리 | 설명 |
|---|---|
| `status` | 생략하면 전체. `OPEN` 등 상태 값 하나만 받는다. 그 밖의 값은 400 `BAD_INPUT` |

```json
200 [ { 공구 }, { 공구 } ]
```

### `GET /api/group-buys/:id` — 상세

로그인 없이 볼 수 있다.

| 실패 | code |
|---|---|
| 400 | `BAD_INPUT` — ID가 양의 정수가 아님 |
| 404 | `NOT_FOUND` |

### `POST /api/group-buys` — 개설

로그인한 회원 누구나 열 수 있고, 연 사람이 개설자가 된다. `description`을 뺀 모든 항목이 필수다.

```json
요청 { "title": "생수 2L 6개 묶음", "description": "학생회관 앞에서 수령",
       "unitPrice": 4500, "targetQuantity": 5, "maxQuantity": 10, "maxPerUser": 3 }
201  { 공구 }   (Location: /api/group-buys/3)
```

| 실패 | code |
|---|---|
| 400 | `BAD_INPUT` — 형식 오류, 목표 또는 1인 최대 > 최대, 허용하지 않은 필드 |
| 401 | `TOKEN_REQUIRED` 등 |

### `PATCH /api/group-buys/:id` — 수정

개설자만, `OPEN`일 때만 할 수 있다. 보낸 항목만 바꾸며, 하나 이상 보내야 한다. 수량 관계는 기존 값과 합친 결과로 검사한다.

참여 기록이 한 건이라도 있으면 (모두 취소된 경우 포함) `title`, `description`만 바꿀 수 있다. 가격·수량 항목을 보내더라도 기존 값과 같으면 통과한다.

```json
요청 { "title": "생수 2L 6개 묶음 (수령 장소 변경)" }
200  { 공구 }
```

| 실패 | code |
|---|---|
| 400 | `BAD_INPUT` — 빈 본문, 형식 오류, 합친 결과의 수량 관계 오류 |
| 401 | `TOKEN_REQUIRED` 등 |
| 403 | `FORBIDDEN` — 개설자가 아님 |
| 404 | `NOT_FOUND` |
| 409 | `INVALID_STATE` — `OPEN`이 아님 |
| 409 | `FIELDS_LOCKED` — 참여 기록이 있는데 가격·수량을 바꾸려 함 |

### `DELETE /api/group-buys/:id` — 삭제

개설자만, `OPEN`이고 참여 기록(취소 포함)이 한 건도 없을 때만 지울 수 있다. 참여 기록이 있으면 개설 취소를 써야 한다.

```
204 (본문 없음)
```

| 실패 | code |
|---|---|
| 401 | `TOKEN_REQUIRED` 등 |
| 403 | `FORBIDDEN` — 개설자가 아님 |
| 404 | `NOT_FOUND` |
| 409 | `INVALID_STATE` — `OPEN`이 아님 |
| 409 | `HAS_PARTICIPATIONS` — 참여 기록이 있음 |
