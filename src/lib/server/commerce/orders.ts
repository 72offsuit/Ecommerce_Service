import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { NewOrder, Order, OrderCoupon, OrderItem, ShippingPolicy } from "./models.ts";
import { assertAmount } from "./validation.ts";

export type OrderCostItem = OrderItem & { unitCostKrw: number };

type OrderRecord = Pick<Order, "id" | "userId" | "createdAt" | "totalKrw"> & {
  subtotalKrw: number | null;
  discountKrw: number | null;
  shippingKrw: number | null;
};

type ShippingPolicyRecord = {
  feeKrw: number;
  freeShippingThresholdKrw: number;
  qualificationBasis: ShippingPolicy["qualificationBasis"];
};

type OrderCouponRecord = {
  id: string;
  name: string;
  kind: "fixed" | "rate";
  amountKrw: number | null;
  rateBps: number | null;
  minimumOrderAmountKrw: number | null;
  validFrom: string | null;
  validTo: string | null;
  qualificationBasis: ShippingPolicy["qualificationBasis"] | null;
};

const orderColumns = `id, user_id AS userId, created_at AS createdAt,
  subtotal_krw AS subtotalKrw, discount_krw AS discountKrw,
  shipping_krw AS shippingKrw, total_krw AS totalKrw`;

function getOrderItems(db: DatabaseSync, orderId: string): OrderItem[] {
  return db.prepare(`
    SELECT product_id AS productId, name, unit_price_krw AS unitPriceKrw, quantity
    FROM order_items WHERE order_id = ? ORDER BY product_id
  `).all(orderId) as OrderItem[];
}

export function getOrderCostItems(db: DatabaseSync, orderId: string): OrderCostItem[] {
  return db.prepare(`
    SELECT product_id AS productId, name, unit_price_krw AS unitPriceKrw,
      unit_cost_krw AS unitCostKrw, quantity
    FROM order_items WHERE order_id = ? ORDER BY product_id
  `).all(orderId) as OrderCostItem[];
}

function getOrderCoupon(
  db: DatabaseSync,
  orderId: string,
): OrderCoupon | null {
  const record = db.prepare(`
    SELECT coupon_id AS id, name, kind, amount_krw AS amountKrw, rate_bps AS rateBps,
      minimum_order_amount_krw AS minimumOrderAmountKrw,
      valid_from AS validFrom, valid_to AS validTo,
      qualification_basis AS qualificationBasis
    FROM order_coupon_snapshots WHERE order_id = ?
  `).get(orderId) as OrderCouponRecord | undefined;
  if (!record) {
    return null;
  }
  const conditions = {
    id: record.id,
    name: record.name,
    minimumOrderAmountKrw: record.minimumOrderAmountKrw === null
      ? null : assertAmount(record.minimumOrderAmountKrw),
    validFrom: record.validFrom,
    validTo: record.validTo,
    qualificationBasis: record.qualificationBasis,
  };
  if (record.kind === "fixed" && record.amountKrw !== null) {
    return { ...conditions, kind: record.kind, amountKrw: record.amountKrw };
  }
  if (record.kind === "rate" && record.rateBps !== null) {
    return { ...conditions, kind: record.kind, rateBps: record.rateBps };
  }
  throw new Error("주문 쿠폰 데이터가 올바르지 않습니다.");
}

function getOrderShippingPolicy(db: DatabaseSync, orderId: string): ShippingPolicy | null {
  const record = db.prepare(`
    SELECT fee_krw AS feeKrw,
      free_shipping_threshold_krw AS freeShippingThresholdKrw,
      qualification_basis AS qualificationBasis
    FROM order_shipping_snapshots WHERE order_id = ?
  `).get(orderId) as ShippingPolicyRecord | undefined;
  if (!record) return null;
  return {
    feeKrw: assertAmount(record.feeKrw),
    freeShippingThresholdKrw: assertAmount(record.freeShippingThresholdKrw),
    qualificationBasis: record.qualificationBasis,
  };
}

function hydrateOrder(db: DatabaseSync, record: OrderRecord): Order {
  const coupon = getOrderCoupon(db, record.id);
  const shippingPolicy = getOrderShippingPolicy(db, record.id);
  const items = getOrderItems(db, record.id);
  const { subtotalKrw, discountKrw, shippingKrw } = record;
  if (subtotalKrw === null && discountKrw === null && shippingKrw === null) {
    return {
      ...record,
      subtotalKrw: null,
      discountKrw: null,
      shippingKrw: null,
      shippingPolicy,
      items,
      coupon,
    };
  }
  if (subtotalKrw === null || discountKrw === null || shippingKrw === null) {
    throw new Error("주문 금액 데이터가 올바르지 않습니다.");
  }
  const validatedSubtotalKrw = assertAmount(subtotalKrw);
  const validatedDiscountKrw = assertAmount(discountKrw);
  const validatedShippingKrw = assertAmount(shippingKrw);
  const totalKrw = assertAmount(record.totalKrw);
  const calculatedTotalKrw = assertAmount(
    assertAmount(validatedSubtotalKrw + validatedShippingKrw) - validatedDiscountKrw,
  );
  if (calculatedTotalKrw !== totalKrw) {
    throw new Error("주문 금액 합계가 일치하지 않습니다.");
  }
  return {
    ...record,
    items,
    subtotalKrw: validatedSubtotalKrw,
    discountKrw: validatedDiscountKrw,
    shippingKrw: validatedShippingKrw,
    shippingPolicy,
    totalKrw,
    coupon,
  };
}

export function getOrder(
  db: DatabaseSync,
  userId: string,
  orderId: string,
): Order | null {
  const record = db.prepare(`
    SELECT ${orderColumns} FROM orders WHERE user_id = ? AND id = ?
  `).get(userId, orderId) as OrderRecord | undefined;

  return record ? hydrateOrder(db, record) : null;
}

export function listOrders(db: DatabaseSync, userId: string): Order[] {
  const records = db.prepare(`
    SELECT ${orderColumns} FROM orders
    WHERE user_id = ? ORDER BY created_at DESC, id
  `).all(userId) as OrderRecord[];

  return records.map((record) => hydrateOrder(db, record));
}

export function saveOrder(db: DatabaseSync, input: NewOrder, now = new Date()): Order {
  if (input.items.length === 0) {
    throw new Error("주문 항목이 필요합니다.");
  }
  const subtotalKrw = assertAmount(input.subtotalKrw);
  const discountKrw = assertAmount(input.discountKrw);
  const shippingKrw = assertAmount(input.shippingKrw);
  const shippingFeeKrw = assertAmount(input.shippingPolicy.feeKrw);
  const freeShippingThresholdKrw = assertAmount(input.shippingPolicy.freeShippingThresholdKrw);
  const totalKrw = assertAmount(input.totalKrw);
  const calculatedTotalKrw = assertAmount(
    assertAmount(subtotalKrw + shippingKrw) - discountKrw,
  );
  if (calculatedTotalKrw !== totalKrw) {
    throw new Error("주문 금액 합계가 일치하지 않습니다.");
  }
  if (discountKrw > 0 && !input.coupon) {
    throw new Error("할인 쿠폰 정보가 필요합니다.");
  }

  const id = randomUUID();
  const createdAt = now.toISOString();
  db.exec("SAVEPOINT save_order");

  try {
    db.prepare(`
      INSERT INTO orders (
        id, user_id, created_at, subtotal_krw, discount_krw, shipping_krw, total_krw
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, input.userId, createdAt, subtotalKrw, discountKrw, shippingKrw, totalKrw);
    db.prepare(`
      INSERT INTO order_shipping_snapshots (
        order_id, fee_krw, free_shipping_threshold_krw, qualification_basis
      ) VALUES (?, ?, ?, ?)
    `).run(
      id,
      shippingFeeKrw,
      freeShippingThresholdKrw,
      input.shippingPolicy.qualificationBasis,
    );

    const getProductCost = db.prepare(`
      SELECT unit_cost_krw AS unitCostKrw FROM products WHERE id = ?
    `);
    const items = input.items.map((item) => {
      const product = getProductCost.get(item.productId) as { unitCostKrw: number | null } | undefined;
      if (product?.unitCostKrw === null || product === undefined) {
        throw new Error("상품 원가가 필요합니다.");
      }
      return { ...item, unitCostKrw: assertAmount(product.unitCostKrw) };
    });
    const insertItem = db.prepare(`
      INSERT INTO order_items (order_id, product_id, name, unit_price_krw, unit_cost_krw, quantity)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const item of items) {
      insertItem.run(
        id, item.productId, item.name, item.unitPriceKrw, item.unitCostKrw, item.quantity,
      );
    }

    if (input.coupon && discountKrw > 0) {
      db.prepare(`
        INSERT INTO order_coupon_snapshots (
          order_id, coupon_id, name, kind, amount_krw, rate_bps,
          subtotal_krw, discount_krw, minimum_order_amount_krw,
          valid_from, valid_to, qualification_basis
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        input.coupon.id,
        input.coupon.name,
        input.coupon.kind,
        input.coupon.kind === "fixed" ? input.coupon.amountKrw : null,
        input.coupon.kind === "rate" ? input.coupon.rateBps : null,
        subtotalKrw,
        discountKrw,
        assertAmount(input.coupon.minimumOrderAmountKrw),
        input.coupon.validFrom,
        input.coupon.validTo,
        input.shippingPolicy.qualificationBasis,
      );
    }

    const order = getOrder(db, input.userId, id)!;
    db.exec("RELEASE save_order");
    return order;
  } catch (error) {
    db.exec("ROLLBACK TO save_order");
    db.exec("RELEASE save_order");
    throw error;
  }
}
