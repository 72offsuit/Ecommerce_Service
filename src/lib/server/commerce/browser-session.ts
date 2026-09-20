import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { createCustomer, getCustomerById } from "./customers";
import type { Customer } from "./models";

const tokenPattern = /^[A-Za-z0-9_-]{43}$/;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function findBrowserCustomer(db: DatabaseSync, token: string | undefined): Customer | null {
  if (!token || !tokenPattern.test(token)) return null;
  const session = db.prepare("SELECT user_id AS userId FROM browser_sessions WHERE token_hash = ?")
    .get(hashToken(token)) as { userId: string } | undefined;
  return session ? getCustomerById(db, session.userId) : null;
}

export function createBrowserSession(db: DatabaseSync): { token: string; customer: Customer } {
  const token = randomBytes(32).toString("base64url");
  db.exec("SAVEPOINT create_browser_session");
  try {
    const customer = createCustomer(db, {
      id: `browser-${randomUUID()}`,
      name: "방문 고객",
      signupDate: new Date().toISOString(),
    });
    db.prepare("INSERT INTO browser_sessions (token_hash, user_id) VALUES (?, ?)")
      .run(hashToken(token), customer.id);
    db.prepare("INSERT INTO user_coupons (user_id, coupon_id) SELECT ?, id FROM coupons")
      .run(customer.id);
    db.exec("RELEASE create_browser_session");
    return { token, customer };
  } catch (error) {
    db.exec("ROLLBACK TO create_browser_session");
    db.exec("RELEASE create_browser_session");
    throw error;
  }
}
