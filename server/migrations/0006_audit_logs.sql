-- Irreversible: fix mistakes with a new migration.

CREATE TABLE audit_logs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id BIGINT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  action TEXT NOT NULL
    CONSTRAINT audit_logs_action_check
    CHECK (action ~ '^[a-z_]+(\.[a-z_]+)*$' AND char_length(action) <= 100),
  target_type TEXT NOT NULL
    CONSTRAINT audit_logs_target_type_check
    CHECK (target_type ~ '^[a-z_]+$' AND char_length(target_type) <= 50),
  target_id BIGINT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'
    CONSTRAINT audit_logs_details_check CHECK (jsonb_typeof(details) = 'object'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_target_idx ON audit_logs (target_type, target_id, created_at);
CREATE INDEX audit_logs_actor_idx ON audit_logs (actor_id, created_at);
CREATE TRIGGER audit_logs_permanent BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
