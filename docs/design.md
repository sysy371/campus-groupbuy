# 캠퍼스 공동구매 서비스 설계

## 1. 서비스 정의

> 학생이 과잠·굿즈·교재 공동구매를 열면, 다른 학생들이 수량을 정해 참여하고, 개설자가 마감과 수령 확인까지 관리하는 서비스

학과 공동구매는 보통 단톡방과 스프레드시트로 수량을 모은다. 이 방식에서는 다음 문제가 반복된다.

- 같은 사람이 두 번 신청하거나, 수정한 수량이 반영되지 않는다.
- 남은 수량을 실시간으로 알 수 없어 주문 가능 수량을 넘겨 신청을 받는다.
- 마감 이후에 취소나 수량 변경을 요청해 최종 주문 수량이 흔들린다.
- 최소 수량을 채우지 못했을 때 누구의 신청이 무효가 되는지 기록이 남지 않는다.
- 누가 물건을 받아 갔는지 개설자가 따로 관리해야 한다.

이 서비스는 위 규칙을 서버가 검사하고, 여러 데이터를 함께 바꾸는 작업을 하나의 트랜잭션으로 처리한다.

**핵심 흐름:** 공구 개설 → 참여(수량 선택) → 마감(목표 달성 시 확정, 미달 시 무산) → 수령 확인 → 완료

## 2. 구현 범위

| 구현 | 구현하지 않음 (이유) |
|---|---|
| 회원가입·로그인 (비밀번호 해시, JWT) | 실제 결제·송금 (외부 결제 연동은 필수 범위가 아님) |
| 공구 개설·조회·수정·삭제 | 배송 (캠퍼스 대면 수령을 전제로 함) |
| 참여·수량 변경·참여 취소 | 마감 시각 자동 처리 (개설자 수동 마감과 품절 자동 마감으로 대체해 시간 의존 규칙을 없앰) |
| 개설자 마감 (목표 달성 확정 / 미달 무산) | 알림, 채팅, 이미지 업로드 |
| 품절 시 자동 마감 | 관리자 기능, 비밀번호 재설정 |
| 개설 취소 (참여 일괄 무효) | |
| 수령 확인과 공구 완료 | |

## 3. 사용자와 권한

별도 관리자 역할 없이 **데이터 소유권**으로 권한을 나눈다. 같은 회원이라도 공구마다 개설자일 수도, 참여자일 수도 있다.

| 사용자 | 할 수 있는 일 |
|---|---|
| 비로그인 | 공구 목록·상세 조회 |
| 회원 | 공구 개설, 다른 사람 공구에 참여, 내 참여·내 공구 조회 |
| 개설자 (공구 소유자) | 본인 공구 수정·삭제·마감·개설 취소, 참여자 목록 조회, 수령 확인 |
| 참여자 (참여 소유자) | 본인 참여의 수량 변경·취소 |

화면에서 버튼을 숨기더라도 서버가 요청마다 소유권을 다시 검사한다.

## 4. 데이터 모델

```mermaid
erDiagram
    users ||--o{ group_buys : "개설"
    users ||--o{ participations : "참여"
    group_buys ||--o{ participations : "포함"

    users {
        INTEGER id PK
        TEXT username UK "4~20자 영소문자·숫자·_"
        TEXT name "1~20자"
        TEXT salt
        TEXT password_hash "scrypt"
        TEXT created_at
    }
    group_buys {
        INTEGER id PK
        INTEGER owner_id FK
        TEXT title "1~60자"
        TEXT description "0~2000자"
        INTEGER unit_price "0~1,000,000원"
        INTEGER target_quantity "최소 목표 수량"
        INTEGER max_quantity "주문 가능 최대 수량"
        INTEGER max_per_user "1인 최대 수량"
        INTEGER reserved_quantity "현재 신청 수량"
        TEXT status
        TEXT created_at
        TEXT updated_at
        TEXT closed_at
    }
    participations {
        INTEGER id PK
        INTEGER group_buy_id FK
        INTEGER user_id FK
        INTEGER quantity
        TEXT status
        TEXT created_at
        TEXT updated_at
    }
```

**DB 제약으로 지키는 조건**

- `1 ≤ target_quantity ≤ max_quantity`, `1 ≤ max_per_user ≤ max_quantity`
- `0 ≤ reserved_quantity ≤ max_quantity` — 코드에 실수가 있어도 초과 판매는 DB가 거부한다.
- `participations(group_buy_id, user_id)`에 `status = 'JOINED'`인 행만 대상으로 하는 부분 유니크 인덱스 — 진행 중인 참여는 한 사람당 하나만 허용하고, 취소한 뒤 다시 참여하는 것은 허용한다.

**불변식:** `reserved_quantity` = 해당 공구에서 `status <> 'CANCELLED'`인 참여 수량의 합. 무산·개설 취소로 `VOIDED`가 된 참여도 합계에 남겨, 종료 시점의 신청 수량을 그대로 보여준다. 모든 테스트가 끝날 때 이 식을 검사한다.

## 5. 상태 전이

### 공동구매

| 상태 | 의미 |
|---|---|
| `OPEN` | 모집 중 |
| `CLOSED` | 마감 (목표 달성, 구매 확정) |
| `FAILED` | 무산 (목표 미달) |
| `CANCELLED` | 개설 취소 |
| `COMPLETED` | 모든 참여자 수령 완료 |

```mermaid
stateDiagram-v2
    [*] --> OPEN: 개설 (회원)
    OPEN --> CLOSED: 마감 (개설자, 신청 수량 ≥ 목표) / 품절 시 자동 마감
    OPEN --> FAILED: 마감 (개설자, 신청 수량 < 목표)
    OPEN --> CANCELLED: 개설 취소 (개설자)
    CLOSED --> COMPLETED: 마지막 참여자 수령 확인 (개설자)
    COMPLETED --> [*]
    FAILED --> [*]
    CANCELLED --> [*]
```

### 참여

| 상태 | 의미 |
|---|---|
| `JOINED` | 참여 중 (수량 변경·취소 가능) |
| `CANCELLED` | 본인이 취소 |
| `CONFIRMED` | 구매 확정 |
| `VOIDED` | 무효 (공구 무산 또는 개설 취소) |
| `RECEIVED` | 수령 완료 |

```mermaid
stateDiagram-v2
    [*] --> JOINED: 참여 (회원, 개설자 본인 제외)
    JOINED --> JOINED: 수량 변경 (본인)
    JOINED --> CANCELLED: 참여 취소 (본인)
    JOINED --> CONFIRMED: 공구 마감 성공 (일괄)
    JOINED --> VOIDED: 공구 무산 또는 개설 취소 (일괄)
    CONFIRMED --> RECEIVED: 수령 확인 (개설자)
    CANCELLED --> [*]
    VOIDED --> [*]
    RECEIVED --> [*]
```

종료 상태(공구의 `COMPLETED`·`FAILED`·`CANCELLED`, 참여의 `CANCELLED`·`VOIDED`·`RECEIVED`)에서는 어떤 변경도 허용하지 않는다.

## 6. 업무 규칙

| 행동 | 실행 주체 | 허용 조건 | 결과 |
|---|---|---|---|
| 회원가입 | 누구나 | 아이디 형식·중복 없음, 비밀번호 8\~64자 (영문·숫자 포함), 이름 1\~20자 | 사용자 생성 (비밀번호는 salt + scrypt 해시) |
| 공구 개설 | 회원 | 제목·가격·수량 형식 유효, `1 ≤ 목표 ≤ 최대`, `1 ≤ 1인 최대 ≤ 최대` | `OPEN` 공구 생성 |
| 공구 수정 | 개설자 | `OPEN`. 참여 기록이 한 건도 없으면 모든 항목, 한 건이라도 있으면 (취소 포함) 제목·설명만 | 수정 저장 |
| 공구 삭제 | 개설자 | `OPEN`이고 참여 기록이 한 건도 없음 (취소 포함) | 물리 삭제 |
| 개설 취소 | 개설자 | `OPEN` | 공구 `CANCELLED`, 진행 중 참여 전부 `VOIDED` |
| 참여 | 회원 | 본인 공구가 아님, `OPEN`, 진행 중 참여 없음, `1 ≤ 수량 ≤ 1인 최대`, `신청 수량 + 수량 ≤ 최대` | 참여 `JOINED`, 신청 수량 증가. 최대에 도달하면 자동 마감 |
| 수량 변경 | 참여자 본인 | 참여 `JOINED`, 공구 `OPEN`, `1 ≤ 새 수량 ≤ 1인 최대`, `신청 수량 − 기존 + 새 수량 ≤ 최대` | 수량과 신청 수량 갱신. 최대에 도달하면 자동 마감 |
| 참여 취소 | 참여자 본인 | 참여 `JOINED`, 공구 `OPEN` | 참여 `CANCELLED`, 신청 수량 감소 |
| 마감 | 개설자 | `OPEN` | 신청 수량 ≥ 목표면 `CLOSED` + 참여 전부 `CONFIRMED`, 미달이면 `FAILED` + 참여 전부 `VOIDED` |
| 수령 확인 | 해당 공구 개설자 | 공구 `CLOSED`, 참여 `CONFIRMED` | 참여 `RECEIVED`. 남은 `CONFIRMED`가 없으면 공구 `COMPLETED` |
| 참여자 목록 조회 | 해당 공구 개설자 | — | 참여자 이름·수량·상태 (다른 회원에게는 비공개) |

**삭제 대신 취소하는 이유:** 참여 기록이 있는 공구를 지우면 참여자는 자기 신청이 왜 사라졌는지 알 수 없다. 그래서 참여 기록이 생긴 뒤에는 삭제를 막고 개설 취소(`CANCELLED`)로만 끝낼 수 있게 했다. 참여 역시 삭제 API 없이 취소(`CANCELLED`)로 상태만 바꾼다.

**참여 후 가격·수량을 잠그는 이유:** 참여자는 가격과 목표 수량을 보고 신청했다. 신청이 있는 상태에서 조건이 바뀌면 동의하지 않은 조건으로 구매하게 된다. 모든 참여자가 취소해도 잠금을 풀지 않는다. 취소한 사람의 "내 참여" 기록에도 공구 가격이 보이는데, 가격이 나중에 바뀌면 그 기록이 신청 당시와 달라지기 때문이다. 삭제 규칙과 같은 기준(취소를 포함한 참여 기록이 있는가)으로 판단해 규칙을 하나로 맞춘다.

### 서버 검사 순서

인증 → 입력 형식 (ID, 본문 필드, 허용하지 않은 필드) → 대상 존재 → 권한 → 현재 상태 → 수량·한도 → 저장

## 7. 트랜잭션과 동시성

여러 데이터를 바꾸는 작업은 모두 하나의 트랜잭션으로 묶는다. 중간에 실패하면 전부 되돌린다.

| 작업 | 함께 바뀌는 데이터 |
|---|---|
| 참여 | 참여 추가 + 신청 수량 증가 (+ 품절 시 공구 `CLOSED`, 참여 전원 `CONFIRMED`) |
| 수량 변경 | 참여 수량 + 신청 수량 (+ 품절 시 자동 마감) |
| 참여 취소 | 참여 `CANCELLED` + 신청 수량 감소 |
| 마감 | 공구 상태 + 진행 중 참여 전원 `CONFIRMED` 또는 `VOIDED` |
| 개설 취소 | 공구 `CANCELLED` + 진행 중 참여 전원 `VOIDED` |
| 수령 확인 | 참여 `RECEIVED` (+ 마지막이면 공구 `COMPLETED`) |

**초과 판매 방지 (세 겹)**

1. `BEGIN IMMEDIATE`로 쓰기 잠금을 먼저 잡고 시작한다. 두 요청이 같은 남은 수량을 동시에 읽고 둘 다 성공하는 상황을 막는다.
2. 신청 수량은 조건부 UPDATE로만 바꾼다.
   `UPDATE group_buys SET reserved_quantity = reserved_quantity + ? WHERE id = ? AND status = 'OPEN' AND reserved_quantity + ? <= max_quantity`
   바뀐 행이 없으면 거절한다.
3. DB의 `CHECK`와 부분 유니크 인덱스가 마지막으로 초과 수량과 중복 참여를 거부한다.

## 8. API

| 메서드 | 경로 | 인증 | 실행 주체 | 성공 |
|---|---|---|---|---|
| POST | `/api/auth/signup` | | 누구나 | 201 |
| POST | `/api/auth/login` | | 누구나 | 200 |
| GET | `/api/me` | 필요 | 본인 | 200 |
| GET | `/api/group-buys?status=` | | 누구나 | 200 |
| GET | `/api/group-buys/:id` | 선택 | 누구나 (로그인 시 내 참여 포함) | 200 |
| POST | `/api/group-buys` | 필요 | 회원 | 201 |
| PATCH | `/api/group-buys/:id` | 필요 | 개설자 | 200 |
| DELETE | `/api/group-buys/:id` | 필요 | 개설자 | 204 |
| POST | `/api/group-buys/:id/close` | 필요 | 개설자 | 200 |
| POST | `/api/group-buys/:id/cancel` | 필요 | 개설자 | 200 |
| GET | `/api/group-buys/:id/participations` | 필요 | 개설자 | 200 |
| POST | `/api/group-buys/:id/participations` | 필요 | 회원 (개설자 제외) | 201 |
| PATCH | `/api/participations/:id` | 필요 | 참여자 본인 | 200 |
| POST | `/api/participations/:id/cancel` | 필요 | 참여자 본인 | 200 |
| POST | `/api/participations/:id/pickup` | 필요 | 해당 공구 개설자 | 200 |
| GET | `/api/me/participations` | 필요 | 본인 | 200 |
| GET | `/api/me/group-buys` | 필요 | 본인 | 200 |

요청·응답 본문은 구현하면서 `docs/api.md`에 정리한다.

### 오류 응답

모든 실패 응답은 `{ "code": "...", "message": "..." }` 형식이다.

| HTTP | code | 상황 |
|---|---|---|
| 400 | `BAD_INPUT` | 필수값 누락, 형식·길이 오류, 허용하지 않은 필드 |
| 401 | `TOKEN_REQUIRED` · `INVALID_TOKEN` · `TOKEN_EXPIRED` | 토큰 없음·변조·만료 |
| 401 | `INVALID_CREDENTIALS` | 아이디 또는 비밀번호 불일치 |
| 403 | `FORBIDDEN` | 소유자가 아닌 사용자의 변경·조회 |
| 403 | `OWNER_CANNOT_JOIN` | 개설자가 본인 공구에 참여 |
| 404 | `NOT_FOUND` | 대상 없음 |
| 409 | `USERNAME_TAKEN` | 이미 있는 아이디 |
| 409 | `ALREADY_JOINED` | 진행 중인 참여가 이미 있음 |
| 409 | `INVALID_STATE` | 현재 상태에서 허용하지 않는 변경 |
| 409 | `PER_USER_LIMIT_EXCEEDED` | 1인 최대 수량 초과 |
| 409 | `NOT_ENOUGH_STOCK` | 남은 수량 부족 |
| 409 | `FIELDS_LOCKED` | 참여 기록이 있는 공구의 가격·수량 수정 |
| 409 | `HAS_PARTICIPATIONS` | 참여 기록이 있는 공구 삭제 |
| 500 | `INTERNAL_ERROR` | 처리 도중 오류 (변경 내용은 모두 롤백) |

## 9. 테스트 계획

자동화 테스트는 Node 내장 테스트 러너(`node:test`)로 임시 DB와 실제 HTTP 서버를 띄워 실행한다. 각 테스트는 준비 상태 → 수행 동작 → 예상 결과 → 실제 결과(응답과 DB 재조회)를 확인한다.

| 분류 | 대표 시나리오 |
|---|---|
| 정상 처리 | 개설 → 3명 참여 → 마감(목표 달성) → 수령 확인 → 완료 |
| 목표 미달 무산 | 목표 5개에 3개가 신청된 공구를 마감 → 공구 `FAILED`, 참여 전부 `VOIDED`, 신청 수량은 마감 당시 값인 3으로 유지 |
| 품절 자동 마감 | 마지막 남은 수량을 신청 → 같은 요청 안에서 공구 `CLOSED`, 참여 전원 `CONFIRMED` |
| 인증·권한 위반 | 토큰 없이 참여, 다른 사람 공구 마감, 다른 사람 참여 취소, 개설자의 본인 공구 참여, 개설자가 아닌 회원의 참여자 목록 조회 |
| 입력·상태 오류 | 수량 0·문자·추가 필드, 마감 후 참여·취소, 무산된 공구의 수령 확인, 참여 기록이 있는 공구(전원 취소 포함)의 가격 수정, 참여 기록이 있는 공구 삭제 |
| 중복 요청 | 같은 참여를 두 번 → 참여 1건·수량 1회 반영, 마감 두 번 → 두 번째 409, 수령 확인 두 번 → 두 번째 409 |
| 동시 요청 | 남은 수량보다 많은 참여 요청을 동시에 전송 → 최대 수량을 넘지 않음 |
| 처리 도중 오류 | 트리거로 저장 오류를 일으켜 마감·자동 마감·개설 취소 도중 실패 → 공구와 참여 모두 요청 전 상태 유지 |
| 영속성 | 서버를 재시작해도 공구·참여 상태 유지 |

모든 시나리오가 끝나면 4장의 불변식(`reserved_quantity` = 취소되지 않은 참여 수량의 합)을 검사한다.

## 10. 배포 조건

배포 조건은 두 가지다. 과제 안내문은 JCloud에 배포해 다른 컴퓨터에서 접속할 수 있게 하라고 요구한다. 그리고 13주차 Docker 강의와 실습 안내에서, 텀프로젝트는 Docker 이미지로 제출하고 조교가 직접 실행해 확인한다고 공지했다. 두 조건을 함께 만족하도록 다음을 지킨다.

- React 빌드 결과와 Express 서버를 이미지 하나에 담고, `docker build`와 `docker run` 두 명령으로 실행되게 한다.
- 서버는 컨테이너 안에서 `0.0.0.0`으로 열어 포트 연결(`-p 바깥:3000`)이 동작하게 한다.
- 첫 실행 때 DB 테이블을 자동으로 만든다. DB 파일은 볼륨(`/app/data`)에 저장해 컨테이너를 다시 만들어도 유지한다.
- `JWT_SECRET`을 지정하지 않으면 서버가 무작위 키를 만들어 볼륨에 저장한다. 비밀키를 저장소에 넣지 않으면서도 추가 설정 없이 실행된다.
- 시연 계정과 예시 데이터는 `DEMO_PASSWORD`를 지정했을 때만 만든다. 계정 비밀번호는 저장소가 아니라 LMS 제출란에 적는다.
- Node 내장 SQLite와 `scrypt`만 사용해, 설치할 때 컴파일이 필요한 패키지가 없다. 조교 PC의 운영체제·CPU 종류에 따라 빌드가 실패할 위험을 줄인다.
- JCloud에도 같은 Dockerfile로 배포한다. 인스턴스(Ubuntu 24.04)에서 저장소를 받아 이미지를 빌드하고, 컨테이너를 서버 3000번 포트에 연결해 `--restart unless-stopped`로 실행한다. 서버가 재부팅돼도 서비스가 다시 켜진다.
- JCloud는 서버 3000번 포트를 바깥 44136번 포트로 포트 포워딩한다. 그래서 다른 컴퓨터에서는 `http://s.jedutools.io:44136`으로 접속한다.
