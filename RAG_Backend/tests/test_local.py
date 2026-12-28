"""Offline regressions using isolated SQLite, real Qdrant local, and fake AI."""
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

_temporary = tempfile.TemporaryDirectory(prefix="rag-tests-")
_root = Path(_temporary.name)
os.environ.update({
    "RAG_DATABASE_URL": "sqlite:///" + (_root / "test.db").as_posix(),
    "RAG_STORAGE_DIR": str(_root / "vectors"),
    "RAG_DATA_DIR": str(_root / "pdfs"),
    "RAG_GOOGLE_API_KEY": "offline-test-key",
    "JWT_SECRET_KEY": "offline-only-test-secret-with-at-least-32-characters",
    "RAG_PRELOAD_MODELS": "false",
})

from fastapi.testclient import TestClient
from langchain_core.embeddings import Embeddings
from langchain_core.documents import Document as Chunk
from src.api import app, enforce_user_filters
from src.cache import ResultCache, clear_learning_caches
from src.config import settings
from src.database.connection import SessionLocal
from src.database.models import Document
from src.filters import MetadataFilter, filter_to_qdrant
from src.learning import _parse_json
from src.store import get_qdrant_client, get_vector_store


class FakeEmbeddings(Embeddings):
    def embed_documents(self, texts):
        return [[1.0, 0.0, 0.0] for _ in texts]

    def embed_query(self, text):
        return [1.0, 0.0, 0.0]


def fake_chunks(paths, document_id=None, original_filename=None, **kwargs):
    return [Chunk(page_content="Photosynthesis converts light into chemical energy.", metadata={
        "document_id": document_id, "filename": original_filename,
        "source": str(paths[0]), "page": 1, "chunk_id": f"{document_id}:1:0", "section": None,
    })]


class LocalIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.embedding = patch("src.store.get_embedding_model", return_value=FakeEmbeddings())
        cls.embedding.start()
        cls.client = TestClient(app)
        cls.client.__enter__()
        cls.addClassCleanup(cls.embedding.stop)
        cls.addClassCleanup(_temporary.cleanup)
        cls.addClassCleanup(cls.client.__exit__, None, None, None)
        cls.headers = []
        for i in range(2):
            body = {"email": f"user{i}@example.com", "password": "test-password", "full_name": f"Test User {i}"}
            response = cls.client.post("/auth/register", json=body)
            assert response.status_code == 201, response.text
            response = cls.client.post("/auth/login", json={"email": body["email"], "password": body["password"]})
            assert response.status_code == 200, response.text
            cls.headers.append({"Authorization": "Bearer " + response.json()["access_token"]})

    def setUp(self):
        clear_learning_caches()

    def test_phase3_chat_usage_restart_and_deletion_failure(self):
        from src.schemas import RetrievedChunk, ChunkMetadata
        from src.database.models import TurnUsage, ConversationMemory
        from langchain_core.messages import AIMessage
        h = self.headers[0]
        w = self.client.post('/workspaces', headers=h, json={'name': 'Phase 3'}).json()['id']
        doc = self.upload('phase3.pdf')
        self.client.post(f'/workspaces/{w}/documents', headers=h, json={'document_ids': [int(doc['document_id'])]})
        chunk = RetrievedChunk(text='Plants use light.', score=.9, metadata=ChunkMetadata(
            document_id=doc['document_id'], filename=doc['filename'], source='fixture', page=1, chunk_id='phase3'))
        with patch('src.rag.retrieve', return_value=[chunk]), patch('src.llm.get_llm') as model, patch.object(settings, 'context_debug', True):
            model.return_value.invoke.return_value = AIMessage(content='Plants use light [S1]', usage_metadata={'input_tokens': 20, 'output_tokens': 8, 'total_tokens': 28})
            result = self.client.post('/ask', headers=h, json={'workspace_id': w, 'question': 'Quang hợp là gì?'})
            self.assertEqual(result.status_code, 200, result.text)
            payload = result.json(); c = payload['conversation_id']
            self.assertEqual(payload['usage']['llm_calls'], 1)
            self.assertEqual(payload['usage']['provider_usage']['total_tokens'], 28)
            second = self.client.post(f'/conversations/{c}/messages', headers=h, json={'question': 'Vậy nó diễn ra ở đâu?'})
            self.assertEqual(second.status_code, 200, second.text)
            self.assertEqual(second.json()['usage']['llm_calls'], 1)
        with SessionLocal() as db:
            self.assertIsNotNone(db.query(TurnUsage).filter_by(message_id=payload['message_id']).first())
            self.assertIsNotNone(db.query(ConversationMemory).filter_by(conversation_id=c).first())
        self.assertEqual(len(self.client.get(f'/conversations/{c}/messages', headers=h).json()), 4)
        with patch('src.memory_index.delete_vectors', side_effect=RuntimeError('offline')):
            self.assertEqual(self.client.delete(f'/conversations/{c}', headers=h).status_code, 503)
        self.assertEqual(self.client.get(f'/conversations/{c}/messages', headers=h).status_code, 200)
        self.assertEqual(self.client.delete(f'/conversations/{c}', headers=h).status_code, 200)

    def upload(self, name, user=0):
        with patch("src.indexing.build_chunks", side_effect=fake_chunks):
            fixture_bytes = b"%PDF-1.4\nfixture:" + name.encode("utf-8")
            response = self.client.post("/upload", headers=self.headers[user], files={"file": (name, fixture_bytes, "application/pdf")})
        self.assertEqual(response.status_code, 200, response.text)
        document_id = response.json()["document_id"]
        return next(d for d in self.client.get("/documents", headers=self.headers[user]).json() if d["document_id"] == document_id)

    def test_auth_and_upload_validation(self):
        self.assertEqual(self.client.get("/health").status_code, 200)
        self.assertEqual(self.client.get("/documents").status_code, 401)
        self.assertEqual(self.client.post("/auth/login", json={"email": "user0@example.com", "password": "wrong"}).status_code, 401)
        self.assertEqual(self.client.post("/auth/register", json={"email": "long@example.com", "password": "é" * 40, "full_name": "Long Password"}).status_code, 422)
        response = self.client.post("/upload", headers=self.headers[0], files={"file": ("fake.pdf", b"not a pdf")})
        self.assertEqual(response.status_code, 400)
        with patch.object(settings, "max_upload_bytes", 1024):
            response = self.client.post("/upload", headers=self.headers[0], files={"file": ("big.pdf", b"%PDF-" + b"x" * 2048)})
            self.assertEqual(response.status_code, 413)

    def test_collection_creation_multi_document_filter_and_ownership(self):
        first = self.upload("first.pdf")
        second = self.upload("second.pdf")
        foreign = self.upload("private.pdf", user=1)
        client = get_qdrant_client()
        with SessionLocal() as db:
            owner = db.query(Document).filter(Document.id == int(first["document_id"])).one().user_id
            filters = enforce_user_filters(None, None, owner, db)
            points, _ = client.scroll(settings.qdrant_collection, scroll_filter=filter_to_qdrant(filters), limit=100)
            ids = {p.payload["metadata"]["document_id"] for p in points}
            self.assertIn(first["document_id"], ids)
            self.assertIn(second["document_id"], ids)
            self.assertNotIn(foreign["document_id"], ids)
            denied = enforce_user_filters(MetadataFilter(document_id=foreign["document_id"]), None, owner, db)
            points, _ = client.scroll(settings.qdrant_collection, scroll_filter=filter_to_qdrant(denied))
            self.assertEqual(points, [])
        self.assertEqual(self.client.delete(f"/document-ids/{first['document_id']}", headers=self.headers[1]).status_code, 404)
        response = self.client.delete(f"/document-ids/{first['document_id']}", headers=self.headers[0])
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(self.client.delete(f"/document-ids/{first['document_id']}", headers=self.headers[0]).status_code, 404)
        points, _ = client.scroll(settings.qdrant_collection, scroll_filter=filter_to_qdrant({"document_id": first["document_id"]}))
        self.assertEqual(points, [])

    def test_duplicate_upload_and_failed_index_cleanup(self):
        self.upload("duplicate.pdf")
        response = self.client.post("/upload", headers=self.headers[0], files={"file": ("duplicate.pdf", b"%PDF-1.4\nfixture:duplicate.pdf")})
        self.assertEqual(response.status_code, 200, response.text)
        with patch("src.indexing.build_chunks", side_effect=fake_chunks):
            response = self.client.post("/upload", headers=self.headers[0], files={"file": ("duplicate.pdf", b"%PDF-different-content")})
        self.assertEqual(response.status_code, 200, response.text)
        same_name = [d for d in self.client.get("/documents", headers=self.headers[0]).json() if d["filename"] == "duplicate.pdf"]
        self.assertEqual(len(same_name), 2)
        with patch("src.indexing.build_chunks", return_value=[]):
            response = self.client.post("/upload", headers=self.headers[0], files={"file": ("scan.pdf", b"%PDF-fixture")})
        self.assertEqual(response.status_code, 422)
        docs = self.client.get("/documents", headers=self.headers[0]).json()
        failed = next(d for d in docs if d["filename"] == "scan.pdf")
        self.assertEqual(failed["status"], "error")
        self.assertIsNone(failed["size_bytes"])
        self.assertEqual(self.client.delete(f"/document-ids/{failed['document_id']}", headers=self.headers[0]).status_code, 200)

    def test_pdf_view_download_and_access_control(self):
        doc = self.upload("Tài liệu học.pdf")
        path = f"/document-ids/{doc['document_id']}/file"
        expected_pdf = b"%PDF-1.4\nfixture:" + "Tài liệu học.pdf".encode("utf-8")
        self.assertEqual(self.client.get(path).status_code, 401)
        self.assertEqual(self.client.get(path, headers=self.headers[1]).status_code, 404)
        for download, disposition in [(False, "inline"), (True, "attachment")]:
            response = self.client.get(path, params={"download": download}, headers=self.headers[0])
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(response.content, expected_pdf)
            self.assertEqual(response.headers["content-type"], "application/pdf")
            self.assertTrue(response.headers["content-disposition"].startswith(disposition))
            self.assertIn("filename*=utf-8''", response.headers["content-disposition"])
            self.assertEqual(response.headers["cache-control"], "no-store")
        with SessionLocal() as db:
            row = db.get(Document, int(doc["document_id"]))
            (settings.data_dir / row.stored_filename).unlink()
        self.assertEqual(self.client.get(path, headers=self.headers[0]).status_code, 404)

    def test_quiz_default_difficulty_scoring_and_cache_copy(self):
        self.upload("quiz.pdf")
        payload = {"items": [{"question": "What is converted?", "options": ["Light", "Stone", "Sand", "Metal"], "correct_index": 0, "explanation": "The document says light.", "source_markers": ["S1"]}]}
        with patch("src.learning.invoke_llm", return_value=json.dumps(payload)) as llm:
            first = self.client.post("/quiz", headers=self.headers[0], json={"document": "quiz.pdf", "difficulty": "hard"})
            self.assertEqual(first.status_code, 200, first.text)
            self.assertIn("hard", llm.call_args.args[0])
            second = self.client.post("/quiz", headers=self.headers[0], json={"document": "quiz.pdf", "difficulty": "hard"})
            self.assertEqual(second.status_code, 200, second.text)
            self.assertNotEqual(first.json()["id"], second.json()["id"])
            self.assertEqual(llm.call_count, 1)
        quiz_id = first.json()["id"]
        path = f"/quiz/{quiz_id}/score"
        self.assertEqual(self.client.post(path, headers=self.headers[0], json={"score": 999}).status_code, 422)
        self.assertEqual(self.client.post(path, headers=self.headers[0], json={"answers": [9]}).status_code, 422)
        self.assertEqual(self.client.post(path, headers=self.headers[1], json={"answers": [0]}).status_code, 404)
        response = self.client.post(path, headers=self.headers[0], json={"answers": [0]})
        self.assertEqual(response.json()["score"], 1)

    def test_summary_options_and_flashcard_completion(self):
        document = self.upload("learning.pdf")
        with patch("src.learning.invoke_llm", return_value='{"summary":"Light becomes energy.","key_points":["Light"]}') as llm:
            response = self.client.post("/summarize", headers=self.headers[0], json={"document": "learning.pdf", "length": "long", "focus": "Energy", "instructions": "Use simple words"})
            self.assertEqual(response.status_code, 200, response.text)
            citation = response.json()["citations"][0]
            self.assertEqual(citation["document_id"], document["document_id"])
            self.assertEqual(citation["page"], 1)
            source = self.client.get(f"/document-ids/{citation['document_id']}/file", headers=self.headers[0])
            self.assertEqual(source.status_code, 200)
            prompt = llm.call_args.args[0]
            for phrase in ["600", "Energy", "Use simple words"]:
                self.assertIn(phrase, prompt)
        before = self.client.get("/stats", headers=self.headers[0]).json()["totalFlashcards"]
        with patch("src.learning.invoke_llm", return_value='{"cards":[{"front":"Light","back":"Energy","source_markers":["S1"]}]}'):
            response = self.client.post("/flashcards", headers=self.headers[0], json={"document": "learning.pdf"})
        self.assertEqual(response.status_code, 200, response.text)
        path = f"/flashcards/{response.json()['id']}/complete"
        self.assertEqual(self.client.get("/stats", headers=self.headers[0]).json()["totalFlashcards"], before)
        self.assertEqual(self.client.post(path, headers=self.headers[1]).status_code, 404)
        self.assertEqual(self.client.post(path, headers=self.headers[0]).status_code, 200)
        self.client.post(path, headers=self.headers[0])
        self.assertEqual(self.client.get("/stats", headers=self.headers[0]).json()["totalFlashcards"], before + 1)

    def test_workspace_scope_and_associations(self):
        h = self.headers[0]
        w = self.client.post("/workspaces", headers=h, json={"name": "Biology"}).json()["id"]
        w2 = self.client.post("/workspaces", headers=h, json={"name": "Revision"}).json()["id"]
        doc = self.upload("workspace.pdf")
        foreign = self.upload("workspace-private.pdf", user=1)
        for endpoint in ["/ask", "/summarize", "/quiz", "/flashcards"]:
            body = {"workspace_id": w, "question": "What?"}
            self.assertEqual(self.client.post(endpoint, headers=h, json=body).status_code, 422)
            self.assertEqual(self.client.post(endpoint, headers=self.headers[1], json=body).status_code, 404)
        path = f"/workspaces/{w}/documents"
        self.assertEqual(self.client.post(path, headers=h, json={"document_ids": [int(doc["document_id"]), int(foreign["document_id"])]}).status_code, 404)
        self.assertEqual(self.client.get(path, headers=h).json(), [])
        for wid in [w, w2, w]:
            self.assertEqual(self.client.post(f"/workspaces/{wid}/documents", headers=h, json={"document_ids": [int(doc["document_id"])]}).status_code, 200)
        self.assertEqual(len(self.client.get(path, headers=h).json()), 1)
        from src.schemas import RagAnswer
        with patch("src.api.answer", return_value=RagAnswer(question="What?", answer="OK")) as answer:
            response = self.client.post("/ask", headers=h, json={"workspace_id": w, "question": "What?"})
            self.assertEqual(response.status_code, 200, response.text)
            self.assertEqual(answer.call_args.kwargs["filters"].document_ids, [doc["document_id"]])
            denied = self.client.post("/ask", headers=h, json={"workspace_id": w, "question": "What?", "document_ids": [int(foreign["document_id"])]})
            self.assertEqual(denied.status_code, 422)
            self.assertEqual(answer.call_count, 1)
        self.assertEqual(self.client.get(f"/workspaces/{w}", headers=self.headers[1]).status_code, 404)
        self.client.delete(f"{path}/{doc['document_id']}", headers=h)
        self.assertEqual(len(self.client.get(f"/workspaces/{w2}/documents", headers=h).json()), 1)
        self.client.delete(f"/workspaces/{w2}", headers=h)
        self.assertEqual(self.client.get(f"/document-ids/{doc['document_id']}/file", headers=h).status_code, 200)

    def test_conversation_persistence_and_deleted_citation(self):
        from src.schemas import RagAnswer, Citation
        h = self.headers[0]
        w = self.client.post("/workspaces", headers=h, json={"name": "Chat"}).json()["id"]
        doc = self.upload("conversation.pdf")
        self.client.post(f"/workspaces/{w}/documents", headers=h, json={"document_ids": [int(doc["document_id"])]})
        c = self.client.post(f"/workspaces/{w}/conversations", headers=h, json={}).json()["id"]
        path = f"/conversations/{c}/messages"
        result = RagAnswer(question="Explain", answer="Saved answer", citations=[Citation(document_id=doc["document_id"], source_index=1, source_marker="S1", filename=doc["filename"], page=1)])
        with patch("src.api.answer", return_value=result):
            response = self.client.post(path, headers=h, json={"question": "Explain"})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["conversation_id"], c)
        rows = self.client.get(path, headers=h).json()
        self.assertEqual([r["role"] for r in rows], ["user", "assistant"])
        self.assertEqual(rows[1]["citations"][0]["filename"], doc["filename"])
        follow_up = RagAnswer(question="How does it work?", answer="It uses light.")
        with patch("src.api.answer", return_value=follow_up) as answer, patch("src.context_resolution.invoke_llm", return_value="How does it work?"):
            response = self.client.post(path, headers=h, json={"question": "How does it work?"})
        self.assertEqual(response.status_code, 200, response.text)
        history = answer.call_args.kwargs["conversation_history"]
        self.assertEqual([item["role"] for item in history], ["user", "assistant"])
        self.assertEqual(history[0]["content"], "Explain")
        self.assertEqual(self.client.get(path, headers=self.headers[1]).status_code, 404)
        self.assertEqual(self.client.patch(f"/conversations/{c}", headers=self.headers[1], json={"title": "Other"}).status_code, 404)
        self.assertEqual(self.client.patch(f"/conversations/{c}", headers=h, json={"title": "Renamed"}).status_code, 200)
        self.client.delete(f"/document-ids/{doc['document_id']}", headers=h)
        rows = self.client.get(path, headers=h).json()
        self.assertTrue(rows[1]["citations"][0]["deleted"])
        self.assertEqual(rows[1]["content"], "Saved answer")
        self.client.delete(f"/conversations/{c}", headers=h)
        self.assertEqual(self.client.get(path, headers=h).status_code, 404)

    def test_workspace_learning_history_and_multiple_attempts(self):
        h = self.headers[0]
        w = self.client.post("/workspaces", headers=h, json={"name": "History"}).json()["id"]
        doc = self.upload("history.pdf")
        self.client.post(f"/workspaces/{w}/documents", headers=h, json={"document_ids": [int(doc["document_id"])]})
        payload = {"workspace_id": w}
        with patch("src.learning.invoke_llm", return_value='{"items":[{"question":"Q","options":["A","B","C","D"],"correct_index":0,"explanation":"E"}]}'):
            quiz = self.client.post("/quiz", headers=h, json=payload).json()
        for answers in [[0], [1]]:
            self.assertEqual(self.client.post(f"/quiz/{quiz['id']}/score", headers=h, json={"answers": answers}).status_code, 200)
        with patch("src.learning.invoke_llm", return_value='{"summary":"Summary","key_points":["Key"]}'):
            self.assertEqual(self.client.post("/summarize", headers=h, json=payload).status_code, 200)
        with patch("src.learning.invoke_llm", return_value='{"cards":[{"front":"F","back":"B"}]}'):
            cards = self.client.post("/flashcards", headers=h, json=payload).json()
        self.client.post(f"/flashcards/{cards['id']}/complete", headers=h)
        history = self.client.get(f"/workspaces/{w}/history", headers=h).json()
        self.assertEqual(len(history["quizzes"][0]["attempts"]), 2)
        self.assertEqual([a["correct_count"] for a in history["quizzes"][0]["attempts"]], [0, 1])
        self.assertEqual(history["summaries"][0]["result"]["key_points"], ["Key"])
        self.assertEqual(history["flashcards"][0]["result"]["cards"][0]["front"], "F")
        stats = self.client.get(f"/workspaces/{w}/stats", headers=h).json()
        self.assertEqual((stats["totalDocuments"], stats["totalQuizzes"], stats["totalFlashcards"]), (1, 2, 1))
        self.assertEqual(self.client.get(f"/workspaces/{w}/history", headers=self.headers[1]).status_code, 404)
        self.client.delete(f"/workspaces/{w}", headers=h)
        self.assertEqual(self.client.get(f"/document-ids/{doc['document_id']}/file", headers=h).status_code, 200)

    def test_workspace_authorization_matrix_and_validation(self):
        h, other = self.headers
        w = self.client.post("/workspaces", headers=h, json={"name": "Access matrix"}).json()["id"]
        c = self.client.post(f"/workspaces/{w}/conversations", headers=h, json={}).json()["id"]
        for method, path, body in [
            ("GET", f"/workspaces/{w}", None), ("PATCH", f"/workspaces/{w}", {"name": "Stolen"}),
            ("DELETE", f"/workspaces/{w}", None), ("GET", f"/workspaces/{w}/documents", None),
            ("POST", f"/workspaces/{w}/documents", {"document_ids": [1]}),
            ("DELETE", f"/workspaces/{w}/documents/1", None),
            ("GET", f"/workspaces/{w}/conversations", None), ("POST", f"/workspaces/{w}/conversations", {}),
            ("GET", f"/workspaces/{w}/stats", None), ("GET", f"/workspaces/{w}/quiz-history", None),
            ("GET", f"/workspaces/{w}/summary-history", None), ("GET", f"/workspaces/{w}/flashcard-history", None),
            ("GET", f"/conversations/{c}/messages", None), ("POST", f"/conversations/{c}/messages", {"question": "Steal"}),
            ("PATCH", f"/conversations/{c}", {"title": "Steal"}), ("DELETE", f"/conversations/{c}", None),
        ]:
            with self.subTest(method=method, path=path):
                self.assertEqual(self.client.request(method, path, headers=other, json=body).status_code, 404)
                self.assertEqual(self.client.request(method, path, json=body).status_code, 401)
        self.assertEqual(self.client.post("/workspaces", headers=h, json={"name": "  "}).status_code, 422)
        self.assertEqual(self.client.patch(f"/workspaces/{w}", headers=h, json={"name": None}).status_code, 422)
        self.assertEqual(self.client.post("/ask", headers=h, json={"question": "Q", "workspace_id": w, "document_ids": []}).status_code, 422)

    def test_all_learning_scope_filters_and_no_embedding_duplication(self):
        from src.schemas import Summary, QuizSet, QuizItem, FlashcardSet, Flashcard
        h = self.headers[0]
        docs = [self.upload("scope-a.pdf"), self.upload("scope-b.pdf"), self.upload("scope-outside.pdf")]
        ids = [int(d["document_id"]) for d in docs]
        before = get_qdrant_client().count(settings.qdrant_collection, exact=True).count
        w = self.client.post("/workspaces", headers=h, json={"name": "Scope"}).json()["id"]
        w2 = self.client.post("/workspaces", headers=h, json={"name": "Scope copy"}).json()["id"]
        for wid in [w, w2]:
            self.assertEqual(self.client.post(f"/workspaces/{wid}/documents", headers=h, json={"document_ids": ids[:2]}).status_code, 200)
        self.assertEqual(get_qdrant_client().count(settings.qdrant_collection, exact=True).count, before)
        fixtures = [
            ("/summarize", "summarize_learning", Summary(scope="filter", summary="S")),
            ("/quiz", "generate_quiz", QuizSet(scope="filter", items=[QuizItem(question="Q", options=["A", "B", "C", "D"], correct_index=0, explanation="E")])),
            ("/flashcards", "generate_flashcards", FlashcardSet(scope="filter", cards=[Flashcard(front="F", back="B")])),
        ]
        for endpoint, function, result in fixtures:
            with patch("src.api." + function, return_value=result) as generate:
                good = self.client.post(endpoint, headers=h, json={"workspace_id": w, "document_ids": ids[:2]})
                self.assertEqual(good.status_code, 200, good.text)
                self.assertEqual(set(generate.call_args.kwargs["filters"].document_ids), {str(i) for i in ids[:2]})
                for extra in [{"document_ids": [ids[2]]}, {"filters": {"document_id": str(ids[2])}}, {"document": "scope-outside.pdf"}]:
                    self.assertEqual(self.client.post(endpoint, headers=h, json={"workspace_id": w, **extra}).status_code, 422)
                self.assertEqual(generate.call_count, 1)
        c = self.client.post(f"/workspaces/{w}/conversations", headers=h, json={}).json()["id"]
        with patch("src.api.answer") as answer:
            self.assertEqual(self.client.post("/ask", headers=h, json={"workspace_id": w2, "conversation_id": c, "question": "Q"}).status_code, 422)
            answer.assert_not_called()
        global_docs = self.client.get("/stats", headers=h).json()["totalDocuments"]
        self.assertEqual(global_docs, len(self.client.get("/documents", headers=h).json()))

    def test_cache_isolation_bounding_expiry_and_invalid_json(self):
        cache = ResultCache(maxsize=1)
        cache["first"] = {"id": 1}
        value = cache.get("first")
        value["id"] = 99
        self.assertEqual(cache.get("first")["id"], 1)
        cache["second"] = {}
        self.assertIsNone(cache.get("first"))
        expired = ResultCache(ttl=-1)
        expired["key"] = {}
        self.assertIsNone(expired.get("key"))
        for text in ["broken JSON", "[]"]:
            with self.assertRaises(RuntimeError):
                _parse_json(text)

    def test_llm_content_and_quiz_json_normalization(self):
        from src.llm import normalize_llm_content
        from src.schemas import RetrievedChunk, ChunkMetadata
        from src.learning import generate_quiz, _parse_json

        self.assertEqual(normalize_llm_content("Plain answer"), "Plain answer")
        blocks = [{"type": "text", "text": "AI answer", "extras": {"signature": "secret"}}]
        self.assertEqual(normalize_llm_content(blocks), "AI answer")
        mixed = 'Đây là kết quả:\n```json\n{"items":[]}\n```\nHết.'
        self.assertEqual(_parse_json(mixed), {"items": []})

        payload = {"items": [{"question": "Q?", "options": ["A", "B", "C", "D"],
                             "correct_index": 0, "explanation": "A is supported.",
                             "source_markers": ["S1"]}]}
        structured = [{"type": "text", "text": json.dumps(payload), "extras": {"signature": "secret"}}]
        chunk = RetrievedChunk(
            text="Fixture source",
            score=1.0,
            metadata=ChunkMetadata(document_id="1", filename="fixture.pdf", source="fixture",
                                   page=1, chunk_id="1:1:0"),
        )
        with patch("src.learning._resolve_target", return_value=([chunk], "filter", "fixture")):
            with patch("src.learning.invoke_llm", return_value=structured):
                result = generate_quiz(count=1)
        self.assertEqual(result.items[0].question, "Q?")

        fenced = "```json\n" + json.dumps(payload) + "\n```"
        with patch("src.learning._resolve_target", return_value=([chunk], "filter", "fixture")):
            with patch("src.learning.invoke_llm", return_value=fenced):
                result = generate_quiz(count=1)
        self.assertEqual(result.items[0].correct_index, 0)

        clear_learning_caches()
        with patch("src.learning._resolve_target", return_value=([chunk], "filter", "fixture")):
            with patch("src.learning.invoke_llm", return_value='{"items":'):
                with self.assertRaises(RuntimeError):
                    generate_quiz(count=1)

    def test_identical_upload_across_workspaces_is_idempotent(self):
        h = self.headers[0]
        w1 = self.client.post("/workspaces", headers=h, json={"name": "One"}).json()["id"]
        w2 = self.client.post("/workspaces", headers=h, json={"name": "Two"}).json()["id"]
        doc = self.upload("shared.pdf")
        after_first_upload = get_qdrant_client().count(settings.qdrant_collection, exact=True).count
        for workspace_id in (w1, w2, w1):
            response = self.client.post(
                f"/workspaces/{workspace_id}/documents",
                headers=h,
                json={"document_ids": [int(doc["document_id"])]},
            )
            self.assertEqual(response.status_code, 200, response.text)
        repeated = self.client.post(
            "/upload",
            headers=h,
            params={"workspace_id": w2},
            files={"file": ("shared.pdf", b"%PDF-1.4\nfixture:shared.pdf", "application/pdf")},
        )
        self.assertEqual(repeated.status_code, 200, repeated.text)
        self.assertEqual(repeated.json()["document_id"], doc["document_id"])
        self.assertEqual(len([d for d in self.client.get("/documents", headers=h).json()
                             if d["document_id"] == doc["document_id"]]), 1)
        self.assertEqual(get_qdrant_client().count(settings.qdrant_collection, exact=True).count, after_first_upload)
        self.client.delete(f"/workspaces/{w1}/documents/{doc['document_id']}", headers=h)
        self.assertEqual(len(self.client.get(f"/workspaces/{w1}/documents", headers=h).json()), 0)
        self.assertEqual(len(self.client.get(f"/workspaces/{w2}/documents", headers=h).json()), 1)


if __name__ == "__main__":
    unittest.main()
