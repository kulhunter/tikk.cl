CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  amount INTEGER NOT NULL,
  email TEXT NOT NULL,
  payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  flow_token TEXT UNIQUE,
  gift_id TEXT UNIQUE,
  created_at TEXT NOT NULL,
  paid_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_orders_flow_token ON orders(flow_token);
CREATE INDEX IF NOT EXISTS idx_orders_gift_id ON orders(gift_id);