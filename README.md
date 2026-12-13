# 짐두고 서비스 QA

물품보관함을 지도에서 찾고 새로운 위치를 제보하는 웹 서비스. 검색 결과 정합성, 계정별 데이터 격리, 승인 전후 공개 상태를 중심으로 검증한 개인 QA 포트폴리오.

- **기술 스택** · Playwright, Postman·Newman, SQL, PowerShell, Docker, PostgreSQL/PostGIS, Redis, Elasticsearch, GitHub Actions.

## 테스트 범위

- **공개 웹 수동 검증** · 검색 결과, 보관함 상세, 외부 길찾기.
- **격리 통합 테스트** · 가상 OAuth와 세션, 계정별 즐겨찾기·제보 분리, 관리자 승인 전후의 공개 API와 DB 대조.
- **결함 재현 및 회귀 검증** · 검색 응답 지연 제어, 중복 장소명 승인 실패, 로컬 수정안 확인 테스트. [테스트 계획서](docs/test-plan.md)

## 테스트 결과

| 전체 TC | 판정 완료 | P0 통과 | 요구사항 실행 근거 |
| ---: | ---: | ---: | ---: |
| 50 | **36/50 (72%)** | **9/11** | **26/33** |

**Pass 35 · Fail 1 · Blocked 8 · Not Run 4 · Inconclusive 2**. 판정 완료는 Pass와 Fail의 합계. 실행 이력 73행 · 자동화 경로 연결 20개 TC · 요구사항 설계 연결 33/33. 실행 근거는 Pass 또는 Fail이 연결된 요구사항 기준. [최종 보고서](docs/final-test-report.md#4차-최종-검수) · [잔여 위험](docs/final-test-report.md#잔여-범위와-위험)

## 대표 검증 사례

| 사례 | 확인 결과 | 증거 및 코드 |
| --- | --- | --- |
| 계정 전환 및 데이터 격리 · TC-19 | 같은 브라우저에서 A 로그아웃 후 B 로그인. B의 즐겨찾기·제보 이력·상세와 계정 요약 API 대조. 새로고침 후 A 데이터 미노출 | [화면](evidence/TC-19/b-report-detail.png) · [실행 기록](evidence/final-verification.md#계정-전환) · [Playwright](automation/playwright/account-switch.spec.mjs) |
| 제보 승인 전후 정합성 · TC-37·38 | 제보와 보관함 ID를 연결해 승인 전 비공개와 승인 후 검색·핀·자동완성·상세의 동일 ID 확인 | [공개 API·DB 증거](evidence/final-verification.md#승인-전후-공개) · [검증 코드](automation/playwright/cycle2-publication.ps1) |
| QA-002 수정 전후 비교 | 동일 합성 입력의 분리 스택 비교. 중복 장소명 응답 500 → 409, 오류 안내와 입력값 유지, 실패 후 DB 부분 저장 없음. **실제 제품 Open · 로컬 수정안 확인 및 회귀 6개 항목 통과** | [결함 보고서](docs/QA-002.md) · [응답·DB 증거](evidence/follow-up-results.json) · [검증 코드](automation/playwright/qa002-approval.mjs) |
| QA-001 검색 응답 지연 | 실제 프런트엔드와 합성 API 사용. B 응답을 보류하면 B 제목 아래 A 목록 표시, 로딩 안내 미표시. 운영 간헐 관찰과 로컬 재현 조건 분리 | [재현 화면](evidence/TC-08/search-transition-mismatch.png) · [결함 보고서](docs/QA-001.md) · [Playwright](automation/playwright/qa001-search.spec.mjs) |

## 자동화와 CI

- **제품 통합** · 격리 로컬에서 Newman 6요청·7단언, Playwright 계정 전환 1건 통과.
- **합성 스모크 CI** · GitHub-hosted 실행 성공. Newman 6요청·7단언 및 Playwright 가상 OAuth 2건 통과, 실패 0건, Artifact 2개 생성. 제품 통합 CI 미구현. [Actions 실행 결과](https://github.com/buddle031/zimdugo-qa/actions/runs/49078747900)
- **결함 재현** · QA-001 별도 실행. QA-002 재현과 수정 전후 비교에서 제품 응답과 DB 정합성 별도 판정. [실행 증거](evidence/follow-up-results.json) · [워크플로](.github/workflows/qa-smoke.yml)

## 재현 방법

Windows PowerShell 7, Node.js 22, Edge 사용. 저장소 루트에서 실행. 합성 스모크에 제품 소스와 외부 인증정보 불필요.

**최초 설치** · npm 레지스트리에 연결할 수 있는 환경에서 잠금 파일 기준으로 설치

```powershell
npm.cmd --prefix automation/playwright ci --ignore-scripts --no-audit --no-fund
```

**캐시 기반 재설치** · 필요한 패키지가 모두 로컬 npm 캐시에 있는 경우

```powershell
npm.cmd --prefix automation/playwright ci --offline --ignore-scripts --no-audit --no-fund
```

**합성 스모크 실행** · 의존성이 설치돼 있으면 이 명령부터 실행

```powershell
pwsh -NoProfile -File ./automation/playwright/run-local-qa.ps1 -Mode Smoke
```

제품 통합은 `ProductApi` 또는 `ProductUi`, QA-002 재현과 수정안 비교는 `Duplicate` 또는 `Compare` 사용. [공통 실행기와 제품 모드 명령](automation/playwright/README.md#로컬-공통-실행기)

## 산출물

- [요구사항과 판정 기준](docs/requirements.md) · [사용자 시나리오](docs/user-scenarios.md) · [테스트 계획서](docs/test-plan.md)
- [테스트 관리표](docs/test-management.xlsx) · [실행 가이드](docs/execution-guide.md) · [후속 실행 증거](evidence/follow-up-results.json)
