-- One table holds every document of every collection (JSON text), keyed like Firestore: collection + id.
-- WITHOUT ROWID keeps (col, id) as the primary key, so listing one collection reads only that collection's rows.
CREATE TABLE IF NOT EXISTS docs (
  col  TEXT    NOT NULL,
  id   TEXT    NOT NULL,
  data TEXT    NOT NULL,                 -- the document, as JSON
  v    INTEGER NOT NULL DEFAULT 1,       -- version: +1 on every write (lets transactions detect that a document changed)
  u    INTEGER NOT NULL,                 -- when it was last written (ms)
  PRIMARY KEY (col, id)
) WITHOUT ROWID;

-- "What changed since…": lets a device ask for only the documents written after its last sync, without scanning the collection.
CREATE INDEX IF NOT EXISTS docs_by_update ON docs (col, u);

-- One tiny row per collection: "last changed at". Other devices ask this (1 row read) instead of re-reading the collection.
CREATE TABLE IF NOT EXISTS colstamp (
  col TEXT PRIMARY KEY,
  u   INTEGER NOT NULL
) WITHOUT ROWID;

-- Deleted documents are remembered for a while so other devices can drop them when they sync only the changes.
CREATE TABLE IF NOT EXISTS tomb (
  col TEXT    NOT NULL,
  id  TEXT    NOT NULL,
  u   INTEGER NOT NULL,                  -- when it was deleted (ms)
  PRIMARY KEY (col, id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS tomb_by_update ON tomb (col, u);
