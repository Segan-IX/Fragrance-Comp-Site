-- Room for the second data source (Fragrantica dataset). Safe to run again.
BEGIN;

ALTER TABLE perfumes ALTER COLUMN concentration DROP NOT NULL;
ALTER TABLE brands ADD COLUMN IF NOT EXISTS added_by INT REFERENCES sources(id);
ALTER TABLE notes ADD COLUMN IF NOT EXISTS added_by INT REFERENCES sources(id);
ALTER TABLE perfumers ADD COLUMN IF NOT EXISTS added_by INT REFERENCES sources(id);
ALTER TABLE perfume_perfumers ADD COLUMN IF NOT EXISTS added_by INT REFERENCES sources(id);

-- Kept apart from the perfumes table so it can be removed without touching Scento's facts
CREATE TABLE IF NOT EXISTS extra_details (
    perfume_id   INT PRIMARY KEY REFERENCES perfumes(id),
    source_id    INT NOT NULL REFERENCES sources(id),
    gender       TEXT CHECK (gender IN ('women', 'men', 'unisex')),
    release_year INT
);

CREATE TABLE IF NOT EXISTS perfume_accords (
    perfume_id INT NOT NULL REFERENCES perfumes(id),
    accord     TEXT NOT NULL,
    rank       INT NOT NULL,
    PRIMARY KEY (perfume_id, accord)
);

COMMIT;
