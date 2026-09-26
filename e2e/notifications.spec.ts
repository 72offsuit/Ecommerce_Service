import { createHash, randomUUID } from "node:crypto";
import { expect, test, type BrowserContext } from "@playwright/test";
import { openDatabase } from "../src/lib/server/commerce/database";
import { dispatchDueRepurchaseReminders } from "../src/lib/server/commerce/repurchase-reminder";
import { BROWSER_SESSION_COOKIE } from "../src/lib/server/commerce/selection";

type Visitor = { userId: string; customerId: string };
type ProductRow = { id: string; name: string; priceKrw: number; unitCostKrw: number };
type ReminderFixture = { deliveryId: string; products: ProductRow[] };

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

function seedReminder(databasePath: string, visitor: Visitor, productCount: number): ReminderFixture {
  const db = openDatabase(databasePath);
  try {
    const products = db.prepare(`
      SELECT id, name, price_krw AS priceKrw, unit_cost_krw AS unitCostKrw
      FROM products WHERE active_status = 1 ORDER BY id LIMIT ?
    `).all(productCount) as ProductRow[];
    expect(products).toHaveLength(productCount);
    const firstOrderId = randomUUID();
    const lastOrderId = randomUUID();
    db.prepare("INSERT INTO orders (id, user_id, created_at, total_krw) VALUES (?, ?, ?, ?)")
      .run(firstOrderId, visitor.userId, "2026-01-01T00:00:00.000Z", products[0].priceKrw);
    db.prepare("INSERT INTO orders (id, user_id, created_at, total_krw) VALUES (?, ?, ?, ?)")
      .run(lastOrderId, visitor.userId, "2026-01-03T00:00:00.000Z", products.reduce((sum, product) => sum + product.priceKrw, 0));
    const insertItem = db.prepare(`
      INSERT INTO order_items (order_id, product_id, name, unit_price_krw, unit_cost_krw, quantity)
      VALUES (?, ?, ?, ?, ?, 1)
    `);
    insertItem.run(firstOrderId, products[0].id, products[0].name, products[0].priceKrw, products[0].unitCostKrw);
    for (const product of products) {
      insertItem.run(lastOrderId, product.id, product.name, product.priceKrw, product.unitCostKrw);
    }
    expect(dispatchDueRepurchaseReminders(db, new Date("2026-01-05T00:00:00.000Z")).sent).toBe(1);
    const delivery = db.prepare(`
      SELECT id FROM repurchase_reminder_deliveries
      WHERE customer_id = ? AND last_order_id = ? AND status = 'sent'
    `).get(visitor.customerId, lastOrderId) as { id: string };
    return { deliveryId: delivery.id, products };
  } finally {
    db.close();
  }
}

function ledgerCounts(databasePath: string, customerId: string) {
  const db = openDatabase(databasePath);
  try {
    return {
      deliveries: (db.prepare("SELECT COUNT(*) AS count FROM repurchase_reminder_deliveries WHERE customer_id = ?")
        .get(customerId) as { count: number }).count,
      messageCosts: (db.prepare("SELECT COUNT(*) AS count FROM marketing_cost_entries WHERE kind = 'message_sent'")
        .get() as { count: number }).count,
      pushEvents: (db.prepare(`
        SELECT COUNT(*) AS count FROM event_records
        WHERE json_extract(payload_json, '$.event_type') = 'push_sent'
          AND json_extract(payload_json, '$.customer_id') = ?
      `).get(customerId) as { count: number }).count,
    };
  } finally {
    db.close();
  }
}

test("고객별 T4 알림에서 주문 상품을 선택하고 읽음 상태를 유지한다", async ({ page, context, browser }, testInfo) => {
  const databasePath = testInfo.config.metadata.databasePath;
  await page.goto("/");
  const visitor = await browserVisitor(context, databasePath);
  const { products } = seedReminder(databasePath, visitor, 2);
  const before = ledgerCounts(databasePath, visitor.customerId);

  const otherContext = await browser.newContext();
  try {
    const otherPage = await otherContext.newPage();
    await otherPage.goto("/");
    await otherPage.getByRole("button", { name: /^알림, 읽지 않은 알림/ }).click();
    await expect(otherPage.getByRole("region", { name: "알림함" })).toContainText("알림이 없습니다");
  } finally {
    await otherContext.close();
  }

  await page.getByRole("button", { name: /^알림, 읽지 않은 알림/ }).click();
  const inbox = page.getByRole("region", { name: "알림함" });
  for (const product of products) {
    await expect(inbox.getByRole("button", { name: `${product.name} 상세 보기` })).toBeVisible();
  }
  await expect(page.getByRole("button", { name: "알림, 읽지 않은 알림 1개" })).toBeVisible();
  expect(ledgerCounts(databasePath, visitor.customerId)).toEqual(before);

  await inbox.getByRole("button", { name: `${products[1].name} 상세 보기` }).click();
  await expect(page).toHaveURL(new RegExp(`/products/${products[1].id}$`));
  await page.reload();
  await expect(page.getByRole("button", { name: "알림, 읽지 않은 알림 없음" })).toBeVisible();
  await page.getByRole("button", { name: "알림, 읽지 않은 알림 없음" }).click();
  await expect(page.getByRole("region", { name: "알림함" })).toContainText(products[1].name);
  expect(ledgerCounts(databasePath, visitor.customerId)).toEqual(before);
});

test("모바일 키보드 조작과 판매 중단 알림의 읽음 처리를 지원한다", async ({ page, context }, testInfo) => {
  const databasePath = testInfo.config.metadata.databasePath;
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");
  const visitor = await browserVisitor(context, databasePath);
  const { products } = seedReminder(databasePath, visitor, 1);
  const db = openDatabase(databasePath);
  db.prepare("UPDATE products SET active_status = 0 WHERE id = ?").run(products[0].id);
  db.close();

  try {
    const trigger = page.getByRole("button", { name: /^알림, 읽지 않은 알림/ });
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("region", { name: "알림함" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("region", { name: "알림함" })).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await page.getByRole("button", { name: "알림, 읽지 않은 알림 1개" }).click();
    await page.getByRole("region", { name: "알림함" }).getByRole("button", { name: "알림 확인" }).click();
    await expect(page.getByText("현재 구매할 수 없는 상품입니다")).toBeVisible();
    await expect(page.getByRole("button", { name: "알림, 읽지 않은 알림 없음" })).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
  } finally {
    const restore = openDatabase(databasePath);
    restore.prepare("UPDATE products SET active_status = 1 WHERE id = ?").run(products[0].id);
    restore.close();
  }
});
