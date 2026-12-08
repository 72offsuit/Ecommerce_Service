// @vitest-environment node

import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PRODUCT_CATEGORIES } from "../../commerce/product-category";
import { getCart, removeCartItem, saveCartItem } from "./cart";
import { listActiveProducts, listProducts } from "./catalog";
import { listCustomers } from "./customers";
import { getSelectedCoupon, listCouponsForUser, setCartCoupon } from "./coupons";
import { openDatabase, resolveDatabasePath } from "./database";
import { initializeDatabase } from "./initialize";
import type { NewOrder } from "./models";
import { getOrder, getOrderCostItems, listOrders, saveOrder } from "./orders";
import {
  calculateGrossMargin,
  calculateUnitCost,
  PRODUCT_CATEGORY_ECONOMICS,
} from "./product-economics";

const userA = "test-user-1";
const userB = "test-user-2";
const appleId = "dummyjson-16";
const chickenId = "dummyjson-19";

function orderInput(userId = userA): NewOrder {
  return {
    userId,
    subtotalKrw: 15700,
    discountKrw: 0,
    shippingKrw: 0,
    shippingPolicy: { feeKrw: 3000, freeShippingThresholdKrw: 10000, qualificationBasis: "subtotal_before_discount" },
    totalKrw: 15700,
    coupon: null,
    items: [
      { productId: appleId, name: "사과", unitPriceKrw: 3900, quantity: 2 },
      { productId: chickenId, name: "닭고기", unitPriceKrw: 7900, quantity: 1 },
    ],
  };
}

describe("커머스 데이터 저장", () => {
  let directory: string;
  let databasePath: string;
  let db: DatabaseSync;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "commerce-storage-"));
    databasePath = join(directory, "nested", "commerce.sqlite");
    db = openDatabase(databasePath);
    initializeDatabase(db);
  });

  afterEach(() => {
    db.close();
    vi.unstubAllEnvs();
    rmSync(directory, { recursive: true, force: true });
  });

  it("활성 상품 40개와 판매중단 상품 1개 및 사용자 3명을 초기화한다", () => {
    const products = listProducts(db);
    const activeProducts = listActiveProducts(db);

    expect(products).toHaveLength(41);
    expect(activeProducts).toHaveLength(40);
    expect(products.map(({ sourceId, priceKrw }) => [sourceId, priceKrw])).toEqual(
      expect.arrayContaining([
        [16, 3900], [17, 15900], [19, 7900], [20, 5900], [21, 1500],
        [23, 6900], [24, 11900], [25, 1900], [26, 2500], [27, 8900],
      ]),
    );
    for (const product of products) {
      expect(product.id).toBe(`dummyjson-${product.sourceId}`);
      expect(product.imageUrl).toBe(`/images/products/dummyjson-${product.sourceId}.webp`);
      expect(product.sourceUrl).toContain("dummyjson.com");
      expect(product.name).toMatch(/[가-힣]/);
      expect(product.category).not.toBeNull();
      expect(product.unitCostKrw).toBe(calculateUnitCost(product.priceKrw, product.category!));
      expect(calculateGrossMargin(product.priceKrw, product.unitCostKrw!)).not.toBeNull();
    }
    expect(PRODUCT_CATEGORIES.map((category) => (
      activeProducts.filter((product) => product.category === category).length
    ))).toEqual([8, 8, 8, 8, 8]);
    expect(products.filter(({ activeStatus }) => !activeStatus)).toHaveLength(1);
    const weightedMargin = PRODUCT_CATEGORIES.reduce((total, category) => (
      total
      + (1 - PRODUCT_CATEGORY_ECONOMICS[category].costRate)
      * PRODUCT_CATEGORY_ECONOMICS[category].purchaseWeight
    ), 0);
    expect(weightedMargin).toBeCloseTo(0.2658, 4);
    expect(weightedMargin).toBeGreaterThanOrEqual(0.25);
    expect(weightedMargin).toBeLessThanOrEqual(0.27);
    const productColumns = db.prepare("PRAGMA table_info(products)").all() as { name: string; notnull: number }[];
    expect(productColumns.find(({ name }) => name === "category")?.notnull).toBe(1);
    expect(productColumns.find(({ name }) => name === "unit_cost_krw")?.notnull).toBe(1);
    expect(productColumns.find(({ name }) => name === "active_status")?.notnull).toBe(1);
    const orderItemColumns = db.prepare("PRAGMA table_info(order_items)").all() as { name: string; notnull: number }[];
    expect(orderItemColumns.find(({ name }) => name === "unit_cost_krw")?.notnull).toBe(1);
    expect(productColumns.some(({ name }) => name === "gross_margin")).toBe(false);
    expect(listCustomers(db).map(({ id, name }) => ({ id, name }))).toEqual([
      { id: userA, name: "고객 A" },
      { id: userB, name: "고객 B" },
      { id: "test-user-3", name: "고객 C" },
    ]);
    expect(listOrders(db, userA)).toEqual([]);
    expect(getCart(db, userA)).toEqual([]);
    expect(listCouponsForUser(db, userA)).toEqual([]);
    expect(listCouponsForUser(db, userB)).toEqual([
      {
        id: "fixed-3000", name: "3,000원 할인 쿠폰", kind: "fixed", amountKrw: 3000,
        minimumOrderAmountKrw: 30000, validFrom: null, validTo: null,
      },
      {
        id: "rate-10", name: "10% 할인 쿠폰", kind: "rate", rateBps: 1000,
        minimumOrderAmountKrw: 0, validFrom: null, validTo: null,
      },
    ]);
    const t3 = listCouponsForUser(db, "test-user-3").find(({ id }) => id === "fixed-7000")!;
    expect(t3).toMatchObject({ amountKrw: 7000, minimumOrderAmountKrw: 50000 });
    expect(Date.parse(t3.validTo!) - Date.parse(t3.validFrom!)).toBe(14 * 86400000);
    expect(listCouponsForUser(db, "test-user-3")).toHaveLength(3);
  });

  it("상품 카테고리와 원가 및 판매상태 제약을 강제하고 0원 마진을 구분한다", () => {
    expect(() => db.prepare("UPDATE products SET category = 'invalid' WHERE id = ?")
      .run(appleId)).toThrow();
    expect(() => db.prepare("UPDATE products SET unit_cost_krw = -1 WHERE id = ?")
      .run(appleId)).toThrow();
    expect(() => db.prepare("UPDATE products SET unit_cost_krw = price_krw + 1 WHERE id = ?")
      .run(appleId)).toThrow();
    expect(() => db.prepare("UPDATE products SET active_status = 2 WHERE id = ?")
      .run(appleId)).toThrow();

    db.prepare("UPDATE products SET price_krw = 0, unit_cost_krw = 0 WHERE id = ?").run(appleId);
    const product = listProducts(db).find(({ id }) => id === appleId)!;
    expect(product.activeStatus).toBe(true);
    expect(calculateGrossMargin(product.priceKrw, product.unitCostKrw!)).toBeNull();
  });

  it("재초기화해도 기존 기준 데이터와 장바구니, 주문을 보존한다", () => {
    saveCartItem(db, userA, appleId, 3);
    const order = saveOrder(db, orderInput());
    db.prepare("UPDATE products SET name = ?, price_krw = ? WHERE id = ?")
      .run("변경된 사과", 4500, appleId);
    db.prepare("UPDATE users SET name = ? WHERE id = ?").run("변경된 사용자", userA);
    setCartCoupon(db, userB, "fixed-3000");
    db.prepare("UPDATE coupons SET name = ?, amount_krw = ? WHERE id = ?")
      .run("변경된 쿠폰", 2500, "fixed-3000");

    initializeDatabase(db);
    initializeDatabase(db);

    expect(listProducts(db)).toHaveLength(41);
    expect(listCustomers(db)).toHaveLength(3);
    expect(listProducts(db).find(({ id }) => id === appleId)).toMatchObject({
      name: "변경된 사과", priceKrw: 4500,
    });
    expect(listCustomers(db).find(({ id }) => id === userA)?.name).toBe("변경된 사용자");
    expect(getCart(db, userA)).toEqual([{ userId: userA, productId: appleId, quantity: 3 }]);
    expect(getOrder(db, userA, order.id)).toEqual(order);
    expect(getSelectedCoupon(db, userB)).toEqual({
      id: "fixed-3000", name: "변경된 쿠폰", kind: "fixed", amountKrw: 2500,
      minimumOrderAmountKrw: 30000, validFrom: null, validTo: null,
    });
  });

  it("기존 DummyJSON CDN 이미지 참조와 공용 예시 그림만 그 상품의 그림으로 전환한다", () => {
    db.prepare("UPDATE products SET image_url = ? WHERE id = ?")
      .run("https://cdn.dummyjson.com/product-images/groceries/apple/thumbnail.webp", appleId);
    db.prepare("UPDATE products SET image_url = ? WHERE id = ?")
      .run("https://example.com/custom.webp", chickenId);

    initializeDatabase(db);
    initializeDatabase(db);

    expect(listProducts(db).find(({ id }) => id === appleId)?.imageUrl)
      .toBe("/images/products/dummyjson-16.webp");
    expect(listProducts(db).find(({ id }) => id === chickenId)?.imageUrl)
      .toBe("https://example.com/custom.webp");
  });

  it("구형 orders 스키마를 멱등하게 확장하고 기존 주문의 결손 금액을 보존한다", () => {
    db.close();
    databasePath = join(directory, "legacy.sqlite");
    db = openDatabase(databasePath);
    db.exec(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL
      ) STRICT;
      CREATE TABLE products (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        price_krw INTEGER NOT NULL,
        image_url TEXT NOT NULL,
        source_id INTEGER NOT NULL UNIQUE,
        source_url TEXT NOT NULL
      ) STRICT;
      CREATE TABLE orders (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id),
        created_at TEXT NOT NULL,
        total_krw INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE order_items (
        order_id TEXT NOT NULL REFERENCES orders(id),
        product_id TEXT NOT NULL REFERENCES products(id),
        name TEXT NOT NULL,
        unit_price_krw INTEGER NOT NULL,
        quantity INTEGER NOT NULL,
        PRIMARY KEY (order_id, product_id)
      ) STRICT;
      INSERT INTO users (id, name) VALUES
        ('legacy-user', '기존 사용자'),
        ('test-user-1', '수정된 사용자');
      INSERT INTO products (
        id, name, price_krw, image_url, source_id, source_url
      ) VALUES
        (
          'legacy-product', '기존 상품', 5000, 'https://example.com/product.webp', 999,
          'https://example.com/product'
        ),
        (
          'dummyjson-16', '변경된 사과', 4500, 'https://example.com/apple.webp', 16,
          'https://dummyjson.com/products/16'
        );
      CREATE TABLE cart_items (
        user_id TEXT NOT NULL REFERENCES users(id),
        product_id TEXT NOT NULL REFERENCES products(id),
        quantity INTEGER NOT NULL,
        PRIMARY KEY (user_id, product_id)
      ) STRICT;
      INSERT INTO cart_items (user_id, product_id, quantity)
      VALUES ('test-user-1', 'dummyjson-16', 2);
      INSERT INTO orders (id, user_id, created_at, total_krw) VALUES
        ('legacy-order-1', 'legacy-user', '2026-09-01T00:00:00.000Z', 5000),
        ('legacy-order-2', 'legacy-user', '2026-09-02T00:00:00.000Z', 10000);
      INSERT INTO order_items (
        order_id, product_id, name, unit_price_krw, quantity
      ) VALUES
        ('legacy-order-1', 'legacy-product', '기존 상품', 5000, 1),
        ('legacy-order-2', 'legacy-product', '기존 상품', 5000, 2);
    `);

    initializeDatabase(db);
    initializeDatabase(db);

    const columns = db.prepare("PRAGMA table_info(orders)").all() as {
      name: string;
      notnull: number;
      dflt_value: string | null;
    }[];
    const economicColumns = columns.filter(({ name }) => (
      name === "subtotal_krw" || name === "discount_krw" || name === "shipping_krw"
    ));
    expect(economicColumns).toHaveLength(3);
    expect(economicColumns).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "subtotal_krw", notnull: 0, dflt_value: null }),
      expect.objectContaining({ name: "discount_krw", notnull: 0, dflt_value: null }),
      expect.objectContaining({ name: "shipping_krw", notnull: 0, dflt_value: null }),
    ]));
    expect(db.prepare(`
      SELECT id, user_id, created_at, subtotal_krw, discount_krw, shipping_krw, total_krw
      FROM orders ORDER BY id
    `).all()).toEqual([
      {
        id: "legacy-order-1",
        user_id: "legacy-user",
        created_at: "2026-09-01T00:00:00.000Z",
        subtotal_krw: null,
        discount_krw: null,
        shipping_krw: null,
        total_krw: 5000,
      },
      {
        id: "legacy-order-2",
        user_id: "legacy-user",
        created_at: "2026-09-02T00:00:00.000Z",
        subtotal_krw: null,
        discount_krw: null,
        shipping_krw: null,
        total_krw: 10000,
      },
    ]);
    expect(getOrder(db, "legacy-user", "legacy-order-1")).toMatchObject({
      subtotalKrw: null,
      discountKrw: null,
      shippingKrw: null,
      shippingPolicy: null,
      totalKrw: 5000,
      items: [{ productId: "legacy-product", unitPriceKrw: 5000, quantity: 1 }],
    });
    expect(listProducts(db)).toHaveLength(42);
    expect(listProducts(db).find(({ id }) => id === appleId)).toMatchObject({
      name: "변경된 사과",
      priceKrw: 4500,
      category: "fresh_food",
      unitCostKrw: 3510,
      activeStatus: true,
    });
    expect(listProducts(db).find(({ id }) => id === "legacy-product")).toMatchObject({
      name: "기존 상품",
      category: null,
      unitCostKrw: null,
      activeStatus: false,
    });
    expect(getCart(db, userA)).toEqual([{ userId: userA, productId: appleId, quantity: 2 }]);
    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    expect(() => db.prepare(
      "UPDATE products SET active_status = 1 WHERE id = 'legacy-product'",
    ).run()).toThrow();
    expect(() => db.prepare(
      "UPDATE orders SET subtotal_krw = -1 WHERE id = 'legacy-order-1'",
    ).run()).toThrow();
    expect(() => saveOrder(db, {
      ...orderInput("legacy-user"),
      items: [{ productId: "legacy-product", name: "기존 상품", unitPriceKrw: 5000, quantity: 1 }],
    })).toThrow("상품 원가가 필요합니다.");
    expect(db.prepare("SELECT COUNT(*) AS count FROM orders WHERE user_id = 'legacy-user'")
      .get()?.count).toBe(2);
  });

  it("쿠폰 테이블이 없는 기존 DB에 기능을 추가하고 장바구니와 주문을 보존한다", () => {
    saveCartItem(db, userA, appleId, 2);
    const order = saveOrder(db, orderInput());
    db.exec(`
      DROP TABLE order_coupon_snapshots;
      DROP TABLE cart_coupons;
      DROP TABLE user_coupons;
      DROP TABLE marketing_cost_entries;
      DROP TABLE marketing_campaigns;
      DROP TABLE coupons;
    `);

    initializeDatabase(db);

    expect(getCart(db, userA)).toEqual([{ userId: userA, productId: appleId, quantity: 2 }]);
    expect(getOrder(db, userA, order.id)).toEqual(order);
    expect(listCouponsForUser(db, userA)).toEqual([]);
    expect(listCouponsForUser(db, userB)).toHaveLength(2);
    expect(listCouponsForUser(db, "test-user-3")).toHaveLength(3);
  });

  it("구형 쿠폰 스키마를 확장하고 기존 주문 조건의 결손을 보존한다", () => {
    const coupon = listCouponsForUser(db, userB)[0];
    const order = saveOrder(db, {
      ...orderInput(userB),
      subtotalKrw: 31200,
      discountKrw: 3000,
      totalKrw: 28200,
      coupon,
      items: [{ productId: appleId, name: "사과", unitPriceKrw: 3900, quantity: 8 }],
    });
    db.exec(`
      CREATE TABLE old_order_coupon_snapshots (
        order_id TEXT PRIMARY KEY REFERENCES orders(id),
        coupon_id TEXT NOT NULL,
        name TEXT NOT NULL,
        kind TEXT NOT NULL,
        amount_krw INTEGER,
        rate_bps INTEGER,
        subtotal_krw INTEGER NOT NULL,
        discount_krw INTEGER NOT NULL
      ) STRICT;
      INSERT INTO old_order_coupon_snapshots
      SELECT order_id, coupon_id, name, kind, amount_krw, rate_bps, subtotal_krw, discount_krw
      FROM order_coupon_snapshots;
      DROP TABLE order_coupon_snapshots;
      ALTER TABLE old_order_coupon_snapshots RENAME TO order_coupon_snapshots;
      CREATE TABLE old_coupons (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        kind TEXT NOT NULL,
        amount_krw INTEGER,
        rate_bps INTEGER
      ) STRICT;
      INSERT INTO old_coupons
      SELECT id, name, kind, amount_krw, rate_bps FROM coupons WHERE id != 'fixed-7000';
      DROP TABLE cart_coupons;
      DROP TABLE user_coupons;
      DROP TABLE marketing_cost_entries;
      DROP TABLE marketing_campaigns;
      DROP TABLE coupons;
      ALTER TABLE old_coupons RENAME TO coupons;
    `);

    initializeDatabase(db);
    initializeDatabase(db);

    expect(listCouponsForUser(db, userB).find(({ id }) => id === "fixed-3000"))
      .toMatchObject({ minimumOrderAmountKrw: 30000, validFrom: null, validTo: null });
    expect(getOrder(db, userB, order.id)?.coupon).toMatchObject({
      id: "fixed-3000",
      minimumOrderAmountKrw: null,
      validFrom: null,
      validTo: null,
      qualificationBasis: null,
    });
    expect(listCouponsForUser(db, "test-user-3").find(({ id }) => id === "fixed-7000"))
      .toMatchObject({ minimumOrderAmountKrw: 50000 });
  });

  it("장바구니 쿠폰은 사용자 보유 관계를 DB 제약으로도 강제한다", () => {
    expect(() => db.prepare(
      "INSERT INTO cart_coupons (user_id, coupon_id) VALUES (?, ?)",
    ).run(userA, "fixed-3000")).toThrow();
    expect(getSelectedCoupon(db, userA)).toBeNull();
  });

  it("누락된 기준 데이터만 복원한다", () => {
    db.prepare("DELETE FROM products WHERE id = ?").run(appleId);
    db.prepare("DELETE FROM users WHERE id = ?").run(userA);

    initializeDatabase(db);

    expect(listProducts(db)).toHaveLength(41);
    expect(listCustomers(db)).toHaveLength(3);
    expect(listProducts(db).find(({ id }) => id === appleId)?.priceKrw).toBe(3900);
  });

  it("수량을 합산하지 않고 덮어쓰며 사용자별 수정과 삭제를 격리한다", () => {
    saveCartItem(db, userA, appleId, 2);
    saveCartItem(db, userB, appleId, 5);
    saveCartItem(db, userA, appleId, 99);

    expect(getCart(db, userA)).toEqual([{ userId: userA, productId: appleId, quantity: 99 }]);
    expect(getCart(db, userB)).toEqual([{ userId: userB, productId: appleId, quantity: 5 }]);

    removeCartItem(db, userA, appleId);
    removeCartItem(db, userA, appleId);

    expect(getCart(db, userA)).toEqual([]);
    expect(getCart(db, userB)).toEqual([{ userId: userB, productId: appleId, quantity: 5 }]);
  });

  it("DB 연결을 다시 열어도 장바구니와 주문 전체를 복원한다", () => {
    saveCartItem(db, userA, appleId, 1);
    setCartCoupon(db, userB, "rate-10");
    const order = saveOrder(db, {
      ...orderInput(),
      shippingKrw: 2500,
      totalKrw: 18200,
    });
    db.close();

    db = openDatabase(databasePath);

    expect(getCart(db, userA)).toEqual([{ userId: userA, productId: appleId, quantity: 1 }]);
    expect(getOrder(db, userA, order.id)).toEqual(order);
    expect(listOrders(db, userA)).toEqual([order]);
    expect(getSelectedCoupon(db, userB)?.id).toBe("rate-10");
  });

  it("서버에서 주문 ID와 시각을 생성하고 사용자별 주문 접근을 격리한다", () => {
    const start = Date.now();
    const first = saveOrder(db, orderInput());
    const second = saveOrder(db, orderInput());
    const other = saveOrder(db, orderInput(userB));

    expect(first.id).not.toBe(second.id);
    expect(first.id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(Date.parse(first.createdAt)).toBeGreaterThanOrEqual(start);
    expect(Date.parse(first.createdAt)).toBeLessThanOrEqual(Date.now());
    expect(new Date(first.createdAt).toISOString()).toBe(first.createdAt);
    expect(first).toMatchObject(orderInput());
    expect(listOrders(db, userA)).toHaveLength(2);
    expect(listOrders(db, userB)).toEqual([other]);
    expect(getOrder(db, userB, first.id)).toBeNull();
    expect(getOrder(db, userA, "missing-order")).toBeNull();
  });

  it("주문 당시 상품 이름과 단가 및 원가를 보존하고 장바구니를 비우지 않는다", () => {
    saveCartItem(db, userA, appleId, 2);
    db.prepare("UPDATE products SET unit_cost_krw = 2500 WHERE id = ?").run(appleId);
    const order = saveOrder(db, orderInput());
    db.prepare("UPDATE products SET name = ?, price_krw = ?, unit_cost_krw = ? WHERE id = ?")
      .run("새 사과", 9000, 5000, appleId);

    expect(getOrder(db, userA, order.id)).toEqual(order);
    expect(order.items[0]).not.toHaveProperty("unitCostKrw");
    expect(getOrderCostItems(db, order.id)).toContainEqual({
      productId: appleId, name: "사과", unitPriceKrw: 3900, unitCostKrw: 2500, quantity: 2,
    });
    expect(getCart(db, userA)).toEqual([{ userId: userA, productId: appleId, quantity: 2 }]);
  });

  it("주문 원가 제약을 강제한다", () => {
    const order = saveOrder(db, orderInput());
    expect(() => db.prepare("UPDATE order_items SET unit_cost_krw = NULL WHERE order_id = ?")
      .run(order.id)).toThrow();
    expect(() => db.prepare("UPDATE order_items SET unit_cost_krw = -1 WHERE order_id = ?")
      .run(order.id)).toThrow();
  });

  it("두 번째 주문 항목 실패 시 주문과 첫 항목을 모두 롤백한다", () => {
    saveCartItem(db, userA, appleId, 2);
    const input = orderInput();
    input.items[1].productId = "missing-product";

    expect(() => saveOrder(db, input)).toThrow();
    expect(listOrders(db, userA)).toEqual([]);
    expect(db.prepare("SELECT COUNT(*) AS count FROM order_items").get()?.count).toBe(0);
    expect(getCart(db, userA)).toEqual([{ userId: userA, productId: appleId, quantity: 2 }]);
    expect(saveOrder(db, orderInput()).items).toHaveLength(2);
  });

  it("쿠폰 스냅샷 저장 실패 시 주문과 항목과 스냅샷을 모두 롤백한다", () => {
    const coupon = listCouponsForUser(db, userB)[0];
    db.exec(`CREATE TEMP TRIGGER fail_coupon_snapshot
      BEFORE INSERT ON order_coupon_snapshots
      BEGIN SELECT RAISE(ABORT, 'coupon snapshot test failure'); END`);

    expect(() => saveOrder(db, {
      ...orderInput(userB),
      discountKrw: 3000,
      totalKrw: 12700,
      coupon,
    })).toThrow("coupon snapshot test failure");
    expect(listOrders(db, userB)).toEqual([]);
    expect(db.prepare("SELECT COUNT(*) AS count FROM order_items").get()?.count).toBe(0);
    expect(db.prepare("SELECT COUNT(*) AS count FROM order_coupon_snapshots").get()?.count).toBe(0);
  });

  it.each([0, -1, 100, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    "잘못된 수량 %s를 장바구니와 주문에 저장하지 않는다",
    (quantity) => {
      saveCartItem(db, userA, appleId, 3);
      expect(() => saveCartItem(db, userA, appleId, quantity)).toThrow();
      const input = orderInput();
      input.items[1].quantity = quantity;
      expect(() => saveOrder(db, input)).toThrow();
      expect(listOrders(db, userA)).toEqual([]);
      expect(getCart(db, userA)[0].quantity).toBe(3);
    },
  );

  it.each([-1, 1.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN, Number.POSITIVE_INFINITY])(
    "잘못된 금액 %s를 주문 경제값과 항목 단가에 저장하지 않는다",
    (amount) => {
      for (const field of ["subtotalKrw", "discountKrw", "shippingKrw", "totalKrw"] as const) {
        expect(() => saveOrder(db, { ...orderInput(), [field]: amount })).toThrow();
      }
      const input = orderInput();
      input.items[1].unitPriceKrw = amount;
      expect(() => saveOrder(db, input)).toThrow();
      expect(listOrders(db, userA)).toEqual([]);
      expect(() => db.prepare("UPDATE products SET price_krw = ? WHERE id = ?")
        .run(amount, appleId)).toThrow();
    },
  );

  it("0원 주문 스냅샷을 저장한다", () => {
    const order = saveOrder(db, {
      userId: userA,
      subtotalKrw: 0,
      discountKrw: 0,
      shippingKrw: 0,
      shippingPolicy: { feeKrw: 3000, freeShippingThresholdKrw: 0, qualificationBasis: "subtotal_before_discount" },
      totalKrw: 0,
      coupon: null,
      items: [{ productId: appleId, name: "사과", unitPriceKrw: 0, quantity: 1 }],
    });

    expect(getOrder(db, userA, order.id)).toEqual(order);
    expect(order).toMatchObject({ subtotalKrw: 0, discountKrw: 0, shippingKrw: 0 });
  });

  it("배송 정책 스냅샷이 없는 기존 주문의 저장 금액을 유지한다", () => {
    const order = saveOrder(db, orderInput());
    db.prepare("DELETE FROM order_shipping_snapshots WHERE order_id = ?").run(order.id);
    vi.stubEnv("ECOMMERCE_SHIPPING_FEE_KRW", "5000");
    vi.stubEnv("ECOMMERCE_FREE_SHIPPING_THRESHOLD_KRW", "50000");

    expect(getOrder(db, userA, order.id)).toMatchObject({
      subtotalKrw: 15700,
      discountKrw: 0,
      shippingKrw: 0,
      shippingPolicy: null,
      totalKrw: 15700,
    });
  });

  it("주문 금액과 쿠폰 정책을 다른 데이터의 변경과 무관하게 보존한다", () => {
    const coupon = listCouponsForUser(db, userB)[0];
    const order = saveOrder(db, {
      ...orderInput(userB),
      discountKrw: 3000,
      shippingKrw: 2500,
      totalKrw: 15200,
      coupon,
    });

    db.prepare("UPDATE coupons SET name = ?, amount_krw = ? WHERE id = ?")
      .run("바뀐 쿠폰", 1000, coupon.id);
    db.prepare(`
      UPDATE order_coupon_snapshots SET subtotal_krw = 1, discount_krw = 1
      WHERE order_id = ?
    `).run(order.id);
    db.close();
    db = openDatabase(databasePath);

    expect(getOrder(db, userB, order.id)).toEqual(order);
    expect(order).toMatchObject({
      subtotalKrw: 15700,
      discountKrw: 3000,
      shippingKrw: 2500,
      totalKrw: 15200,
      coupon: { id: "fixed-3000", name: "3,000원 할인 쿠폰", amountKrw: 3000 },
    });
  });

  it("일부 주문 금액 결손과 저장 금액 합계 불일치를 거부한다", () => {
    const order = saveOrder(db, orderInput());

    db.prepare("UPDATE orders SET shipping_krw = NULL WHERE id = ?").run(order.id);
    expect(() => getOrder(db, userA, order.id)).toThrow("주문 금액 데이터가 올바르지 않습니다.");

    db.prepare("UPDATE orders SET shipping_krw = 0, total_krw = 1 WHERE id = ?").run(order.id);
    expect(() => getOrder(db, userA, order.id)).toThrow("주문 금액 합계가 일치하지 않습니다.");
  });

  it("입력 금액 합계가 일치하지 않으면 주문 데이터를 남기지 않는다", () => {
    expect(() => saveOrder(db, { ...orderInput(), totalKrw: 15699 }))
      .toThrow("주문 금액 합계가 일치하지 않습니다.");
    expect(db.prepare("SELECT COUNT(*) AS count FROM orders").get()?.count).toBe(0);
    expect(db.prepare("SELECT COUNT(*) AS count FROM order_items").get()?.count).toBe(0);
    expect(db.prepare("SELECT COUNT(*) AS count FROM order_coupon_snapshots").get()?.count).toBe(0);
  });

  it("외부 트랜잭션에서 저장한 주문은 외부 롤백과 함께 취소된다", () => {
    db.exec("BEGIN IMMEDIATE");
    const order = saveOrder(db, orderInput());
    expect(getOrder(db, userA, order.id)).toEqual(order);
    db.exec("ROLLBACK");

    expect(listOrders(db, userA)).toEqual([]);
    expect(db.prepare("SELECT COUNT(*) AS count FROM order_items").get()?.count).toBe(0);
  });

  it("중첩 주문 저장 실패는 외부 트랜잭션의 앞선 변경을 취소하지 않는다", () => {
    db.exec("BEGIN IMMEDIATE");
    saveCartItem(db, userA, appleId, 4);
    const input = orderInput();
    input.items[1].productId = "missing-product";

    expect(() => saveOrder(db, input)).toThrow();
    expect(listOrders(db, userA)).toEqual([]);
    expect(getCart(db, userA)[0].quantity).toBe(4);
    db.exec("COMMIT");

    expect(getCart(db, userA)[0].quantity).toBe(4);
    expect(saveOrder(db, orderInput()).items).toHaveLength(2);
  });

  it("존재하지 않는 사용자와 상품 참조 및 빈 주문을 거부한다", () => {
    expect(() => saveCartItem(db, "missing-user", appleId, 1)).toThrow();
    expect(() => saveCartItem(db, userA, "missing-product", 1)).toThrow();
    expect(() => saveOrder(db, orderInput("missing-user"))).toThrow();
    expect(() => saveOrder(db, { ...orderInput(), items: [] })).toThrow();
    expect(getCart(db, userA)).toEqual([]);
    expect(listOrders(db, userA)).toEqual([]);
  });

  it("기본 경로와 환경변수 경로를 해석하되 파일을 생성하지 않는다", () => {
    vi.stubEnv("ECOMMERCE_DB_PATH", undefined);
    expect(resolveDatabasePath()).toBe(resolve("data/ecommerce.sqlite"));
    const customPath = join(directory, "custom.sqlite");
    vi.stubEnv("ECOMMERCE_DB_PATH", customPath);
    expect(resolveDatabasePath()).toBe(customPath);
    expect(existsSync(customPath)).toBe(false);
  });

  it("명시한 테스트 DB를 사용하면 환경변수의 개발 DB 파일을 변경하지 않는다", () => {
    const sentinelPath = join(directory, "development.sqlite");
    const sentinel = Buffer.from("development database must remain unchanged");
    writeFileSync(sentinelPath, sentinel);
    vi.stubEnv("ECOMMERCE_DB_PATH", sentinelPath);

    initializeDatabase(db);
    saveCartItem(db, userA, appleId, 2);
    saveOrder(db, orderInput());

    expect(readFileSync(sentinelPath)).toEqual(sentinel);
  });

  it("새 프로세스에서 모듈 import만 수행하면 DB 파일이 생성되지 않는다", () => {
    const importDatabasePath = join(directory, "import-only.sqlite");
    const moduleDirectory = resolve("src/lib/server/commerce");
    const script = ["database", "initialize", "catalog", "cart", "orders"]
      .map((name) => `import ${JSON.stringify(pathToFileURL(join(moduleDirectory, `${name}.ts`)).href)};`)
      .join("\n");

    execFileSync(process.execPath, ["--input-type=module", "-e", script], {
      cwd: directory,
      env: { ...process.env, ECOMMERCE_DB_PATH: importDatabasePath },
      stdio: "pipe",
    });

    expect(existsSync(importDatabasePath)).toBe(false);
    expect(existsSync(join(directory, "data"))).toBe(false);
  });
});
