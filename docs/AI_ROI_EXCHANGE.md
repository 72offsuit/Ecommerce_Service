# AI_ROI 교환 파일

AI_ROI가 COGS와 금액 대조(`DQ-09`)를 계산하도록 주문·품목·고객·카탈로그를 JSONL 묶음으로 내보냅니다. 계약 정본은 [AI_ROI `docs/contracts/commerce-exchange/v1/`](https://github.com/72offsuit/AI_ROI/tree/main/docs/contracts/commerce-exchange/v1)이고, 이 문서는 커머스 쪽 원천과 명령을 적습니다. 관련 Issue: [#51](https://github.com/72offsuit/Ecommerce_Service/issues/51), [AI_ROI #100](https://github.com/72offsuit/AI_ROI/issues/100), [AI_ROI #106](https://github.com/72offsuit/AI_ROI/issues/106).

## 명령

```bash
npm run exchange:export -- <출력 디렉터리>
```

`ECOMMERCE_DB_PATH`가 가리키는 DB(기본 `data/ecommerce.sqlite`)의 **전량**을 씁니다. 출력은 `customers.jsonl`·`catalog.jsonl`·`orders.jsonl`·`order_items.jsonl`·`manifest.json`입니다.

## 금액의 뜻

| 필드 | 원천 | 뜻 |
|---|---|---|
| `orders.order_amount` | `subtotal_krw − discount_krw` | 할인 후 상품 합계. 배송비 제외. `purchase` 이벤트의 `order_amount`와 같은 값 |
| `orders.discount` | `discount_krw` | 쿠폰 할인액. 할인이 없으면 `0` |
| `orders.shipping_fee` | `order_shipping_snapshots.fee_krw` | 주문 시점 정책 배송비 |
| `orders.shipping_charged` | `shipping_krw` | 실제로 받은 배송비. 배송 보조 = `shipping_fee − shipping_charged` |
| `order_items.unit_price`·`unit_cost` | `order_items` 스냅샷 | 주문 시점 값. 상품 현재가·현재 원가로 대체하지 않음 |

`purchase`·`coupon_use`·`checkout_start` 이벤트의 `order_amount`도 **할인 후** 상품 합계입니다(AI_ROI 이벤트 계약 `order_amount = Σ(unit_price × quantity) − discount`). 기여이익 리포트(`economics:report`)는 총매출 표시 방식을 유지하며, 두 방식의 기여이익은 같습니다.

## 실패하는 경우

값을 0이나 새 ID로 메우지 않고 명령이 실패합니다.

- 구매 이벤트 주문 ID(`event_order_ids`)가 없는 주문 — 이벤트 기록이 실패한 주문
- 금액·배송비 스냅샷이 없는 주문
- 품목이 없는 주문
- 가입일이 없는 고객
