-- Optional hardening: a restricted database user for the running API.
-- Run once as the database owner (the migration user). Replace the password first.
-- The app user can read and write rows but cannot change the schema.

CREATE ROLE af_etmart_app LOGIN PASSWORD 'REPLACE_WITH_A_LONG_RANDOM_PASSWORD';
GRANT CONNECT ON DATABASE af_etmart TO af_etmart_app;
GRANT USAGE ON SCHEMA public TO af_etmart_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO af_etmart_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO af_etmart_app;

-- Tables and sequences created by future migrations get the same rights.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO af_etmart_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO af_etmart_app;
