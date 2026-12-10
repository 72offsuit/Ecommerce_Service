import { notFound } from "next/navigation";
import ProductDetail from "@/components/storefront/ProductDetail";
import { staticProduct, staticProducts } from "@/static/catalog";

type Props = { params: Promise<{ productId: string }> };

// 정적 판은 빌드할 때 상품마다 한 쪽씩 만든다. 목록에 없는 주소는 404 다.
export const dynamicParams = false;

export function generateStaticParams() {
  return staticProducts().map(({ id }) => ({ productId: id }));
}

export async function generateMetadata({ params }: Props) {
  const { productId } = await params;
  return { title: staticProduct(productId)?.name ?? "상품을 찾을 수 없습니다" };
}

export default async function StaticProductPage({ params }: Props) {
  const { productId } = await params;
  const product = staticProduct(productId);
  if (!product) notFound();

  return <ProductDetail key={product.id} product={product} />;
}
