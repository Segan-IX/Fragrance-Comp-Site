-- A history of every status change
CREATE TABLE audit_logs (
    id          INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    perfume_id  INT NOT NULL REFERENCES perfumes(id),
    field       TEXT NOT NULL,
    old_value   TEXT NOT NULL,
    new_value   TEXT NOT NULL,
    reason      TEXT NOT NULL,
    changed_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
