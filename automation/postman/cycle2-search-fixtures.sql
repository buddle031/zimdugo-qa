BEGIN;
DO $$
BEGIN
  IF current_database() <> 'zimdugoqa' OR NOT EXISTS (
    SELECT 1 FROM lockers WHERE id=1 AND name='QA Orchid Locker'
  ) THEN
    RAISE EXCEPTION 'Expected the isolated base fixtures';
  END IF;
END $$;
CREATE TEMP TABLE cycle2_search ON COMMIT DROP AS
SELECT family || ' ' || lpad(sample::text, 3, '0') AS fixture_name,
       37.520 + sample / 100000.0 AS latitude, 126.960 AS longitude,
       sample
FROM (VALUES ('QACedar',19),('QAHazel',20),('QALinden',21),
             ('QAMyrtle',49),('QAPoplar',50),('QASpruce',51)) CASES(family,total)
CROSS JOIN LATERAL generate_series(1,total) AS sample;
INSERT INTO places (name, latitude, longitude, publication_status)
SELECT fixture_name || ' Site', latitude, longitude, 'ACTIVE'
FROM cycle2_search f
WHERE NOT EXISTS (SELECT FROM places p WHERE p.name=f.fixture_name || ' Site');
INSERT INTO lockers (name, road_address, latitude, longitude, publication_status, place_id)
SELECT f.fixture_name, 'Synthetic QA Address ' || f.fixture_name, f.latitude, f.longitude, 'ACTIVE', p.id
FROM cycle2_search f JOIN places p ON p.name=f.fixture_name || ' Site'
WHERE NOT EXISTS (SELECT FROM lockers l WHERE l.name=f.fixture_name);
INSERT INTO locker_details (
  locker_id, accurate_vote_count, inaccurate_vote_count, created_at, updated_at, indoor_outdoor_type, locker_type
)
SELECT l.id,0,0,now(),now(),
       CASE WHEN f.sample%2=0 THEN 'INDOOR' ELSE 'OUTDOOR' END,
       CASE WHEN f.sample%3=0 THEN 'SUBWAY_STATION' ELSE 'ETC' END
FROM cycle2_search f JOIN lockers l ON l.name=f.fixture_name
WHERE NOT EXISTS (SELECT FROM locker_details d WHERE d.locker_id=l.id);
INSERT INTO locker_size_types(locker_id,size_type)
SELECT l.id,CASE WHEN f.sample%2=0 THEN 'SMALL' ELSE 'LARGE' END
FROM cycle2_search f JOIN lockers l ON l.name=f.fixture_name
WHERE NOT EXISTS (SELECT FROM locker_size_types t WHERE t.locker_id=l.id);
COMMIT;
