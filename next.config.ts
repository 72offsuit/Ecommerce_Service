import type { NextConfig } from "next";

// 정적 미리보기(GitHub Pages) 빌드는 STATIC_EXPORT=1 일 때만 켜진다. 값이 없으면 아래 한 줄(agentRules)만 남아
// 서버로 띄우는 쇼핑몰의 설정은 전과 같다.
//
// 정적 판은 서버가 없다 — 쿠키 · DB · 서버 액션 · proxy 를 쓰는 라우트 파일(`*.tsx`)을 그대로 내보낼 수 없어서,
// 라우트 파일 확장자를 `static.tsx` 로 바꿔 `layout.static.tsx` · `page.static.tsx` 만 라우트로 읽게 한다.
// 서버 판 라우트 파일과 `proxy.ts` 는 이 빌드에서 라우트로 잡히지 않는다(코드는 그대로 둔다).
const staticExport = process.env.STATIC_EXPORT === "1";
const basePath = staticExport ? (process.env.STATIC_BASE_PATH ?? "/Ecommerce_Service") : "";

const nextConfig: NextConfig = {
  agentRules: false,
  ...(staticExport
    ? {
        output: "export" as const,
        basePath,
        trailingSlash: true,
        images: { unoptimized: true },
        pageExtensions: ["static.tsx"],
        // public/ 의 그림 경로 앞에 붙일 값 — next/image 는 unoptimized 그림에 basePath 를 붙여 주지 않는다.
        env: { NEXT_PUBLIC_BASE_PATH: basePath },
        turbopack: {
          resolveAlias: {
            // 알림함(클라이언트 컴포넌트)이 직접 부르는 서버 액션을 정적 판의 대역으로 바꾼다.
            "@/app/notification-actions": "./src/static/notification-actions.ts",
          },
        },
      }
    : {}),
};

export default nextConfig;
