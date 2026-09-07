import type { Coupon, Product, TestUser } from "./models.ts";

export const seedProducts: readonly Product[] = [
  {
    id: "dummyjson-16",
    name: "사과",
    priceKrw: 3900,
    imageUrl:
      "https://cdn.dummyjson.com/product-images/groceries/apple/thumbnail.webp",
    sourceId: 16,
    sourceUrl: "https://dummyjson.com/products/16",
  },
  {
    id: "dummyjson-17",
    name: "소고기 스테이크",
    priceKrw: 15900,
    imageUrl:
      "https://cdn.dummyjson.com/product-images/groceries/beef-steak/thumbnail.webp",
    sourceId: 17,
    sourceUrl: "https://dummyjson.com/products/17",
  },
  {
    id: "dummyjson-19",
    name: "닭고기",
    priceKrw: 7900,
    imageUrl:
      "https://cdn.dummyjson.com/product-images/groceries/chicken-meat/thumbnail.webp",
    sourceId: 19,
    sourceUrl: "https://dummyjson.com/products/19",
  },
  {
    id: "dummyjson-20",
    name: "식용유",
    priceKrw: 5900,
    imageUrl:
      "https://cdn.dummyjson.com/product-images/groceries/cooking-oil/thumbnail.webp",
    sourceId: 20,
    sourceUrl: "https://dummyjson.com/products/20",
  },
  {
    id: "dummyjson-21",
    name: "오이",
    priceKrw: 1500,
    imageUrl:
      "https://cdn.dummyjson.com/product-images/groceries/cucumber/thumbnail.webp",
    sourceId: 21,
    sourceUrl: "https://dummyjson.com/products/21",
  },
  {
    id: "dummyjson-23",
    name: "달걀",
    priceKrw: 6900,
    imageUrl:
      "https://cdn.dummyjson.com/product-images/groceries/eggs/thumbnail.webp",
    sourceId: 23,
    sourceUrl: "https://dummyjson.com/products/23",
  },
  {
    id: "dummyjson-24",
    name: "생선 스테이크",
    priceKrw: 11900,
    imageUrl:
      "https://cdn.dummyjson.com/product-images/groceries/fish-steak/thumbnail.webp",
    sourceId: 24,
    sourceUrl: "https://dummyjson.com/products/24",
  },
  {
    id: "dummyjson-25",
    name: "피망",
    priceKrw: 1900,
    imageUrl:
      "https://cdn.dummyjson.com/product-images/groceries/green-bell-pepper/thumbnail.webp",
    sourceId: 25,
    sourceUrl: "https://dummyjson.com/products/25",
  },
  {
    id: "dummyjson-26",
    name: "풋고추",
    priceKrw: 2500,
    imageUrl:
      "https://cdn.dummyjson.com/product-images/groceries/green-chili-pepper/thumbnail.webp",
    sourceId: 26,
    sourceUrl: "https://dummyjson.com/products/26",
  },
  {
    id: "dummyjson-27",
    name: "꿀",
    priceKrw: 8900,
    imageUrl:
      "https://cdn.dummyjson.com/product-images/groceries/honey-jar/thumbnail.webp",
    sourceId: 27,
    sourceUrl: "https://dummyjson.com/products/27",
  },
];

export const seedUsers: readonly TestUser[] = [
  { id: "test-user-1", name: "테스트 사용자 A" },
  { id: "test-user-2", name: "테스트 사용자 B" },
  { id: "test-user-3", name: "테스트 사용자 C" },
];

export const seedCoupons: readonly Coupon[] = [
  { id: "fixed-3000", name: "3,000원 할인 쿠폰", kind: "fixed", amountKrw: 3000 },
  { id: "rate-10", name: "10% 할인 쿠폰", kind: "rate", rateBps: 1000 },
];

export const seedUserCoupons = [
  { userId: "test-user-2", couponId: "fixed-3000" },
  { userId: "test-user-2", couponId: "rate-10" },
  { userId: "test-user-3", couponId: "fixed-3000" },
  { userId: "test-user-3", couponId: "rate-10" },
] as const;
