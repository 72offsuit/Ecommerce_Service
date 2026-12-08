# 외부 데이터 및 라이선스 고지

## DummyJSON 상품 기준 데이터

상품 기준 데이터는 [DummyJSON 상품 API](https://dummyjson.com/docs/products)의 장보기·주방용품·홈 데코·스킨케어 상품에서 ID를 확인하여 고정한 값입니다. 출처 확인일은 2026-09-12이며, 사용한 원본 상품 ID는 16~45 전체와 49, 51, 54, 59, 65~68, 118~120입니다. 각 상품의 `source_id`와 `source_url`은 이 기준 데이터의 원본 항목을 추적하기 위해 유지합니다. 이미지 출처나 상품 사진 이용 허락을 뜻하지 않습니다.

한국어 상품명과 5개 카테고리 분류, 원화 가격은 이 프로젝트에서 작성한 검증용 값입니다. 고정 사용자 3명도 테스트 데이터이며 실제 개인정보를 사용하지 않습니다.

상품 화면은 상품마다 `public/images/products/dummyjson-<원본 ID>.webp` 그림을 사용합니다(2026-12-08). 이 그림들은 이 프로젝트가 이미지 생성 도구(ChatGPT 이미지 생성)로 만든 3D 풍 그림이며, 실제 상품 사진이나 특정 브랜드의 포장이 아닙니다 — 상표 · 글자 · 로고가 들어가지 않게 만들었습니다. `public/images/products/fallback.webp`도 같은 방식으로 만든 여분 그림입니다. 외부 이미지 서버에는 요청하지 않습니다. 기존 DB의 DummyJSON CDN 이미지 URL과, 예전에 넣어 둔 공용 예시 그림(`public/images/product-placeholder.svg` — 이 프로젝트에서 직접 작성)은 초기화 과정에서 그 상품의 그림 경로로 전환하며, 다른 이미지 URL은 보존합니다.

- [공식 상품 문서](https://dummyjson.com/docs/products)
- [공식 저장소](https://github.com/Ovi/DummyJSON)
- [공식 MIT 라이선스 원문](https://github.com/Ovi/DummyJSON/blob/master/LICENSE)

## DummyJSON MIT 라이선스

```text
The MIT License (MIT)

DummyJSON - Muhammad Ovi (Owais)

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:
The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.
THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```
