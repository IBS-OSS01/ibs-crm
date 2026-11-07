-- Run ONCE on an existing database BEFORE deploying the Worker version that syncs only changes:
--   npx wrangler d1 execute ibs-data --remote --file=migrations/001-delta-sync.sql
-- (A new database does not need this — schema.sql already contains it.)
CREATE INDEX IF NOT EXISTS docs_by_update ON docs (col, u);
CREATE TABLE IF NOT EXISTS tomb (
  col TEXT    NOT NULL,
  id  TEXT    NOT NULL,
  u   INTEGER NOT NULL,
  PRIMARY KEY (col, id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS tomb_by_update ON tomb (col, u);
