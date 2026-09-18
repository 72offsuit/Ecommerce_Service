import type { Coupon, Order, Product, ShippingPolicy, Customer } from "../server/commerce/models";

export type { Coupon };

export type CustomerSummary = Pick<Customer, "id" | "name">;

export type PurchaseProduct = Pick<Product, "id" | "name" | "priceKrw" | "imageUrl"> & {
  category: NonNullable<Product["category"]>;
};

export type CartSummaryItem = {
  productId: string;
  name: string;
  unitPriceKrw: number;
  quantity: number;
  lineTotalKrw: number;
  activeStatus: boolean;
};

export type CouponOption = {
  coupon: Coupon;
  applicable: boolean;
  unavailableReason?: string;
  missingAmountKrw?: number;
};

export type SelectedCoupon = CouponOption;

export type CartSummary = {
  items: CartSummaryItem[];
  subtotalKrw: number;
  discountKrw: number;
  shippingKrw: number;
  shippingPolicy: ShippingPolicy;
  freeShippingRemainingKrw: number;
  totalKrw: number;
  selectedCoupon: SelectedCoupon | null;
};

export type PurchaseState = {
  user: CustomerSummary;
  coupons: CouponOption[];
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
  setCoupon: (couponId: string | null) => Promise<PurchaseActionResult>;
  checkout: () => Promise<PurchaseActionResult>;
};
