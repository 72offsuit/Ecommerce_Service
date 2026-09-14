export const PRODUCT_CATEGORIES = [
  "fresh_food",
  "meal_solution",
  "dairy",
  "beverage",
  "household",
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const PRODUCT_CATEGORY_LABELS: Record<ProductCategory, string> = {
  fresh_food: "신선식품",
  meal_solution: "간편식",
  dairy: "유제품",
  beverage: "음료",
  household: "생활용품",
};
