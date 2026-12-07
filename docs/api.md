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

로그인 없이 볼 수 있다. 토큰을 보내면 이 공구에 대한 내 가장 최근 참여를 `myParticipation`으로 함께 돌려준다. 참여한 적이 없거나 로그인하지 않았으면 `null`이다. 화면은 이 값으로 참여·수량 변경·취소 버튼을 고른다.

```json
200 { 공구, "myParticipation": { 참여 } 또는 null }
```

| 실패 | code |
|---|---|
| 400 | `BAD_INPUT` — ID가 양의 정수가 아님 |
| 401 | `INVALID_TOKEN`, `TOKEN_EXPIRED` — 토큰을 보냈는데 올바르지 않음 (보내지 않으면 401이 아님) |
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

### `POST /api/group-buys/:id/close` — 마감

개설자만, `OPEN`일 때만 할 수 있다. 본문은 보내지 않는다. 공구 상태와 참여 상태를 한 트랜잭션에서 바꾼다.

| 조건 | 공구 | 진행 중(`JOINED`)이던 참여 |
|---|---|---|
| 신청 수량 ≥ 목표 수량 | `CLOSED` | `CONFIRMED` (구매 확정) |
| 신청 수량 < 목표 수량 | `FAILED` (무산) | `VOIDED` (무효) |

신청 수량은 마감 당시 값으로 남는다. `closedAt`에 마감 시각이 기록된다.

```json
200 { 공구 }   ("status": "CLOSED" 또는 "FAILED")
```

| 실패 | code |
|---|---|
| 400 | `BAD_INPUT` — 본문에 필드가 있음 |
| 401 | `TOKEN_REQUIRED` 등 |
| 403 | `FORBIDDEN` — 개설자가 아님 |
| 404 | `NOT_FOUND` |
| 409 | `INVALID_STATE` — `OPEN`이 아님 (이미 마감·무산·취소·완료) |

### `POST /api/group-buys/:id/cancel` — 개설 취소

개설자만, `OPEN`일 때만 할 수 있다. 공구는 `CANCELLED`, 진행 중인 참여는 모두 `VOIDED`가 된다. 참여 기록이 있어 삭제할 수 없는 공구를 끝내는 방법이다. 실패 코드는 마감과 같다.

```json
200 { 공구 }   ("status": "CANCELLED")
```

## 참여

### 참여 응답 형식

```json
{
  "id": 7,
  "groupBuyId": 3,
  "user": { "id": 2, "name": "김참여" },
  "quantity": 2,
  "status": "JOINED",
  "createdAt": "2026-12-07T06:02:11.031Z",
  "updatedAt": "2026-12-07T06:02:11.031Z"
}
```

| `status` | 의미 |
|---|---|
| `JOINED` | 참여 중 (수량 변경·취소 가능) |
| `CANCELLED` | 본인이 취소 |
| `CONFIRMED` | 구매 확정 (공구 마감) |
| `VOIDED` | 무효 (공구 무산 또는 개설 취소) |
| `RECEIVED` | 수령 완료 |

참여를 바꾸는 API(참여·수량 변경·취소·수령 확인)는 바뀐 참여와 공구를 함께 돌려준다. 화면이 남은 수량과 공구 상태를 바로 갱신할 수 있다.

```json
{ "participation": { 참여 }, "groupBuy": { 공구 } }
```

### `POST /api/group-buys/:id/participations` — 참여

로그인한 회원이 공구에 참여한다. 개설자 본인은 참여할 수 없고, 한 공구에 진행 중인 참여는 한 사람당 하나다. 취소한 뒤에는 다시 참여할 수 있다.

신청 수량은 `UPDATE … WHERE reserved_quantity + 수량 <= max_quantity` 조건부 UPDATE로만 늘린다. 이 참여로 최대 수량에 닿으면(품절) 같은 트랜잭션에서 공구를 `CLOSED`로 바꾸고 참여 전원을 `CONFIRMED`로 확정한다. 이때 응답의 참여도 `CONFIRMED`다.

```json
요청 { "quantity": 2 }
201  { "participation": { 참여 }, "groupBuy": { 공구 } }   (Location: /api/participations/7)
```

| 실패 | code |
|---|---|
| 400 | `BAD_INPUT` — 수량이 1~1000 정수가 아님, 허용하지 않은 필드 |
| 401 | `TOKEN_REQUIRED` 등 |
| 403 | `OWNER_CANNOT_JOIN` — 본인이 개설한 공구 |
| 404 | `NOT_FOUND` |
| 409 | `INVALID_STATE` — 공구가 `OPEN`이 아님 (품절 자동 마감 포함) |
| 409 | `ALREADY_JOINED` — 이미 진행 중인 참여가 있음 |
| 409 | `PER_USER_LIMIT_EXCEEDED` — 1인 최대 수량 초과 |
| 409 | `NOT_ENOUGH_STOCK` — 남은 수량 부족 (메시지에 남은 수량 표시) |

### `PATCH /api/participations/:id` — 수량 변경

참여자 본인만, 공구가 `OPEN`이고 참여가 `JOINED`일 때만 할 수 있다. 바뀐 만큼만 신청 수량에 반영하며, 늘릴 때도 남은 수량과 1인 최대를 넘을 수 없다. 같은 수량을 보내면 아무것도 바뀌지 않는다. 최대 수량에 닿으면 참여와 같이 자동 마감한다.

```json
요청 { "quantity": 1 }
200  { "participation": { 참여 }, "groupBuy": { 공구 } }
```

| 실패 | code |
|---|---|
| 400 | `BAD_INPUT` |
| 401 | `TOKEN_REQUIRED` 등 |
| 403 | `FORBIDDEN` — 본인의 참여가 아님 (개설자 포함) |
| 404 | `NOT_FOUND` |
| 409 | `INVALID_STATE` — 참여가 `JOINED`가 아니거나 공구가 `OPEN`이 아님 |
| 409 | `PER_USER_LIMIT_EXCEEDED`, `NOT_ENOUGH_STOCK` |

### `POST /api/participations/:id/cancel` — 참여 취소

참여자 본인만, 공구가 `OPEN`이고 참여가 `JOINED`일 때만 할 수 있다. 본문은 보내지 않는다. 참여는 `CANCELLED`가 되고 그 수량만큼 신청 수량이 줄어든다. 기록은 남으므로 공구의 가격·수량 잠금은 풀리지 않는다.

```json
200 { "participation": { 참여 }, "groupBuy": { 공구 } }
```

실패 코드는 수량 변경과 같다 (`PER_USER_LIMIT_EXCEEDED`, `NOT_ENOUGH_STOCK` 제외). 이미 취소한 참여를 다시 취소하면 409 `INVALID_STATE`다.

### `POST /api/participations/:id/pickup` — 수령 확인

그 공구의 개설자만, 공구가 `CLOSED`이고 참여가 `CONFIRMED`일 때만 할 수 있다. 본문은 보내지 않는다. 참여는 `RECEIVED`가 되고, 남은 `CONFIRMED`가 없으면 같은 트랜잭션에서 공구를 `COMPLETED`로 바꾼다.

```json
200 { "participation": { 참여 }, "groupBuy": { 공구 } }
```

| 실패 | code |
|---|---|
| 401 | `TOKEN_REQUIRED` 등 |
| 403 | `FORBIDDEN` — 그 공구의 개설자가 아님 (참여자 본인 포함) |
| 404 | `NOT_FOUND` |
| 409 | `INVALID_STATE` — 공구가 `CLOSED`가 아니거나 참여가 `CONFIRMED`가 아님 (이미 수령 포함) |

### `GET /api/group-buys/:id/participations` — 참여자 목록

그 공구의 개설자만 볼 수 있다. 다른 회원(참여자 포함)에게는 참여자 이름과 수량을 공개하지 않는다. 수령 확인에 쓰도록 취소·무효를 포함한 모든 참여를 신청 순서대로 돌려준다.

```json
200 [ { 참여 }, { 참여 } ]
```

| 실패 | code |
|---|---|
| 401 | `TOKEN_REQUIRED` 등 |
| 403 | `FORBIDDEN` — 개설자가 아님 |
| 404 | `NOT_FOUND` |

## 내 목록

### `GET /api/me/participations` — 내 참여

본인의 참여를 취소한 것까지 최신 순으로, 각 참여의 공구 정보와 함께 돌려준다.

```json
200 [ { "participation": { 참여 }, "groupBuy": { 공구 } } ]
```

### `GET /api/me/group-buys` — 내가 연 공구

본인이 연 공구를 상태와 상관없이 최신 개설 순으로 돌려준다.

```json
200 [ { 공구 } ]
```

두 API 모두 로그인이 필요하다 (401 `TOKEN_REQUIRED` 등).
