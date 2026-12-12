BEGIN;
DO $$
BEGIN
  IF current_database() <> 'zimdugoqa' THEN
    RAISE EXCEPTION 'Expected isolated QA database';
  END IF;
END $$;
INSERT INTO places(name, latitude, longitude, publication_status)
VALUES ('QA Scope Near',37.52012,126.96,'ACTIVE'),('QARankEdge Center',37.53000,126.96,'ACTIVE')
ON CONFLICT (name) DO NOTHING;
INSERT INTO lockers(name,road_address,latitude,longitude,publication_status,place_id)
SELECT f.name, 'Synthetic QA ranking address', p.latitude,p.longitude,'ACTIVE',p.id
FROM (VALUES ('QA Scope Near','QARankEdge Annex'),('QARankEdge Center','QARankEdge')) f(place_name,name)
JOIN places p ON p.name=f.place_name
WHERE NOT EXISTS (SELECT 1 FROM lockers l WHERE l.name=f.name);
INSERT INTO locker_details(locker_id,accurate_vote_count,inaccurate_vote_count,created_at,updated_at,indoor_outdoor_type,locker_type)
SELECT l.id,0,0,now(),now(),'INDOOR','ETC'
FROM lockers l
WHERE l.name IN ('QARankEdge Annex','QARankEdge')
AND NOT EXISTS (SELECT 1 FROM locker_details d WHERE d.locker_id=l.id);
COMMIT;
