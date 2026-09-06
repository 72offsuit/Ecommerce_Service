import { notFound } from "next/navigation";
import ProductDetail from "@/components/storefront/ProductDetail";
import { getProduct } from "@/lib/server/commerce/storefront";

type Props = { params: Promise<{ productId: string }> };

export async function generateMetadata({ params }: Props) {
  const { productId } = await params;
  return { title: getProduct(productId)?.name ?? "상품을 찾을 수 없습니다" };
}

export default async function ProductPage({ params }: Props) {
  const { productId } = await params;
  const product = getProduct(productId);
  if (!product) notFound();

  return <ProductDetail key={product.id} product={product} />;
}
