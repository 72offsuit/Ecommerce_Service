import type { ProductCategory } from "../../commerce/product-category.ts";
import type { Product } from "./models.ts";
import type { NewCustomer } from "./customers.ts";

type SeedProduct = Omit<Product, "category" | "unitCostKrw"> & {
  category: ProductCategory;
};

function product(
  sourceId: number,
  slug: string,
  name: string,
  priceKrw: number,
  category: ProductCategory,
  activeStatus = true,
): SeedProduct {
  return {
    id: `dummyjson-${sourceId}`,
    name,
    priceKrw,
    imageUrl: `https://cdn.dummyjson.com/product-images/${slug}/thumbnail.webp`,
    sourceId,
    sourceUrl: `https://dummyjson.com/products/${sourceId}`,
    category,
    activeStatus,
  };
}

export const seedProducts: readonly SeedProduct[] = [
  product(16, "groceries/apple", "사과", 3900, "fresh_food"),
  product(17, "groceries/beef-steak", "소고기 스테이크", 15900, "fresh_food"),
  product(19, "groceries/chicken-meat", "닭고기", 7900, "fresh_food"),
  product(21, "groceries/cucumber", "오이", 1500, "fresh_food"),
  product(24, "groceries/fish-steak", "생선 스테이크", 11900, "fresh_food"),
  product(25, "groceries/green-bell-pepper", "피망", 1900, "fresh_food"),
  product(26, "groceries/green-chili-pepper", "풋고추", 2500, "fresh_food"),
  product(35, "groceries/potatoes", "감자", 4900, "fresh_food"),

  product(20, "groceries/cooking-oil", "식용유", 5900, "meal_solution"),
  product(27, "groceries/honey-jar", "꿀", 8900, "meal_solution"),
  product(37, "groceries/red-onions", "적양파", 3900, "meal_solution"),
  product(38, "groceries/rice", "쌀", 12900, "meal_solution"),
  product(51, "kitchen-accessories/boxed-blender", "블렌더", 49900, "meal_solution"),
  product(65, "kitchen-accessories/lunch-box", "도시락통", 9900, "meal_solution"),
  product(66, "kitchen-accessories/microwave-oven", "전자레인지", 129000, "meal_solution"),
  product(68, "kitchen-accessories/pan", "프라이팬", 29900, "meal_solution"),

  product(23, "groceries/eggs", "달걀", 6900, "dairy"),
  product(28, "groceries/ice-cream", "아이스크림", 7900, "dairy"),
  product(32, "groceries/milk", "우유", 3500, "dairy"),
  product(36, "groceries/protein-powder", "단백질 파우더", 24900, "dairy"),
  product(30, "groceries/kiwi", "키위 요거트", 4500, "dairy"),
  product(31, "groceries/lemon", "레몬 요거트", 4200, "dairy"),
  product(33, "groceries/mulberry", "오디 요거트", 5500, "dairy"),
  product(40, "groceries/strawberry", "딸기 요거트", 4900, "dairy"),

  product(29, "groceries/juice", "과일 주스", 4500, "beverage"),
  product(34, "groceries/nescafe-coffee", "인스턴트 커피", 8900, "beverage"),
  product(39, "groceries/soft-drinks", "탄산음료", 2500, "beverage"),
  product(42, "groceries/water", "생수", 1200, "beverage"),
  product(49, "kitchen-accessories/black-aluminium-cup", "알루미늄 컵", 6900, "beverage"),
  product(54, "kitchen-accessories/citrus-squeezer-yellow", "시트러스 스퀴저", 7900, "beverage"),
  product(59, "kitchen-accessories/glass", "유리컵", 3900, "beverage"),
  product(67, "kitchen-accessories/mug-tree-stand", "머그컵 거치대", 9900, "beverage"),

  product(18, "groceries/cat-food", "고양이 사료", 7900, "household"),
  product(22, "groceries/dog-food", "강아지 사료", 8900, "household"),
  product(41, "groceries/tissue-paper-box", "미용 티슈", 4900, "household"),
  product(44, "home-decoration/family-tree-photo-frame", "패밀리 포토 프레임", 15900, "household"),
  product(45, "home-decoration/house-showpiece-plant", "인테리어 조화", 12900, "household"),
  product(118, "skin-care/attitude-super-leaves-hand-soap", "핸드워시", 6900, "household"),
  product(119, "skin-care/olay-ultra-moisture-shea-butter-body-wash", "바디워시", 9900, "household"),
  product(120, "skin-care/vaseline-men-body-and-face-lotion", "바디 로션", 11900, "household"),
  product(43, "home-decoration/decoration-swing", "인테리어 그네 장식", 25900, "household", false),
];

export const seedUsers: readonly NewCustomer[] = [
  { id: "test-user-1", name: "테스트 사용자 A", signupDate: "2026-01-01T00:00:00.000+09:00" },
  { id: "test-user-2", name: "테스트 사용자 B", signupDate: "2026-02-01T00:00:00.000+09:00" },
  { id: "test-user-3", name: "테스트 사용자 C", signupDate: "2026-03-01T00:00:00.000+09:00" },
];

export const seedCoupons = [
  { id: "fixed-3000", name: "3,000원 할인 쿠폰", kind: "fixed", amountKrw: 3000, minimumOrderAmountKrw: 30000 },
  { id: "fixed-7000", name: "7,000원 할인 쿠폰", kind: "fixed", amountKrw: 7000, minimumOrderAmountKrw: 50000, validityDays: 14 },
  { id: "rate-10", name: "10% 할인 쿠폰", kind: "rate", rateBps: 1000, minimumOrderAmountKrw: 0 },
] as const;

export const seedUserCoupons = [
  { userId: "test-user-2", couponId: "fixed-3000" },
  { userId: "test-user-2", couponId: "rate-10" },
  { userId: "test-user-3", couponId: "fixed-3000" },
  { userId: "test-user-3", couponId: "fixed-7000" },
  { userId: "test-user-3", couponId: "rate-10" },
] as const;
