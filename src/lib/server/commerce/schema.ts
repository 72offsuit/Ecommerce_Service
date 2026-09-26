import { MAX_ITEM_QUANTITY, MIN_ITEM_QUANTITY } from "./quantity.ts";
import { CUSTOMER_ID_CHECK } from "./customer-id.ts";

export const schema = `
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    customer_id TEXT NOT NULL CHECK (${CUSTOMER_ID_CHECK}),
    signup_date TEXT
  ) STRICT;

  CREATE TABLE IF NOT EXISTS browser_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE REFERENCES users(id)
  ) STRICT;

  CREATE TABLE IF NOT EXISTS customer_id_sequence (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    last_value INTEGER NOT NULL CHECK (last_value BETWEEN 0 AND 99999999)
  ) STRICT;

  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    price_krw INTEGER NOT NULL CHECK (price_krw BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER}),
    image_url TEXT NOT NULL,
    source_id INTEGER NOT NULL UNIQUE,
    source_url TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('fresh_food', 'meal_solution', 'dairy', 'beverage', 'household')),
    unit_cost_krw INTEGER NOT NULL CHECK (unit_cost_krw BETWEEN 0 AND price_krw),
    active_status INTEGER NOT NULL CHECK (active_status IN (0, 1))
  ) STRICT;

  CREATE TABLE IF NOT EXISTS cart_items (
    user_id TEXT NOT NULL REFERENCES users(id),
    product_id TEXT NOT NULL REFERENCES products(id),
    quantity INTEGER NOT NULL CHECK (quantity BETWEEN ${MIN_ITEM_QUANTITY} AND ${MAX_ITEM_QUANTITY}),
    PRIMARY KEY (user_id, product_id)
  ) STRICT;

  CREATE TABLE IF NOT EXISTS coupons (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('fixed', 'rate')),
    amount_krw INTEGER CHECK (amount_krw BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER}),
    rate_bps INTEGER CHECK (rate_bps BETWEEN 1 AND 10000),
    minimum_order_amount_krw INTEGER NOT NULL DEFAULT 0
      CHECK (minimum_order_amount_krw BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER}),
    valid_from TEXT,
    valid_to TEXT,
    CHECK (valid_from IS NULL OR valid_to IS NULL OR valid_from < valid_to),
    CHECK (
      (kind = 'fixed' AND amount_krw IS NOT NULL AND rate_bps IS NULL)
      OR (kind = 'rate' AND amount_krw IS NULL AND rate_bps IS NOT NULL)
    )
  ) STRICT;

  CREATE TABLE IF NOT EXISTS marketing_campaigns (
    id TEXT PRIMARY KEY,
    coupon_id TEXT UNIQUE REFERENCES coupons(id),
    name TEXT NOT NULL,
    created_at TEXT NOT NULL
  ) STRICT;

  CREATE TABLE IF NOT EXISTS marketing_cost_entries (
    id TEXT PRIMARY KEY,
    campaign_id TEXT NOT NULL REFERENCES marketing_campaigns(id),
    kind TEXT NOT NULL CHECK (kind IN ('campaign_fixed', 'message_sent')),
    source_id TEXT NOT NULL,
    amount_krw INTEGER NOT NULL CHECK (amount_krw BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER}),
    policy_version TEXT NOT NULL,
    occurred_at TEXT NOT NULL,
    UNIQUE (kind, source_id),
    CHECK (kind != 'campaign_fixed' OR source_id = campaign_id)
  ) STRICT;

  CREATE INDEX IF NOT EXISTS marketing_cost_entries_by_campaign
    ON marketing_cost_entries(campaign_id, occurred_at);

  CREATE TABLE IF NOT EXISTS user_coupons (
    user_id TEXT NOT NULL REFERENCES users(id),
    coupon_id TEXT NOT NULL REFERENCES coupons(id),
    PRIMARY KEY (user_id, coupon_id)
  ) STRICT;

  CREATE TABLE IF NOT EXISTS cart_coupons (
    user_id TEXT PRIMARY KEY,
    coupon_id TEXT NOT NULL,
    FOREIGN KEY (user_id, coupon_id) REFERENCES user_coupons(user_id, coupon_id)
  ) STRICT;

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL,
    subtotal_krw INTEGER CHECK (subtotal_krw BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER}),
    discount_krw INTEGER CHECK (discount_krw BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER}),
    shipping_krw INTEGER CHECK (shipping_krw BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER}),
    total_krw INTEGER NOT NULL CHECK (total_krw BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER})
  ) STRICT;

  CREATE INDEX IF NOT EXISTS orders_by_user ON orders(user_id);

  CREATE TABLE IF NOT EXISTS order_items (
    order_id TEXT NOT NULL REFERENCES orders(id),
    product_id TEXT NOT NULL REFERENCES products(id),
    name TEXT NOT NULL,
    unit_price_krw INTEGER NOT NULL CHECK (unit_price_krw BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER}),
    unit_cost_krw INTEGER NOT NULL CHECK (unit_cost_krw BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER}),
    quantity INTEGER NOT NULL CHECK (quantity BETWEEN ${MIN_ITEM_QUANTITY} AND ${MAX_ITEM_QUANTITY}),
    PRIMARY KEY (order_id, product_id)
  ) STRICT;

  CREATE TABLE IF NOT EXISTS repurchase_reminder_deliveries (
    id TEXT PRIMARY KEY,
    campaign_id TEXT NOT NULL REFERENCES marketing_campaigns(id),
    customer_id TEXT NOT NULL,
    last_order_id TEXT NOT NULL REFERENCES orders(id),
    average_cycle_ms INTEGER NOT NULL CHECK (average_cycle_ms > 0),
    recommended_at TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('sent', 'failed')),
    attempted_at TEXT NOT NULL,
    sent_at TEXT,
    failure_reason TEXT,
    CHECK (
      (status = 'sent' AND sent_at IS NOT NULL AND failure_reason IS NULL)
      OR (status = 'failed' AND sent_at IS NULL AND failure_reason IS NOT NULL)
    )
  ) STRICT;

  CREATE TABLE IF NOT EXISTS repurchase_reminder_reads (
    delivery_id TEXT PRIMARY KEY REFERENCES repurchase_reminder_deliveries(id),
    read_at TEXT NOT NULL
  ) STRICT;

  CREATE INDEX IF NOT EXISTS repurchase_reminder_deliveries_by_customer
    ON repurchase_reminder_deliveries(customer_id, attempted_at);

  CREATE UNIQUE INDEX IF NOT EXISTS repurchase_reminder_deliveries_unique_sent
    ON repurchase_reminder_deliveries(campaign_id, customer_id, last_order_id)
    WHERE status = 'sent';

  CREATE TABLE IF NOT EXISTS order_shipping_snapshots (
    order_id TEXT PRIMARY KEY REFERENCES orders(id),
    fee_krw INTEGER NOT NULL CHECK (fee_krw BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER}),
    free_shipping_threshold_krw INTEGER NOT NULL CHECK (free_shipping_threshold_krw BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER}),
    qualification_basis TEXT NOT NULL CHECK (qualification_basis = 'subtotal_before_discount')
  ) STRICT;

  CREATE TABLE IF NOT EXISTS order_coupon_snapshots (
    order_id TEXT PRIMARY KEY REFERENCES orders(id),
    coupon_id TEXT NOT NULL,
    name TEXT NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('fixed', 'rate')),
    amount_krw INTEGER CHECK (amount_krw BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER}),
    rate_bps INTEGER CHECK (rate_bps BETWEEN 1 AND 10000),
    subtotal_krw INTEGER NOT NULL CHECK (subtotal_krw BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER}),
    discount_krw INTEGER NOT NULL CHECK (discount_krw BETWEEN 1 AND ${Number.MAX_SAFE_INTEGER}),
    minimum_order_amount_krw INTEGER CHECK (minimum_order_amount_krw BETWEEN 0 AND ${Number.MAX_SAFE_INTEGER}),
    valid_from TEXT,
    valid_to TEXT,
    qualification_basis TEXT CHECK (qualification_basis IS NULL OR qualification_basis = 'subtotal_before_discount'),
    CHECK (
      (kind = 'fixed' AND amount_krw IS NOT NULL AND rate_bps IS NULL)
      OR (kind = 'rate' AND amount_krw IS NULL AND rate_bps IS NOT NULL)
    )
  ) STRICT;
`;
