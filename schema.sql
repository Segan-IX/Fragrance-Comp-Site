CREATE TABLE brands (
    id     INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name   TEXT NOT NULL UNIQUE
);

CREATE TABLE perfumes (
    id             INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    brand_id       INT NOT NULL REFERENCES brands(id),
    scento_id      TEXT UNIQUE,
    name           TEXT NOT NULL,
    concentration  TEXT NOT NULL,
    family         TEXT,
    release_year   INT,
    UNIQUE (brand_id, name, concentration)
);

CREATE TABLE formulations (
    id             INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    perfume_id     INT NOT NULL REFERENCES perfumes(id),
    version_label  TEXT NOT NULL DEFAULT 'Initial record',
    effective_from DATE,
    UNIQUE (perfume_id, version_label)
);

CREATE TABLE notes (
    id     INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name   TEXT NOT NULL UNIQUE
);

CREATE TABLE formulation_notes (
    formulation_id INT NOT NULL REFERENCES formulations(id),
    note_id        INT NOT NULL REFERENCES notes(id),
    position       TEXT NOT NULL CHECK (position IN ('top', 'middle', 'base')),
    PRIMARY KEY (formulation_id, note_id, position)
);