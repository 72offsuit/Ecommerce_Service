"use client";

export default function PurchaseError({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-commerce-max flex-col items-center justify-center gap-lg px-base py-2xl text-center">
      <span aria-hidden="true" className="flex h-control-lg w-control-lg items-center justify-center rounded-full bg-error-surface text-headline-md text-error">!</span>
      <div className="flex flex-col gap-sm">
        <p className="text-label-md text-primary">잠시 문제가 생겼어요</p>
        <h1 className="text-headline-lg">장보기 화면을 불러오지 못했습니다</h1>
        <p role="alert" className="text-text-muted">잠시 후 다시 시도해 주세요.</p>
      </div>
      <button
        type="button"
        className="min-h-control-md rounded-md bg-primary px-lg py-sm text-label-md text-on-primary shadow-popover hover:bg-primary-hover"
        onClick={reset}
      >
        다시 불러오기
      </button>
    </main>
  );
}
