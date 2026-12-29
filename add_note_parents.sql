ALTER TABLE notes ADD COLUMN parent_id INT REFERENCES notes (id);

INSERT INTO
    notes (name)
VALUES ('Jasmine'),
    ('Jasmine Sambac') ON CONFLICT (name) DO NOTHING;

UPDATE notes
SET
    parent_id = (
        SELECT id
        FROM notes
        WHERE
            name = 'Jasmine'
    )
WHERE
    name = 'Jasmine Sambac';