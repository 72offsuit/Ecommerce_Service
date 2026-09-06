export type Product = {
  id: string;
  name: string;
  priceKrw: number;
  imageUrl: string;
  sourceId: number;
  sourceUrl: string;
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

export type OrderItem = {
  productId: string;
  name: string;
  unitPriceKrw: number;
  quantity: number;
};

export type NewOrder = {
  userId: string;
  totalKrw: number;
  items: OrderItem[];
};

export type Order = NewOrder & {
  id: string;
  createdAt: string;
};
