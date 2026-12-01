-- Irreversible: fix mistakes with a new migration.

CREATE TABLE seller_applications (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  business_name TEXT NOT NULL
    CONSTRAINT seller_applications_business_name_check
    CHECK (business_name ~ '[^[:space:]]' AND char_length(business_name) <= 200),
  legal_name TEXT NOT NULL
    CONSTRAINT seller_applications_legal_name_check
    CHECK (legal_name ~ '[^[:space:]]' AND char_length(legal_name) <= 200),
  business_phone TEXT NOT NULL
    CONSTRAINT seller_applications_business_phone_check
    CHECK (business_phone ~ '^\+251[0-9]{9}$'),
  business_email TEXT NOT NULL
    CONSTRAINT seller_applications_business_email_check
    CHECK (business_email ~ '^[^[:space:]@]+@[^[:space:]@]+$' AND char_length(business_email) <= 254),
  physical_address TEXT NOT NULL
    CONSTRAINT seller_applications_physical_address_check
    CHECK (physical_address ~ '[^[:space:]]' AND char_length(physical_address) <= 300),
  tin_number TEXT NOT NULL
    CONSTRAINT seller_applications_tin_number_check
    CHECK (tin_number ~ '[^[:space:]]' AND char_length(tin_number) <= 50),
  license_number TEXT NOT NULL
    CONSTRAINT seller_applications_license_number_check
    CHECK (license_number ~ '[^[:space:]]' AND char_length(license_number) <= 50),
  status TEXT NOT NULL DEFAULT 'pending'
    CONSTRAINT seller_applications_status_check
    CHECK (status IN ('pending', 'approved', 'rejected')),
  rejection_reason TEXT
    CONSTRAINT seller_applications_rejection_reason_check
    CHECK (rejection_reason ~ '[^[:space:]]' AND char_length(rejection_reason) <= 500),
  reviewed_by BIGINT REFERENCES users (id) ON DELETE RESTRICT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- A pending application has no reviewer; a reviewed one has reviewer and time.
  CONSTRAINT seller_applications_review_check CHECK (
    (status = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL)
    OR (status <> 'pending' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
  ),
  CONSTRAINT seller_applications_reason_matches_status_check
    CHECK ((status = 'rejected') = (rejection_reason IS NOT NULL)),
  -- Target for the store foreign key, so a store cannot use another user's application.
  CONSTRAINT seller_applications_id_user_id_key UNIQUE (id, user_id)
);

-- One open or approved application per user. Rejected users may apply again.
CREATE UNIQUE INDEX seller_applications_one_open_per_user_key
  ON seller_applications (user_id) WHERE status IN ('pending', 'approved');
CREATE INDEX seller_applications_user_id_idx ON seller_applications (user_id);
CREATE INDEX seller_applications_reviewed_by_idx ON seller_applications (reviewed_by);
CREATE INDEX seller_applications_status_created_at_idx
  ON seller_applications (status, created_at);

CREATE TRIGGER seller_applications_set_updated_at BEFORE UPDATE ON seller_applications
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- A seller profile is the seller's store.
CREATE TABLE seller_profiles (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT NOT NULL
    CONSTRAINT seller_profiles_user_id_key UNIQUE
    REFERENCES users (id) ON DELETE RESTRICT,
  application_id BIGINT NOT NULL
    CONSTRAINT seller_profiles_application_id_key UNIQUE,
  store_name TEXT NOT NULL
    CONSTRAINT seller_profiles_store_name_check
    CHECK (store_name ~ '[^[:space:]]' AND char_length(store_name) <= 120),
  slug TEXT NOT NULL
    CONSTRAINT seller_profiles_slug_key UNIQUE
    CONSTRAINT seller_profiles_slug_check
    CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 140),
  description TEXT
    CONSTRAINT seller_profiles_description_check
    CHECK (description ~ '[^[:space:]]' AND char_length(description) <= 2000),
  public_phone TEXT NOT NULL
    CONSTRAINT seller_profiles_public_phone_check CHECK (public_phone ~ '^\+251[0-9]{9}$'),
  public_email TEXT
    CONSTRAINT seller_profiles_public_email_check
    CHECK (public_email ~ '^[^[:space:]@]+@[^[:space:]@]+$' AND char_length(public_email) <= 254),
  physical_address TEXT NOT NULL
    CONSTRAINT seller_profiles_physical_address_check
    CHECK (physical_address ~ '[^[:space:]]' AND char_length(physical_address) <= 300),
  legal_name TEXT NOT NULL
    CONSTRAINT seller_profiles_legal_name_check
    CHECK (legal_name ~ '[^[:space:]]' AND char_length(legal_name) <= 200),
  tin_number TEXT NOT NULL
    CONSTRAINT seller_profiles_tin_number_check
    CHECK (tin_number ~ '[^[:space:]]' AND char_length(tin_number) <= 50),
  license_number TEXT NOT NULL
    CONSTRAINT seller_profiles_license_number_check
    CHECK (license_number ~ '[^[:space:]]' AND char_length(license_number) <= 50),
  delivery_fee_santim BIGINT NOT NULL DEFAULT 0
    CONSTRAINT seller_profiles_delivery_fee_check
    CHECK (delivery_fee_santim BETWEEN 0 AND 10000000000),
  delivery_note TEXT
    CONSTRAINT seller_profiles_delivery_note_check
    CHECK (delivery_note ~ '[^[:space:]]' AND char_length(delivery_note) <= 500),
  status TEXT NOT NULL DEFAULT 'active'
    CONSTRAINT seller_profiles_status_check CHECK (status IN ('active', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT seller_profiles_application_owner_fkey FOREIGN KEY (application_id, user_id)
    REFERENCES seller_applications (id, user_id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX seller_profiles_store_name_lower_key ON seller_profiles (lower(store_name));
CREATE INDEX seller_profiles_status_idx ON seller_profiles (status);

CREATE TRIGGER seller_profiles_set_updated_at BEFORE UPDATE ON seller_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
