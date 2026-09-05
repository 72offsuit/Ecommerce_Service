# feat: 디자인 정본 기반 토큰 자동 생성과 전역 테마 적용

연결 Issue: [#7 — 디자인 토큰 자동 생성과 전역 테마 적용](https://github.com/72offsuit/Ecommerce_Service/issues/7). 수용 기준과 아래 검증 결과는 로컬 구현을 기준으로 합니다. [작업 요청 템플릿](../../.github/ISSUE_TEMPLATE/task.md)을 기준으로 작성했습니다.

## 문제와 목적

- 현재 문제: 디자인 정본의 목표와 초기 앱의 Geist·Arial, OS 다크 스타일이 달라 공통 디자인을 일관되게 적용할 기반이 필요합니다.
- 작업으로 달성할 결과: [Plan/DESIGN.md](../../Plan/DESIGN.md)의 YAML을 CSS 변수와 Tailwind CSS 4 유틸리티로 자동 변환하고 Pretendard·한국어·단일 라이트 전역 스타일을 연결합니다.
- 적용 Plan SHA: `46ba14ec8cd2780e819fc7d531827e24d58e2119` (`git -C Plan rev-parse HEAD`로 확인).

## 범위

- 포함: 직접 YAML 개발 의존성, `scripts/design-tokens.mjs`, `tokens:generate`·`tokens:check`, `predev`·`prebuild` 생성, 생성 CSS의 Git 제외, 원본 변수와 `@theme inline` 매핑, 복합 타이포그래피, 본문 중앙 스타일, 로컬 폰트, 사용 안내와 관련 검증.
- 포함: 초기 페이지의 충돌하는 색상·다크 클래스 정리. 기존 화면 구조와 콘텐츠는 유지합니다.
- 제외: 화면·UI 컴포넌트 제작, 모바일 전용 화면, 다크 테마 전환, 테스트 프레임워크 도입, Plan 문서·서브모듈 포인터 변경.

## 수용 기준

- [x] 기본 입력 `Plan/DESIGN.md`에서 `src/styles/tokens.generated.css`를 생성하며 동일 입력의 출력은 항상 같습니다.
- [x] 색상·타이포그래피·간격·반경·컴포넌트 전체를 변환하고 원본 변수와 `@theme inline` 매핑을 생성 CSS 한 곳에서 관리합니다.
- [x] 원본 변수는 `--ds-colors-primary`, `--ds-spacing-lg`, `--ds-rounded-md`, `--ds-typography-body-md-font-size`, `--ds-components-button-primary-background-color` 형식을 따릅니다.
- [x] 스칼라 참조는 CSS 변수로 연결하고 객체 참조는 하위 속성으로 펼치며 누락·순환 참조와 잘못된 YAML을 오류로 처리합니다.
- [x] `tokens:check`는 CLI의 `--check`를 사용하며 파일을 수정하지 않고 없거나 오래된 출력을 감지합니다.
- [x] `predev`·`prebuild`에서 생성하며 생성 CSS는 Git에서 제외합니다. 문서 변경 후 수동 재생성 또는 개발 서버 재시작이 필요함을 안내합니다.
- [x] `bg-primary`, `gap-lg`, `rounded-md`, `max-w-commerce-max`, `w-dashboard-sidebar`, `h-control-md`를 제공하고 `--color-foreground`를 `colors.text`에 연결합니다.
- [x] `text-body-md` 등은 복합 타이포그래피를 적용하고 `text-price`·`text-metric`·`text-table-number`는 `tnum`을 포함합니다. 누락 자간은 `normal`입니다.
- [x] 컴포넌트 토큰은 속성별 변수만 제공하며 실제 컴포넌트를 추가하지 않습니다.
- [x] `src/styles/design-rules.css`에 정본 본문의 그림자·배경막·포커스·120ms ease-out 전환과 감소된 모션 처리를 중앙 정의합니다.
- [x] 레이어는 콘텐츠/헤더/팝오버/배경막/대화상자/알림에 각각 0/10/20/30/40/50을 사용합니다.
- [x] `pretendard@1.3.9`를 `next/font/local`과 `swap`으로 로딩하고 지정된 시스템 대체 글꼴, `lang="ko"`, `body-md`, 라이트 색상 체계를 적용합니다.
- [x] [사용 안내](../DESIGN_TOKENS.md)에 정본·적용 SHA·명령·사용 예시·자동 watch 부재와 검증 경계를 기록합니다.
- [x] 생성기 fixture 검사와 코드 검증, 브라우저 확인의 실제 결과 및 제한 사항을 기록합니다.

## 검증 계획

구현 중 확인: `--spacing-xs/md/3xl` 등록 시 Tailwind 기본 `max-w-xs/md/3xl`이 간격 값으로 해석되어 초기 화면 너비가 축소되었습니다. 기존 컨테이너 변수를 명시하는 방식으로 수정하고 실제 너비를 재확인합니다.

검토 중 확인: `outline-offset`만으로는 포커스와 컨트롤 사이의 흰 간격이 보장되지 않습니다. `on-primary` 색의 링을 추가하여 보조 배경에서도 흰 간격을 유지합니다.

화면 확인: 흰색 SVG 로고에 추가된 반전 필터가 로고를 검게 만들었습니다. 필터를 제거하여 원래의 흰 로고를 유지합니다.

결과 기록의 정본은 [Git 워크플로우](../GIT_WORKFLOW.md)입니다. 아래 절차를 실행한 결과는 검증 결과에 기록합니다. 테스트 프레임워크 없이 임시 fixture 검사와 브라우저 수동 검증을 수행하는 것으로 합의했으며 존재하지 않는 테스트·CI 통과 결과를 만들지 않습니다.

| 명령 또는 확인 절차 | 기대 결과 | 필요한 환경·제약 |
| --- | --- | --- |
| `npm run tokens:generate` 후 `npm run tokens:check` | 생성 성공, 입력과 출력 일치 | 생성기·npm 스크립트와 의존성 준비 |
| 임시 fixture로 반복 생성과 `--check` 전후 비교 | 동일 출력, 검사 시 파일 불변 | 정본·실제 출력 파일을 훼손하지 않는 임시 경로 |
| 임시 fixture로 오래된 출력·누락 참조·순환 참조·잘못된 YAML 검사 | 오류 감지 및 실패 종료 | 생성기 입력·출력 인터페이스에 맞춘 fixture 실행 |
| `npm run lint` | 오류 없이 종료 | 의존성 설치 완료 |
| `npm run build` | 사전 토큰 생성 후 프로덕션 빌드 성공 | 로컬 폰트 패키지와 빌드 환경 |
| `npm run tokens:check` | 최종 생성물 일치 | 최종 입력과 생성물 |
| `git diff --check`, 새 문서 형식·링크·공백 검사 | 공백 오류와 잘못된 내부 링크 없음 | 미추적 파일은 별도 내용 검사 |
| 브라우저 폰트 요청·계산 스타일 확인, 폰트 요청 실패 재현 | Pretendard 로딩, 대체 글꼴로 한국어·숫자 표시, 대표 토큰과 `tnum` 적용 | 브라우저 개발 도구; 대체 검사는 캐시 영향 제거 |
| 키보드 포커스, OS 라이트·다크, 감소된 모션 확인 | 포커스 가시성, 동일 라이트 화면, 해당 전환 제거 | 환경 설정 전환 가능 브라우저 |
| 1024·1280·1440·1920px 및 200% 확대 확인 | 기존 페이지의 겹침·잘림·조작 불가 없음 | 각 너비·확대율의 실제 화면 확인 |

실행한 검증에만 PASS를 기록합니다. 실패는 FAIL과 오류 원문, 실행 불가는 BLOCKED와 원인·해소 조건을 남깁니다. 미구현 컴포넌트 상태 검증은 N/A로 표시하고 후속 UI 작업으로 넘깁니다.

## 의존성과 미결정 사항

- 선행 Issue: 없음. 구현과 검증은 Issue #7에 연결합니다.
- 외부 의존성: 초기화된 Plan 체크아웃, 직접 YAML 파서 개발 의존성, 고정 `pretendard@1.3.9`, 현재 프로젝트의 Next.js·Tailwind CSS 4 환경.
- 결정이 필요한 사항: 승인된 구현 범위 안에서는 없음. 컴포넌트·화면·차트 팔레트·거래 정책은 후속 기능 작업에서 결정합니다.
- 진행을 막는 조건과 해소 기준: 의존성·로컬 서버·브라우저 실행 환경 문제로 검증할 수 없는 경우 해당 항목을 BLOCKED로 기록하고 환경 복구 후 재실행합니다. 검증 실행 전에는 전체 게이트 통과로 표시하지 않습니다.

## 검증 결과 (2026-09-05)

| 검증 | 결과 | 근거와 제한 |
| --- | --- | --- |
| `npm run tokens:test` | PASS | Node.js 내장 기능으로 임시 입력·출력 15개 시나리오 검사. 파일 불변, 재현 가능한 출력, 스칼라·객체 참조, 잘못된 입력 거부 포함 |
| `npm run tokens:check` | PASS | 현재 Plan 정본과 생성 CSS 일치 |
| `npm run lint` | PASS | ESLint 오류 없음 |
| `npm run build` | PASS | 사전 토큰 생성, TypeScript 및 정적 페이지 생성 완료 |
| `git diff --check` | PASS | 추적 파일 공백 오류 없음. 새 파일도 별도 검사 |
| 브라우저 토큰과 폰트 | PASS | 실제 앱 CSS를 재사용한 임시 HTML에서 Pretendard loaded, 본문 16px/25.6px, 가격 20px/700/28px와 tnum, 간격 24px, 반경 8px 확인 |
| 폰트 실패 시 대체 | PASS | 임시 HTML에서 폰트 URL 404 및 FontFace error를 재현하고 시스템 글꼴의 한글·숫자 표시 확인 |
| 키보드 포커스 | PASS | 키보드 이동 후 #2D00F7 외곽선 2px, 간격 2px, 흰색 링 확인 |
| 라이트·다크와 감소된 모션 | PASS | Chrome DevTools로 OS 미디어 설정 에뮬레이션. dark=true에서도 흰 배경·light 색상 체계 유지, reduced=true에서 전환 0s 확인. 실제 macOS 전역 설정은 변경하지 않음 |
| 데스크톱과 확대 | PASS | 1024·1280·1440·1920px에서 초기 화면 최대 너비 768px와 가로 넘침 없음. Chrome 200% 확대에서 겹침·잘림 없이 내용과 링크 표시 확인 |
| 미구현 UI 상태 | N/A | 선택·비활성·처리 중·오류 및 상품·지표 카드 비교는 후속 UI 범위 |

최초 샌드박스 빌드는 내부 포트 생성 제한으로 중단되었습니다. 실패가 남은 `.next` 캐시를 임시 경로로 분리하고 필요한 권한으로 같은 빌드를 재실행하여 통과했습니다. 이를 해결하기 위해 빌드 설정이나 앱 코드를 변경하지 않았습니다.

임시 HTML 검증 페이지는 확인 후 제거했습니다. 브라우저 확대와 뷰포트 설정을 복원했고 검증용 탭을 정리했습니다. 생성 CSS는 Git 제외 상태이며 Plan 문서·서브모듈 포인터는 변경하지 않았습니다.
