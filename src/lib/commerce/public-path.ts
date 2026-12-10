/**
 * public/ 아래 파일의 주소 앞에 배포 경로를 붙인다.
 *
 * 서버로 띄우는 쇼핑몰은 뿌리(`/`)에서 뜨므로 값이 비어 있어 주소가 그대로다. 정적 미리보기(GitHub Pages)는
 * `/Ecommerce_Service` 아래에서 뜨고, next/image 는 `unoptimized` 그림에 basePath 를 붙여 주지 않아 직접 붙인다.
 * 값은 `next.config.ts` 가 STATIC_EXPORT=1 일 때만 넣는다.
 */
const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export function publicPath(path: string): string {
  return path.startsWith("/") ? `${BASE_PATH}${path}` : path;
}
