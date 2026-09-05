# 디자인 토큰 사용 안내

디자인 정본은 [Plan/DESIGN.md](../Plan/DESIGN.md)입니다. 상단 YAML은 토큰 값과 참조를, 본문은 사용 조건을 정의합니다. 이 안내는 승인된 구현 계약을 설명하며 구현 검증 완료를 뜻하지 않습니다. 실제 결과는 작업 Issue 또는 PR에 기록합니다.

- 적용 기준 Plan SHA: `46ba14ec8cd2780e819fc7d531827e24d58e2119`
- SHA 확인 명령: `git -C Plan rev-parse HEAD`
- 범위: Tailwind CSS 4 토큰 연결, Pretendard, 한국어 문서 언어, 단일 라이트 테마. 화면과 UI 컴포넌트 제작은 제외합니다.

## 생성과 갱신

프로젝트 루트에서 실행합니다.

```bash
npm run tokens:generate
npm run tokens:check
npm run tokens:test
```

`scripts/design-tokens.mjs`는 기본 입력 `Plan/DESIGN.md`를 읽어 `src/styles/tokens.generated.css`를 생성합니다. `tokens:generate`는 생성기를 실행하고, `tokens:check`는 `--check`로 실행해 현재 입력과 출력의 일치 여부를 확인합니다. 검사는 파일을 수정하지 않으며 출력이 없거나 오래되었으면 실패합니다.

`npm run dev`와 `npm run build`는 각각 `predev`와 `prebuild`에서 먼저 토큰을 생성합니다. **디자인 문서의 자동 watch는 없습니다.** 개발 서버 실행 중 문서를 변경했다면 `npm run tokens:generate`를 실행하거나 서버를 다시 시작해야 합니다. `tokens:check`는 재생성 전에 실행하면 오래된 출력을 감지할 수 있습니다.

생성 CSS는 Git에서 제외하며 직접 수정하지 않습니다. 토큰 변경은 Plan 정본에서 관리하고, 이 저장소에서는 승인된 Plan 체크아웃을 기준으로 재생성합니다. 이 작업은 Plan 문서나 서브모듈 포인터를 변경하지 않습니다. 적용 버전이 바뀌면 위 SHA도 함께 갱신합니다.

생성기는 직접 개발 의존성으로 선언된 YAML 파서를 사용합니다. 색상·타이포그래피·간격·반경·컴포넌트 그룹을 변환하며 동일 입력은 동일 출력을 만듭니다. 잘못된 YAML, 누락 참조, 순환 참조는 오류로 처리합니다.

## CSS 변수와 Tailwind 사용

원본 CSS 변수와 `@theme inline` 매핑은 모두 `src/styles/tokens.generated.css`에 생성합니다. 같은 디자인 값을 다른 파일에서 다시 정의하지 않습니다. YAML 속성의 camelCase는 CSS 변수에서 kebab-case로 변환합니다.

| 정본 경로 | 원본 CSS 변수 | Tailwind 사용 예시 |
| --- | --- | --- |
| `colors.primary` | `--ds-colors-primary` | `bg-primary`, `text-primary` |
| `colors.text` | `--ds-colors-text` | `text-foreground` |
| `spacing.lg` | `--ds-spacing-lg` | `gap-lg` |
| `rounded.md` | `--ds-rounded-md` | `rounded-md` |
| `typography.body-md.fontSize` | `--ds-typography-body-md-font-size` | `text-body-md` |
| `components.button-primary.backgroundColor` | `--ds-components-button-primary-background-color` | 컴포넌트 구현 시 CSS 변수로 사용 |
| `spacing.commerce-max` | `--ds-spacing-commerce-max` | `max-w-commerce-max` |
| `spacing.dashboard-sidebar` | `--ds-spacing-dashboard-sidebar` | `w-dashboard-sidebar` |
| `spacing.control-md` | `--ds-spacing-control-md` | `h-control-md` |

`--color-foreground` 별칭은 `--ds-colors-text`에 연결합니다. `{colors.primary}` 같은 참조는 대응하는 CSS 변수의 `var(...)`로 연결하고, `{typography.label-md}` 같은 객체 참조는 하위 속성으로 펼칩니다. 예를 들어 버튼의 타이포그래피 크기는 `--ds-components-button-primary-typography-font-size`로 접근합니다. 컴포넌트 토큰은 속성별 변수만 제공하며 실제 버튼·입력 컴포넌트를 생성하지 않습니다.

다음은 유틸리티 조합 예시입니다. 페이지나 컴포넌트를 추가하라는 요구는 아닙니다.

```tsx
<section className="mx-auto flex max-w-commerce-max flex-wrap gap-lg rounded-md bg-surface text-body-md text-foreground">
  <span className="text-price">12,900원</span>
</section>
```

`text-body-md`, `text-price` 등은 크기뿐 아니라 글꼴·굵기·행간·자간을 함께 적용하는 복합 타이포그래피입니다. YAML에 자간이 없으면 `normal`을 사용합니다. `text-price`, `text-metric`, `text-table-number`는 숫자 고정폭 기능 `tnum`을 포함합니다. 금액·수량 열의 오른쪽 정렬과 단위 표시는 UI에서 적용하고, 계산·반올림은 도메인 규칙을 따릅니다.

높이 토큰은 조작 영역의 기준입니다. 후속 컨트롤 구현에서는 긴 문구나 확대 시 내용이 잘리지 않도록 최소 높이와 자동 높이를 고려합니다. 컴포넌트 토큰의 `padding`은 정본에 따라 좌우 여백으로 사용합니다.

## 전역 스타일과 본문 규칙

간격 이름 `xs`, `md`, `3xl` 등은 Tailwind의 크기 유틸리티에도 적용됩니다. 기존 Tailwind 컨테이너 너비를 유지하려면 `max-w-(--container-md)`처럼 컨테이너 변수를 명시하고, 서비스 콘텐츠에는 `max-w-commerce-max`를 사용합니다.

`pretendard@1.3.9`를 고정 의존성으로 설치하고 `next/font/local`로 로컬 폰트를 로딩합니다. `display: swap`을 사용하며 시스템 대체 글꼴 순서는 `-apple-system, BlinkMacSystemFont, system-ui, sans-serif`입니다. 문서 언어는 `ko`, 기본 본문은 `body-md`이고 Geist·Arial 기본 설정을 대체합니다. OS 다크 설정에서도 라이트 색상 체계를 유지합니다. 초기 페이지에서는 테마에 충돌하는 색상·다크 클래스만 정리하며 구조와 콘텐츠를 유지합니다.

YAML 밖의 규칙은 `src/styles/design-rules.css`에서 중앙 관리합니다.

| 규칙 | 기준 |
| --- | --- |
| 팝오버 그림자 | `0 4px 16px rgb(0 0 0 / 0.08)` |
| 대화상자 그림자 | `0 12px 32px rgb(0 0 0 / 0.14)` |
| 대화상자 배경막 | `rgb(0 0 0 / 0.40)` |
| 키보드 포커스 | `focus` 색의 2px 외곽선, 2px 간격. 보라색 버튼에서도 흰 간격으로 경계 분리 |
| 색·경계 전환 | `120ms ease-out`; 감소된 모션 설정에서는 해당 전환 제거 |
| 레이어 구현 기본값 | 콘텐츠 0, 고정 헤더 10, 팝오버 20, 배경막 30, 대화상자 40, 전역 알림 50 |

레이어 숫자는 정본 본문의 순서를 구현하기 위해 합의한 기본값입니다. 일반 상품 카드에 팝오버·대화상자 그림자를 재사용하지 않습니다. 레이어 값만으로 스크롤 컨테이너 잘림이나 포커스 가림이 해결되지는 않으므로 후속 UI에서 확인합니다.

## 검증 절차

테스트 프레임워크를 새로 도입하지 않고 생성기의 임시 fixture 검사와 브라우저 수동 검증을 수행하기로 합의했습니다. 아래는 검증 절차이며 통과 기록이 아닙니다.

`npm run tokens:test`는 Node.js 내장 기능만 사용하며 임시 입력·출력으로 15개 시나리오를 검사한 뒤 임시 파일을 정리합니다. 정본과 실제 생성물을 변경하지 않습니다.

1. 임시 입력·출력에서 정상 생성 후 일치 검사 성공과 반복 생성의 동일 출력을 확인합니다. 오래된 출력, 누락 참조, 순환 참조, 잘못된 YAML은 실패해야 합니다. `--check` 실행 전후 파일이 변경되지 않는지도 확인합니다.
2. `npm run lint`, `npm run build`, `npm run tokens:check`, `git diff --check`를 실행합니다. 미추적 문서는 별도로 공백·형식·링크를 검사합니다.
3. 브라우저에서 Pretendard 실제 로딩과 폰트 요청 실패 시 한국어·숫자 대체 표시, 대표 색상·간격·반경·타이포그래피의 계산 스타일, `tnum`, 키보드 포커스를 확인합니다.
4. OS 라이트·다크 설정, 감소된 모션, 1024·1280·1440·1920px 너비와 200% 확대에서 테마 일관성, 잘림·겹침을 확인합니다.

미구현 UI의 선택·비활성·처리 중·오류 상태와 상품·지표 카드 비교는 후속 UI 작업에서 검증합니다. 실행하지 않은 항목을 PASS로 표시하지 않습니다. 실행 불가는 BLOCKED와 이유·해소 조건을, 범위 밖 항목은 N/A와 이유를 기록합니다. 전체 작업과 검증 결과는 [디자인 토큰 작업 기록](issues/design-tokens.md) 및 [Issue #7](https://github.com/72offsuit/Ecommerce_Service/issues/7)에서 확인하실 수 있습니다. 결과 기록 기준은 [Git 워크플로우](GIT_WORKFLOW.md)를 따릅니다.
