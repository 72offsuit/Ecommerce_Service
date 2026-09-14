import type { ProductCategory } from "../../commerce/product-category";

export type Product = {
  id: string;
  name: string;
  priceKrw: number;
  imageUrl: string;
  sourceId: number;
  sourceUrl: string;
  category: ProductCategory | null;
  unitCostKrw: number | null;
  activeStatus: boolean;
};

export type TestUser = {
  id: string;
  name: string;
};

export type CartItem = {
  userId: string;
  productId: string;
  quantity: number;
};

export type Coupon =
  | { id: string; name: string; kind: "fixed"; amountKrw: number }
  | { id: string; name: string; kind: "rate"; rateBps: number };

export type OrderItem = {
  productId: string;
  name: string;
  unitPriceKrw: number;
  quantity: number;
};

export type ShippingPolicy = {
  feeKrw: number;
  freeShippingThresholdKrw: number;
  qualificationBasis: "subtotal_before_discount";
};

export type NewOrder = {
  userId: string;
  subtotalKrw: number;
  discountKrw: number;
  shippingKrw: number;
  shippingPolicy: ShippingPolicy;
  totalKrw: number;
  coupon: Coupon | null;
  items: OrderItem[];
};

type OrderDetails = Omit<NewOrder, "subtotalKrw" | "discountKrw" | "shippingKrw" | "shippingPolicy"> & {
  shippingPolicy: ShippingPolicy | null;
  id: string;
  createdAt: string;
};

export type Order = OrderDetails & (
  | { subtotalKrw: number; discountKrw: number; shippingKrw: number }
  | { subtotalKrw: null; discountKrw: null; shippingKrw: null }
);
