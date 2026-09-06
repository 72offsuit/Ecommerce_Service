import { MAX_ITEM_QUANTITY, MIN_ITEM_QUANTITY } from "./quantity.ts";

export const schema = `
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL
  ) STRICT;

  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    price_krw INTEGER NOT NULL CHECK (price_krw BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER}),
    image_url TEXT NOT NULL,
    source_id INTEGER NOT NULL UNIQUE,
    source_url TEXT NOT NULL
  ) STRICT;

  CREATE TABLE IF NOT EXISTS cart_items (
    user_id TEXT NOT NULL REFERENCES users(id),
    product_id TEXT NOT NULL REFERENCES products(id),
    quantity INTEGER NOT NULL CHECK (quantity BETWEEN ${MIN_ITEM_QUANTITY} AND ${MAX_ITEM_QUANTITY}),
    PRIMARY KEY (user_id, product_id)
  ) STRICT;

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    total_krw INTEGER NOT NULL CHECK (total_krw BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER})
  ) STRICT;

  CREATE INDEX IF NOT EXISTS orders_by_user ON orders(user_id);

  CREATE TABLE IF NOT EXISTS order_items (
    order_id TEXT NOT NULL REFERENCES orders(id),
    product_id TEXT NOT NULL REFERENCES products(id),
    name TEXT NOT NULL,
    unit_price_krw INTEGER NOT NULL CHECK (unit_price_krw BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER}),
    quantity INTEGER NOT NULL CHECK (quantity BETWEEN ${MIN_ITEM_QUANTITY} AND ${MAX_ITEM_QUANTITY}),
    PRIMARY KEY (order_id, product_id)
  ) STRICT;
`;
