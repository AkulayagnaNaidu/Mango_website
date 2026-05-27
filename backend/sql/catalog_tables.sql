-- Catalog tables for admin-managed products, coupons, locations, and settings.
-- Applied automatically via: npm run db:push && npm run db:seed

CREATE TABLE IF NOT EXISTS products (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  tag VARCHAR(64),
  rating DOUBLE PRECISION DEFAULT 4.5,
  reviews INTEGER DEFAULT 0,
  description TEXT,
  image VARCHAR(512) NOT NULL,
  gallery JSONB DEFAULT '[]',
  original_price INTEGER,
  discount INTEGER,
  weights JSONB NOT NULL,
  default_weight INTEGER DEFAULT 0,
  pieces_note TEXT,
  origin VARCHAR(120),
  season VARCHAR(120),
  shelf_life VARCHAR(120),
  storage VARCHAR(120),
  certification VARCHAR(120),
  active BOOLEAN DEFAULT true,
  sort_order INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coupons (
  id TEXT PRIMARY KEY,
  code VARCHAR(32) UNIQUE NOT NULL,
  type VARCHAR(16) NOT NULL,
  value INTEGER NOT NULL,
  min_subtotal INTEGER,
  active BOOLEAN DEFAULT true,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS delivery_locations (
  id VARCHAR(64) PRIMARY KEY,
  city VARCHAR(120) NOT NULL,
  state VARCHAR(120) NOT NULL,
  country VARCHAR(120) NOT NULL,
  region VARCHAR(32) NOT NULL,
  group_name VARCHAR(120) NOT NULL,
  pin_label VARCHAR(64),
  active BOOLEAN DEFAULT true,
  sort_order INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS site_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  free_shipping_min INTEGER DEFAULT 1999,
  shipping_fee INTEGER DEFAULT 99,
  top_banner TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
