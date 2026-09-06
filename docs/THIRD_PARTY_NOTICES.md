# 외부 데이터 및 라이선스 고지

## DummyJSON 상품 기준 데이터

상품 기준 데이터는 [DummyJSON의 장보기 상품 API](https://dummyjson.com/products/category/groceries)에서 상품 ID와 이미지 URL을 확인하여 고정한 값입니다. 출처 확인일은 2026-09-06이며, 사용한 원본 상품 ID는 16, 17, 19, 20, 21, 23, 24, 25, 26, 27입니다. 각 상품의 `sourceUrl`에는 개별 원본 API 주소를 보관합니다.

한국어 상품명은 이 프로젝트에서 작성했습니다. 원화 가격은 환율 변환이나 실제 시장가격이 아닌 서비스 검증용 테스트 값입니다. 고정 사용자 3명도 이 프로젝트에서 만든 테스트 데이터이며 실제 개인정보를 사용하지 않습니다.

실행·DB 초기화·테스트는 외부 API를 호출하지 않습니다. 상품 이미지 파일은 포함하지 않고 DummyJSON CDN의 URL만 보관합니다. 개별 상품 사진의 별도 이용 조건은 확인되지 않았으므로, 아래 저장소 라이선스가 각 사진에도 적용된다고 표시하거나 보장하지 않습니다.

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
