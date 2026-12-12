# 짐두고 서비스 QA

물품보관함 지도 서비스의 개인 QA 프로젝트. 요구사항 분석, 테스트 설계, 공개 웹 수동 검증, 격리 통합 테스트, 자동화 및 결함 보고.

## 결과

50개 TC 중 **Pass 35 · Fail 1 · Blocked 8 · Not Run 4 · Inconclusive 2**. 판정 완료 **36/50 (72%)**, P0 **9/11 통과**. 요구사항 설계 연결 **33/33**, 실제 판정 근거 **26/33**. [최종 테스트 보고서](docs/final-test-report.md#4차-최종-검수) · [요구사항 추적표](docs/requirements-traceability.md)

| 대표 사례 | 검증 결과 |
| --- | --- |
| 계정 전환과 세션 | 동일 브라우저의 A/B 제보·즐겨찾기 분리, 세션 만료·갱신 API와 타인 제보 상세 접근 제한, 사용자의 로그아웃 후 보호 화면 접근 확인. [실행 증거](evidence/cycle-2.md#계정과-참여) |
| 제보 승인 전후 | 같은 제보와 보관함 ID를 추적해 승인 전 비공개와 승인 후 검색·지도 핀·자동완성·상세 공개 확인. [실행 증거](evidence/cycle-2.md#제보와-관리자-검토) |
| 관리자 승인 결함 | 기존 장소 이름으로 신규 등록할 때의 HTTP 500을 DB 고유 제약 로그와 대조. 고유 이름의 정상 처리 결과 비교. [QA-002 보고서](docs/QA-002.md) |

Playwright Edge 계정 전환과 세션 만료, Newman 기존 17요청·22단언과 3차 검색 10요청·20단언 통과. 4차 로컬에서 검색 요청 실패 후 안내 미표시를 관찰해 결함 후보로 기록했다. 운영 재현은 미확인. 실제 네이버 로그인 복귀, 모바일 실기기, 개발용 지도가 필요한 일부 화면은 미판정 범위에 포함된다. [자동화 실행 방법](automation/playwright/README.md#2차-사이클-재현) · [최종 재실행 증거](evidence/cycle-2.md#최종-재실행과-공개-전-점검)

## 산출물

- [요구사항과 판정 기준](docs/requirements.md) · [사용자 시나리오](docs/user-scenarios.md) · [테스트 계획서](docs/test-plan.md)
- [테스트 관리표](docs/test-management.xlsx) · [실행 가이드](docs/execution-guide.md) · [QA-001 검색 전환](docs/QA-001.md)
