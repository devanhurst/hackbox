-- Durable per-room counts (see the rooms table in ../schema.sql), so a room's
-- headcount and message total outlive the 90-day purge of its members and
-- messages rows. Run once against an existing database, before deploying the
-- relay that writes these columns; schema.sql already includes them for a
-- fresh one. ALTER TABLE ... ADD COLUMN is not idempotent, so a second run
-- fails on the first statement and changes nothing.
--
--   npx wrangler d1 execute hackbox --remote --file=db/migrations/0002_room_counts.sql

ALTER TABLE rooms ADD COLUMN player_count INTEGER;
ALTER TABLE rooms ADD COLUMN message_count INTEGER;

CREATE INDEX IF NOT EXISTS idx_members_created_at ON members (created_at);

-- Members have never been purged, so every room's headcount is recoverable.
UPDATE rooms SET player_count = (SELECT COUNT(*) FROM members m WHERE m.room_id = rooms.id);

-- Message totals are exact only for rooms created inside the 90-day retention
-- window (every frame is newer than its room, so none has been purged); older
-- rooms stay NULL (unknown) rather than showing a partial count.
UPDATE rooms SET message_count = (SELECT COUNT(*) FROM messages g WHERE g.room_id = rooms.id)
WHERE created_at >= CAST(strftime('%s', 'now') AS INTEGER) * 1000 - 90 * 86400000;
