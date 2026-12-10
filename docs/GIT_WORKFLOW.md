# Ecommerce_Service Git Workflow

> 생성 기준: [Git Workflow Bootstrap v1.0](../Plan/GIT_WORKFLOW_BOOTSTRAP.md) · 정찰일: 2026-09-05 · 병합 정책 갱신: 2026-09-07
> 대상: [72offsuit/Ecommerce_Service](https://github.com/72offsuit/Ecommerce_Service)

조직 공통 원칙·에이전트 Git 권한·서브모듈 정책·결함 수명주기의 정본은 [GIT_WORKFLOW_CORE.md](../Plan/docs/GIT_WORKFLOW_CORE.md)입니다. 이 문서는 공통 규약을 다시 정의하지 않고 이 저장소의 운영 방식, 검증 명령과 템플릿을 연결합니다. 이번 문서 도입 이후의 작업에 적용하며 과거 이력은 변경하지 않습니다.

## 1. 적용 기준과 정찰 결과

사용자 확정 사항은 작업 브랜치에서 `main`으로 직접 통합, squash merge 사용, 단순 오탈자를 제외한 모든 변경의 Issue 연결, 변경 종류별 검증, 작성자 외 리뷰 승인 비필수입니다. 기본 에이전트 권한은 공통 규약을 그대로 따릅니다. 이번 문서 작성은 GitHub 설정 변경이나 Issue·PR 생성 승인이 아닙니다.

| 항목 | 근거 | 적용 기준 | 확인 수준 |
| --- | --- | --- | --- |
| 원격·공개 범위 | `git remote -v`, GitHub repository API | GitHub의 `72offsuit/Ecommerce_Service` — 2026-12-10 public 전환(그 전에는 비공개) | 확인 |
| 기본·통합 브랜치 | `origin/HEAD`, 로컬·원격 branches, 사용자 답변 | 작업 브랜치 → `main`; `dev`를 경유하지 않음 | 확인·확정 |
| 병합 방식 | 사용자 답변, GitHub repository API | squash merge | 정책 확정, 설정 차이는 아래 참고 |
| 커밋 형식 | 최근 이력 7개, 사용자 지침 | `type: 한글 설명`, 제목 한 줄 | 확인·확정 |
| type | `chore` 4개, `docs` 2개 | 기존 2종과 신규 작업용 4종을 §3에 구분 | 이력 표본 적음 |
| scope | scope 사용 이력 없음, `src/app`, `src/components`, `src/lib` | 제목에 scope를 넣지 않음 | 확인·사용자 형식 적용 |
| 검증 명령 | `package.json` scripts | `npm run lint`, `npm run build`, `npm test`, `npm run test:e2e`, 토큰 검증 명령 | 명령별 적용 범위는 §6 |
| 테스트·CI | manifest, 테스트 설정 | Vitest·React Testing Library, Playwright Chromium; 검사용 CI 없음(2026-12-10 부터 Pages 배포 워크플로 1종만 있음) | 테스트 도구 도입은 Issue #9 |
| 검증 게이트 | 기존 게이트 문서 없음, 사용자 답변 | §6의 변경 종류별 기준 | 확정 |
| 서브모듈 | `.gitmodules` | `Plan`에 공통 문서, 공통 규약 §3 적용 | 확인 |
| 템플릿 | 로컬·원격 main에 기존 템플릿 없음, 사용자 답변 | §4·§5의 신규 템플릿 | 확인·확정 |
| 라벨·심각도 | `gh label list` | 기존 유형 라벨 사용, 심각도는 Issue 본문 | 라벨 확인, 본문 분류는 이번 운영 기준 |

### GitHub 설정과 문서 정책의 차이

정찰 시 GitHub는 merge commit·squash·rebase를 모두 허용했습니다. 운영에서는 squash merge를 선택합니다. 자동 브랜치 삭제는 꺼져 있습니다. 이 문서가 GitHub 설정을 바꾸거나 자동으로 강제하지 않습니다.

원격 브랜치 목록의 `protected` 값은 모두 `false`였습니다. `main` 보호 상세와 rulesets API는 비공개 저장소의 요금제 제한으로 HTTP 403을 반환하여 상세 확인은 `BLOCKED`입니다. 서버가 리뷰·상태 검사를 강제한다고 가정하지 않고 §5·§6을 수동으로 확인합니다. 이 기능을 위해 저장소를 공개로 전환하지 않습니다. (2026-12-10 덧붙임: 저장소는 다른 이유 — 최종 발표와 Pages 배포 — 로 public 이 됐습니다. 브랜치 보호 상세는 그 뒤 다시 확인하지 않았습니다.)

원격 정찰에는 인증된 `gh`를 사용했습니다. 제한된 실행 환경의 인증 조회 실패는 권한 있는 읽기 전용 재조회에서 해소되었습니다. 이후 원격 작업에서는 당시 인증·설정을 다시 확인합니다.

## 2. 브랜치 운영

```text
main → <type>/<short-kebab-description> → PR → main
```

작업 브랜치는 최신 `main`을 기준으로 만들고 PR의 base는 `main`으로 지정합니다. 이미 로컬 변경·미푸시 커밋이 있으면 그것을 새 작업에 포함할지 먼저 확인합니다. 기존 작업을 정리한다는 이유로 임의의 reset·rebase·강제 푸시를 하지 않습니다.

브랜치의 type은 §3의 변경 유형을 사용하고 설명은 영문 소문자 kebab-case로 작성합니다. Issue 번호는 PR의 연결 항목으로 추적하며 브랜치 이름에는 필수로 넣지 않습니다. 다음은 실제 존재하는 브랜치가 아니라 작명 예시입니다.

```text
docs/git-workflow
chore/project-config
feat/product-list
fix/cart-quantity
```

정찰 시 원격에는 `main`, `chore/bump-plan-submodule`, `docs/agent-entrypoints`, `docs/fix-repo-role-description`이 있었습니다. 이 작업 브랜치들은 통합 브랜치가 아닙니다. 병합 후 삭제는 공통 규약의 개별 승인 대상입니다.

## 3. Issue·커밋·PR 제목

```text
type: 한글 설명
```

| type | 용도 | 근거 |
| --- | --- | --- |
| `docs` | 문서·가이드·Issue/PR 템플릿 | 기존 이력 |
| `chore` | 의존성·도구·프로젝트 설정 | 기존 이력 |
| `feat` | 사용자 기능 추가 | 기능 구현을 위한 신규 운영 유형 |
| `fix` | 재현 가능한 결함 수정 | 결함 수정용 신규 운영 유형 |
| `refactor` | 동작을 유지하는 구조 변경 | 코드 구조 변경용 신규 운영 유형 |
| `test` | 테스트 추가·수정 | 검증 작업용 신규 운영 유형; 테스트 환경 도입을 의미하지 않음 |

Issue·커밋·PR 제목은 같은 형식을 사용하며 제목에 scope를 넣지 않습니다. 콜론 앞에는 공백을 넣지 않고 뒤에는 한 칸을 둡니다. 한글로 구체적인 변경 결과를 쓰되 식별자와 고유명사는 원래 표기를 유지합니다. 제목 끝의 마침표는 생략합니다. 커밋은 본문·트레일러 없이 제목 한 줄만 작성합니다. Issue와 PR 본문은 각 템플릿을 따르고, Issue 연결과 변경 상세는 PR 본문에 기록합니다.

PR 제목은 커밋 제목을 나열하지 않고 PR 전체의 최종 변경 목적을 표현합니다. squash merge로 생성될 커밋 제목은 PR 제목과 같은 형식으로 맞추고 자동 생성된 커밋 본문은 비워 제목 한 줄 규칙을 유지합니다. PR 안의 작업 단위 커밋은 리뷰와 검증을 위해 보존되지만 `main`에는 하나의 squash 커밋으로 반영됩니다. 실제 병합 권한은 공통 규약을 따릅니다.

현재 이력에서 형식에 맞는 예는 `chore: Next.js 프로젝트 초기 설정`입니다. 나머지 `docs`·`chore` 이력은 영문 제목이고 `Initial commit` 한 건은 type 형식이 아닙니다. 형식 이탈률은 7개 중 1개인 약 14.3%이며, 제목 언어도 혼재합니다. 표본이 적어 기존 작업 유형을 완성된 규약으로 간주하지 않고 앞으로 위 형식을 적용합니다.

다음은 앞으로 사용할 예시이며 실제 커밋 기록이 아닙니다.

```text
docs: Git 워크플로우와 협업 템플릿 정의
feat: 상품 목록과 장바구니 담기 구현
fix: 장바구니 수량 변경 시 합계 갱신
refactor: 주문 금액 계산 책임 분리
test: 쿠폰 적용 조건 검증
```

## 4. Issue

단순 오탈자 수정을 제외한 모든 변경은 Issue에 연결합니다. 기능·버그·설정·의존성·리팩터링·테스트·문서 정책 변경·템플릿 변경도 포함합니다. 오탈자 예외는 의미·동작·정책·링크 대상을 바꾸지 않는 문자 교정에 한정하며 PR에 예외 이유를 적습니다. 이번 워크플로우를 도입하기 전 작업에 소급 적용하지 않습니다.

| 상황 | 본문 정본 | 기본 라벨 |
| --- | --- | --- |
| 기능·개선·설정·문서·검증 작업 | [작업 템플릿](../.github/ISSUE_TEMPLATE/task.md) | 자동 지정 없음 |
| 재현 가능한 결함 | [버그 템플릿](../.github/ISSUE_TEMPLATE/bug_report.md) | `bug` |

Issue 제목은 §3의 공통 형식과 유형을 사용합니다. 작업 템플릿은 `feat: `로 시작하므로 실제 작업 유형에 맞게 변경하고, 결함 템플릿은 `fix: `를 사용합니다. 제목 prefix와 GitHub 라벨은 별개이며 결함의 기존 `bug` 라벨은 유지합니다. 범위·완료 기준·검증 계획의 세부 항목은 템플릿을 따릅니다. 한 Issue의 범위가 독립적인 목적 여러 개로 커지면 작업 단위를 나눕니다.

기존 유형 라벨 중 문서는 `documentation`, 기능 개선은 `enhancement`, 사용성 접근성 문제는 `accessibility`, 질문은 `question`을 필요에 따라 사용합니다. `duplicate`, `invalid`, `wontfix`는 분류 근거를 확인한 뒤 사용하며 자동으로 붙이지 않습니다. 라벨 변경도 실제 Issue 작업 권한 범위 안에서 수행합니다. 새 라벨을 전제로 템플릿을 만들지 않습니다.

Issue 생성 권한이 없는 에이전트는 먼저 템플릿에 맞는 초안을 준비하고 사용자 지시를 받습니다. 이슈 기록이 필요한 결함을 기록 없이 수정하는 예외는 만들지 않습니다. 공통 규약 §4의 결함 수명주기를 적용합니다.

### 결함 영향 분류

심각도 전용 GitHub 라벨은 없으므로 다음 분류를 버그 본문에 기록합니다. 실제 심각도 라벨이 도입되면 이 절의 매핑을 갱신합니다.

| 분류 | 기준 | 처리 |
| --- | --- | --- |
| 병합 차단 | 보안·권한 상승·데이터 유실, 해당 PR로 핵심 구매 흐름이 실패하거나 금액·주문 결과가 잘못되는 문제 | 해결과 동일 재현 시험 전 해당 PR 병합 불가 |
| 일반 | 위 차단 조건에 해당하지 않는 문제 | 범위·영향·수정 또는 후속 처리 근거 기록 |

현재 변경 때문에 발생한 검증 실패는 분류와 무관하게 해결 전 게이트를 통과할 수 없습니다. 기존의 무관한 결함은 자동으로 고치지 않고 Issue 근거와 검증 한계를 남깁니다.

## 5. Pull Request와 병합

본문의 정본은 [PR 템플릿](../.github/PULL_REQUEST_TEMPLATE.md)입니다. 작업 목적과 최종 결과, 연결 Issue, 검증 결과, 영향·남은 위험을 그 템플릿에 작성합니다.

Issue 연결은 기본적으로 `Refs #번호`를 사용합니다. 자동 종료 키워드는 Issue 종료까지 개별 승인받은 경우에만 사용합니다. 커밋 제목·본문으로 Issue를 자동 종료하는 방식을 기본값으로 두지 않습니다.

실행하지 않은 검증은 `PASS`로 적지 않습니다. 결과 상태는 `PASS`, `FAIL`, `BLOCKED`, `N/A`로 구분하고 `N/A`에는 해당하지 않는 이유를, `BLOCKED`에는 실행하지 못한 이유를 남깁니다. 실패 로그는 원문 또는 원문 파일 링크로 제공합니다. 현재 CI가 없으므로 로컬 테스트 결과를 기록하고, 존재하지 않는 CI 체크 이름이나 CI 통과 표시를 적지 않습니다.

병합 준비가 완료되려면 다음을 확인합니다.

1. base가 `main`이고 PR 전체 변경과 Issue 범위가 일치합니다.
2. §6에서 해당 변경에 요구하는 게이트를 충족했습니다.
3. 해당 PR의 미해결 병합 차단 결함이 없고 검증 실패가 남아 있지 않습니다.
4. 남은 위험·후속 작업·수동 검증을 기록했습니다. 화면 변경은 실제 화면의 확인 근거도 포함합니다.
5. 선택할 병합 방식은 **Squash and merge**입니다. merge commit·rebase merge를 사용하지 않습니다.

작성자 외 리뷰 승인 건수의 하한은 없습니다. 리뷰를 받지 않아도 작성자가 변경과 검증 근거를 확인할 책임은 유지됩니다. 받은 리뷰에서 실제 기능 결함이 확인되면 해결하거나 범위와 후속 처리 근거를 남깁니다. 게이트 통과는 에이전트의 병합·Issue 종료 권한을 부여하지 않습니다.

템플릿 파일은 `main`에 반영된 후 GitHub의 새 Issue·PR 작성 화면에서 사용할 수 있습니다. 로컬 생성만으로 원격에 적용된 것으로 보고하지 않습니다. [GitHub 템플릿 안내](https://docs.github.com/en/communities/using-templates-to-encourage-useful-issues-and-pull-requests/about-issue-and-pull-request-templates)

## 6. 변경 종류별 검증 게이트

### 코드·실행 설정·의존성 변경

프로젝트 루트에서 현재 정의된 명령을 실행합니다.

```bash
npm run lint
npm run build
git diff --check
```

`lint`는 ESLint, `build`는 Next.js 프로덕션 빌드입니다. `dev`와 `start`는 실행 명령이며 품질 게이트를 대신하지 않습니다. 별도 `typecheck`, `format` 스크립트는 없습니다. `npm run test:e2e`는 프로덕션 빌드를 포함하므로 같은 최종 변경 상태에서 성공했다면 빌드 게이트도 충족합니다.

실행 결과나 사용자 동작을 변경하면 관련 테스트를 추가·수정하고 실제로 실행합니다. 동작을 유지하는 리팩터링은 관련 기존 테스트를 실행합니다. 필요한 테스트를 수행할 수 없다면 `BLOCKED`로 남기며 lint·build 성공을 테스트 성공으로 대체하지 않습니다. 수동 검증으로 대체하기로 명시적으로 합의한 경우에는 합의 범위와 재현 절차를 PR에 기록합니다.

#### 로컬 테스트 환경

현재 실행 기준은 Node.js 24와 npm입니다. 새 체크아웃에서는 다음 명령으로 의존성과 Chromium을 준비합니다.

```bash
npm ci
npx playwright install chromium
```

| 명령 | 역할과 적용 범위 |
| --- | --- |
| `npm test` | Vitest 단위·컴포넌트 테스트를 한 번 실행; 계산·검증·훅·컴포넌트 변경에 적용 |
| `npm run test:watch` | 개발 중 Vitest 변경 감시 |
| `npm run test:e2e` | 프로덕션 빌드 후 Chromium으로 전체 흐름 검증; 페이지·라우팅·서버 통합 동작 변경에 적용 |
| `npm run tokens:generate` | 디자인 토큰 CSS 생성; dev·build 전 자동 실행 |
| `npm run tokens:check` | 생성된 디자인 토큰 CSS와 정본의 일치 검증 |
| `npm run tokens:test` | 기존 디자인 토큰 검증 스크립트 실행 |

테스트 도구·공통 실행 설정·의존성 변경에서는 lint, 프로덕션 빌드, Vitest와 E2E를 모두 실행합니다. 디자인 토큰 관련 변경에서는 기존 `tokens:check`와 `tokens:test`도 실행합니다. 생성 CSS가 없는 새 체크아웃은 먼저 `tokens:generate`를 실행하거나 빌드한 뒤 `tokens:check`를 실행합니다.

Vitest는 `src/**/*.test.{ts,tsx}`만 수집하며 jsdom, React Testing Library, DOM matcher와 테스트 종료 후 cleanup을 사용합니다. 테스트 API는 명시적으로 import하고 기존 `@/*` 별칭을 사용합니다. DOM 조작 테스트에는 `@testing-library/user-event`를 사용할 수 있습니다. 순수 서버 로직에는 필요에 따라 파일 단위 Node 테스트 환경을 지정합니다. 비동기 서버 컴포넌트의 렌더링은 Vitest에서 직접 검증하지 않고 E2E로 확인합니다. [Next.js Vitest 안내](https://nextjs.org/docs/app/guides/testing/vitest)

Playwright는 `e2e/**/*.spec.ts`를 Chromium에서 실행합니다. `http://127.0.0.1:3100`에 프로덕션 서버를 자동 시작하며 기존 서버를 재사용하지 않습니다. 해당 포트가 사용 중이면 다른 프로세스를 종료하지 않고 테스트가 실패한 원인을 확인합니다. 테스트 종료 시 테스트가 시작한 서버도 정리합니다. [Playwright 서버 설정](https://playwright.dev/docs/test-webserver)

E2E 재시도는 0회이며 실패 시 스크린샷과 trace를 `test-results/`에 보존합니다. HTML 보고서는 `playwright-report/`에 생성되며 `npx playwright show-report`로 확인합니다. 보고서와 도구 산출물은 Git·ESLint에서 제외합니다. CI와 커버리지 기준은 아직 도입하지 않았으며 현재 홈 화면 테스트는 도구 실행 확인용입니다. 커머스 기능 구현 시 해당 기능의 실제 시나리오를 추가합니다.

### 문서·협업 템플릿만 변경

앱의 동작에 영향을 주지 않는 Markdown과 Issue·PR 템플릿 변경은 다음을 확인합니다.

- `git diff --check`로 추적 파일의 공백 오류를 확인합니다. 새로 만든 미추적 파일은 이 명령만으로 검사되지 않으므로 내용 검사 또는 스테이징 후 `git diff --cached --check`가 필요합니다.
- Markdown 제목·목록·표·코드 블록이 유효하며 문서의 안내가 현재 저장소와 충돌하지 않는지 확인합니다.
- 저장소 내부 링크가 실제 경로로 연결되는지 확인합니다. 외부 자료에 관한 새로운 주장을 추가했다면 그 출처도 확인합니다.
- Issue 템플릿의 YAML frontmatter가 파싱되고 `name`·`about`이 채워져 있는지 확인합니다. 지정한 라벨은 원격에 존재해야 합니다.
- 부트스트랩의 미치환 마커 `\{\{...\}\}`가 남아 있지 않은지 확인합니다. 사용자가 입력할 빈 항목과 미완료 체크박스는 정상적인 템플릿 요소입니다.

이 범위에서는 lint·build·동작 테스트를 생략할 수 있으며 이유를 PR에 기록합니다. CI YAML·도구 설정·실행 스크립트 변경은 이 예외에 포함하지 않습니다. 문서와 코드가 함께 바뀌면 코드 변경 게이트도 적용합니다.

### 공통 확인과 결과 기록

검증은 최종 변경 상태를 대상으로 합니다. 변경과 관련된 실패는 수정 후 다시 확인하고, 무관한 기존 실패는 별도로 기록합니다. 필요한 검증이 `FAIL` 또는 `BLOCKED`이면 전체 게이트 통과로 표시하지 않습니다. 성공 로그는 명령과 성공 여부만 요약하고, 실패는 원문 근거를 남깁니다.

공통 규약에 따라 커밋 전 변경 목록과 스테이징 범위를 확인합니다. `package-lock.json`은 추적 중인 의존성 정본의 일부이므로 의존성 변경과 함께 검토합니다. `.env*`, 개인 키, `node_modules`, `.next`, `out`, `build`, coverage 등은 커밋 대상에서 제외합니다. `next-env.d.ts`와 `*.tsbuildinfo`도 현재 ignore 대상입니다. 샘플 파일은 이름만으로 안전하다고 판단하지 않고 실제 비밀값이 없는지 확인합니다.

`Plan`의 작업용 체크아웃과 부모 저장소가 기록한 커밋이 다를 수 있습니다. 문서·PR에서 참조하는 Plan 기준을 재현할 수 있는지 확인하되 포인터는 공통 규약 §3에 따라 별도 지시 없이 스테이징하지 않습니다.

## 7. 작업 단위 예시

다음은 서비스의 예정 작업과 현재 설정을 바탕으로 한 예시입니다. 존재하는 Issue·브랜치·커밋 또는 구현 완료 사실을 뜻하지 않습니다.

| 작업 | Issue 제목 | 브랜치 | 커밋·PR 제목 |
| --- | --- | --- | --- |
| 상품 목록 | `feat: 상품 탐색과 장바구니 담기 제공` | `feat/product-list` | `feat: 상품 목록과 장바구니 담기 구현` |
| 수량 계산 결함 | `fix: 수량 변경 후 장바구니 합계 불일치` | `fix/cart-quantity` | `fix: 수량 변경 시 장바구니 합계 갱신` |
| 실행 설정 | `chore: 프로젝트 실행 설정 정리` | `chore/project-config` | `chore: 프로젝트 실행 설정 정리` |
| 협업 문서 | `docs: Git 워크플로우와 협업 템플릿 정리` | `docs/git-workflow` | `docs: Git 워크플로우와 협업 템플릿 정의` |
| 계산 책임 분리 | `refactor: 주문 금액 계산 책임 분리` | `refactor/order-calculation` | `refactor: 주문 금액 계산 책임 분리` |
| 조건 검증 | `test: 쿠폰 적용 조건 검증` | `test/coupon-validation` | `test: 쿠폰 적용 조건 검증` |
