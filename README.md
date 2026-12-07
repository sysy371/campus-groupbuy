# 캠퍼스 공동구매

학생이 과잠·굿즈·교재 공동구매를 열면, 다른 학생들이 수량을 정해 참여하고, 개설자가 마감과 수령 확인까지 관리하는 웹서비스입니다.

웹서비스설계 Term Project (개인)

> 개발 중입니다. 설치·실행 방법, 환경변수, 테스트 실행 방법은 구현과 함께 채웁니다.

## 문서

- [설계 문서](docs/design.md): 서비스 정의, 구현 범위, 권한, ERD, 상태 전이, 업무 규칙, 트랜잭션, API, 테스트 계획, 배포 조건

## 기술 스택

| 구분 | 기술 |
|---|---|
| 화면 | React, Vite |
| 서버 | Node.js 24, Express |
| DB | SQLite (Node.js 내장 `node:sqlite`) |
| 인증 | JWT, 비밀번호 scrypt 해시 |
| 테스트 | Node.js 내장 테스트 러너 (`node:test`) |
| 배포 | Docker, JCloud |

## 폴더 구조 (예정)

```text
.
├── backend/     Express API 서버와 자동화 테스트
├── frontend/    React 화면
├── docs/        설계 문서, API 명세, 보고서, 테스트 증거
└── Dockerfile   화면과 서버를 하나의 이미지로 빌드
```
