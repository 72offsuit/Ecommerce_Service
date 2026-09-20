// @vitest-environment node

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findBrowserCustomer } from "./lib/server/commerce/browser-session";
import { withCommerceDatabase } from "./lib/server/commerce/runtime";
import { BROWSER_SESSION_COOKIE } from "./lib/server/commerce/selection";
import { proxy } from "./proxy";

describe("브라우저 세션 proxy", () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "commerce-proxy-"));
    vi.stubEnv("ECOMMERCE_DB_PATH", join(directory, "commerce.sqlite"));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(directory, { recursive: true, force: true });
  });

  it("첫 요청에 고객을 발급하고 기존 쿠키에서는 같은 고객을 유지한다", () => {
    const request = new NextRequest("http://localhost:3000/");
    const response = proxy(request);
    const token = response.cookies.get(BROWSER_SESSION_COOKIE)?.value;

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(request.cookies.get(BROWSER_SESSION_COOKIE)?.value).toBe(token);
    expect(response.headers.get("set-cookie")).toContain("HttpOnly");
    const customer = withCommerceDatabase((db) => findBrowserCustomer(db, token));
    expect(customer?.id).toMatch(/^browser-/);

    const repeat = proxy(new NextRequest("http://localhost:3000/cart", {
      headers: { cookie: `${BROWSER_SESSION_COOKIE}=${token}` },
    }));
    expect(repeat.cookies.get(BROWSER_SESSION_COOKIE)).toBeUndefined();
    expect(withCommerceDatabase((db) => findBrowserCustomer(db, token))).toEqual(customer);
  });

  it("구형 선택 쿠키와 다른 브라우저 요청은 각각 새 고객을 만든다", () => {
    const old = proxy(new NextRequest("http://localhost:3000/checkout", {
      headers: { cookie: "commerce-test-user=test-user-2" },
    })).cookies.get(BROWSER_SESSION_COOKIE)?.value;
    const another = proxy(new NextRequest("http://localhost:3000/")).cookies.get(BROWSER_SESSION_COOKIE)?.value;

    expect(old).toBeDefined();
    expect(another).toBeDefined();
    expect(old).not.toBe(another);
    const customers = withCommerceDatabase((db) => [
      findBrowserCustomer(db, old),
      findBrowserCustomer(db, another),
    ]);
    expect(customers[0]?.id).not.toBe("test-user-2");
    expect(customers[0]?.id).not.toBe(customers[1]?.id);
  });

  it("DB에 없는 세션 쿠키를 새 고객 세션으로 교체한다", () => {
    const unknown = "z".repeat(43);
    const response = proxy(new NextRequest("http://localhost:3000/orders/missing", {
      headers: { cookie: `${BROWSER_SESSION_COOKIE}=${unknown}` },
    }));
    const token = response.cookies.get(BROWSER_SESSION_COOKIE)?.value;

    expect(token).toBeDefined();
    expect(token).not.toBe(unknown);
    expect(withCommerceDatabase((db) => findBrowserCustomer(db, token))).not.toBeNull();
    expect(withCommerceDatabase((db) => findBrowserCustomer(db, unknown))).toBeNull();
  });
});
