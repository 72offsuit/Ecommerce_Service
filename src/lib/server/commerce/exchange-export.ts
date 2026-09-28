import type { DatabaseSync } from "node:sqlite";
import { listCatalogSnapshots, type CatalogSnapshot } from "./catalog-snapshot.ts";
import { getEventProductId } from "./event-ids.ts";
import { normalizeKstTimestamp } from "./timestamps.ts";
import { assertAmount } from "./validation.ts";

export const EXCHANGE_CONTRACT = "commerce-exchange/v1";

export type ExchangeCustomer = { customer_id: string; signup_date: string };

export type ExchangeOrder = {
  order_id: string;
  customer_id: string;
  ordered_at: string;
  order_amount: number;
  discount: number;
  shipping_fee: number;
  shipping_charged: number;
};

export type ExchangeOrderItem = {
  order_id: string;
  line_no: number;
  product_id: string;
  quantity: number;
  unit_price: number;
  unit_cost: number;
};

export type ExchangeBundle = {
  customers: ExchangeCustomer[];
  catalog: CatalogSnapshot[];
  orders: ExchangeOrder[];
  order_items: ExchangeOrderItem[];
};

type OrderRow = {
  id: string;
  customerId: string;
  createdAt: string;
  subtotalKrw: number | null;
  discountKrw: number | null;
  shippingKrw: number | null;
  feeKrw: number | null;
  eventSequence: number | null;
  eventOrderDay: string | null;
};

type ItemRow = {
  orderId: string;
  productId: string;
  quantity: number;
  unitPriceKrw: number;
  unitCostKrw: number;
};

function listExchangeCustomers(db: DatabaseSync): ExchangeCustomer[] {
  const rows = db.prepare(`
    SELECT customer_id AS customerId, signup_date AS signupDate FROM users ORDER BY customer_id
  `).all() as { customerId: string; signupDate: string | null }[];
  const missing = rows.filter((row) => row.signupDate === null);
  if (missing.length > 0) {
    throw new Error(`가입일이 없는 고객 ${missing.length}명이 있어 교환 파일을 만들 수 없습니다. 예: ${missing[0].customerId}`);
  }
  return rows.map((row) => ({
    customer_id: row.customerId,
    signup_date: normalizeKstTimestamp(row.signupDate!).slice(0, 10),
  }));
}

function eventOrderId(sequence: number, day: string): string {
  return `O${day}-${String(sequence).padStart(6, "0")}`;
}

function listExchangeOrders(db: DatabaseSync): { orders: ExchangeOrder[]; idMap: Map<string, string> } {
  const rows = db.prepare(`
    SELECT o.id, u.customer_id AS customerId, o.created_at AS createdAt,
      o.subtotal_krw AS subtotalKrw, o.discount_krw AS discountKrw,
      o.shipping_krw AS shippingKrw, s.fee_krw AS feeKrw,
      e.sequence AS eventSequence, e.order_day AS eventOrderDay
    FROM orders o
    JOIN users u ON u.id = o.user_id
    LEFT JOIN order_shipping_snapshots s ON s.order_id = o.id
    LEFT JOIN event_order_ids e ON e.order_id = o.id
    ORDER BY o.created_at, o.id
  `).all() as OrderRow[];

  const unmapped = rows.filter((row) => row.eventSequence === null);
  if (unmapped.length > 0) {
    throw new Error(`구매 이벤트 주문 ID가 없는 주문 ${unmapped.length}건이 있어 교환 파일을 만들 수 없습니다. 예: ${unmapped[0].id}`);
  }
  const incomplete = rows.filter((row) => row.subtotalKrw === null || row.discountKrw === null
    || row.shippingKrw === null || row.feeKrw === null);
  if (incomplete.length > 0) {
    throw new Error(`금액 또는 배송비 기록이 없는 주문 ${incomplete.length}건이 있어 교환 파일을 만들 수 없습니다. 예: ${incomplete[0].id}`);
  }

  const idMap = new Map<string, string>();
  const orders = rows.map((row) => {
    const orderId = eventOrderId(row.eventSequence!, row.eventOrderDay!);
    idMap.set(row.id, orderId);
    const discount = assertAmount(row.discountKrw!);
    return {
      order_id: orderId,
      customer_id: row.customerId,
      ordered_at: normalizeKstTimestamp(row.createdAt),
      order_amount: assertAmount(assertAmount(row.subtotalKrw!) - discount),
      discount,
      shipping_fee: assertAmount(row.feeKrw!),
      shipping_charged: assertAmount(row.shippingKrw!),
    };
  });
  return { orders, idMap };
}

function listExchangeOrderItems(db: DatabaseSync, idMap: Map<string, string>): ExchangeOrderItem[] {
  const rows = db.prepare(`
    SELECT order_id AS orderId, product_id AS productId, quantity,
      unit_price_krw AS unitPriceKrw, unit_cost_krw AS unitCostKrw
    FROM order_items ORDER BY order_id, product_id
  `).all() as ItemRow[];
  const lineNumbers = new Map<string, number>();
  const items = rows.map((row) => {
    const orderId = idMap.get(row.orderId);
    if (!orderId) throw new Error(`주문 ${row.orderId}의 품목이 주문 목록에 없습니다.`);
    const lineNo = (lineNumbers.get(orderId) ?? 0) + 1;
    lineNumbers.set(orderId, lineNo);
    return {
      order_id: orderId,
      line_no: lineNo,
      product_id: getEventProductId(db, row.productId),
      quantity: row.quantity,
      unit_price: assertAmount(row.unitPriceKrw),
      unit_cost: assertAmount(row.unitCostKrw),
    };
  });
  const withoutItems = [...idMap.values()].filter((orderId) => !lineNumbers.has(orderId));
  if (withoutItems.length > 0) {
    throw new Error(`품목이 없는 주문 ${withoutItems.length}건이 있어 교환 파일을 만들 수 없습니다. 예: ${withoutItems[0]}`);
  }
  return items.sort((a, b) => a.order_id.localeCompare(b.order_id) || a.line_no - b.line_no);
}

export function buildExchangeBundle(db: DatabaseSync, now: Date = new Date()): ExchangeBundle {
  const { orders, idMap } = listExchangeOrders(db);
  return {
    customers: listExchangeCustomers(db),
    catalog: listCatalogSnapshots(db, now),
    orders,
    order_items: listExchangeOrderItems(db, idMap),
  };
}

export function buildExchangeManifest(
  bundle: ExchangeBundle,
  now: Date,
  sourceCommit: string | null,
): Record<string, unknown> {
  return {
    contract: EXCHANGE_CONTRACT,
    source: "Ecommerce_Service",
    source_commit: sourceCommit,
    generated_at: normalizeKstTimestamp(now.toISOString()),
    mode: "full",
    files: {
      "customers.jsonl": bundle.customers.length,
      "catalog.jsonl": bundle.catalog.length,
      "orders.jsonl": bundle.orders.length,
      "order_items.jsonl": bundle.order_items.length,
    },
  };
}
