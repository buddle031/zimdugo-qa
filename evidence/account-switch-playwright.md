# TC-19 브라우저 계정 전환

- RUN-021 · 2026-12-12 KST · Playwright UI 자동화
- 프런트엔드 `4b61282` · 백엔드 `bc55261` · Playwright 1.62.1 · Edge 모바일 뷰포트
- 격리 데이터베이스 · 가상 OAuth 제공자 · 짐두고 실제 세션, UI, API 사용

## 실행 결과

개인 QA 저장소의 `automation/playwright`에서 `npm ci` 후 `npm test` 실행. **브라우저 시나리오 1개 통과, 실패 0개.** 시나리오 소요 시간 30.5 초.

| 확인 단계 | 관찰 |
| --- | --- |
| A 로그인 | A의 `QA Orchid Locker` 즐겨찾기와 `QA Switch Report A` 제보가 표시됨 |
| A 로그아웃 | 홈으로 이동. 프로필을 다시 열면 게스트로 표시되고 즐겨찾기·제보 히스토리 메뉴가 숨겨짐 |
| 같은 브라우저에서 B 로그인 | B의 `QA Birch Locker` 즐겨찾기와 `QA Switch Report B` 제보가 표시됨. A 항목은 두 목록에 없음 |
| B 목록별 새로고침 | B 항목 유지. A 항목은 두 목록에 없음 |

TC-19의 목록과 새로고침 범위를 확인. 계정 요약과 개별 제보 상세 전환은 미실행이므로 TC 전체 판정은 대기 상태.

## 증거

- [테스트 코드](../automation/playwright/account-switch.spec.mjs)
- [B 즐겨찾기 새로고침 캡처](TC-19/b-favorites-after-reload.png)
- [B 제보 히스토리 새로고침 캡처](TC-19/b-report-history-after-reload.png)
