# Database and migration

Existing SQLite is upgraded in place by `src/database/migrations.py`; version 2 is recorded in `schema_migrations`.

| Table | Main relations and deletion rules |
|---|---|
| workspaces | user FK CASCADE; name, description, creation/update times |
| workspace_documents | workspace/document FKs CASCADE; unique pair; indexes on both IDs |
| conversations | user/workspace FKs CASCADE; title and timestamps |
| messages | user/workspace/conversation FKs CASCADE; role, content, document ID snapshot |
| message_citations | message FK CASCADE; document FK SET NULL; citation JSON snapshot |
| quiz_attempts | user/workspace/quiz FKs CASCADE; answers, correct/incorrect counts, total, completion time |

Quiz, summary and flashcard history tables gain nullable `workspace_id`, `document_ids` and `result_data`. Original columns remain. New records store result/citation snapshots without copying retrieved chunk text. Workspace deletion cascades scoped history; document deletion preserves historical scope IDs and citation snapshots.

Migration first creates a SQLite backup using the backup API (including committed WAL content). `BEGIN IMMEDIATE` protects the additive DDL/data transaction. Missing tables are created; existing tables are changed with explicit `ALTER TABLE`, indexes are created, legacy completed quiz scores are copied once into attempts, and foreign keys are checked before commit. Failure rolls back. Re-running version 2 does not duplicate attempts.

Legacy history stays unassigned. Existing summaries lack key points/citations; old chat lacks citations; missing data is not reconstructed. Original quiz score/JSON remains intact. Only the last previously stored attempt can be recovered.

Restore: stop backend, retain the upgraded DB and its sidecars, restore the pre-upgrade backup to the configured SQLite path, and run the pre-upgrade code. Back up PDF/vector directories separately before operating on real data. No downgrade or automatic PDF/vector rollback is provided.
