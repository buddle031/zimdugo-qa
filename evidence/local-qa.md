# 격리 환경 테스트 실행 기록

- 2026-12-12 KST · Newman API 검증
- 백엔드 `bc55261` · JDK 25 · PostGIS 16.4 / Redis 7 / Elasticsearch 9.2.6
- 프런트엔드 `4b61282` · Node 24.24.0 · Vitest 4.1.12
- PostgreSQL 가상 데이터. 저장·조회 대상은 로컬 QA 인스턴스

## 기존 테스트

| 테스트 | 결과 |
| --- | --- |
| 백엔드 Gradle `test` | JUnit XML 139개, 테스트 444개 통과, 실패·오류·건너뜀 0 |
| 웹 Vitest 전체 | Node 24에서 1,414개 통과, 1개 시간 초과. 다른 보관함 타이머가 있을 때 확인 화면을 표시하는 상세 테스트 |
| 상세 테스트 파일 재실행 | 기존 제한 시간 기준으로 51개 모두 통과. 전체 스위트 재실행 결과와 구분 |
| 관리자 Vitest | 테스트 파일 0개. 관리자 UI 검증은 미실행 |

## TC-03 자동완성 입력 경계

RUN-013 · Newman 6.2.3 · 요청 11개, 단언 15개 통과. 첫 자동화 시도의 스크립트 변수 이름 충돌을 수정한 뒤 재실행.

| 입력 | HTTP | 결과 |
| --- | ---: | --- |
| 키워드 생략 | 400 | HTTP 입력 오류. 응답에 제품 오류 코드·메시지 필드 없음 |
| 공백 | 400 | `COMMON-400-1` · 요청 값 검증에 실패했습니다. |
| 99자 | 200 | `S200` |
| 100자 | 200 | `S200` |
| 101자 | 400 | `COMMON-400-1` · 요청 값 검증에 실패했습니다. |

## 검색·상세·DB 대조

| 가상 데이터 / 동작 | 실제 결과 |
| --- | --- |
| 공개 보관함 1, QA Orchid Locker | 검색 결과에 ID 1 포함. 상세 200, ID·이름·주소가 DB와 일치 |
| 초안 보관함 2, QA Violet Locker | 검색 0건, 상세 404 |
| 일치하지 않는 검색어 | 검색 200, 건수 0 및 빈 배열 |
| DB에 없는 보관함 999999999 | 상세 404 |

초안·공개 데이터의 조회 결과를 확인했다. 제보 제출과 관리자 승인, 승인 후 색인 반영 시간은 미검증.

로컬 서버가 `127.0.0.1:18149`에서 실행되고 검색 색인이 준비된 상태로 재실행. 빈 격리 DB의 스키마를 먼저 초기화하고 가상 데이터를 넣은 뒤 백엔드를 재시작하여 색인 생성. [가상 데이터](../automation/postman/local-locker-fixtures.sql) · [Postman 컬렉션](../automation/postman/local-locker-smoke.postman_collection.json)

```sh
npx --yes newman@6.2.3 run automation/postman/local-locker-smoke.postman_collection.json
```

## Newman 결과 발췌

| 요청 | HTTP | 단언 통과 |
| --- | ---: | ---: |
| TC-03 — keyword omitted | 400 | 1 |
| TC-03 — whitespace | 400 | 1 |
| TC-03 — 99 characters | 200 | 1 |
| TC-03 — 100 characters | 200 | 1 |
| TC-03 — 101 characters | 400 | 1 |
| Search — no matching fixture | 200 | 2 |
| Search — public fixture indexed | 200 | 2 |
| Search — draft fixture hidden | 200 | 2 |
| Detail — public fixture matches DB | 200 | 2 |
| Detail — draft fixture hidden | 404 | 1 |
| Detail — absent fixture | 404 | 1 |
