-- Irreversible: fix mistakes with a new migration.

-- Rows in history tables are permanent.
CREATE FUNCTION forbid_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% rows cannot be changed or deleted', TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TABLE orders (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_number TEXT NOT NULL
    CONSTRAINT orders_order_number_key UNIQUE
    CONSTRAINT orders_order_number_check
    CHECK (order_number ~ '[^[:space:]]' AND char_length(order_number) <= 32),
  customer_id BIGINT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  -- Address snapshot: later address edits must not change past orders.
  recipient_name TEXT NOT NULL
    CONSTRAINT orders_recipient_name_check
    CHECK (recipient_name ~ '[^[:space:]]' AND char_length(recipient_name) <= 120),
  phone TEXT NOT NULL CONSTRAINT orders_phone_check CHECK (phone ~ '^\+251[0-9]{9}$'),
  city TEXT NOT NULL
    CONSTRAINT orders_city_check CHECK (city ~ '[^[:space:]]' AND char_length(city) <= 100),
  subcity TEXT CONSTRAINT orders_subcity_check CHECK (char_length(subcity) <= 100),
  woreda TEXT CONSTRAINT orders_woreda_check CHECK (char_length(woreda) <= 100),
  house_number TEXT CONSTRAINT orders_house_number_check CHECK (char_length(house_number) <= 50),
  landmark TEXT NOT NULL
    CONSTRAINT orders_landmark_check
    CHECK (landmark ~ '[^[:space:]]' AND char_length(landmark) <= 300),
  payment_method TEXT NOT NULL DEFAULT 'cod'
    CONSTRAINT orders_payment_method_check CHECK (payment_method = 'cod'),
  items_total_santim BIGINT NOT NULL
    CONSTRAINT orders_items_total_check CHECK (items_total_santim > 0),
  delivery_total_santim BIGINT NOT NULL
    CONSTRAINT orders_delivery_total_check CHECK (delivery_total_santim >= 0),
  total_santim BIGINT NOT NULL,
  idempotency_key UUID NOT NULL,
  request_hash TEXT NOT NULL
    CONSTRAINT orders_request_hash_check
    CHECK (request_hash ~ '[^[:space:]]' AND char_length(request_hash) <= 128),
  placed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT orders_total_check
    CHECK (total_santim = items_total_santim + delivery_total_santim),
  CONSTRAINT orders_idempotency_key UNIQUE (customer_id, idempotency_key)
);
CREATE INDEX orders_customer_placed_idx ON orders (customer_id, placed_at DESC);
CREATE INDEX orders_placed_at_idx ON orders (placed_at);
CREATE TRIGGER orders_set_updated_at BEFORE UPDATE ON orders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE seller_orders (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES orders (id) ON DELETE RESTRICT,
  seller_id BIGINT NOT NULL REFERENCES seller_profiles (id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'pending'
    CONSTRAINT seller_orders_status_check CHECK (status IN (
      'pending', 'confirmed', 'dispatched', 'delivery_failed',
      'delivered', 'rejected', 'cancelled')),
  subtotal_santim BIGINT NOT NULL
    CONSTRAINT seller_orders_subtotal_check CHECK (subtotal_santim > 0),
  delivery_fee_santim BIGINT NOT NULL
    CONSTRAINT seller_orders_delivery_fee_check CHECK (delivery_fee_santim >= 0),
  total_santim BIGINT NOT NULL,
  status_reason TEXT
    CONSTRAINT seller_orders_status_reason_check
    CHECK (status_reason ~ '[^[:space:]]' AND char_length(status_reason) <= 500),
  delivered_at TIMESTAMPTZ,
  cash_collected_at TIMESTAMPTZ,
  cash_recorded_by BIGINT REFERENCES users (id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT seller_orders_total_check
    CHECK (total_santim = subtotal_santim + delivery_fee_santim),
  CONSTRAINT seller_orders_delivered_check
    CHECK ((status = 'delivered') = (delivered_at IS NOT NULL)),
  CONSTRAINT seller_orders_rejected_reason_check
    CHECK (status <> 'rejected' OR status_reason IS NOT NULL),
  CONSTRAINT seller_orders_cash_check CHECK (
    (cash_collected_at IS NULL) = (cash_recorded_by IS NULL)
    AND (cash_collected_at IS NULL OR status = 'delivered')),
  CONSTRAINT seller_orders_order_seller_key UNIQUE (order_id, seller_id),
  CONSTRAINT seller_orders_id_seller_id_key UNIQUE (id, seller_id)
);
CREATE INDEX seller_orders_seller_status_idx
  ON seller_orders (seller_id, status, created_at DESC);
CREATE INDEX seller_orders_status_created_idx ON seller_orders (status, created_at);
CREATE INDEX seller_orders_cash_recorded_by_idx ON seller_orders (cash_recorded_by);
CREATE TRIGGER seller_orders_set_updated_at BEFORE UPDATE ON seller_orders
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE order_items (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  seller_order_id BIGINT NOT NULL,
  seller_id BIGINT NOT NULL,
  product_id BIGINT NOT NULL,
  -- Name and price as they were when the order was placed.
  product_name TEXT NOT NULL
    CONSTRAINT order_items_product_name_check
    CHECK (product_name ~ '[^[:space:]]' AND char_length(product_name) <= 200),
  unit_price_santim BIGINT NOT NULL
    CONSTRAINT order_items_unit_price_check
    CHECK (unit_price_santim BETWEEN 1 AND 10000000000),
  quantity INTEGER NOT NULL
    CONSTRAINT order_items_quantity_check CHECK (quantity BETWEEN 1 AND 99),
  line_total_santim BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT order_items_line_total_check
    CHECK (line_total_santim = unit_price_santim * quantity),
  CONSTRAINT order_items_seller_order_fkey FOREIGN KEY (seller_order_id, seller_id)
    REFERENCES seller_orders (id, seller_id) ON DELETE RESTRICT,
  CONSTRAINT order_items_product_fkey FOREIGN KEY (product_id, seller_id)
    REFERENCES products (id, seller_id) ON DELETE RESTRICT,
  CONSTRAINT order_items_order_product_key UNIQUE (seller_order_id, product_id)
);
CREATE INDEX order_items_product_id_idx ON order_items (product_id);
CREATE TRIGGER order_items_permanent BEFORE UPDATE OR DELETE ON order_items
  FOR EACH ROW EXECUTE FUNCTION forbid_change();

CREATE TABLE order_status_history (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  seller_order_id BIGINT NOT NULL REFERENCES seller_orders (id) ON DELETE RESTRICT,
  from_status TEXT
    CONSTRAINT order_status_history_from_check CHECK (from_status IN (
      'pending', 'confirmed', 'dispatched', 'delivery_failed',
      'delivered', 'rejected', 'cancelled')),
  to_status TEXT NOT NULL
    CONSTRAINT order_status_history_to_check CHECK (to_status IN (
      'pending', 'confirmed', 'dispatched', 'delivery_failed',
      'delivered', 'rejected', 'cancelled')),
  changed_by BIGINT REFERENCES users (id) ON DELETE RESTRICT,
  note TEXT
    CONSTRAINT order_status_history_note_check
    CHECK (note ~ '[^[:space:]]' AND char_length(note) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX order_status_history_order_idx
  ON order_status_history (seller_order_id, created_at);
CREATE INDEX order_status_history_changed_by_idx ON order_status_history (changed_by);
CREATE TRIGGER order_status_history_permanent
  BEFORE UPDATE OR DELETE ON order_status_history
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
