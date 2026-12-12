# 짐두고 요구사항 분석서

기능별 기대 결과와 판정 근거. 미확정 정책은 제품 기준 확인 전 판정 보류.

## 분석 기준

- 분석 기준은 공개 백엔드 `bc552614`와 공개 프론트엔드 `4b612825`. 통합 실행 여부와 운영 배포 버전은 미확인. [백엔드][BE] · [프론트엔드][FE]
- 전체 기획서·디자인 원본·운영 OpenAPI 미확보. API 선언·설계 문서는 제품 근거, 소스 코드는 구현 근거로 사용.
- 화면·API에서 확인 가능한 계약 우선. 내부 코드는 문서 공백과 환경 의존성 확인에 활용.
- **문서** 설계·API 계약. **구현** 코드에서 확인한 현재 동작. **QA 제안** 검토용 개인 기준. **정책 확인** 제품 결정 대기.

## 기능별 요구사항

### 탐색

- **R01-01 지도 · 핀·클러스터** · 문서
  - 지도 화면 범위의 핀을 반환
  - 줌 14 이하는 격자 클러스터링을 적용하고, 15 이상은 장소·보관함 핀을 반환 · [보관함 API][LOCK]
- **R01-02 지도 · 위치 권한** · QA 제안
  - 위치 정보가 없어도 키워드로 보관함 탐색 가능
  - 기본 좌표 기준 거리 표시 방식은 P-01 참조 · [지도 라우트][MAP]
- **R02-01 검색 · 자동완성** · 문서
  - 검색 점수 우선, 동점이면 현재 좌표 기준 거리순으로 최대 20건 반환
  - 공백만 있는 키워드는 허용하지 않으며 최대 100자 · [보관함 API][LOCK]
- **R02-02 검색 · 결과·필터** · 문서
  - 검색 점수 우선, 동점이면 거리순으로 최대 50건 반환
  - 크기·실내외·시설 유형 필터 지원
  - 페이지네이션 미제공 · [보관함 API][LOCK]
- **R02-03 장소 · 하위 보관함** · 문서
  - 장소 하위 보관함을 요청 필터에 맞춰 현재 좌표 기준 거리순으로 반환 · [보관함 API][LOCK]
- **R02-04 검색 · 재검색 상태** · QA 제안
  - 결과 대기·빈 결과·오류를 구분하고 해당 검색어·필터에 맞는 결과와 안내 표시
  - 이전 결과 표시 방식은 P-02 참조 · [검색 훅][SEARCH] · 이전 공개 웹 관찰
- **R03-01 상세 · 보관함 정보** · 문서
  - 보관함 ID로 기본 정보, 거리, 운영시간, 가격, 크기, 이미지, 정확도 투표 정보 제공 · [보관함 API][LOCK]
- **R03-02 상세 · 다중 이미지** · 문서
  - `imageUrls`는 등록 순서대로 반환
  - 첫 이미지는 기존 `imageUrl` 필드에도 제공
  - 설계상 이미지가 없으면 각각 빈 배열과 null 반환 · [다중 이미지 설계][IMAGES]
- **R03-03 상세 · 기존 단일 이미지** · 구현
  - `imageUrls`가 비어 있으면 기존 단일 URL을 반환하는 경로 존재
  - 기존 데이터의 기대 응답은 P-03 참조 · [상세 응답 DTO][DETAIL]
- **R03-04 상세 · 길찾기·실시간 현황** · QA 제안
  - 길찾기 목적지와 선택한 보관함 일치
  - 실시간 현황 미수신과 확인된 잔여 0개를 구분해 표시
  - 정보 유효시간과 메시지는 P-04 참조 · [상세 응답 DTO][DETAIL] · [길찾기 링크][DIR]

### 계정

- **R04-01 인증 · 로그인·복귀** · 구현
  - Google·Naver·Kakao OAuth 설정
  - 신규 제보·즐겨찾기 목록·제보 이력에 로그인 가드 적용
  - 주소 직접 접속과 앱 내부 이동은 서로 다른 진입 경로로 처리 · [백엔드 설정][APP] · [프론트 라우트][ROUTES] · [서버 가드][AUTH]
- **R04-02 인증 · 갱신·로그아웃·탈퇴** · 구현
  - 토큰 갱신·로그아웃·탈퇴 API 제공
  - 종료할 세션 범위와 탈퇴 후 보존 정책은 P-05 참조 · [인증 컨트롤러][AUTHAPI]
- **R05-01 마이페이지 · 요약·이력** · 문서
  - 로그인한 사용자의 즐겨찾기·제보 건수, 최신순 제보 이력, 본인의 제보 상세 조회 · [마이페이지 API][MY]
- **R05-02 마이페이지 · 계정 전환** · QA 제안
  - 계정 전환과 새로고침 후 현재 계정의 목록·상세·집계만 표시
  - 제보 상세 조회에 사용자 ID와 제보 ID를 함께 사용 · [마이페이지 API][MY] · [이력 조회 구현][MYREADER]
- **R05-03 마이페이지 · 프로필** · 구현
  - 인증 사용자 프로필 조회·수정에 `GET/PATCH /api/v1/me` 사용 · [사용자 컨트롤러][USER]

### 참여

- **R06-01 즐겨찾기 · 추가·해제·목록** · 문서
  - 로그인 사용자의 즐겨찾기 추가·해제·목록 조회 지원
  - 조회 좌표를 생략하면 기본 위치 기준 거리 반환 · [즐겨찾기 API][FAV]
- **R06-02 정확도 평가 · 투표·취소·변경** · 문서
  - 같은 평가를 다시 선택하면 투표 취소, 다른 평가를 선택하면 투표 변경
  - 응답 유실 시 재시도 정책은 P-06 참조 · [투표 API][VOTE]
- **R07-01 신규 제보 · 입력·접수** · 문서
  - 로그인 사용자의 신규 제보 등록
  - 성공 200, 잘못된 입력 400, 비로그인 401 반환 · [신규 제보 API][REPORT]
- **R07-02 신규 제보 · 사진·동의** · 구현
  - 사진 선택 시 발급 URL로 업로드한 뒤 제보 제출
  - 요청 DTO에서 좌표·층수·가격·운영시간·동의값 검증
  - 사진 처리와 재시도 정책은 P-06 참조 · [업로드 API][UPLOAD] · [제보 DTO][REPORTDTO] · [제보 폼][FORM]
- **R08-01 기존 보관함 문제 · 익명 신고** · 문서
  - 기존 보관함 문제를 익명으로 신고
  - 접수 200, 잘못된 요청 400, 대상 보관함 없음 404 반환 · [보관함 API][LOCK]

### 운영

- **R08-02 기존 보관함 문제 · 처리·반려** · 구현
  - 관리자 경로에서 신고 조회·처리 완료·반려 지원
  - 처리 결과 수정·통지 정책은 P-07 참조 · [관리자 신고 컨트롤러][ISSUEADMIN]
- **R09-01 신규 제보 심사 · 초안·번역·최종 승인** · 문서
  - 접수된 제보와 운영 보관함을 분리
  - 번역 준비 후 승인 대기로 전환하고, 최종 승인 시 번역 충족 여부를 다시 확인한 뒤 검색 색인 허용 · [도메인 용어집][CONCEPTS]
- **R09-02 신규 제보 심사 · 상태·권한** · 구현
  - 제보 상태는 접수·번역 필요·승인 대기·승인 완료·반려
  - 관리자 화면은 관리자 역할 필요
  - 최종 승인 시 색인 이벤트 발행 · [제보 상태][STATUS] · [최종 승인 구현][APPROVE] · [관리자 권한 설정][SEC]
- **R09-03 보관함 관리 · 공개 상태 정합성** · QA 제안
  - 승인 전 초안은 공개 조회에 미노출
  - 최종 승인 후 공개 검색·지도·상세에 동일 보관함이 표시되는지 확인
  - 색인 반영 허용 시간과 적용 조회 채널은 P-08 참조 · [도메인 용어집][CONCEPTS] · [보관함 API][LOCK]
- **R09-04 보관함 관리 · 상세 수정·삭제·번역** · 구현
  - 관리자 화면에서 보관함 상세 수정·삭제와 번역 관리 지원 · [관리자 보관함 컨트롤러][LOCKADMIN]
- **R11-02 안내·지표 · 점검 공지·방문자·검색어·SEO** · 문서·구현
  - **R11-02d SEO** 활성 보관함의 최소 정보 제공
  - **R11-02b 방문자** 서비스 시간대의 브라우저 식별자 단위로 정의
  - **R11-02a 점검 공지** 서버 경로 제공
  - **R11-02c 검색어 통계** 서버 경로 제공 · [보관함 API][LOCK] · [도메인 용어집][CONCEPTS] · [서버 구현][BE]

### 편의

- **R10-01 타이머 · 기기·구독·리마인더** · 구현
  - 서버에서 기기 등록·구독 관리·리마인더 생성·조회·삭제 지원
  - 웹에서 알림 권한 요청 · [푸시 API][PUSH] · [프론트 타이머][TIMER]
- **R10-02 타이머 · 수신·취소** · QA 제안
  - 사용자에게 예약 여부 표시
  - 지원 환경에서 취소된 예약의 알림은 미발송
  - 지원 환경과 지연 허용 범위는 P-09 참조 · [푸시 API][PUSH] · [프론트 타이머][TIMER]

### 안내

- **R11-01 설정·문서 · 언어·테마·공지·약관·개인정보** · 구현
  - 사용자 웹에 언어·테마·서비스 안내·공지·약관·개인정보 문서 경로 제공
  - 서버에서 공개 문서 조회와 관리자 문서 관리 지원 · [프론트 라우트][ROUTES] · [관리자 문서][DOCADMIN]

- **R11-03 설정·문서 · 반영·대체 언어** · 정책 확인
  - 활성 문서·번역 누락 반영 기준과 점검 공지의 노출 조건·대상 화면은 P-10 참조 · [설정 문서 설계][SETTINGS] · [관리자 문서][DOCADMIN]

## 정책 및 기준 확인

- P-02·P-03·P-06·P-08은 개인 QA 기준. 팀의 제품 정책과 구분

### P-01 위치 거부 또는 미지원 시 탐색·거리

- 검색은 허용하고 기본 좌표 사용을 고지하는 방식과, 좌표가 필요 없는 탐색만 제공하는 방식을 검토합니다.
- 거리 의미와 이동 중 탐색 지속 여부가 달라집니다.
- **연결 요구사항** R01-02, R06-01

### P-02 재검색 중 결과 구분

- **개인 QA 기준** 이전 검색 결과나 빈 결과를 신규 검색 결과로 오인할 수 없어야 함
- **개선안** 신규 검색 중임을 표시하거나 로딩 화면 제공
- **연결 요구사항** R02-04

### P-03 기존 이미지 데이터 보존

- **개인 QA 기준** 기존 이미지가 이관 과정에서 유실되지 않아야 함
- **이관 전** 기존 단일 URL의 이미지가 계속 조회·표시되는지 확인
- **이관 후** 기존 이미지가 새 목록에 유지되고, 첫 이미지와 호환 필드가 일치하는지 확인
- **확인 필요** 대상 데이터의 이관 상태와 운영 호환 계약
- **연결 요구사항** R03-02, R03-03

### P-04 실시간 현황의 유효시간과 미수신 문구

- 마지막 갱신 시각과 함께 기존 값을 보여주는 방식과 유효시간 초과 시 미제공 처리하는 방식을 검토합니다.
- 현장 판단에 사용될 수 있으므로 잔여 0개와 구분하는 기준이 필요합니다.
- **연결 요구사항** R03-04

### P-05 세션 종료·계정 탈퇴의 범위

- 현재 세션과 전체 세션의 종료 조건, 재가입 가능 여부, 기존 제보의 보존·표시 규칙을 확인합니다.
- 어떤 계정과 브라우저에서 확인할지에 영향을 줍니다.
- **연결 요구사항** R04-02, R05-02

### P-06 응답 유실 후 최종 저장 상태

- **개인 QA 기준** 같은 의도의 재시도로 중복 처리되지 않고, 사용자가 선택한 의도와 최종 저장 상태가 일치
- **개선안** 저장 상태를 확인한 후 재시도
- **확인 필요** 업로드만 성공한 파일의 정리 조건
- **연결 요구사항** R06-02, R07-02

### P-07 신고 처리 결과 수정·통지

- 처리 결과 수정 허용과 확정 후 변경 제한의 조건을 검토합니다.
- 익명 신고자에게 처리 결과를 전달할 경로가 있는지도 확인합니다.
- **연결 요구사항** R08-02

### P-08 승인 전후 공개와 색인 반영

- **문서 근거** 최종 승인 전에는 운영 보관함과 제보를 분리하며, 최종 승인에서 번역 상태를 다시 확인한 뒤 색인 허용
- **개인 QA 기준** 승인 전 미공개, 승인 후 공개 여부를 채널별로 확인
- **측정** 승인 시각과 검색 최초 노출 시각의 차이를 기록. 허용 시간의 합격 기준은 보류
- **연결 요구사항** R09-01, R09-03

### P-09 푸시 지원 브라우저·설치 조건과 지연

- 지원한다고 명시할 OS·브라우저·설치 상태와 알림 지연 허용 범위를 확인합니다.
- 이 기준으로 실기기 범위와 차단 여부를 판단합니다.
- **연결 요구사항** R10-02

### P-10 문서 번역 대체 및 점검 공지 적용

- 기본 언어 문서로 대체하거나 해당 번역이 준비될 때까지 표시를 제한하는 방식을 검토합니다.
- 점검 공지의 노출 대상도 함께 확인합니다.
- **연결 요구사항** R11-03

## 판정 유의사항

- 제품 기준 미확정 시 사실·관찰값 기록. 실제 실행했으나 판정할 수 없으면 Inconclusive 적용.

[BE]: https://github.com/JECT-Study/Zimdugo-4th-Server/tree/bc552614d6252cc29b7f4bdfe7ffe45b9f780ce4
[FE]: https://github.com/JECT-Study/Zimdugo-4th-Client/tree/4b612825568365ae889aff80c87b2b6223dc5ab3
[LOCK]: https://github.com/JECT-Study/Zimdugo-4th-Server/blob/bc552614d6252cc29b7f4bdfe7ffe45b9f780ce4/src/main/java/com/zimdugo/locker/entrypoint/LockerApi.java
[MAP]: https://github.com/JECT-Study/Zimdugo-4th-Client/blob/4b612825568365ae889aff80c87b2b6223dc5ab3/apps/web/src/routes/_map.tsx
[SEARCH]: https://github.com/JECT-Study/Zimdugo-4th-Client/blob/4b612825568365ae889aff80c87b2b6223dc5ab3/apps/web/src/features/search/hooks/useSearch.ts
[DETAIL]: https://github.com/JECT-Study/Zimdugo-4th-Server/blob/bc552614d6252cc29b7f4bdfe7ffe45b9f780ce4/src/main/java/com/zimdugo/locker/entrypoint/dto/response/detail/LockerDetailResponse.java
[IMAGES]: https://github.com/JECT-Study/Zimdugo-4th-Server/blob/bc552614d6252cc29b7f4bdfe7ffe45b9f780ce4/docs/superpowers/specs/2026-08-16-locker-multiple-images-design.md
[DIR]: https://github.com/JECT-Study/Zimdugo-4th-Client/blob/4b612825568365ae889aff80c87b2b6223dc5ab3/apps/web/src/features/search/lib/navigation-platform-links.ts
[APP]: https://github.com/JECT-Study/Zimdugo-4th-Server/blob/bc552614d6252cc29b7f4bdfe7ffe45b9f780ce4/src/main/resources/application.yaml
[ROUTES]: https://github.com/JECT-Study/Zimdugo-4th-Client/tree/4b612825568365ae889aff80c87b2b6223dc5ab3/apps/web/src/routes
[AUTH]: https://github.com/JECT-Study/Zimdugo-4th-Client/blob/4b612825568365ae889aff80c87b2b6223dc5ab3/apps/web/src/features/auth/sign-in/model/server-protected-route-guard.ts
[AUTHAPI]: https://github.com/JECT-Study/Zimdugo-4th-Server/blob/bc552614d6252cc29b7f4bdfe7ffe45b9f780ce4/src/main/java/com/zimdugo/auth/entrypoint/AuthController.java
[MY]: https://github.com/JECT-Study/Zimdugo-4th-Server/blob/bc552614d6252cc29b7f4bdfe7ffe45b9f780ce4/src/main/java/com/zimdugo/locker/entrypoint/MyPageApi.java
[MYREADER]: https://github.com/JECT-Study/Zimdugo-4th-Server/blob/bc552614d6252cc29b7f4bdfe7ffe45b9f780ce4/src/main/java/com/zimdugo/locker/infrastructure/adapter/MyPageReaderAdapter.java
[USER]: https://github.com/JECT-Study/Zimdugo-4th-Server/blob/bc552614d6252cc29b7f4bdfe7ffe45b9f780ce4/src/main/java/com/zimdugo/user/entrypoint/UserController.java
[FAV]: https://github.com/JECT-Study/Zimdugo-4th-Server/blob/bc552614d6252cc29b7f4bdfe7ffe45b9f780ce4/src/main/java/com/zimdugo/locker/entrypoint/LockerFavoriteApi.java
[VOTE]: https://github.com/JECT-Study/Zimdugo-4th-Server/blob/bc552614d6252cc29b7f4bdfe7ffe45b9f780ce4/src/main/java/com/zimdugo/locker/entrypoint/LockerVoteApi.java
[REPORT]: https://github.com/JECT-Study/Zimdugo-4th-Server/blob/bc552614d6252cc29b7f4bdfe7ffe45b9f780ce4/src/main/java/com/zimdugo/locker/entrypoint/LockerReportApi.java
[UPLOAD]: https://github.com/JECT-Study/Zimdugo-4th-Server/blob/bc552614d6252cc29b7f4bdfe7ffe45b9f780ce4/src/main/java/com/zimdugo/image/entrypoint/ImageUploadApi.java
[REPORTDTO]: https://github.com/JECT-Study/Zimdugo-4th-Server/blob/bc552614d6252cc29b7f4bdfe7ffe45b9f780ce4/src/main/java/com/zimdugo/locker/entrypoint/dto/request/report/LockerReportCreateRequest.java
[FORM]: https://github.com/JECT-Study/Zimdugo-4th-Client/blob/4b612825568365ae889aff80c87b2b6223dc5ab3/apps/web/src/features/report/model/useReportForm.ts
[ISSUEADMIN]: https://github.com/JECT-Study/Zimdugo-4th-Server/blob/bc552614d6252cc29b7f4bdfe7ffe45b9f780ce4/src/main/java/com/zimdugo/admin/entrypoint/AdminLockerIssueReportController.java
[CONCEPTS]: https://github.com/JECT-Study/Zimdugo-4th-Server/blob/bc552614d6252cc29b7f4bdfe7ffe45b9f780ce4/CONCEPTS.md
[STATUS]: https://github.com/JECT-Study/Zimdugo-4th-Server/blob/bc552614d6252cc29b7f4bdfe7ffe45b9f780ce4/src/main/java/com/zimdugo/locker/domain/report/LockerReportStatus.java
[APPROVE]: https://github.com/JECT-Study/Zimdugo-4th-Server/blob/bc552614d6252cc29b7f4bdfe7ffe45b9f780ce4/src/main/java/com/zimdugo/admin/translation/AdminLockerReportTranslationService.java
[SEC]: https://github.com/JECT-Study/Zimdugo-4th-Server/blob/bc552614d6252cc29b7f4bdfe7ffe45b9f780ce4/src/main/java/com/zimdugo/auth/config/SecurityConfig.java
[LOCKADMIN]: https://github.com/JECT-Study/Zimdugo-4th-Server/blob/bc552614d6252cc29b7f4bdfe7ffe45b9f780ce4/src/main/java/com/zimdugo/admin/entrypoint/AdminLockerController.java
[PUSH]: https://github.com/JECT-Study/Zimdugo-4th-Server/tree/bc552614d6252cc29b7f4bdfe7ffe45b9f780ce4/src/main/java/com/zimdugo/push/entrypoint
[TIMER]: https://github.com/JECT-Study/Zimdugo-4th-Client/blob/4b612825568365ae889aff80c87b2b6223dc5ab3/apps/web/src/features/locker-timer/model/useLockerTimerSession.ts
[DOCADMIN]: https://github.com/JECT-Study/Zimdugo-4th-Server/blob/bc552614d6252cc29b7f4bdfe7ffe45b9f780ce4/src/main/java/com/zimdugo/admin/entrypoint/AdminDocumentController.java
[SETTINGS]: https://github.com/JECT-Study/Zimdugo-4th-Client/blob/4b612825568365ae889aff80c87b2b6223dc5ab3/docs/superpowers/specs/2026-06-11-settings-notice-legal-documents-design.md
