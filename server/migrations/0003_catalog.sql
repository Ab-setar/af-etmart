-- Irreversible: fix mistakes with a new migration.

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;

CREATE TABLE categories (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL
    CONSTRAINT categories_name_check CHECK (name ~ '[^[:space:]]' AND char_length(name) <= 80),
  slug TEXT NOT NULL
    CONSTRAINT categories_slug_key UNIQUE
    CONSTRAINT categories_slug_check
    CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 100),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX categories_name_lower_key ON categories (lower(name));
CREATE TRIGGER categories_set_updated_at BEFORE UPDATE ON categories
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE products (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  seller_id BIGINT NOT NULL REFERENCES seller_profiles (id) ON DELETE RESTRICT,
  category_id BIGINT NOT NULL REFERENCES categories (id) ON DELETE RESTRICT,
  name TEXT NOT NULL
    CONSTRAINT products_name_check
    CHECK (name ~ '[^[:space:]]' AND char_length(name) BETWEEN 2 AND 200),
  slug TEXT NOT NULL
    CONSTRAINT products_slug_key UNIQUE
    CONSTRAINT products_slug_check
    CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 220),
  description TEXT NOT NULL
    CONSTRAINT products_description_check
    CHECK (description ~ '[^[:space:]]' AND char_length(description) <= 5000),
  price_santim BIGINT NOT NULL
    CONSTRAINT products_price_check CHECK (price_santim BETWEEN 1 AND 10000000000),
  stock_quantity INTEGER NOT NULL DEFAULT 0
    CONSTRAINT products_stock_check CHECK (stock_quantity BETWEEN 0 AND 1000000),
  status TEXT NOT NULL DEFAULT 'draft'
    CONSTRAINT products_status_check
    CHECK (status IN ('draft', 'active', 'suspended', 'archived')),
  moderation_reason TEXT
    CONSTRAINT products_moderation_reason_check
    CHECK (moderation_reason ~ '[^[:space:]]' AND char_length(moderation_reason) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT products_suspended_reason_check
    CHECK (status <> 'suspended' OR moderation_reason IS NOT NULL),
  -- Target for order items, so an item cannot mix up sellers.
  CONSTRAINT products_id_seller_id_key UNIQUE (id, seller_id)
);
CREATE INDEX products_seller_status_idx ON products (seller_id, status);
CREATE INDEX products_category_id_idx ON products (category_id);
CREATE INDEX products_active_category_idx
  ON products (category_id, created_at DESC, id) WHERE status = 'active';
CREATE INDEX products_active_newest_idx
  ON products (created_at DESC, id) WHERE status = 'active';
CREATE INDEX products_active_price_idx
  ON products (price_santim, id) WHERE status = 'active';
CREATE INDEX products_name_search_idx ON products USING gin (name public.gin_trgm_ops);
CREATE TRIGGER products_set_updated_at BEFORE UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE product_images (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id BIGINT NOT NULL REFERENCES products (id) ON DELETE CASCADE,
  storage_key TEXT NOT NULL
    CONSTRAINT product_images_storage_key_key UNIQUE
    CONSTRAINT product_images_storage_key_check
    CHECK (storage_key ~ '[^[:space:]]' AND char_length(storage_key) <= 500),
  alt_text TEXT
    CONSTRAINT product_images_alt_text_check
    CHECK (alt_text ~ '[^[:space:]]' AND char_length(alt_text) <= 200),
  sort_order INTEGER NOT NULL DEFAULT 0
    CONSTRAINT product_images_sort_order_check CHECK (sort_order >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Deferrable, so two images can swap positions.
  CONSTRAINT product_images_position_key UNIQUE (product_id, sort_order)
    DEFERRABLE INITIALLY IMMEDIATE
);
