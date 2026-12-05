-- Schema of the embedded database. Each migration step is one entry in SqliteDatabase.Migrations; this file is the
-- first step. Every table is STRICT (SQLT-004): a value that does not match the column type is an error.

CREATE TABLE notes (
    id         INTEGER PRIMARY KEY,
    owner      TEXT    NOT NULL,
    title      TEXT    NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
    created_at INTEGER NOT NULL,
    deleted_at INTEGER
) STRICT;

CREATE TABLE note_tags (
    note_id INTEGER NOT NULL REFERENCES notes (id) ON DELETE CASCADE,
    tag     TEXT    NOT NULL,
    PRIMARY KEY (note_id, tag)
) STRICT, WITHOUT ROWID;

CREATE INDEX notes_owner ON notes (owner, created_at);
