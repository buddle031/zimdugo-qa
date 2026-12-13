# 요구사항 추적표

요구사항과 테스트 케이스의 연결 및 검증 종료 시점의 최신 판정. R11-02 상위 항목은 하위 결과를 함께 표시한다.

| 요구사항 | 검증 항목 | 테스트 케이스와 판정 |
| --- | --- | --- |
| R01-01 | 지도 · 핀·클러스터 | TC-01 Pass |
| R01-02 | 지도 · 위치 권한 | TC-02 Pass |
| R02-01 | 검색 · 자동완성 | TC-03 Pass, TC-04 Pass |
| R02-02 | 검색 · 결과·필터 | TC-05 Pass, TC-11 Pass, TC-50 Pass |
| R02-03 | 장소 · 하위 보관함 | TC-06 Pass |
| R02-04 | 검색 · 재검색 상태 | TC-07 Pass, TC-08 Fail, TC-09 Blocked, TC-10 Blocked, TC-12 Pass |
| R03-01 | 상세 · 보관함 정보 | TC-11 Pass, TC-12 Pass, TC-50 Pass |
| R03-02 | 상세 · 다중 이미지 | TC-13 Blocked |
| R03-03 | 상세 · 기존 단일 이미지 | TC-13 Blocked |
| R03-04 | 상세 · 길찾기·실시간 현황 | TC-14 Pass, TC-15 Inconclusive |
| R04-01 | 인증 · 로그인·복귀 | TC-16 Pass, TC-17 Blocked, TC-18 Pass |
| R04-02 | 인증 · 갱신·로그아웃·탈퇴 | TC-21 Pass, TC-22 Pass, TC-26 Pass |
| R05-01 | 마이페이지 · 요약·이력 | TC-17 Blocked, TC-19 Pass, TC-20 Pass, TC-24 Pass, TC-27 Pass, TC-33 Blocked |
| R05-02 | 마이페이지 · 계정 전환 | TC-19 Pass, TC-20 Pass, TC-21 Pass, TC-22 Pass, TC-26 Pass |
| R05-03 | 마이페이지 · 프로필 | TC-25 Blocked |
| R06-01 | 즐겨찾기 · 추가·해제·목록 | TC-19 Pass, TC-27 Pass, TC-28 Pass |
| R06-02 | 정확도 평가 · 투표·취소·변경 | TC-29 Blocked, TC-30 Blocked |
| R07-01 | 신규 제보 · 입력·접수 | TC-33 Blocked, TC-34 Pass |
| R07-02 | 신규 제보 · 사진·동의 | TC-34 Pass, TC-35 Not Run, TC-36 Not Run |
| R08-01 | 기존 보관함 문제 · 익명 신고 | TC-31 Pass, TC-32 Pass |
| R08-02 | 기존 보관함 문제 · 처리·반려 | TC-31 Pass |
| R09-01 | 신규 제보 심사 · 초안·번역·최종 승인 | TC-37 Pass, TC-38 Pass, TC-39 Pass, TC-40 Pass |
| R09-02 | 신규 제보 심사 · 상태·권한 | TC-23 Pass, TC-37 Pass, TC-38 Pass, TC-39 Pass, TC-40 Pass |
| R09-03 | 보관함 관리 · 공개 상태 정합성 | TC-37 Pass, TC-38 Pass, TC-40 Pass |
| R09-04 | 보관함 관리 · 상세 수정·삭제·번역 | TC-41 Pass |
| R10-01 | 타이머 · 기기·구독·리마인더 | TC-42 Not Run, TC-43 Not Run |
| R10-02 | 타이머 · 수신·취소 | TC-43 Not Run |
| R11-01 | 설정·문서 · 언어·테마·공지·약관·개인정보 | TC-44 Pass, TC-45 Pass |
| R11-02 | 안내·지표 · 점검 공지·방문자·검색어·SEO | TC-46 Inconclusive, TC-47 Pass, TC-48 Pass, TC-49 Pass |
| R11-02a | 점검 공지 | TC-46 Inconclusive |
| R11-02b | 방문자 | TC-47 Pass |
| R11-02c | 검색어 통계 | TC-48 Pass |
| R11-02d | SEO | TC-49 Pass |
| R11-03 | 설정·문서 · 반영·대체 언어 | TC-45 Pass, TC-46 Inconclusive |

4차 추가 관찰 후에도 판정 완료 36/50(72%), P0 9/11 통과. 요구사항 설계 연결 33/33, Pass 또는 Fail 실행 근거 26/33. R02-04의 TC-10은 지도 미연동 로컬에서 검색 오류 안내 미표시를 관찰했으며 전체 판정은 Blocked 유지. R04-01·R05-01의 TC-17은 운영의 네이버 인증 화면 진입과 과거 사용자의 로컬 확인을 구분. [4차 결과](final-test-report.md#4차-최종-검수)

실행 이력 73행 중 Observation 8행은 공식 TC 판정에서 제외. 실행 이력에 자동화 코드 또는 결과 경로가 연결된 고유 TC는 20개. [테스트 관리표](test-management.xlsx)

후속 검증에서 R02-04의 TC-08은 실제 프런트엔드와 합성 검색 응답에서 불일치 재현, TC-09는 이전 요청 취소 경로 확인. R09-01·02·03의 TC-37에 QA-002 HTTP와 실패 직후 DB 대조를 연결. 기존 TC 판정과 요구사항 커버리지 유지. [후속 실행 기록](../evidence/follow-up-results.json)
