import type { DatabaseSync } from "node:sqlite";
import { findBrowserCustomer } from "./browser-session";
import { CommerceError } from "./errors";

export const BROWSER_SESSION_COOKIE = "commerce-browser-session";
export const BROWSER_SESSION_MAX_AGE = 60 * 60 * 24 * 365;

export function getBrowserCustomer(db: DatabaseSync, token: string | undefined) {
  const customer = findBrowserCustomer(db, token);
  if (!customer) throw new CommerceError("고객 세션을 확인하지 못했습니다. 새로고침해 주세요.");
  return customer;
}
