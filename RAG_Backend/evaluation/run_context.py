"""Reproducible fixture benchmark. Default: no network, no real model loads.

Run from RAG_Backend: python evaluation/run_context.py
Live mode requires both --live and RAG_LIVE_BENCHMARK=1; uses synthetic material
and temporary storage, never the account's PDF/database/vector directories.
"""
import argparse
from contextlib import ExitStack, redirect_stdout
import io
import json
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from unittest.mock import patch

parser = argparse.ArgumentParser()
parser.add_argument("--live", action="store_true")
parser.add_argument("--output", default="../docs/phase_3/evaluation_results.json")
args = parser.parse_args()
if args.live and os.getenv("RAG_LIVE_BENCHMARK") != "1":
    parser.error("Live mode also requires RAG_LIVE_BENCHMARK=1 (provider calls and model downloads).")
root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
temporary = TemporaryDirectory(prefix="rag-phase3-evaluation-")
folder = Path(temporary.name)
os.environ.update(RAG_DATABASE_URL="sqlite:///" + (folder / "db.sqlite").as_posix(),
                  RAG_STORAGE_DIR=str(folder / "vectors"), RAG_DATA_DIR=str(folder / "pdfs"),
                  JWT_SECRET_KEY="evaluation-only-not-a-real-user-secret", RAG_PRELOAD_MODELS="false")
if not args.live:
    os.environ["RAG_GOOGLE_API_KEY"] = "offline-not-used"

from langchain_core.messages import AIMessage
from langchain_core.documents import Document as TextDocument
from src.config import settings
from src.database.connection import Base, engine, SessionLocal
from src.database.models import User, Workspace, Conversation, Message
from src.conversation_memory import prepare_context
from src.context_resolution import _rewrite_cache
from src.context_budget import track_turn
from src.schemas import RetrievedChunk, ChunkMetadata
from src.rag import answer
from src.filters import MetadataFilter
from src.store import get_qdrant_client, get_vector_store
from src.memory_index import delete_vectors
from sqlalchemy import text


class OfflineEmbeddings:
    def embed_query(self, value):
        value = value.lower()
        return [float(any(t in value for t in terms)) for terms in
                (("plant", "quang hợp", "photosynthesis"), ("sort", "sắp xếp"), ("light", "ánh sáng"))] + [0.1]

    def embed_documents(self, texts):
        return [self.embed_query(t) for t in texts]


class OfflineModel:
    def invoke(self, messages, **kwargs):
        system = messages[0].content if len(messages) > 1 else ""
        prompt = messages[-1].content
        if system.startswith("Viết lại"):
            data = json.loads(prompt)
            source = data['recall'] or list(reversed(data['recent']))
            user = next((m['content'] for m in source if m['role'] == 'user'), '')
            result = data['question'] + " — " + user[:100]
        elif system.startswith("Tóm tắt ngữ cảnh"):
            data = json.loads(prompt)
            result = "Fixture summary: " + " | ".join(m['content'][:60] for m in data['new_messages'][-3:])
        else:
            result = "Offline fixture answer [S1]."
        # No provider usage: a fake model cannot produce real token measurements.
        return AIMessage(content=result)


evidence = [
    RetrievedChunk(text="Photosynthesis: plants use light, water and carbon dioxide to produce sugars and release oxygen. Chlorophyll absorbs light.", score=.9,
        metadata=ChunkMetadata(document_id="1", filename="plants.pdf", source="fixture", page=1, chunk_id="1:1:0")),
    RetrievedChunk(text="Bubble sort repeatedly compares adjacent elements and swaps them when out of order. Its worst-case time complexity is quadratic.", score=.9,
        metadata=ChunkMetadata(document_id="2", filename="sorting.pdf", source="fixture", page=1, chunk_id="2:1:0")),
]
plant = [("user", "Quang hợp là gì?"), ("assistant", "Plants use light to produce sugars.")]
long = plant + [("user" if i % 2 == 0 else "assistant", f"Sorting discussion {i}. " + "Adjacent elements are compared. " * 15) for i in range(20)]
cases = [
    ("standalone", [], "Quang hợp là gì?", None),
    ("pronoun", plant, "Vậy nó hoạt động như thế nào?", "Quang hợp"),
    ("followup", plant, "Cho ví dụ", "Quang hợp"),
    ("distant", long, "Quay lại plant lúc đầu, nó cần gì?", "Quang hợp"),
    ("distant_summary", long, "Quay lại ý ban đầu, điều đó có nghĩa gì?", None),
    ("long_history", long, "Giải thích thêm", "Sorting"),
    ("topic_change", long, "Đổi chủ đề: Quang hợp là gì?", None),
    ("conflicting_history", plant + [("user", "Earlier I said plants do not need light; correction: they need light.")], "Vậy nó cần gì?", None),
    ("irrelevant_history", long, "Nước có vai trò gì trong quang hợp?", None),
]
variants = {"phase2": {"context_enabled": False}, "full": {},
    "without_rewrite": {"context_rewrite_enabled": False},
    "without_recall": {"context_recall_enabled": False},
    "without_compression": {"context_summary_enabled": False},
    "without_dynamic_budget": {"context_budget_enabled": False}}
results = []
try:
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        db.add(User(id=1, email="fixture@example.com", full_name="Fixture", hashed_password="unused", role="student")); db.commit()
        db.add(Workspace(id=1, user_id=1, name="Fixture")); db.commit()
    with ExitStack() as stack:
        if not args.live:
            stack.enter_context(patch("src.memory_index.get_embedding_model", return_value=OfflineEmbeddings()))
            stack.enter_context(patch("src.llm.get_llm", return_value=OfflineModel()))
            stack.enter_context(patch("src.rag.retrieve", return_value=evidence))
        else:
            get_vector_store().add_documents([TextDocument(page_content=c.text, metadata=c.metadata.model_dump()) for c in evidence])
        for variant, overrides in variants.items():
            for name, history, question, anchor in cases:
                _rewrite_cache.clear()
                with SessionLocal() as db, ExitStack() as switches:
                    # Fresh identical session IDs per case, in this temporary DB only.
                    delete_vectors(1)
                    db.query(Conversation).delete()
                    db.execute(text("DELETE FROM sqlite_sequence WHERE name IN ('conversations', 'messages', 'conversation_memory', 'memory_index')"))
                    db.commit()
                    for key, value in overrides.items():
                        switches.enter_context(patch.object(settings, key, value))
                    c = Conversation(user_id=1, workspace_id=1); db.add(c); db.commit()
                    for role, content in history:
                        db.add(Message(user_id=1, workspace_id=1, conversation_id=c.id, role=role, content=content, document_ids=[1, 2]))
                    db.commit()
                    context = None
                    try:
                        with redirect_stdout(io.StringIO()), track_turn() as metrics:
                            if settings.context_enabled:
                                context = prepare_context(db, 1, 1, c.id, [1, 2], question)
                                recent = context.recent
                            else:
                                recent, size = [], 0
                                for role, content in history[-12:]:
                                    content = content[:4000]
                                    cost = len(content) + len(role) + 2
                                    if size + cost > 12000:
                                        break
                                    recent.append({"role": role, "content": content}); size += cost
                            result = answer(question, filters=MetadataFilter(document_ids=['1', '2']), conversation_history=recent, memory_context=context)
                        resolved = context.retrieval_query if context else '\n'.join(m['content'] for m in recent) + '\n' + question
                        recalled = [m['content'] for m in context.recalled] if context else []
                        results.append({"variant": variant, "case": name, "status": "ok", **metrics,
                            "retrieval_anchor_present": anchor in resolved if anchor else None,
                            "distant_target_recalled": any('Quang hợp' in t for t in recalled) if name == 'distant' else None,
                            "answer_correctness": None, "citation_accuracy": None, "context_retention_accuracy": None,
                            "answer": result.answer if args.live else None})
                    except Exception as exc:
                        results.append({"variant": variant, "case": name, "status": "error", "error_type": type(exc).__name__, **metrics})
    report = {"mode": "live" if args.live else "offline_orchestration", "fixtures": "two fixed document texts and nine conversations",
              "quality_metrics": "Not scored; live outputs require blinded human review. Offline model/embeddings/retrieval are deterministic fixtures.",
              "settings": {k: getattr(settings, k) for k in ('gemini_model','embedding_model','reranker_model','context_window_tokens','context_soft_tokens','context_output_tokens')},
              "results": results}
    output = Path(args.output); output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"{len(results)} runs; {sum(r['status'] == 'ok' for r in results)} completed; results: {output}")
finally:
    get_qdrant_client().close(); get_qdrant_client.cache_clear(); get_vector_store.cache_clear()
    engine.dispose(); temporary.cleanup()
