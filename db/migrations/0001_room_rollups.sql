-- Durable per-room activity rollup (see the rooms table in ../schema.sql).
-- Run once against an existing database; schema.sql already includes these
-- columns for a fresh one. ALTER TABLE ... ADD COLUMN is not idempotent, so a
-- second run fails on the first statement and changes nothing.
--
--   npx wrangler d1 execute hackbox --remote --file=db/migrations/0001_room_rollups.sql

ALTER TABLE rooms ADD COLUMN player_inputs INTEGER;
ALTER TABLE rooms ADD COLUMN first_activity_at INTEGER;
ALTER TABLE rooms ADD COLUMN last_activity_at INTEGER;
ALTER TABLE rooms ADD COLUMN peak_online INTEGER;

-- Backfill from the messages still inside the retention window. Rooms whose
-- messages were already purged stay NULL (unknown); peak_online can't be
-- recovered from history, so it starts with the relay deploy.
UPDATE rooms SET
  player_inputs = agg.player_inputs,
  first_activity_at = agg.first_ts,
  last_activity_at = agg.last_ts
FROM (
  SELECT room_id,
         SUM(CASE WHEN direction = 'member_to_host' THEN 1 ELSE 0 END) AS player_inputs,
         MIN(timestamp) AS first_ts,
         MAX(timestamp) AS last_ts
    FROM messages GROUP BY room_id
) AS agg
WHERE rooms.id = agg.room_id;
