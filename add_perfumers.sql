\encoding UTF8
-- Perfumers from the Scento dataset (CC BY 4.0). Run after load.py. Safe to run again.
BEGIN;

CREATE TABLE IF NOT EXISTS perfumers (
    id   INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS perfume_perfumers (
    perfume_id  INT NOT NULL REFERENCES perfumes(id),
    perfumer_id INT NOT NULL REFERENCES perfumers(id),
    PRIMARY KEY (perfume_id, perfumer_id)
);

CREATE TEMP TABLE incoming (scento_id TEXT, name TEXT) ON COMMIT DROP;
INSERT INTO incoming VALUES
    ('ariana-grande-god-is-a-woman', 'Jérôme Epinette'),
    ('armaf-club-de-nuit-maleka', 'Olivier Cresp'),
    ('bvlgari-man-in-black-parfum', 'Alberto Morillas'),
    ('calvin-klein-ck-be', 'Ann Gottlieb'),
    ('calvin-klein-ck-one-toilette', 'Alberto Morillas'),
    ('cartier-baiser-vole', 'Mathilde Laurent'),
    ('creed-aventus', 'Erwin Creed'),
    ('creed-aventus', 'Jean-Christophe Hérault'),
    ('creed-erolfa', 'Olivier Creed''s'),
    ('creed-jardin-damalfi', 'Olivier Creed'),
    ('dior-dune', 'Jean-Louis Sieuzac'),
    ('dior-eau-sauvage', 'Edmond Roudnitska'),
    ('elie-saab-le-parfum-royal', 'Maïa Lernout

Composition'),
    ('ex-nihilo-amber-sky', 'Olivier Pescheux'),
    ('ex-nihilo-blue-talisman', 'Jordi Fernández'),
    ('ex-nihilo-fleur-narcotique', 'Quentin Bisch'),
    ('ex-nihilo-lust-in-paradise', 'Louise Turner'),
    ('ex-nihilo-musc-infini', 'Louise Turner'),
    ('ex-nihilo-outcast-blue', 'Jordi Fernández'),
    ('ex-nihilo-vetiver-moloko', 'Guillaume Flavigny'),
    ('frederic-malle-monsieur', 'Bruno Jovanovic'),
    ('frederic-malle-musc-ravageur', 'Maurice Roucel'),
    ('frederic-malle-music-for-a-while', 'Carlos Benaïm'),
    ('frederic-malle-portrait-of-a-lady', 'Dominique Ropion'),
    ('frederic-malle-rose-and-cuir', 'Jean-Claude Ellena'),
    ('frederic-malle-sale-gosse', 'Fanny Bal'),
    ('frederic-malle-vetiver-extraordinaire', 'Dominique Ropion'),
    ('armani-my-way-ylang', 'Carlos Benaïm'),
    ('armani-my-way-ylang', 'Pascal Gaurin'),
    ('gucci-rush', 'Michel Almairac. The'),
    ('guerlain-vetiver', 'Jean-Paul Guerlain'),
    ('hugo-boss-boss-bottled-beyond', 'Daphné Bugey'),
    ('hugo-boss-boss-bottled-beyond', 'Frank Voelkl'),
    ('jean-paul-gaultier-classique-toilette', 'Jacques Cavallier'),
    ('jimmy-choo-blossom', 'Louise Turner'),
    ('jovoy-incident-diplomatique', 'Vanina Muracciole'),
    ('jovoy-rouge', 'Amélie Bourgeois'),
    ('kenzo-kenzo-homme-intense', 'Quentin Bisch'),
    ('maison-crivelli-cuir-infrarouge', 'Jordi Fernández'),
    ('maison-margiela-replica-beach-walk', 'Jacques Cavallier'),
    ('maison-margiela-replica-beach-walk', 'Marie Salamagne'),
    ('maison-margiela-replica-on-a-date', 'Carlos Benaïm'),
    ('maison-margiela-replica-when-the-rain-stops', 'Fanny Bal'),
    ('memo-paris-african-leather', 'Aliénor Massenet'),
    ('memo-paris-cap-camarat', 'Nadège Le Garlantezec'),
    ('memo-paris-inle', 'Aliénor Massenet'),
    ('memo-paris-marfa', 'Aliénor Massenet'),
    ('the-different-company-bergamote', 'Jean-Claude Ellena'),
    ('the-different-company-oriental-lounge', 'Céline Ellena'),
    ('the-different-company-sel-de-vetiver', 'Céline Ellena'),
    ('tommy-hilfiger-tommy-girl', 'Calice Becker

Composition'),
    ('trussardi-donna', 'Nathalie Lorson'),
    ('versace-blue-jeans', 'Jean-Pierre Bethouart'),
    ('versace-red-jeans', 'Jean-Pierre Bethouart'),
    ('ysl-libre-eau-de-toilette', 'Anne Flipo'),
    ('ysl-libre-eau-de-toilette', 'Carlos Benaïm'),
    ('ysl-paris-toilette', 'Sophia Grojsman'),
    ('ysl-y-eau-de-parfum', 'Jean Amic'),
    ('ysl-y-eau-de-toilette', 'Jean Amic'),
    ('ysl-y-le-parfum', 'Jean Amic');

INSERT INTO perfumers (name) SELECT DISTINCT name FROM incoming ON CONFLICT DO NOTHING;

INSERT INTO perfume_perfumers (perfume_id, perfumer_id)
SELECT p.id, m.id
FROM incoming i
JOIN perfumes p ON p.scento_id = i.scento_id
JOIN perfumers m ON m.name = i.name
ON CONFLICT DO NOTHING;

COMMIT;
