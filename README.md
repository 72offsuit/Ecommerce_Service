# Ecommerce_Service — 가상 장보기 쇼핑몰

팀 72offsuit 의 프로젝트 「AI ROI — 쿠폰, 누구에게 보내야 남을까」에서 **고객의 행동이 기록으로 남는 곳**을 맡는 쇼핑몰입니다.
상품 탐색 · 장바구니 · 쿠폰 · 주문 · 알림함이 실제로 동작하고, 그 행동을 분석 시스템([`AI_ROI`](https://github.com/72offsuit/AI_ROI))과
같은 형식의 기록으로 남깁니다. 프로젝트 전체 소개는 [조직 첫 화면](https://github.com/72offsuit)에 있습니다.

> 상품 · 가격 · 고객은 모두 시연용 가상 값입니다. 실제 결제 · 회원가입 · 배송은 없습니다.

## 어떤 저장소인가

| | |
|---|---|
| **하는 일** | 장보기 쇼핑몰 화면과 주문 처리, 고객 행동 기록, `AI_ROI` 로 넘길 교환 파일 내보내기 |
| **`AI_ROI` 와의 관계** | 실행 중 연결은 없습니다. 각자 따로 실행되고, 기록 형식과 교환 파일만 공유합니다 |
| **스택** | Next.js 16 · React 19 · TypeScript · Tailwind CSS · SQLite(Node 내장) · Vitest · Playwright |

## 주요 기능

- **쇼핑 흐름** — 상품 목록 · 상세 · 장바구니 · 주문서(쿠폰 선택) · 주문 완료. 휴대폰 너비 화면도 지원합니다.
- **쿠폰** — 정액 · 정률 쿠폰 세 가지와 최소 주문 금액 · 유효기간 판정 — [쿠폰 적용 정책](docs/COUPON_POLICY.md)
- **알림함 · 재구매 알림** — 고객의 평균 구매 주기가 지나면 알림을 보내는 명령(`npm run reminders:dispatch`)과 화면의 알림함
- **행동 기록** — 방문 · 검색 · 상품 보기 · 담기 · 주문 시작 · 구매 · 쿠폰 노출 / 클릭 / 사용을 이벤트로 남깁니다
- **내보내기** — 이벤트 · 상품 · 주문 묶음을 파일로 내보냅니다 — [AI_ROI 교환 파일](docs/AI_ROI_EXCHANGE.md)
- **방문 고객** — 로그인 없이, 브라우저마다 새 고객으로 시작합니다 — [고객 식별자와 구매 이력](docs/CUSTOMER_MODEL.md)

## 실행

Node 24(`.nvmrc`)가 필요합니다. 화면 색 · 모서리 값은 `Plan/DESIGN.md` 에서 만들어지므로 기획 문서 폴더를 먼저 받습니다.

```bash
git submodule update --init   # Plan/ (팀 비공개 기획 문서)
npm ci
npm run db:init               # data/ecommerce.sqlite 를 만들고 상품 · 쿠폰을 넣습니다
npm run dev                   # http://localhost:3000
```

검사는 `npm run lint` · `npm test` · `npm run test:e2e` 입니다. 명령별 적용 범위는 [docs/GIT_WORKFLOW.md](docs/GIT_WORKFLOW.md)에 있습니다.

## 문서

| 문서 | 내용 |
|---|---|
| [docs/COUPON_POLICY.md](docs/COUPON_POLICY.md) | 쿠폰 조건 판정과 할인 · 배송비 계산 순서 |
| [docs/CUSTOMER_MODEL.md](docs/CUSTOMER_MODEL.md) | 고객 식별자 · 가입일 · 구매 집계 |
| [docs/AI_ROI_EXCHANGE.md](docs/AI_ROI_EXCHANGE.md) | `AI_ROI` 로 넘기는 교환 파일의 원천과 명령 |
| [docs/DESIGN_TOKENS.md](docs/DESIGN_TOKENS.md) | 화면 색 · 모서리 값을 만드는 방법 |
| [docs/GIT_WORKFLOW.md](docs/GIT_WORKFLOW.md) | 브랜치 · 커밋 · PR 규칙과 검사 명령 |
| [AGENTS.md](AGENTS.md) | 저장소의 성격과 작업 규칙 |
