import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import OrderComplete from "@/components/storefront/OrderComplete";
import { getOrderForUser } from "@/lib/server/commerce/storefront";
import { BROWSER_SESSION_COOKIE } from "@/lib/server/commerce/selection";

export const metadata = { title: "주문 완료" };

export default async function OrderPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  const cookieStore = await cookies();
  const order = getOrderForUser(cookieStore.get(BROWSER_SESSION_COOKIE)?.value, orderId);
  if (!order) notFound();

  return <OrderComplete order={order} />;
}
