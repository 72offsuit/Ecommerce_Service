import { StoreLink } from "@/components/storefront/Controls";

export default function StoreNotFound() {
  return (
    <section className="mx-auto flex min-h-[60vh] max-w-[560px] flex-col items-center justify-center gap-lg px-base py-3xl text-center">
      <span aria-hidden="true" className="text-label-md font-bold tracking-[0.18em] text-primary">404</span>
      <div className="flex flex-col gap-sm">
        <h1 className="text-headline-md">요청하신 페이지를 찾을 수 없습니다</h1>
        <p className="text-text-muted">상품이나 주문 정보가 이동했거나 더 이상 제공되지 않을 수 있습니다.</p>
      </div>
      <StoreLink href="/products" variant="primary">상품 목록으로 돌아가기</StoreLink>
    </section>
  );
}
