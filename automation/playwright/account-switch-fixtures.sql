-- Run after local-locker-fixtures.sql against the isolated test database.
BEGIN;
DO $$
BEGIN
  IF current_database() <> 'zimdugoqa'
     OR NOT EXISTS (SELECT 1 FROM lockers WHERE id = 1 AND name = 'QA Orchid Locker')
     OR NOT EXISTS (SELECT 1 FROM lockers WHERE id = 2 AND name = 'QA Violet Locker') THEN
    RAISE EXCEPTION 'Expected the isolated base QA fixtures';
  END IF;
END $$;

INSERT INTO lockers (name, road_address, latitude, longitude, publication_status, place_id)
SELECT 'QA Birch Locker', 'QA Fixture Address 3', 37.558, 126.978, 'ACTIVE', id
FROM places
WHERE name = 'QA Maple Place'
  AND NOT EXISTS (SELECT 1 FROM lockers WHERE name = 'QA Birch Locker');

INSERT INTO locker_details (
  locker_id, accurate_vote_count, inaccurate_vote_count, created_at,
  updated_at, indoor_outdoor_type, locker_type
)
SELECT l.id, 0, 0, now(), now(), 'INDOOR', 'ETC'
FROM lockers l
WHERE l.name = 'QA Birch Locker'
  AND NOT EXISTS (SELECT 1 FROM locker_details ld WHERE ld.locker_id = l.id);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM lockers WHERE id = 3 AND name = 'QA Birch Locker') THEN
    RAISE EXCEPTION 'Expected the second public fixture at ID 3';
  END IF;
END $$;
COMMIT;
