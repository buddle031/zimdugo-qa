# Playwright 계정 전환 검증

TC-19의 브라우저 목록·상세·새로고침과 계정 요약 API 검증. 동일 브라우저 페이지에서 A 로그인 → 로그아웃 → B 로그인. 두 계정 모두 서로 다른 즐겨찾기와 제보를 가지므로 빈 목록 하나만으로 통과할 수 없다.

## 준비

- 실제 짐두고 프런트엔드를 `http://localhost:3000`에서 실행. `VITE_API_BASE_URL=http://localhost:18149`로 빌드.
- 실제 백엔드는 `http://localhost:18149`에서 `local` 프로필로 실행. 별도 PostGIS DB 이름 `zimdugoqa`와 격리 Redis·Elasticsearch 사용.
- 백엔드에서 Naver 테스트 client ID를 `qa-local-naver`로 설정하고 아래 테스트 제공자 주소를 사용. 실제 외부 OAuth 계정이나 키는 필요 없음.
- 빈 DB의 스키마를 백엔드로 초기화하고 [기본 픽스처](../postman/local-locker-fixtures.sql), [계정 전환용 픽스처](account-switch-fixtures.sql)를 차례대로 적용. A·B 프로필과 제보·즐겨찾기는 테스트가 실제 로컬 API로 준비.

| 백엔드 Naver 설정 | 테스트 주소 |
| --- | --- |
| `spring.security.oauth2.client.provider.naver.authorization-uri` | `http://localhost:18249/authorize` |
| `spring.security.oauth2.client.provider.naver.token-uri` | `http://127.0.0.1:18249/token` |
| `spring.security.oauth2.client.provider.naver.user-info-uri` | `http://127.0.0.1:18249/userinfo` |

## 실행

Node.js 22 이상 및 설치된 Microsoft Edge 사용. 설정된 Playwright 실행 서버가 루프백 OAuth 테스트 제공자를 시작한다.

```sh
cd automation/playwright
npm ci
npm test
```

브라우저 요청은 프런트엔드·백엔드·테스트 제공자의 루프백 주소만 허용한다. OAuth 제공자만 테스트용이며 로그인 콜백, 세션 발급, 마이페이지 UI와 데이터 응답은 짐두고에서 처리한다. 원본 Playwright 보고서와 실패 화면은 `test-results/`에 기록된다.

[최종 확인 결과와 캡처](../../evidence/final-verification.md#계정-전환) · [처음 실행한 목록 테스트](../../evidence/account-switch-playwright.md)

## 로컬 공통 실행기

Windows PowerShell 7, QA용 Node.js 22 및 설치된 Edge 사용. 제품 모드에는 로컬 Docker, Java 25와 운영 설정을 복사하지 않은 백엔드 체크아웃이 필요하다. TC-19 UI를 실행할 때는 프런트엔드 체크아웃, Node.js 24 및 pnpm도 필요하다. 검증 버전은 백엔드 `bc55261`, 프런트엔드 `4b61282`, PowerShell 7.7.0, Docker 28.0.1, QA Node 22.17.1, 프런트엔드 Node 24.24.0. 제품 모드는 `postgis/postgis:16-3.4`, `redis:7-alpine`, `zimdugo-qa-elasticsearch:9.2.6` 이미지 사용. 마지막 이미지의 플러그인 목록은 제품 백엔드의 `docker/elasticsearch/Dockerfile` 확인.

QA 저장소 루트에서 실행.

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

제품 소스 경로와 실행 파일은 별도로 전달한다. 아래 예시의 값은 테스트 전용 로컬 체크아웃과 도구 설치 경로로 교체.

```powershell
$runner = './automation/playwright/run-local-qa.ps1'
$backend = '<로컬 백엔드 체크아웃>'
$frontend = '<로컬 프런트엔드 체크아웃>'
$candidate = '<별도 로컬 수정안 체크아웃>'
$java = '<Java 25 실행 파일>'
$frontendNode = '<Node.js 24 실행 파일>'

# 제품 API · Newman 인증 및 입력 계약
pwsh -NoProfile -File $runner -Mode ProductApi -BackendPath $backend -JavaExecutable $java -Offline

# 제품 UI · TC-19 가상 계정 전환
pwsh -NoProfile -File $runner -Mode ProductUi -BackendPath $backend -JavaExecutable $java -FrontendPath $frontend -FrontendNodeExecutable $frontendNode -Offline

# QA-002 · 기존 결함 재현
pwsh -NoProfile -File $runner -Mode Duplicate -BackendPath $backend -JavaExecutable $java -ExpectedDuplicateHttp 500 -Offline

# QA-002 · 동일 픽스처로 원본과 로컬 수정안 비교
pwsh -NoProfile -File $runner -Mode Compare -BackendPath $backend -CandidatePath $candidate -JavaExecutable $java -FixtureKey phase3-compare -Offline
```

- **준비.** `-Offline`은 준비된 Gradle/패키지 캐시를 사용하는 옵션. 스택의 DB와 컨테이너는 매번 새로 생성한다. UI는 빈 DB에 SQL 픽스처 적용 후 계정·제보 데이터를 정상 API로 준비하며, 프런트엔드를 새로 빌드한다.
- **포트.** 제품 모드는 API 18169, 가상 OAuth 18269, PostGIS 15469, Redis 16409, Elasticsearch 19319. UI는 프런트엔드 18300 추가. 루프백 전용이며 실행들은 순차 실행한다. 앱·백엔드·가상 OAuth의 포트와 `VITE_API_BASE_URL`, `API_BASE_URL`은 실행기가 설정.
- **결과.** 기본 위치는 `automation/playwright/test-results/<mode>-<id>/`. `-ResultDirectory`에는 비어 있는 경로 사용. Newman은 JSON·JUnit과 로그, 실제 UI는 Playwright JSON·로그 및 이미지를 기록하고 실패 때 스크린샷·trace를 보존한다. 제품 모드는 `run-summary.json`의 `completed`와 `cleanup`으로 종료·정리를 확인한다. `Compare`는 `baseline/`, `candidate/`, `comparison.json` 생성.
- **제약.** 이 실행에는 실제 네이버 OAuth나 지도 키, 운영 데이터가 필요하지 않다. 실제 지도 UI·주소 선택·클라우드 저장소를 검증할 때는 별도 승인된 개발 환경 필요. QA-001은 아래 별도 재현 구성에서 실행. 수정안 소스와 원본 로그·trace는 로컬 보관.

## 2차 사이클 재현

Windows PowerShell, JDK 25.0.2, Node 22.17.1 (QA), Node 24.24.0와 pnpm 11.24.0 (프런트엔드), Playwright 1.62.1, Newman 6.2.3. 대상 Git 커밋은 [2차 실행 증거](../../evidence/cycle-2.md) 참고.

1. 새 로컬 스택에서 PostGIS `postgis/postgis:16-3.4` 포트 15449, Redis `redis:7-alpine` 포트 16389, Elasticsearch 9.2.6 포트 19299를 모두 `127.0.0.1`에 연결. Elasticsearch는 single-node, 보안 비활성화, `analysis-nori`, `analysis-icu`, `analysis-kuromoji`, `analysis-smartcn` 플러그인 설치. QA 용 컨테이너 이름 `zimdugo-qa-db`와 DB 및 사용자 이름 `zimdugoqa` 사용.
2. 백엔드 체크아웃에서 아래 런처를 시작. localhost 자격증명만 주입한다. `DB_PASSWORD` 값은 해당 QA 컨테이너의 비밀번호로 설정. 서울교통공사·카카오·번역은 로컬 닫힌 주소로 지정해 자동 요청도 외부로 나가지 않게 한다.
3. 첫 기동에서 스키마가 생기면 SQL을 순서대로 적용. 기존 운영 데이터가 있는 환경에서는 실행 금지. 이후 백엔드를 재시작하고 새 검색 인덱스 별칭 전환 로그를 확인한 뒤 스모크 실행.
4. 프런트엔드 `apps/web`에서 `VITE_API_BASE_URL=http://localhost:18149`, `API_BASE_URL=http://127.0.0.1:18149`를 적용하여 `pnpm build` 후 `pnpm preview --host localhost --port 3000 --strictPort`. 네이버 지도 SDK를 연결하지 않으면 실제 지도 핀과 주소 선택 검증은 제한됨. 개발 도메인에 등록된 지도 환경값은 로컬 전용.

```powershell
$env:DB_HOST = '127.0.0.1'
$env:DB_PORT = '15449'
$env:DB_NAME = 'zimdugoqa'
$env:DB_USERNAME = 'zimdugoqa'
$env:REDIS_HOST = '127.0.0.1'
$env:REDIS_PORT = '16389'
$env:SPRING_ELASTICSEARCH_URIS = 'http://127.0.0.1:19299'
$env:NAVER_CLIENT_ID = 'qa-local-naver'
$env:NAVER_CLIENT_SECRET = 'qa-local-only'
$env:GEMINI_API_BASE_URL = 'http://127.0.0.1:19298'
$env:SEOUL_METRO_LOCKER_API_BASE_URL = 'http://127.0.0.1:19298'
$settings = @(
  '--spring.profiles.active=local'
  '--server.address=127.0.0.1'
  '--server.port=18149'
  '--kakao.local.base-url=http://127.0.0.1:19298'
  '--spring.security.oauth2.client.provider.naver.authorization-uri=http://localhost:18249/authorize'
  '--spring.security.oauth2.client.provider.naver.token-uri=http://127.0.0.1:18249/token'
  '--spring.security.oauth2.client.provider.naver.user-info-uri=http://127.0.0.1:18249/userinfo'
  '--logging.level.org.hibernate.orm.jdbc.bind=off'
)
.\gradlew.bat bootRun --no-daemon -x installGitHooks "--args=$($settings -join ' ')"
```

QA 레포 루트에서 SQL을 다음 순서로 적용한다.

```powershell
Get-Content -Raw automation/postman/local-locker-fixtures.sql | docker exec -i zimdugo-qa-db psql -v ON_ERROR_STOP=1 -U zimdugoqa -d zimdugoqa
Get-Content -Raw automation/playwright/account-switch-fixtures.sql | docker exec -i zimdugo-qa-db psql -v ON_ERROR_STOP=1 -U zimdugoqa -d zimdugoqa
Get-Content -Raw automation/postman/cycle2-search-fixtures.sql | docker exec -i zimdugo-qa-db psql -v ON_ERROR_STOP=1 -U zimdugoqa -d zimdugoqa
```

계정 전환 테스트는 새 DB에서 추가 제보 등록보다 먼저 실행. 이미 합성 제보를 추가했다면 A의 요약 예상 건수를 픽스처에서 확인해 `ZIMDUGO_QA_EXPECT_A_REPORTS`로 설정. `npm test`는 공급자를 자체 시작하므로 이미 가상 공급자를 띄웠다면 먼저 중지하거나 `ZIMDUGO_QA_REUSE_LOCAL_OAUTH=1` 사용.

```powershell
cd automation/playwright
npm ci
npm test
npx playwright install firefox webkit
```

가상 공급자 `node local-oauth-provider.mjs`를 별도 터미널에서 실행한 뒤 아래 순서로 진행. 관리자 스크립트는 관리자 테스트 계정을 만들고 정상 로그인·폼을 사용한다. 출력에는 상태와 합성 식별자만 남긴다.

```powershell
node cycle2-api.mjs --prepare-admin | Set-Content -Encoding utf8 "$env:TEMP/zimdugo-cycle2-fixtures.json"
pwsh -NoProfile -File ./cycle2-admin.ps1 "$env:TEMP/zimdugo-cycle2-fixtures.json"
pwsh -NoProfile -File ./cycle2-publication.ps1 "$env:TEMP/zimdugo-cycle2-fixtures.json"
node cycle2-browser.mjs --search-only
cd ../postman
npx newman@6.2.3 run local-locker-smoke.postman_collection.json
npx newman@6.2.3 run cycle2-local-contracts.postman_collection.json --ignore-redirects
```

`cycle2-session.mjs`는 별도 인스턴스 전용. 위 백엔드와 같은 DB 및 검색 인덱스에 두 번째 인스턴스를 연결하고 HTTP 18150, Redis 논리 DB 2, 접근 TTL 5초, 갱신 TTL 20초로 실행. 가상 공급자 복사본의 18149를 18150으로, 18249를 18250으로 바꾼 뒤 해당 세 OAuth URI도 18250으로 지정. `node cycle2-session.mjs` 실행.

| 코드 | 주요 단언과 실패 조건 |
| --- | --- |
| `account-switch.spec.mjs` | 동일 문서 세션에서 로그아웃하고 B 로그인 후 B의 목록·상세·요약 일치. A 데이터가 남거나 새로고침 후 B 데이터가 없으면 실패. |
| `cycle2-api.mjs` | 즐겨찾기 3회 등록 뒤 목록과 DB 각 1건, 요약·상세 상태 일치. 투표 등록·변경·취소 때 플래그 또는 집계가 어긋나면 실패. |
| `cycle2-admin.ps1` | 관리자 목록과 DB에서 같은 신고 추적. 번역 누락 후 승인 버튼이 나타나거나 초안이 공개되면 실패. |
| `cycle2-publication.ps1` | 동일 제보에 연결된 보관함이 승인 전 공개되거나 승인 후 네 조회 응답 중 하나라도 같은 ID를 반환하지 않으면 실패. |
| `cycle2-session.mjs` | 접근 만료 후 갱신·동일 계정 조회가 실패하거나 양쪽 만료 뒤에 요약이 표시되면 실패. |
| `cycle2-browser.mjs` | A/B 응답의 지연 이벤트와 최종 검색어·목록 일치를 기록. 검색 입력 확보나 응답 관측이 차단되면 실행 출력에 표시. 지도 핀 화면 단언 미포함. |
| Postman | 보호 API의 게스트 거부, 관리자 로그인 경로 이동, 요청 누락 오류 코드, 검색·상세 응답 계약이 다르면 실패. |

## 3차 사이클 로컬 재현

기존 격리 DB와 검색 설정을 유지한다. 아래 명령은 로컬 호스트의 합성 DB 기준이다.

1. 2차 검색 픽스처에 [순위 대조군](../postman/cycle3-ranking-fixtures.sql)을 추가하고 로컬 백엔드 재기동 뒤 검색 색인 별칭 전환을 확인. 검색 Postman은 응답 상한, 동률 거리순, 점수 우선과 필터를 확인한다.
2. 계정 전환용 합성 제보를 준비하고 `node cycle3-api.mjs` 실행. 숫자 경계와 DB 최신순, 합성 신고의 저장 길이를 검증한다. 스크립트가 가상 A에게 필요한 합성 제보를 추가하므로 계정 전환 검증보다 나중에 실행한다.
3. 브라우저 만료 검증용으로 같은 백엔드를 별도 포트 18152와 분리된 Redis 논리 DB에서 실행. `jwt.access-token-expiration-seconds=10`, `jwt.refresh-token-expiration-seconds=30`, 콜백 프런트와 허용 Origin을 `http://localhost:3001`로 지정. [가상 제공자](local-oauth-provider.mjs)의 별도 로컬 복사본은 18149를 18152, 18249를 18252로 바꿔 실행하고 백엔드 OAuth URL도 18252를 사용한다.
4. 웹을 `VITE_API_BASE_URL=http://localhost:18152`, `API_BASE_URL=http://127.0.0.1:18152`로 빌드해 3001에서 실행. `node cycle3-session-browser.mjs` 실행. 단언은 접근 만료 401 뒤 갱신 200 및 같은 상세 복구, 완전 만료 뒤 갱신 400·보호 데이터 숨김, 가상 B 재로그인과 이력 재표시다.

```powershell
npx.cmd --yes newman@6.2.3 run automation/postman/cycle3-search-ranking.postman_collection.json
cd automation/playwright
node cycle3-api.mjs
node cycle3-session-browser.mjs
```

[3차 실행 증거](../../evidence/cycle3-results.json)


## 결함 후속 검증

### QA-002 · 격리 제품과 DB

Java 25, Node.js, Docker, QA용 Elasticsearch 이미지 `zimdugo-qa-elasticsearch:9.2.6`와 로컬 백엔드 체크아웃 사용. QA 레포 루트에서 실행.

```powershell
npm --prefix automation/playwright ci
pwsh -File automation/playwright/run-qa002-local.ps1 -BackendPath "<제품 복제본>" -JavaExecutable "<Java 25 실행 파일>"
```

실행기는 전용 PostGIS·Redis·Elasticsearch와 가상 OAuth를 준비하고 관리자 로그인 화면이 준비될 때까지 대기한다. 합성 제보를 API로 생성해 DB를 대조하며 자체 생성한 프로세스와 컨테이너를 종료한다. 이미 Gradle 의존성이 캐시돼 있으면 `-Offline` 사용. 실행 JSON과 원본 로그는 무시된 `test-results/qa002-live/`에 저장. 현재 버전의 결함 재현을 확인하는 프로세스가 0으로 끝나도 HTTP 500의 제품 판정은 Fail.

### QA-001 · 실제 프런트엔드와 합성 검색 API

프런트엔드 기존 빌드를 31873에 프리뷰하고 SSR API를 닫힌 루프백 주소로 지정. 브라우저의 외부 요청 차단. 지도 SDK 미연동으로 검색 경로 변경을 같은 문서에서 제어한다. 테스트의 TC-08 기대 조건은 수정이 나올 때까지 실패한다.

```shell
cd automation/playwright
npx playwright test --config=qa001.config.mjs
```

TC-08은 A 목록을 표시한 뒤 B 응답을 보류해 제목·목록·로딩을 비교. TC-09는 지연된 A와 B의 응답 및 취소를 구분. 실패 스크린샷, 대기 중 캡처, trace와 JSON은 `test-results/` 아래에 저장.

### CI · 독립 합성 API 및 OAuth UI 스모크

```sh
cd automation/playwright
npm ci
node api-contract-smoke.mjs
npx playwright install chromium
npx playwright test --config=provider-smoke.config.mjs
```

Windows에서 설치된 Edge로 재실행 시 Playwright 실행 전에 `$env:ZIMDUGO_QA_BROWSER_CHANNEL='msedge'` 설정. 이번 로컬 사전 검증은 Edge에서 수행.

| 구분 | 로컬 검증 | GitHub Actions 결과물 |
| --- | --- | --- |
| Newman 합성 API | 6요청·7단언 통과. 미인증 요약·즐겨찾기·제보 이력, 갱신 오류, 관리자 리다이렉트, 검색 입력 누락 | JSON, JUnit, 콘솔 로그 |
| Playwright 합성 OAuth | 2건 통과. 가상 A/B 선택 화면, 지정 범위를 벗어난 콜백 거부 | JUnit·로그, 실패 스크린샷·trace |
| 제품 통합 | 격리 백엔드·DB에서 같은 Newman 컬렉션 6요청·7단언 통과. 실제 계정 전환 UI는 위 TC-19 절차 | 제품 소스 접근·반입 권한이 확인되기 전까지 로컬 실행 |
| QA-001 결함 재현 | `qa001.config.mjs` 별도 실행. 알려진 제품 문제의 실패 판정 유지 | 정상 스모크에서 실행 제외 |

PR과 `main` 푸시 시 합성 API와 브라우저 검증을 별도 Job으로 실행. 외부 API 인증정보 미사용. GitHub-hosted 실행에서 Newman 6요청·7단언 및 Playwright 2건 통과, 실패 0건. Artifact 2개 생성 및 리포트 확인. 제품 전체 통합 CI 미구현. [Actions 실행 결과](https://github.com/buddle031/zimdugo-qa/actions/runs/49078747900) · [Newman Artifact](https://github.com/buddle031/zimdugo-qa/actions/runs/49078747900/artifacts/16661122838) · [Playwright Artifact](https://github.com/buddle031/zimdugo-qa/actions/runs/49078747900/artifacts/16661422122)

로컬 실패 제어 실험에서 종료 코드 1, 실패 리포트, 브라우저 스크린샷 및 trace 생성 확인. [로컬 실행 결과](../../evidence/follow-up-results.json)

### QA-002 수정 전후 동일 입력 비교

각 명령은 독립 스택을 생성하고 실행 후 정리한다. `-FixtureKey`를 같게 지정하면 두 빌드에 동일한 합성 입력을 사용할 수 있다. 결과 디렉터리는 서로 다르게 지정. `-RunNewman`을 추가하면 같은 격리 제품에서 인증 및 입력 계약을 검증하고 `newman/`에 JSON·JUnit 저장.

```powershell
pwsh -NoProfile -File ./automation/playwright/run-qa002-local.ps1 -BackendPath "<기준 제품 복제본>" -JavaExecutable "<Java 25 실행 파일>" -ExpectedDuplicateHttp 500 -FixtureKey phase1-compare -ResultDirectory ".qa-local/qa002-phase1-baseline" -Offline
pwsh -NoProfile -File ./automation/playwright/run-qa002-local.ps1 -BackendPath "<수정안 실험 복제본>" -JavaExecutable "<Java 25 실행 파일>" -ExpectedDuplicateHttp 409 -FixtureKey phase1-compare -ResultDirectory ".qa-local/qa002-phase1-candidate" -Offline
```

`-Offline`은 Gradle 의존성이 캐시된 실행 기준. `result.json`에서 제품 응답과 DB 판정을 따로 확인한다. 기준 버전의 500 재현 확인과 수정안의 409 안내 확인은 서로 다른 기대 기준을 사용한다.
