import { NextResponse, type NextRequest } from "next/server";
import { createBrowserSession, findBrowserCustomer } from "./lib/server/commerce/browser-session";
import { withCommerceDatabase } from "./lib/server/commerce/runtime";
import { BROWSER_SESSION_COOKIE, BROWSER_SESSION_MAX_AGE } from "./lib/server/commerce/selection";

export function proxy(request: NextRequest) {
  const token = request.cookies.get(BROWSER_SESSION_COOKIE)?.value;
  const session = withCommerceDatabase((db) => (
    findBrowserCustomer(db, token) ? null : createBrowserSession(db)
  ));
  if (!session) return NextResponse.next();

  request.cookies.set(BROWSER_SESSION_COOKIE, session.token);
  const response = NextResponse.next({ request: { headers: request.headers } });
  response.cookies.set(BROWSER_SESSION_COOKIE, session.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: BROWSER_SESSION_MAX_AGE,
  });
  return response;
}

export const config = {
  matcher: ["/", "/cart", "/checkout", "/products/:path*", "/orders/:path*"],
};
