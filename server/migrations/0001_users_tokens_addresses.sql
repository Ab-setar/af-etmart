-- Irreversible: fix mistakes with a new migration.

CREATE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TABLE users (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  full_name TEXT NOT NULL
    CONSTRAINT users_full_name_check
    CHECK (full_name ~ '[^[:space:]]' AND char_length(full_name) <= 120),
  email TEXT NOT NULL
    CONSTRAINT users_email_check
    CHECK (email ~ '^[^[:space:]@]+@[^[:space:]@]+$' AND char_length(email) <= 254),
  phone TEXT
    CONSTRAINT users_phone_key UNIQUE
    CONSTRAINT users_phone_check CHECK (phone ~ '^\+251[0-9]{9}$'),
  password_hash TEXT NOT NULL
    CONSTRAINT users_password_hash_check
    CHECK (password_hash ~ '[^[:space:]]' AND char_length(password_hash) <= 255),
  role TEXT NOT NULL DEFAULT 'customer'
    CONSTRAINT users_role_check CHECK (role IN ('customer', 'seller', 'admin')),
  status TEXT NOT NULL DEFAULT 'active'
    CONSTRAINT users_status_check CHECK (status IN ('active', 'suspended', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Email is unique regardless of upper or lower case.
CREATE UNIQUE INDEX users_email_lower_key ON users (lower(email));
CREATE INDEX users_role_status_idx ON users (role, status);

CREATE TRIGGER users_set_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE refresh_tokens (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  family_id UUID NOT NULL,
  token_hash TEXT NOT NULL
    CONSTRAINT refresh_tokens_token_hash_key UNIQUE
    CONSTRAINT refresh_tokens_token_hash_check
    CHECK (token_hash ~ '[^[:space:]]' AND char_length(token_hash) <= 128),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT refresh_tokens_expiry_check CHECK (expires_at > created_at)
);

CREATE INDEX refresh_tokens_user_id_idx ON refresh_tokens (user_id);
CREATE INDEX refresh_tokens_family_id_idx ON refresh_tokens (family_id);
CREATE INDEX refresh_tokens_expires_at_idx ON refresh_tokens (expires_at);

CREATE TABLE addresses (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  recipient_name TEXT NOT NULL
    CONSTRAINT addresses_recipient_name_check
    CHECK (recipient_name ~ '[^[:space:]]' AND char_length(recipient_name) <= 120),
  phone TEXT NOT NULL
    CONSTRAINT addresses_phone_check CHECK (phone ~ '^\+251[0-9]{9}$'),
  city TEXT NOT NULL
    CONSTRAINT addresses_city_check
    CHECK (city ~ '[^[:space:]]' AND char_length(city) <= 100),
  subcity TEXT
    CONSTRAINT addresses_subcity_check
    CHECK (subcity ~ '[^[:space:]]' AND char_length(subcity) <= 100),
  woreda TEXT
    CONSTRAINT addresses_woreda_check
    CHECK (woreda ~ '[^[:space:]]' AND char_length(woreda) <= 100),
  house_number TEXT
    CONSTRAINT addresses_house_number_check
    CHECK (house_number ~ '[^[:space:]]' AND char_length(house_number) <= 50),
  landmark TEXT NOT NULL
    CONSTRAINT addresses_landmark_check
    CHECK (landmark ~ '[^[:space:]]' AND char_length(landmark) <= 300),
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX addresses_user_id_idx ON addresses (user_id);
CREATE UNIQUE INDEX addresses_one_default_per_user_key ON addresses (user_id) WHERE is_default;

CREATE TRIGGER addresses_set_updated_at BEFORE UPDATE ON addresses
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
