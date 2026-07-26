-- Mode keys became hierarchical: `<groupe>/<mode>` (`capitales/europe`) instead of
-- the flat, half-French half-Natural-Earth names they used to have. `games.mode`
-- is where every game ever played says which mode it was — the stats, the records
-- and the leaderboard all key off it — so the old keys are renamed here rather
-- than left to rot as modes nobody can reach any more.
--
-- Entirely hand-written: nothing in the schema changed, and drizzle-kit only ever
-- generates DDL. The mapping is exhaustive — every key `data/modes.ts` used to
-- hold has a row below.
UPDATE "games" AS g
SET "mode" = m."new"
FROM (
  VALUES
    ('Europe', 'pays/europe'),
    ('Asia', 'pays/asie'),
    ('Africa', 'pays/afrique'),
    ('North America', 'pays/amerique-nord'),
    ('South America', 'pays/amerique-sud'),
    ('Oceania', 'pays/oceanie'),
    ('cap-Europe', 'capitales/europe'),
    ('cap-Asia', 'capitales/asie'),
    ('cap-Africa', 'capitales/afrique'),
    ('cap-North America', 'capitales/amerique-nord'),
    ('cap-South America', 'capitales/amerique-sud'),
    ('cap-Oceania', 'capitales/oceanie'),
    ('flag-Europe', 'drapeaux/europe'),
    ('flag-Asia', 'drapeaux/asie'),
    ('flag-Africa', 'drapeaux/afrique'),
    ('flag-North America', 'drapeaux/amerique-nord'),
    ('flag-South America', 'drapeaux/amerique-sud'),
    ('flag-Oceania', 'drapeaux/oceanie'),
    ('riv-Europe', 'fleuves/europe'),
    ('riv-Asia', 'fleuves/asie'),
    ('riv-Africa', 'fleuves/afrique'),
    ('riv-North America', 'fleuves/amerique-nord'),
    ('riv-South America', 'fleuves/amerique-sud'),
    ('riv-Oceania', 'fleuves/oceanie'),
    ('riv-fr', 'fleuves/france'),
    ('riv-fr-junior', 'fleuves/france-junior'),
    ('mers', 'mers/monde'),
    ('mers-junior', 'mers/monde-junior'),
    ('fr-villes', 'villes/france'),
    ('fr-villes-junior', 'villes/france-junior'),
    ('fr-regions', 'frontieres/france-regions'),
    ('fr-departements', 'frontieres/france-departements'),
    ('us-etats', 'frontieres/etats-unis')
) AS m("old", "new")
WHERE g."mode" = m."old";
