import type { Order, Product, TestUser } from "../server/commerce/models";

export type { TestUser };

export type PurchaseProduct = Pick<Product, "id" | "name" | "priceKrw" | "imageUrl">;

export type CartSummaryItem = {
  productId: string;
  name: string;
  unitPriceKrw: number;
  quantity: number;
  lineTotalKrw: number;
};

export type CartSummary = {
  items: CartSummaryItem[];
  subtotalKrw: number;
  shippingKrw: number;
  totalKrw: number;
};

export type PurchaseState = {
  user: TestUser;
  cart: CartSummary;
};

export type OrderReceipt = Pick<Order, "id" | "createdAt" | "totalKrw">;

export type PurchaseActionResult =
  | { ok: true; state: PurchaseState; order?: OrderReceipt }
  | { ok: false; message: string };

export type PurchaseActions = {
  selectUser: (userId: string) => Promise<PurchaseActionResult>;
  addItem: (productId: string, quantity?: number) => Promise<PurchaseActionResult>;
  setQuantity: (productId: string, quantity: number) => Promise<PurchaseActionResult>;
  removeItem: (productId: string) => Promise<PurchaseActionResult>;
  checkout: () => Promise<PurchaseActionResult>;
};
