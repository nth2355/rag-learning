"""Versioned additive migrations. Run with the backend stopped; no vector changes."""
from datetime import datetime
from contextlib import closing
from pathlib import Path
import sqlite3
from sqlalchemy import inspect, text
from .connection import Base
from . import models  # register all tables


def migrate(engine):
    if engine.dialect.name != "sqlite":
        raise RuntimeError("Phase 2 migration requires SQLite; migrate other databases explicitly before startup.")
    with engine.connect() as conn:
        tables = inspect(conn).get_table_names()
        phase3_tables = {"conversation_memory", "memory_index", "turn_usage"}
        complete_phase3 = phase3_tables.issubset(set(tables))
        if ("schema_migrations" in tables
                and complete_phase3
                and conn.execute(text("SELECT 1 FROM schema_migrations WHERE version=4")).first()):
            return
    # sqlite backup API includes committed WAL content, unlike copying the DB file.
    filename = engine.url.database
    if tables and filename and filename != ":memory:":
        source = Path(filename)
        backup = source.with_name(source.name + ".pre-phase3-" + datetime.utcnow().strftime("%Y%m%d%H%M%S%f") + ".bak")
        with closing(sqlite3.connect(source)) as src, closing(sqlite3.connect(backup)) as dst:
            src.backup(dst)
    with engine.connect() as conn:
        conn.exec_driver_sql("BEGIN IMMEDIATE")
        try:
            Base.metadata.create_all(conn)  # only creates missing tables
            conn.exec_driver_sql("CREATE INDEX IF NOT EXISTS ix_messages_memory_scope ON messages(user_id, workspace_id, conversation_id, id)")
            for table in ("quiz_history", "flashcard_history", "summary_history"):
                columns = {column["name"] for column in inspect(conn).get_columns(table)}
                additions = {
                    "workspace_id": "INTEGER REFERENCES workspaces(id) ON DELETE CASCADE",
                    "document_ids": "JSON",
                    "result_data": "JSON",
                }
                for name, definition in additions.items():
                    if name not in columns:
                        conn.exec_driver_sql(f"ALTER TABLE {table} ADD COLUMN {name} {definition}")
                conn.exec_driver_sql(f"CREATE INDEX IF NOT EXISTS ix_{table}_workspace_id ON {table}(workspace_id)")
            if "documents" in inspect(conn).get_table_names():
                document_columns = {column["name"] for column in inspect(conn).get_columns("documents")}
                if "content_hash" not in document_columns:
                    conn.exec_driver_sql("ALTER TABLE documents ADD COLUMN content_hash VARCHAR(64)")
                conn.exec_driver_sql("CREATE INDEX IF NOT EXISTS ix_documents_content_hash ON documents(content_hash)")
                from src.config import settings
                import hashlib
                rows = conn.execute(text(
                    "SELECT id, stored_filename, content_hash FROM documents "
                    "WHERE content_hash IS NULL"
                ))
                for row in rows:
                    path = settings.data_dir / row.stored_filename
                    if path.is_file():
                        content_hash = hashlib.sha256(path.read_bytes()).hexdigest()
                        conn.execute(
                            text("UPDATE documents SET content_hash=:content_hash WHERE id=:id"),
                            {"content_hash": content_hash, "id": row.id},
                        )
            conn.exec_driver_sql("CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)")
            # Preserve the one known historical result without fabricating missing answers.
            import json
            legacy_rows = conn.execute(text(
                "SELECT id, user_id, quiz_data, score, created_at FROM quiz_history "
                "WHERE score IS NOT NULL"
            ))
            for legacy in legacy_rows:
                exists = conn.execute(text(
                    "SELECT 1 FROM quiz_attempts WHERE quiz_id=:quiz_id"
                ), {"quiz_id": legacy.id}).first()
                if exists:
                    continue
                try:
                    quiz_data = json.loads(legacy.quiz_data)
                except (TypeError, json.JSONDecodeError) as exc:
                    raise RuntimeError("Legacy quiz_history contains invalid JSON.") from exc
                if not isinstance(quiz_data, dict) or not isinstance(quiz_data.get("items"), list):
                    raise RuntimeError("Legacy quiz_history has an invalid quiz payload.")
                items = quiz_data["items"]
                answers = quiz_data.get("answers")
                if not isinstance(answers, list):
                    answers = []
                total = len(items)
                score = max(0, min(int(legacy.score), total))
                completed_at = quiz_data.get("completed_at") or legacy.created_at
                conn.execute(text("""
                    INSERT INTO quiz_attempts
                    (user_id, workspace_id, quiz_id, answers, correct_count, incorrect_count,
                     total_questions, completed_at, created_at)
                    VALUES (:user_id, NULL, :quiz_id, :answers, :correct, :incorrect,
                            :total, :completed_at, :created_at)
                """), {
                    "user_id": legacy.user_id,
                    "quiz_id": legacy.id,
                    "answers": json.dumps(answers, ensure_ascii=False),
                    "correct": score,
                    "incorrect": total - score,
                    "total": total,
                    "completed_at": completed_at,
                    "created_at": legacy.created_at,
                })
            if conn.exec_driver_sql("PRAGMA foreign_key_check").first():
                raise RuntimeError("Foreign key violation; migration rolled back. Restore/repair source data before retrying.")
            now = datetime.utcnow().isoformat()
            conn.execute(text(
                "INSERT OR IGNORE INTO schema_migrations VALUES (2, :when)"
            ), {"when": now})
            conn.execute(text(
                "INSERT OR IGNORE INTO schema_migrations VALUES (3, :when)"
            ), {"when": now})
            conn.execute(text("INSERT OR IGNORE INTO schema_migrations VALUES (4, :when)"), {"when": now})
            conn.commit()
        except Exception:
            conn.rollback()
            raise
