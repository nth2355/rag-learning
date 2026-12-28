import os
import tempfile
import unittest
from pathlib import Path

os.environ.setdefault("RAG_GOOGLE_API_KEY", "offline")
os.environ.setdefault("JWT_SECRET_KEY", "offline-test-secret")
from sqlalchemy import create_engine, text, inspect
from src.database.migrations import migrate


class MigrationTests(unittest.TestCase):
    def test_legacy_preserved_and_idempotent(self):
        with tempfile.TemporaryDirectory() as folder:
            engine = create_engine("sqlite:///" + (Path(folder) / "old.db").as_posix())
            with engine.begin() as conn:
                conn.exec_driver_sql("CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, full_name TEXT, hashed_password TEXT, role TEXT)")
                conn.exec_driver_sql("INSERT INTO users VALUES (1, 'test@example.com', 'Test', 'unchanged', 'student')")
                conn.exec_driver_sql("CREATE TABLE quiz_history (id INTEGER PRIMARY KEY, user_id INTEGER, document_id INTEGER, quiz_data JSON, score INTEGER, created_at DATETIME)")
                conn.exec_driver_sql("INSERT INTO quiz_history VALUES (7, 1, NULL, '{\"items\":[{}],\"answers\":[0]}', 1, '2026-01-01 00:00:00')")
                conn.exec_driver_sql("CREATE TABLE summary_history (id INTEGER PRIMARY KEY, user_id INTEGER, document_id INTEGER, summary TEXT, created_at DATETIME)")
                conn.exec_driver_sql("INSERT INTO summary_history VALUES (3, 1, NULL, 'Legacy summary', '2026-01-01 00:00:00')")
                conn.exec_driver_sql("CREATE TABLE flashcard_history (id INTEGER PRIMARY KEY, user_id INTEGER, document_id INTEGER, flashcards_data JSON, created_at DATETIME)")
                conn.exec_driver_sql("INSERT INTO flashcard_history VALUES (4, 1, NULL, '{\"cards\":[{\"front\":\"F\",\"back\":\"B\"}]}', '2026-01-01 00:00:00')")
                conn.exec_driver_sql("CREATE TABLE chat_history (id INTEGER PRIMARY KEY, user_id INTEGER, document_id INTEGER, question TEXT, answer TEXT, created_at DATETIME)")
                conn.exec_driver_sql("INSERT INTO chat_history VALUES (5, 1, NULL, 'Q', 'A', '2026-01-01 00:00:00')")
            migrate(engine)
            migrate(engine)
            with engine.connect() as conn:
                self.assertEqual(conn.execute(text("SELECT hashed_password FROM users")).scalar(), "unchanged")
                self.assertEqual(conn.execute(text("SELECT COUNT(*) FROM quiz_attempts")).scalar(), 1)
                self.assertIsNone(conn.execute(text("SELECT workspace_id FROM quiz_history")).scalar())
                self.assertEqual(conn.execute(text("SELECT score FROM quiz_history WHERE id=7")).scalar(), 1)
                self.assertEqual(conn.execute(text("SELECT COUNT(*) FROM workspaces")).scalar(), 0)
                self.assertEqual(conn.execute(text("SELECT summary FROM summary_history")).scalar(), "Legacy summary")
                self.assertEqual(conn.execute(text("SELECT answer FROM chat_history")).scalar(), "A")
                self.assertIn('"front":"F"', conn.execute(text("SELECT flashcards_data FROM flashcard_history")).scalar())
                self.assertEqual(conn.exec_driver_sql("PRAGMA foreign_key_check").all(), [])
            self.assertEqual(len(list(Path(folder).glob("*.bak"))), 1)
            engine.dispose()

    def test_invalid_legacy_data_rolls_back_schema(self):
        with tempfile.TemporaryDirectory() as folder:
            engine = create_engine("sqlite:///" + (Path(folder) / "invalid.db").as_posix())
            try:
                with engine.begin() as conn:
                    conn.exec_driver_sql("CREATE TABLE quiz_history (id INTEGER PRIMARY KEY, user_id INTEGER, document_id INTEGER, quiz_data JSON, score INTEGER, created_at DATETIME)")
                    conn.exec_driver_sql("INSERT INTO quiz_history VALUES (1, 99, NULL, 'invalid-json', 1, '2026-01-01 00:00:00')")
                with self.assertRaises(Exception):
                    migrate(engine)
                with engine.connect() as conn:
                    self.assertEqual(conn.exec_driver_sql("SELECT quiz_data FROM quiz_history").scalar(), "invalid-json")
                    self.assertNotIn("workspace_id", {c["name"] for c in inspect(conn).get_columns("quiz_history")})
                    self.assertNotIn("schema_migrations", inspect(conn).get_table_names())
                self.assertEqual(len(list(Path(folder).glob("*.bak"))), 1)
            finally:
                engine.dispose()
