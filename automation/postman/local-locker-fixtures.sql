-- Apply only after initializing the schema of a fresh local test database.
BEGIN;

DO $$
BEGIN
  IF current_database() <> 'zimdugoqa'
     OR EXISTS (SELECT 1 FROM lockers)
     OR EXISTS (SELECT 1 FROM places) THEN
    RAISE EXCEPTION 'Expected an empty, isolated zimdugoqa database';
  END IF;
END $$;

INSERT INTO places (name, latitude, longitude, publication_status)
VALUES ('QA Maple Place', 37.55, 126.97, 'ACTIVE');

INSERT INTO lockers (name, road_address, latitude, longitude, publication_status, place_id)
SELECT fixture.name, fixture.address, fixture.latitude, fixture.longitude, fixture.status, places.id
FROM places CROSS JOIN (
  VALUES ('QA Orchid Locker', 'QA Fixture Address 1', 37.55, 126.97, 'ACTIVE'),
         ('QA Violet Locker', 'QA Fixture Address 2', 37.551, 126.971, 'DRAFT')
) AS fixture(name, address, latitude, longitude, status)
WHERE places.name = 'QA Maple Place';

INSERT INTO locker_details (
  locker_id, accurate_vote_count, inaccurate_vote_count, created_at,
  updated_at, indoor_outdoor_type, locker_type
)
SELECT id, 0, 0, now(), now(), 'INDOOR', 'ETC'
FROM lockers WHERE name IN ('QA Orchid Locker', 'QA Violet Locker');

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM lockers WHERE id = 1 AND name = 'QA Orchid Locker')
     OR NOT EXISTS (SELECT 1 FROM lockers WHERE id = 2 AND name = 'QA Violet Locker') THEN
    RAISE EXCEPTION 'Collection expects fixture IDs 1 and 2 from a fresh schema';
  END IF;
END $$;

COMMIT;
