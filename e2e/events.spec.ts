import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { expect, test, type BrowserContext } from "@playwright/test";
import { openDatabase } from "../src/lib/server/commerce/database";
import { BROWSER_SESSION_COOKIE } from "../src/lib/server/commerce/selection";
import { listEventRecords, type CommerceEventRecord, type CommerceEventType } from "../src/lib/server/commerce/event-log";

type Visitor = { userId: string; customerId: string };

function readEvents(databasePath: string, customerId: string): CommerceEventRecord[] {
  const db = openDatabase(databasePath);
  try {
    const rows = db.prepare("SELECT payload_json AS payloadJson FROM event_records ORDER BY ordinal")
      .all() as { payloadJson: string }[];
    return rows.map(({ payloadJson }) => JSON.parse(payloadJson) as CommerceEventRecord)
      .filter((event) => event.customer_id === customerId);
  } finally {
    db.close();
  }
}

async function browserVisitor(context: BrowserContext, databasePath: string): Promise<Visitor> {
  const cookie = (await context.cookies()).find(({ name }) => name === BROWSER_SESSION_COOKIE);
  expect(cookie).toBeDefined();
  const tokenHash = createHash("sha256").update(cookie!.value).digest("hex");
  const db = openDatabase(databasePath);
  try {
    const visitor = db.prepare(`
      SELECT u.id AS userId, u.customer_id AS customerId
      FROM browser_sessions AS s JOIN users AS u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `).get(tokenHash) as Visitor | undefined;
    expect(visitor).toBeDefined();
    return visitor!;
  } finally {
    db.close();
  }
}

function eventAfter(
  records: CommerceEventRecord[],
  eventType: CommerceEventType,
  previousIndex: number,
): [CommerceEventRecord, number] {
  const index = records.findIndex((record, position) =>
    position > previousIndex && record.event_type === eventType);
  expect(index, `${eventType} 이벤트 순서`).toBeGreaterThan(previousIndex);
  return [records[index], index];
}

test("신규 고객의 검색부터 쿠폰 구매까지 이벤트를 순서와 영구 ID로 저장한다", async ({ page, context }, testInfo) => {
  const databasePath = testInfo.config.metadata.databasePath;
  await page.route("https://cdn.dummyjson.com/**", (route) => route.abort());
  await page.goto("/");
  const visitor = await browserVisitor(context, databasePath);
  await expect.poll(() => readEvents(databasePath, visitor.customerId)
    .some((event) => event.event_type === "page_view" && event.page_type === "home")).toBe(true);

  await page.getByRole("navigation", { name: "주요 메뉴" }).getByRole("link", { name: "전체 상품" }).click();
  await expect(page).toHaveURL(/\/products$/);
  await expect.poll(() => readEvents(databasePath, visitor.customerId)
    .some((event) => event.event_type === "page_view" && event.page_type === "list")).toBe(true);

  const search = page.getByRole("search");
  await search.getByRole("searchbox", { name: "상품 검색" }).fill("사과");
  await search.getByRole("button", { name: "검색" }).click();
  const allProducts = page.getByRole("region", { name: "전체 상품", exact: true });
  await expect(allProducts.getByRole("article")).toHaveCount(1);
  await expect.poll(() => readEvents(databasePath, visitor.customerId)
    .filter((event) => event.event_type === "search").length).toBe(1);

  await allProducts.getByRole("link", { name: "사과 상세 보기" }).click();
  await expect(page).toHaveURL(/\/products\/dummyjson-16$/);
  await expect.poll(() => readEvents(databasePath, visitor.customerId)
    .filter((event) => event.event_type === "product_view").length).toBe(1);
  await page.getByRole("button", { name: "사과 1개 담기", exact: true }).click();
  await expect(page.getByRole("link", { name: "장바구니 1개", exact: true })).toBeVisible();

  await page.getByRole("link", { name: "장보기 홈" }).click();
  await page.getByRole("navigation", { name: "주요 메뉴" }).getByRole("link", { name: "전체 상품" }).click();
  await page.getByRole("region", { name: "전체 상품", exact: true })
    .getByRole("button", { name: "닭고기 담기", exact: true }).click();
  await page.getByRole("link", { name: "장바구니 2개", exact: true }).click();
  await page.getByRole("button", { name: "닭고기 삭제" }).click();
  await expect(page.getByRole("article", { name: "닭고기 장바구니" })).toHaveCount(0);
  await page.getByRole("link", { name: "주문 확인하기" }).click();

  const rateCoupon = page.getByRole("radio", { name: "10% 할인 쿠폰, 10% 할인" });
  await expect(rateCoupon).toBeEnabled();
  await expect.poll(() => readEvents(databasePath, visitor.customerId)
    .some((event) => event.event_type === "checkout_start")).toBe(true);
  await rateCoupon.click();
  await expect(rateCoupon).toBeChecked();
  await expect(page.getByRole("complementary", { name: "주문 금액 요약" })
    .getByText("-390원", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "주문하기" }).click();
  await expect(page.getByRole("heading", { name: "주문이 완료되었습니다" })).toBeVisible();
  await expect.poll(() => readEvents(databasePath, visitor.customerId)
    .some((event) => event.event_type === "page_view" && event.page_type === "complete")).toBe(true);

  const db = openDatabase(databasePath);
  try {
    const order = db.prepare(`
      SELECT id, subtotal_krw AS subtotalKrw, discount_krw AS discountKrw,
        shipping_krw AS shippingKrw, total_krw AS totalKrw
      FROM orders WHERE user_id = ?
    `).get(visitor.userId) as {
      id: string; subtotalKrw: number; discountKrw: number; shippingKrw: number; totalKrw: number
    };
    expect(order).toMatchObject({ subtotalKrw: 3900, discountKrw: 390, shippingKrw: 3000, totalKrw: 6510 });

    const productIds = db.prepare("SELECT product_id AS productId, sequence FROM event_product_ids WHERE product_id IN (?, ?)")
      .all("dummyjson-16", "dummyjson-19") as { productId: string; sequence: number }[];
    const mappedProducts = new Map(productIds.map(({ productId, sequence }) =>
      [productId, `P${String(sequence).padStart(4, "0")}`]));
    expect(mappedProducts.size).toBe(2);

    const coupon = db.prepare("SELECT sequence, campaign_day AS campaignDay FROM event_coupon_ids WHERE coupon_id = ?")
      .get("rate-10") as { sequence: number; campaignDay: string };
    const couponId = `CPN-${String(coupon.sequence).padStart(6, "0")}`;
    const campaignId = `CMP-${coupon.campaignDay}-${String(coupon.sequence).padStart(3, "0")}`;
    const mappedOrder = db.prepare("SELECT sequence, order_day AS orderDay FROM event_order_ids WHERE order_id = ?")
      .get(order.id) as { sequence: number; orderDay: string };
    const orderId = `O${mappedOrder.orderDay}-${String(mappedOrder.sequence).padStart(6, "0")}`;

    const records = readEvents(databasePath, visitor.customerId);
    expect(records[0]).toMatchObject({ event_type: "session_start", page_type: "home" });
    expect(new Set(records.map(({ event_id }) => event_id)).size).toBe(records.length);
    expect(new Set(records.map(({ session_id }) => session_id)).size).toBe(1);
    for (const record of records) {
      expect(record.event_id).toMatch(/^[0-9a-f]{8}-[0-9a-f-]{27,}$/i);
      expect(record.customer_id).toBe(visitor.customerId);
      expect(record.session_id).toMatch(new RegExp(`^S-${visitor.customerId}-\\d+$`));
      expect(record.timestamp).toMatch(/\+09:00$/);
    }

    let index = -1;
    let event: CommerceEventRecord;
    [event, index] = eventAfter(records, "page_view", index);
    expect(event.page_type).toBe("home");
    [event, index] = eventAfter(records, "page_view", index);
    expect(event.page_type).toBe("list");
    [event, index] = eventAfter(records, "search", index);
    expect(event.page_type).toBe("search");
    [event, index] = eventAfter(records, "product_view", index);
    expect(event).toMatchObject({
      page_type: "detail", product_id: mappedProducts.get("dummyjson-16"),
      category: "fresh_food", unit_price: 3900,
    });
    [event, index] = eventAfter(records, "add_to_cart", index);
    expect(event).toMatchObject({
      page_type: "detail", product_id: mappedProducts.get("dummyjson-16"),
      category: "fresh_food", quantity: 1, unit_price: 3900,
    });
    [event, index] = eventAfter(records, "add_to_cart", index);
    expect(event).toMatchObject({
      page_type: "list", product_id: mappedProducts.get("dummyjson-19"),
      category: "fresh_food", quantity: 1, unit_price: 7900,
    });
    [event, index] = eventAfter(records, "remove_from_cart", index);
    expect(event).toMatchObject({
      page_type: "cart", product_id: mappedProducts.get("dummyjson-19"),
      category: "fresh_food", quantity: 1, unit_price: 7900,
    });
    [event, index] = eventAfter(records, "coupon_exposed", index);
    expect(event.page_type).toBe("checkout");
    [event, index] = eventAfter(records, "checkout_start", index);
    expect(event).toMatchObject({ page_type: "checkout", order_id: orderId, order_amount: 3900 });
    [event, index] = eventAfter(records, "coupon_clicked", index);
    expect(event).toMatchObject({ coupon_id: couponId, campaign_id: campaignId });
    [event, index] = eventAfter(records, "coupon_use", index);
    expect(event).toMatchObject({
      coupon_id: couponId, campaign_id: campaignId,
      order_id: orderId, order_amount: order.subtotalKrw - order.discountKrw,
    });
    [event, index] = eventAfter(records, "purchase", index);
    expect(event).toMatchObject({
      order_id: orderId, order_amount: 3510, coupon_id: couponId, campaign_id: campaignId,
    });
    [event] = eventAfter(records, "page_view", index);
    expect(event.page_type).toBe("complete");
    expect(records.filter((record) => record.event_type === "coupon_exposed" && record.coupon_id === couponId))
      .toEqual([expect.objectContaining({ campaign_id: campaignId })]);

    const samplePath = process.env.ECOMMERCE_EVENT_SAMPLE_PATH;
    if (samplePath) {
      mkdirSync(dirname(samplePath), { recursive: true });
      const exported = listEventRecords(db, new Date(Date.now() + 31 * 60 * 1000));
      writeFileSync(samplePath, `${exported.map((record) => JSON.stringify(record)).join("\n")}\n`);
    }
  } finally {
    db.close();
  }
});

test("홈·목록·상세에서 담은 출처와 목록 방문을 구분해 기록한다", async ({ page, context }, testInfo) => {
  const databasePath = testInfo.config.metadata.databasePath;
  await page.goto("/");
  const visitor = await browserVisitor(context, databasePath);
  await page.getByRole("region", { name: "오늘의 추천", exact: true })
    .getByRole("button", { name: "사과 담기", exact: true }).click();
  await expect(page.getByRole("link", { name: "장바구니 1개", exact: true })).toBeVisible();

  await page.getByRole("navigation", { name: "주요 메뉴" }).getByRole("link", { name: "전체 상품" }).click();
  await page.getByRole("region", { name: "전체 상품", exact: true })
    .getByRole("button", { name: "닭고기 담기", exact: true }).click();
  await expect(page.getByRole("link", { name: "장바구니 2개", exact: true })).toBeVisible();
  await page.getByRole("region", { name: "전체 상품", exact: true })
    .getByRole("link", { name: "사과 상세 보기", exact: true }).click();
  await page.getByRole("button", { name: "사과 1개 담기", exact: true }).click();
  await expect(page.getByRole("link", { name: "장바구니 3개", exact: true })).toBeVisible();

  await expect.poll(() => readEvents(databasePath, visitor.customerId)
    .filter((event) => event.event_type === "add_to_cart")
    .map((event) => event.page_type)).toEqual(["home", "list", "detail"]);
  expect(readEvents(databasePath, visitor.customerId))
    .toContainEqual(expect.objectContaining({ event_type: "page_view", page_type: "list" }));
});
