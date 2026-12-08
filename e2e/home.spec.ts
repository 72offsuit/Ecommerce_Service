import { createHash } from "node:crypto";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { openDatabase } from "../src/lib/server/commerce/database";
import { getCart } from "../src/lib/server/commerce/cart";
import { listOrders } from "../src/lib/server/commerce/orders";
import { listProducts } from "../src/lib/server/commerce/catalog";
import { getCustomerLifecycle } from "../src/lib/server/commerce/customer-lifecycle";
import { BROWSER_SESSION_COOKIE } from "../src/lib/server/commerce/selection";

const stabilityViewports = [
  { name: "desktop", width: 1280, height: 720 },
  { name: "mobile", width: 390, height: 844 },
];

async function holdNextServerAction(page: Page) {
  let release!: () => void;
  let actionSeen!: () => void;
  let actionCount = 0;
  const gate = new Promise<void>((done) => { release = done; });
  const seen = new Promise<void>((done) => { actionSeen = done; });

  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.method() !== "POST" || !request.headers()["next-action"]) {
      await route.continue();
      return;
    }

    actionCount += 1;
    actionSeen();
    await gate;
    await route.continue();
  });

  return { seen, release, actionCount: () => actionCount };
}

async function documentBox(locator: Locator) {
  return locator.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return {
      x: rect.x + window.scrollX,
      y: rect.y + window.scrollY,
      width: rect.width,
      height: rect.height,
    };
  });
}

async function waitForAnimations(locator: Locator) {
  await locator.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished.catch(() => undefined)));
  });
}

async function browserUserId(context: BrowserContext, databasePath: string): Promise<string> {
  const sessionCookie = (await context.cookies()).find(({ name }) => name === BROWSER_SESSION_COOKIE);
  expect(sessionCookie).toBeDefined();
  expect(sessionCookie!.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
  const tokenHash = createHash("sha256").update(sessionCookie!.value).digest("hex");
  const db = openDatabase(databasePath);
  try {
    const session = db.prepare("SELECT user_id AS userId FROM browser_sessions WHERE token_hash = ?")
      .get(tokenHash) as { userId: string } | undefined;
    expect(session).toBeDefined();
    return session!.userId;
  } finally {
    db.close();
  }
}

function grantCoupon(databasePath: string, userId: string, couponId: string): void {
  const db = openDatabase(databasePath);
  try {
    db.prepare("INSERT INTO user_coupons (user_id, coupon_id) VALUES (?, ?) ON CONFLICT (user_id, coupon_id) DO NOTHING")
      .run(userId, couponId);
  } finally {
    db.close();
  }
}

test.beforeEach(async ({ page }, testInfo) => {
  const db = openDatabase(testInfo.config.metadata.databasePath);
  try {
    db.exec("DELETE FROM event_checkout_intents; DELETE FROM event_order_ids; DELETE FROM order_shipping_snapshots; DELETE FROM order_coupon_snapshots; DELETE FROM order_items; DELETE FROM orders; DELETE FROM cart_coupons; DELETE FROM cart_items;");
  } finally {
    db.close();
  }
  await page.route("https://cdn.dummyjson.com/**", (route) => route.abort());
});

test("CDN이 차단되어도 목록과 상세의 로컬 이미지가 표시된다", async ({ page }) => {
  const cdnRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().startsWith("https://cdn.dummyjson.com/")) {
      cdnRequests.push(request.url());
    }
  });

  await page.goto("/products");
  const apple = page.getByRole("region", { name: "전체 상품", exact: true }).getByRole("article", { name: "사과" });
  const image = apple.getByRole("img", { name: "사과" });
  await expect(image).toHaveAttribute("src", /\/images\/products\/dummyjson-16\.webp$/);
  await expect(image).toHaveJSProperty("naturalWidth", 480);
  await apple.getByRole("link", { name: "사과 상세 보기" }).click();
  await expect(page).toHaveURL(/\/products\/dummyjson-16$/);
  await expect(page.getByRole("img", { name: "사과" })).toHaveJSProperty("naturalWidth", 480);
  expect(cdnRequests).toEqual([]);
});

test("로컬 이미지 로딩에 실패해도 영역 크기와 상품 정보를 유지한다", async ({ page }) => {
  await page.route("**/images/products/dummyjson-16.webp", (route) => route.abort());
  await page.goto("/products/dummyjson-16");
  const fallback = page.getByText("상품 이미지를 불러올 수 없습니다.", { exact: true });
  await expect(fallback).toBeVisible();
  const box = await documentBox(fallback.locator(".."));
  expect(box.width).toBeGreaterThan(0);
  expect(box.height / box.width).toBeCloseTo(1.25, 1);
  await expect(page.getByRole("heading", { name: "사과", exact: true })).toBeVisible();
});

test("다섯 페이지에서 탐색·편집·주문 후 저장한 완료 내역을 복원한다", async ({ page, context, browser, baseURL }, testInfo) => {
  expect((await page.goto("/"))?.status()).toBe(200);
  await expect(page).toHaveTitle("장보기");
  const userId = await browserUserId(context, testInfo.config.metadata.databasePath);
  await expect(page.getByRole("button", { name: /사용자 변경/ })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "전체 상품", exact: true })).toHaveCount(0);
  await expect(page.getByRole("searchbox", { name: "상품 검색" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "오늘의 추천", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "장보기 기본 재료", exact: true })).toBeVisible();
  await page.getByRole("navigation", { name: "주요 메뉴" }).getByRole("link", { name: "전체 상품" }).click();
  await expect(page).toHaveURL(/\/products$/);
  await expect(page).toHaveTitle("전체 상품 | 장보기");
  await expect(page.getByRole("heading", { level: 1, name: "전체 상품", exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "주요 메뉴" }).getByRole("link", { name: "전체 상품" })).toHaveAttribute("aria-current", "page");
  const allProducts = page.getByRole("region", { name: "전체 상품", exact: true });
  await expect(allProducts.getByRole("article")).toHaveCount(40);
  await page.reload();
  expect(await browserUserId(context, testInfo.config.metadata.databasePath)).toBe(userId);
  await expect(allProducts.getByRole("article")).toHaveCount(40);
  await expect(page.getByRole("heading", { name: "장바구니", exact: true })).toHaveCount(0);
  await allProducts.getByRole("link", { name: "사과 상세 보기", exact: true }).click();
  await expect(page).toHaveURL(/\/products\/dummyjson-16$/);
  await expect(page.getByRole("heading", { name: "사과", exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: "사과" })).toHaveAttribute("src", /\/images\/products\/dummyjson-16\.webp$/);
  await expect(page.getByRole("img", { name: "사과" })).toHaveJSProperty("naturalWidth", 480);
  await page.getByRole("button", { name: "사과 수량 늘리기" }).click();
  await page.getByRole("button", { name: "사과 2개 담기" }).click();
  await expect(page.getByRole("link", { name: "장바구니 2개", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "장보기 홈" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("link", { name: "장바구니 2개", exact: true })).toBeVisible();
  await page.getByRole("navigation", { name: "주요 메뉴" }).getByRole("link", { name: "전체 상품" }).click();
  expect(await browserUserId(context, testInfo.config.metadata.databasePath)).toBe(userId);
  await allProducts.getByRole("button", { name: "닭고기 담기", exact: true }).click();
  await page.getByRole("link", { name: "장바구니 3개", exact: true }).click();
  await expect(page).toHaveURL(/\/cart$/);
  const apple = page.getByRole("article", { name: "사과 장바구니" });
  await expect(apple.getByLabel("2개", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "사과 수량 늘리기" }).click();
  await expect(apple.getByLabel("3개", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "사과 수량 줄이기" }).click();
  await expect(apple.getByLabel("2개", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "닭고기 삭제" }).click();
  await expect(page.getByRole("article", { name: "닭고기 장바구니" })).toHaveCount(0);
  const cartSummary = page.getByRole("complementary", { name: "장바구니 금액 요약" });
  await expect(cartSummary.getByText("7,800원", { exact: true })).toHaveCount(1);
  await expect(cartSummary.getByText("3,000원", { exact: true })).toBeVisible();
  await expect(cartSummary.getByText("10,800원", { exact: true })).toBeVisible();
  await expect(cartSummary.getByText("무료배송까지 32,200원 더 담아 주세요.")).toBeVisible();
  await page.getByRole("link", { name: "주문 확인하기" }).click();
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(page.getByRole("heading", { name: "주문 확인", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "사과 수량 늘리기" })).toHaveCount(0);
  await expect(page.getByRole("article", { name: "사과 주문 상품" })).toContainText("2개");
  await expect(page.getByRole("radio", { name: "10% 할인 쿠폰, 10% 할인" })).toBeVisible();
  const db = openDatabase(testInfo.config.metadata.databasePath);
  let orderId: string;
  try {
    expect(listOrders(db, userId)).toEqual([]);
    await page.getByRole("link", { name: "장바구니 수정하기" }).click();
    await expect(page).toHaveURL(/\/cart$/);
    await page.getByRole("link", { name: "주문 확인하기" }).click();
    await page.getByRole("button", { name: "주문하기" }).click();
    await expect(page.getByRole("heading", { name: "주문이 완료되었습니다" })).toBeVisible();
    const orders = listOrders(db, userId);
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({
      shippingKrw: 3000,
      shippingPolicy: { feeKrw: 3000, freeShippingThresholdKrw: 40000, qualificationBasis: "subtotal_before_discount" },
      totalKrw: 10800,
      items: [{ productId: "dummyjson-16", name: "사과", unitPriceKrw: 3900, quantity: 2 }],
    });
    orderId = orders[0].id;
    await expect(page).toHaveURL(new RegExp(`/orders/${orderId}$`));
    await expect(page.getByText(orderId, { exact: true })).toBeVisible();
    expect(getCart(db, userId)).toEqual([]);
    db.prepare("UPDATE products SET name = ?, price_krw = ? WHERE id = ?").run("가격이 변경된 사과", 9900, "dummyjson-16");
    await page.reload();
    await expect(page.getByRole("article", { name: "사과 주문 내역" })).toContainText("3,900원");
    await expect(page.getByText(orderId, { exact: true })).toBeVisible();
  } finally {
    db.prepare("UPDATE products SET name = ?, price_krw = ? WHERE id = ?").run("사과", 3900, "dummyjson-16");
    db.close();
  }
  const otherContext = await browser.newContext({ baseURL });
  try {
    const otherPage = await otherContext.newPage();
    expect((await otherPage.goto(`/orders/${orderId}`))?.status()).toBe(404);
    const otherUserId = await browserUserId(otherContext, testInfo.config.metadata.databasePath);
    expect(otherUserId).not.toBe(userId);
    await expect(otherPage.getByRole("heading", { name: "요청하신 페이지를 찾을 수 없습니다" })).toBeVisible();
    await expect(otherPage.getByText(orderId, { exact: true })).toHaveCount(0);
  } finally {
    await otherContext.close();
  }
});

test("자동 방문 고객이 첫 구매와 재구매를 완료하고 쿠키가 사라지면 주문에 접근할 수 없다", async ({ page, context }, testInfo) => {
  await page.goto("/");
  const userId = await browserUserId(context, testInfo.config.metadata.databasePath);
  expect(userId).toMatch(/^browser-/);
  await expect(page.getByRole("button", { name: /사용자 변경/ })).toHaveCount(0);

  const db = openDatabase(testInfo.config.metadata.databasePath);
  try {
    const initialLifecycle = getCustomerLifecycle(db, userId);
    expect(initialLifecycle.customerId).toMatch(/^C\d{8}$/);
    expect(initialLifecycle.signupDate).not.toBeNull();

    for (let count = 1; count <= 2; count += 1) {
      await page.goto("/products");
      const allProducts = page.getByRole("region", { name: "전체 상품", exact: true });
      await allProducts.getByRole("button", { name: "사과 담기", exact: true }).click();
      await page.getByRole("link", { name: "장바구니 1개", exact: true }).click();
      await page.getByRole("link", { name: "주문 확인하기" }).click();
      await page.getByRole("button", { name: "주문하기" }).click();
      await expect(page.getByRole("heading", { name: "주문이 완료되었습니다" })).toBeVisible();
      expect(listOrders(db, userId)).toHaveLength(count);
      expect(getCustomerLifecycle(db, userId)).toMatchObject({
        customerId: initialLifecycle.customerId,
        signupDate: initialLifecycle.signupDate,
        orderCount: count,
      });
    }

    const lifecycle = getCustomerLifecycle(db, userId);
    expect(lifecycle.firstPurchaseAt).not.toBeNull();
    expect(lifecycle.firstRepurchaseAt).not.toBeNull();
    expect(lifecycle.lastPurchaseAt).toBe(lifecycle.firstRepurchaseAt);
    expect(getCart(db, userId)).toEqual([]);
    const orderId = listOrders(db, userId)[0].id;
    await context.clearCookies();
    expect((await page.goto(`/orders/${orderId}`))?.status()).toBe(404);
    expect(await browserUserId(context, testInfo.config.metadata.databasePath)).not.toBe(userId);
  } finally {
    db.close();
  }
});

test("서로 다른 브라우저의 장바구니와 주문을 격리하고 새로고침 뒤에도 각 고객을 유지한다", async ({ page, context, browser, baseURL }, testInfo) => {
  await page.goto("/products");
  const firstUserId = await browserUserId(context, testInfo.config.metadata.databasePath);
  await page.getByRole("region", { name: "전체 상품", exact: true })
    .getByRole("button", { name: "사과 담기", exact: true }).click();
  await page.getByRole("link", { name: "장바구니 1개", exact: true }).click();
  await expect(page.getByRole("article", { name: "사과 장바구니" })).toBeVisible();

  const otherContext = await browser.newContext({ baseURL });
  try {
    const otherPage = await otherContext.newPage();
    await otherPage.goto("/cart");
    const otherUserId = await browserUserId(otherContext, testInfo.config.metadata.databasePath);
    expect(otherUserId).not.toBe(firstUserId);
    await expect(otherPage.getByText("장바구니가 비어 있습니다.", { exact: true })).toBeVisible();
    await otherPage.goto("/products");
    await otherPage.getByRole("region", { name: "전체 상품", exact: true })
      .getByRole("button", { name: "닭고기 담기", exact: true }).click();
    await otherPage.getByRole("link", { name: "장바구니 1개", exact: true }).click();
    await otherPage.getByRole("link", { name: "주문 확인하기" }).click();
    await expect(otherPage.getByRole("article", { name: "닭고기 주문 상품" })).toBeVisible();
    await otherPage.reload();
    expect(await browserUserId(otherContext, testInfo.config.metadata.databasePath)).toBe(otherUserId);
    await expect(otherPage.getByRole("article", { name: "닭고기 주문 상품" })).toBeVisible();
    await expect(otherPage.getByRole("article", { name: "사과 주문 상품" })).toHaveCount(0);
    await otherPage.goBack();
    await expect(otherPage).toHaveURL(/\/cart$/);
    await expect(otherPage.getByRole("article", { name: "닭고기 장바구니" })).toBeVisible();

    await page.getByRole("link", { name: "주문 확인하기" }).click();
    await expect(page).toHaveURL(/\/checkout$/);
    await page.reload();
    expect(await browserUserId(context, testInfo.config.metadata.databasePath)).toBe(firstUserId);
    await expect(page.getByRole("article", { name: "사과 주문 상품" })).toBeVisible();
    await expect(page.getByRole("article", { name: "닭고기 주문 상품" })).toHaveCount(0);
    await page.getByRole("button", { name: "주문하기" }).click();
    await expect(page.getByRole("heading", { name: "주문이 완료되었습니다" })).toBeVisible();

    const db = openDatabase(testInfo.config.metadata.databasePath);
    let firstOrderId: string;
    try {
      expect(getCart(db, firstUserId)).toEqual([]);
      expect(getCart(db, otherUserId)).toMatchObject([{ productId: "dummyjson-19", quantity: 1 }]);
      expect(listOrders(db, otherUserId)).toEqual([]);
      firstOrderId = listOrders(db, firstUserId)[0].id;
    } finally {
      db.close();
    }
    expect((await otherPage.goto(`/orders/${firstOrderId}`))?.status()).toBe(404);
    await otherPage.goto("/cart");
    await otherPage.getByRole("link", { name: "주문 확인하기" }).click();
    await otherPage.getByRole("button", { name: "주문하기" }).click();
    await expect(otherPage.getByRole("heading", { name: "주문이 완료되었습니다" })).toBeVisible();

    const savedDb = openDatabase(testInfo.config.metadata.databasePath);
    try {
      const otherOrderId = listOrders(savedDb, otherUserId)[0].id;
      expect(listOrders(savedDb, firstUserId)).toHaveLength(1);
      expect((await page.goto(`/orders/${otherOrderId}`))?.status()).toBe(404);
    } finally {
      savedDb.close();
    }
  } finally {
    await otherContext.close();
  }
});

test("동시 새 방문 요청마다 고객 세션을 발급한다", async ({ browser, baseURL }, testInfo) => {
  const contexts = await Promise.all(
    Array.from({ length: 4 }, () => browser.newContext({ baseURL })),
  );
  try {
    const pages = await Promise.all(contexts.map((context) => context.newPage()));
    const responses = await Promise.all(pages.map((page) => page.goto("/cart")));
    expect(responses.map((response) => response?.status())).toEqual([200, 200, 200, 200]);

    const customerIds = await Promise.all(
      contexts.map((context) => browserUserId(context, testInfo.config.metadata.databasePath)),
    );
    expect(new Set(customerIds).size).toBe(contexts.length);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test("구형 선택 쿠키를 무시하고 새 방문 고객의 장바구니를 만든다", async ({ page, context, baseURL }, testInfo) => {
  const legacyUserId = "test-user-1";
  const db = openDatabase(testInfo.config.metadata.databasePath);
  try {
    db.prepare("INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)")
      .run(legacyUserId, "dummyjson-16", 2);
  } finally {
    db.close();
  }

  await context.addCookies([{
    name: "commerce-test-user",
    value: legacyUserId,
    url: baseURL!,
    httpOnly: true,
    sameSite: "Lax",
  }]);
  await page.goto("/cart");
  const userId = await browserUserId(context, testInfo.config.metadata.databasePath);
  expect(userId).not.toBe(legacyUserId);
  await expect(page.getByText("장바구니가 비어 있습니다.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /사용자 변경/ })).toHaveCount(0);

  const savedDb = openDatabase(testInfo.config.metadata.databasePath);
  try {
    expect(getCart(savedDb, legacyUserId)).toMatchObject([{ productId: "dummyjson-16", quantity: 2 }]);
    expect(getCart(savedDb, userId)).toEqual([]);
  } finally {
    savedDb.close();
  }
});

test("무료배송 경계를 넘은 뒤 쿠폰을 적용해도 당시 배송비와 정책을 저장한다", async ({ page, context }, testInfo) => {
  await page.goto("/");
  const userId = await browserUserId(context, testInfo.config.metadata.databasePath);
  const db = openDatabase(testInfo.config.metadata.databasePath);
  try {
    db.prepare(`
      INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)
      ON CONFLICT (user_id, product_id) DO UPDATE SET quantity = excluded.quantity
    `).run(userId, "dummyjson-16", 10);
  } finally {
    db.close();
  }
  grantCoupon(testInfo.config.metadata.databasePath, userId, "fixed-3000");

  await page.goto("/cart");
  const cartSummary = page.getByRole("complementary", { name: "장바구니 금액 요약" });
  await expect(cartSummary.getByText("무료배송까지 1,000원 더 담아 주세요.")).toBeVisible();
  await expect(cartSummary.getByText("3,000원", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "사과 수량 늘리기" }).click();
  await expect(cartSummary.getByText("무료배송 조건을 충족했습니다.")).toBeVisible();
  await expect(cartSummary.getByText("(무료)")).toBeVisible();
  await page.getByRole("link", { name: "주문 확인하기" }).click();
  await page.getByRole("radio", { name: "3,000원 할인 쿠폰, 3,000원 할인" }).click();
  const checkoutSummary = page.getByRole("complementary", { name: "주문 금액 요약" });
  await expect(checkoutSummary.getByText("39,900원", { exact: true })).toBeVisible();
  await expect(checkoutSummary.getByText("(무료)")).toBeVisible();
  await page.getByRole("button", { name: "주문하기" }).click();
  await expect(page.getByRole("heading", { name: "주문이 완료되었습니다" })).toBeVisible();

  const savedDb = openDatabase(testInfo.config.metadata.databasePath);
  try {
    expect(listOrders(savedDb, userId)[0]).toMatchObject({
      subtotalKrw: 42900,
      discountKrw: 3000,
      shippingKrw: 0,
      totalKrw: 39900,
      shippingPolicy: { feeKrw: 3000, freeShippingThresholdKrw: 40000, qualificationBasis: "subtotal_before_discount" },
    });
  } finally {
    savedDb.close();
  }
});

for (const viewport of stabilityViewports) {
  test(`지연된 담기 요청 중 클릭 영역만 진행 상태를 표시하고 주변 레이아웃을 유지한다 (${viewport.name})`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto("/products");
    const allProducts = page.getByRole("region", { name: "전체 상품", exact: true });
    const appleCard = allProducts.getByRole("article", { name: "사과" });
    const appleButton = appleCard.getByRole("button", { name: "사과 담기", exact: true });
    const chickenButton = allProducts.getByRole("button", { name: "닭고기 담기", exact: true });
    const chickenHandle = await chickenButton.elementHandle();

    await appleButton.hover();
    await waitForAnimations(appleCard);
    const cardBefore = await documentBox(appleCard);
    const sectionBefore = await documentBox(allProducts);
    const chickenBefore = await chickenButton.evaluate((element) => {
      const style = getComputedStyle(element);
      return { color: style.color, backgroundColor: style.backgroundColor, borderColor: style.borderColor };
    });
    const heldAction = await holdNextServerAction(page);

    try {
      await appleButton.click();
      await heldAction.seen;
      await expect(appleButton).toHaveAttribute("aria-busy", "true");
      await expect(chickenButton).toHaveAttribute("aria-disabled", "true");
      await expect(chickenButton).not.toHaveAttribute("disabled");
      expect(await documentBox(appleCard)).toEqual(cardBefore);
      expect(await documentBox(allProducts)).toEqual(sectionBefore);
      expect(await chickenHandle?.evaluate((element) => element.isConnected)).toBe(true);
      expect(await chickenButton.evaluate((element) => {
        const style = getComputedStyle(element);
        return { color: style.color, backgroundColor: style.backgroundColor, borderColor: style.borderColor };
      })).toEqual(chickenBefore);

      await chickenButton.dispatchEvent("click");
      expect(heldAction.actionCount()).toBe(1);
    } finally {
      heldAction.release();
    }

    await expect(appleButton).not.toHaveAttribute("aria-busy", "true");
    await expect(page.getByRole("link", { name: "장바구니 1개", exact: true })).toBeVisible();
  });
}

test("서로 다른 방문 고객이 정액·정률 쿠폰을 선택하고 주문 완료 내역에서 할인을 복원한다", async ({ page, context, browser, baseURL }, testInfo) => {
  await page.goto("/products");
  const fixedUserId = await browserUserId(context, testInfo.config.metadata.databasePath);
  grantCoupon(testInfo.config.metadata.databasePath, fixedUserId, "fixed-3000");
  await page.reload();

  const allProducts = page.getByRole("region", { name: "전체 상품", exact: true });
  await allProducts.getByRole("button", { name: "사과 담기", exact: true }).click();
  await page.getByRole("link", { name: "장바구니 1개", exact: true }).click();
  await page.getByRole("link", { name: "주문 확인하기" }).click();

  const fixedCoupon = page.getByRole("radio", { name: "3,000원 할인 쿠폰, 3,000원 할인" });
  await expect(fixedCoupon).toBeDisabled();
  await expect(page.getByText("할인 전 상품 금액 30,000원 이상")).toBeVisible();
  await expect(page.getByText("최소 주문금액을 채워 주세요. 26,100원 더 담아주세요.")).toBeVisible();
  await page.getByRole("link", { name: "장바구니 수정하기" }).click();
  for (let quantity = 1; quantity < 8; quantity += 1) {
    await page.getByRole("button", { name: "사과 수량 늘리기" }).click();
  }
  await page.getByRole("link", { name: "주문 확인하기" }).click();
  await expect(fixedCoupon).toBeEnabled();
  await fixedCoupon.click();
  const checkoutSummary = page.getByRole("complementary", { name: "주문 금액 요약" });
  await expect(checkoutSummary.getByText("-3,000원", { exact: true })).toBeVisible();
  await expect(checkoutSummary.getByText("31,200원", { exact: true }).last()).toBeVisible();
  await page.reload();
  await expect(fixedCoupon).toBeChecked();
  await page.getByRole("button", { name: "주문하기" }).click();

  const fixedReceipt = page.getByRole("complementary", { name: "완료된 주문 정보" });
  await expect(fixedReceipt.getByText("3,000원 할인 쿠폰", { exact: true })).toBeVisible();
  await expect(fixedReceipt.getByText("-3,000원", { exact: true })).toBeVisible();
  await expect(fixedReceipt.getByText("31,200원", { exact: true }).last()).toBeVisible();

  let db = openDatabase(testInfo.config.metadata.databasePath);
  try {
    expect(listOrders(db, fixedUserId)[0]).toMatchObject({
      subtotalKrw: 31200,
      discountKrw: 3000,
      shippingKrw: 3000,
      totalKrw: 31200,
      coupon: { id: "fixed-3000" },
    });
  } finally {
    db.close();
  }

  const rateContext = await browser.newContext({ baseURL });
  try {
    const ratePage = await rateContext.newPage();
    await ratePage.goto("/products");
    const rateUserId = await browserUserId(rateContext, testInfo.config.metadata.databasePath);
    expect(rateUserId).not.toBe(fixedUserId);
    grantCoupon(testInfo.config.metadata.databasePath, rateUserId, "rate-10");
    await ratePage.reload();
    await ratePage.getByRole("region", { name: "전체 상품", exact: true })
      .getByRole("button", { name: "사과 담기", exact: true }).click();
    await ratePage.getByRole("link", { name: "장바구니 1개", exact: true }).click();
    await ratePage.getByRole("link", { name: "주문 확인하기" }).click();
    await ratePage.getByRole("radio", { name: "10% 할인 쿠폰, 10% 할인" }).click();

    const rateSummary = ratePage.getByRole("complementary", { name: "주문 금액 요약" });
    await expect(rateSummary.getByText("-390원", { exact: true })).toBeVisible();
    await expect(rateSummary.getByText("6,510원", { exact: true })).toBeVisible();
    await ratePage.getByRole("button", { name: "주문하기" }).click();
    const rateReceipt = ratePage.getByRole("complementary", { name: "완료된 주문 정보" });
    await expect(rateReceipt.getByText("10% 할인 쿠폰", { exact: true })).toBeVisible();
    await expect(rateReceipt.getByText("-390원", { exact: true })).toBeVisible();
    await expect(rateReceipt.getByText("6,510원", { exact: true })).toBeVisible();

    db = openDatabase(testInfo.config.metadata.databasePath);
    try {
      expect(listOrders(db, rateUserId)[0]).toMatchObject({
        subtotalKrw: 3900,
        discountKrw: 390,
        shippingKrw: 3000,
        totalKrw: 6510,
        coupon: { id: "rate-10" },
      });
    } finally {
      db.close();
    }
  } finally {
    await rateContext.close();
  }
});

test("기간 중 선택한 쿠폰이 만료되면 선택 상태와 사유를 유지하고 할인을 제거한다", async ({ page, context }, testInfo) => {
  const databasePath = testInfo.config.metadata.databasePath;
  await page.goto("/");
  const userId = await browserUserId(context, databasePath);
  const setupDb = openDatabase(databasePath);
  try {
    setupDb.prepare(`
      INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)
      ON CONFLICT (user_id, product_id) DO UPDATE SET quantity = excluded.quantity
    `).run(userId, "dummyjson-16", 14);
  } finally {
    setupDb.close();
  }
  grantCoupon(databasePath, userId, "fixed-7000");

  await page.goto("/checkout");

  const timedCoupon = page.getByRole("radio", { name: "7,000원 할인 쿠폰, 7,000원 할인" });
  await expect(timedCoupon).toBeEnabled();
  await timedCoupon.click();
  const summary = page.getByRole("complementary", { name: "주문 금액 요약" });
  await expect(summary.getByText("-7,000원", { exact: true })).toBeVisible();

  const db = openDatabase(databasePath);
  const originalValidity = db.prepare(
    "SELECT valid_from AS validFrom, valid_to AS validTo FROM coupons WHERE id = ?",
  ).get("fixed-7000") as { validFrom: string; validTo: string };
  try {
    db.prepare("UPDATE coupons SET valid_from = ?, valid_to = ? WHERE id = ?")
      .run(
        new Date(Date.now() - 2 * 86400000).toISOString(),
        new Date(Date.now() - 86400000).toISOString(),
        "fixed-7000",
      );
  } finally {
    db.close();
  }

  try {
    await page.reload();
    await expect(timedCoupon).toBeChecked();
    await expect(timedCoupon).toBeDisabled();
    await expect(page.getByText("할인 전 상품 금액 50,000원 이상")).toBeVisible();
    await expect(page.getByText(/^사용 기간 /)).toBeVisible();
    await expect(page.getByText("사용 기간이 지난 쿠폰입니다.")).toBeVisible();
    await expect(summary.getByText("0원", { exact: true })).toBeVisible();
    await expect(summary.getByText("54,600원", { exact: true }).last()).toBeVisible();
    await expect(page.getByRole("button", { name: "주문하기" })).toBeEnabled();
  } finally {
    const restoreDb = openDatabase(databasePath);
    try {
      restoreDb.prepare("UPDATE coupons SET valid_from = ?, valid_to = ? WHERE id = ?")
        .run(originalValidity.validFrom, originalValidity.validTo, "fixed-7000");
    } finally {
      restoreDb.close();
    }
  }
});

test("카테고리를 키보드로 선택하고 필터한 상품의 상세에서 장바구니까지 이동한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/products");
  const allProducts = page.getByRole("region", { name: "전체 상품", exact: true });
  const categoryGroup = allProducts.getByRole("group", { name: "카테고리" });

  await expect(categoryGroup.getByRole("radio", { name: "전체", exact: true })).toBeChecked();
  for (const label of ["신선식품", "간편식", "유제품", "음료", "생활용품"]) {
    await expect(categoryGroup.getByRole("radio", { name: label, exact: true })).toBeVisible();
  }

  const freshFood = categoryGroup.getByRole("radio", { name: "신선식품", exact: true });
  await freshFood.focus();
  await freshFood.press("Space");
  await freshFood.press("ArrowRight");
  await expect(categoryGroup.getByRole("radio", { name: "간편식", exact: true })).toBeChecked();
  await expect(allProducts.getByText("간편식 상품 8개, 필요한 상품을 한눈에 둘러보세요.", { exact: true })).toBeVisible();
  await expect(allProducts.getByRole("article")).toHaveCount(8);
  await expect(page).toHaveURL(/\/products$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await allProducts.getByRole("link", { name: "쌀 상세 보기", exact: true }).click();
  await expect(page).toHaveURL(/\/products\/dummyjson-38$/);
  await page.getByRole("button", { name: "쌀 1개 담기", exact: true }).click();
  await page.getByRole("link", { name: "장바구니 1개", exact: true }).click();
  await expect(page.getByRole("article", { name: "쌀 장바구니", exact: true })).toBeVisible();
});

test("판매중단 상품은 상세와 신규 구매를 막고 기존 장바구니에서 삭제만 허용한다", async ({ page, context }, testInfo) => {
  const inactiveProductId = "dummyjson-43";
  expect((await page.goto(`/products/${inactiveProductId}`))?.status()).toBe(404);
  const userId = await browserUserId(context, testInfo.config.metadata.databasePath);
  const db = openDatabase(testInfo.config.metadata.databasePath);
  try {
    db.prepare("INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)")
      .run(userId, inactiveProductId, 2);
  } finally {
    db.close();
  }

  await page.goto("/products");
  const allProducts = page.getByRole("region", { name: "전체 상품", exact: true });
  await expect(allProducts.getByRole("article", { name: "인테리어 그네 장식" })).toHaveCount(0);

  await page.goto("/cart");
  const item = page.getByRole("article", { name: "인테리어 그네 장식 장바구니", exact: true });
  await expect(item.getByText("판매중단 · 삭제만 가능합니다.", { exact: true })).toBeVisible();
  await expect(item.getByRole("link", { name: "인테리어 그네 장식", exact: true })).toHaveCount(0);
  await expect(item.getByRole("button", { name: "인테리어 그네 장식 수량 늘리기" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "주문 확인하기", exact: true })).toHaveAttribute("aria-disabled", "true");

  await page.goto("/checkout");
  await expect(page.getByText("판매중단 상품을 장바구니에서 삭제해 주세요.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "주문하기", exact: true })).toHaveAttribute("aria-disabled", "true");

  await page.goto("/cart");
  await page.getByRole("button", { name: "인테리어 그네 장식 삭제", exact: true }).click();
  await expect(page.getByText("장바구니가 비어 있습니다.", { exact: true })).toBeVisible();
});

test("없는 상품·주문과 빈 장바구니의 주문을 안내한다", async ({ page }) => {
  for (const path of ["/products/missing-product", "/orders/missing-order"]) {
    expect((await page.goto(path))?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "요청하신 페이지를 찾을 수 없습니다" })).toBeVisible();
  }
  await page.goto("/cart");
  await expect(page.getByRole("link", { name: "주문 확인하기" })).toHaveCount(0);
  await page.goto("/checkout");
  await expect(page.getByRole("button", { name: "주문하기" })).toHaveCount(0);
  const browseProducts = page.getByRole("link", { name: "상품 둘러보기" });
  await expect(browseProducts).toHaveAttribute("href", "/products");
  await browseProducts.click();
  await expect(page).toHaveURL(/\/products$/);
});

test("히어로에서 오늘의 추천을 찾아 담으면 기존 단가로 장바구니에 반영된다", async ({ page, context }, testInfo) => {
  await page.goto("/");
  const userId = await browserUserId(context, testInfo.config.metadata.databasePath);
  await expect(page.getByRole("heading", { level: 1, name: "오늘의 식탁을 채우는 장보기" })).toBeVisible();
  await page.getByRole("link", { name: "오늘의 추천 만나보기" }).click();
  await expect(page).toHaveURL(/\/#today-picks$/);
  const picks = page.getByRole("region", { name: "오늘의 추천", exact: true });
  await expect(picks).toBeInViewport();
  const card = picks.getByRole("article").first();
  const productName = await card.getAttribute("aria-label");
  const db = openDatabase(testInfo.config.metadata.databasePath);
  try {
    const product = listProducts(db).find((item) => item.name === productName)!;
    expect(product).toBeDefined();
    const price = `${product.priceKrw.toLocaleString("ko-KR")}원`;
    await expect(card.getByText(price, { exact: true })).toBeVisible();
    await card.getByRole("button", { name: `${product.name} 담기`, exact: true }).click();
    await page.getByRole("link", { name: "장바구니 1개", exact: true }).click();
    await expect(page).toHaveURL(/\/cart$/);
    await expect(page.getByRole("article", { name: `${product.name} 장바구니` })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "장바구니 금액 요약" }).getByText(price, { exact: true })).toHaveCount(1);
    expect(getCart(db, userId)).toMatchObject([{ productId: product.id, quantity: 1 }]);
  } finally {
    db.close();
  }
});

test("장보기 기본 재료에서 상세를 확인하고 실제 상품을 담을 수 있다", async ({ page, context }, testInfo) => {
  await page.goto("/");
  const userId = await browserUserId(context, testInfo.config.metadata.databasePath);
  const essentials = page.getByRole("region", { name: "장보기 기본 재료", exact: true });
  await expect(essentials).toHaveAttribute("id", "essentials");
  await expect(essentials.locator("header span")).toHaveCount(0);
  const cards = essentials.getByRole("article");
  await expect(cards).toHaveCount(4);
  const card = cards.first();
  const productName = await card.getAttribute("aria-label");
  const db = openDatabase(testInfo.config.metadata.databasePath);
  try {
    const product = listProducts(db).find((item) => item.name === productName)!;
    expect(product).toBeDefined();
    const categories = await Promise.all((await cards.all()).map(async (item) => {
      const name = await item.getAttribute("aria-label");
      return listProducts(db).find((entry) => entry.name === name)?.category;
    }));
    expect(categories).toEqual(["meal_solution", "fresh_food", "dairy", "household"]);
    await card.getByRole("link", { name: `${product.name} 상세 보기`, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/products/${product.id}$`));
    await expect(page.getByRole("heading", { level: 1, name: product.name, exact: true })).toBeVisible();
    await page.getByRole("link", { name: "장보기 홈" }).click();
    await essentials.getByRole("article", { name: product.name, exact: true }).getByRole("button", { name: `${product.name} 담기`, exact: true }).click();
    await page.getByRole("link", { name: "장바구니 1개", exact: true }).click();
    await expect(page.getByRole("article", { name: `${product.name} 장바구니` })).toBeVisible();
    expect(getCart(db, userId)).toMatchObject([{ productId: product.id, quantity: 1 }]);
  } finally {
    db.close();
  }
});

test("기획전 배너를 수동 전환하고 정지·재생한 뒤 상품 섹션으로 이동한다", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const hero = page.getByRole("region", { name: "장보기 기획전", exact: true });
  await expect(hero.getByRole("group", { name: "1 / 3", exact: true })).toBeVisible();
  await hero.getByRole("button", { name: "다음 배너", exact: true }).click();
  await expect(hero.getByRole("group", { name: "2 / 3", exact: true })).toBeVisible();
  await hero.getByRole("button", { name: "이전 배너", exact: true }).click();
  await expect(hero.getByRole("group", { name: "1 / 3", exact: true })).toBeVisible();
  await expect(hero.getByRole("link", { name: "전체 상품 보기", exact: true })).toHaveAttribute("href", "/products");
  await hero.getByRole("button", { name: "3번 배너 보기", exact: true }).click();
  await expect(hero.getByRole("button", { name: "3번 배너 보기", exact: true })).toHaveAttribute("aria-current", "true");
  await expect(hero.getByRole("link", { name: "장보기 시작하기", exact: true })).toHaveAttribute("href", "/products");
  await hero.getByRole("button", { name: "자동 전환 일시정지", exact: true }).click();
  await expect(hero.locator("[aria-live]")).toHaveAttribute("aria-live", "polite");
  await hero.getByRole("button", { name: "자동 전환 재생", exact: true }).click();
  await page.getByRole("link", { name: "장보기 홈" }).focus();
  await page.mouse.move(0, 0);
  await expect(hero.getByRole("group", { name: "1 / 3", exact: true })).toBeVisible({ timeout: 7000 });
  await hero.getByRole("link", { name: "오늘의 추천 만나보기", exact: true }).click();
  await expect(page).toHaveURL(/\/#today-picks$/);
  await expect(page.getByRole("region", { name: "오늘의 추천", exact: true })).toBeInViewport();
});

test("데스크톱은 배너 옆 추천, 좁은 화면은 아래 추천과 작은 상품 카드로 진열한다", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const hero = page.getByRole("region", { name: "장보기 기획전", exact: true });
  const picks = page.getByRole("region", { name: "오늘의 추천", exact: true });
  const heroBox = (await hero.boundingBox())!;
  const picksBox = (await picks.boundingBox())!;
  expect(picksBox.x).toBeGreaterThanOrEqual(heroBox.x + heroBox.width);
  expect(Math.abs(picksBox.y - heroBox.y)).toBeLessThan(2);
  expect(heroBox.height).toBeLessThan(450);

  await page.setViewportSize({ width: 390, height: 844 });
  const narrowHero = (await hero.boundingBox())!;
  const narrowPicks = (await picks.boundingBox())!;
  expect(narrowPicks.y).toBeGreaterThanOrEqual(narrowHero.y + narrowHero.height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const addApple = picks.getByRole("button", { name: "사과 담기", exact: true });
  await addApple.focus();
  await addApple.press("Enter");
  await expect(page.getByRole("link", { name: "장바구니 1개", exact: true })).toBeVisible();
  await page.getByRole("navigation", { name: "주요 메뉴" }).getByRole("link", { name: "전체 상품" }).click();
  const cards = page.getByRole("region", { name: "전체 상품", exact: true }).getByRole("article");
  const first = (await cards.nth(0).boundingBox())!;
  const second = (await cards.nth(1).boundingBox())!;
  expect(Math.abs(first.y - second.y)).toBeLessThan(2);
  expect(second.x).toBeGreaterThan(first.x);
  expect(first.width).toBeLessThanOrEqual(192);
  await expect(page.getByRole("link", { name: "장바구니 1개", exact: true })).toBeVisible();
});
