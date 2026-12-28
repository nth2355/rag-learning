from contextlib import asynccontextmanager
from typing import Literal
from .config import settings
from pydantic import BaseModel, Field
import gc
import torch
from fastapi import FastAPI, UploadFile, File, HTTPException, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from .filters import MetadataFilter
from .indexing import save_and_ingest_pdf
from .rag import answer
from .indexing import delete_document
from .learning import summarize_learning, generate_quiz, generate_flashcards
from .schemas import (
    RagAnswer,
    Summary,
    DocumentInfo,
    UploadResponse,
    QuizSet,
    FlashcardSet
)
from .store import get_embedding_model, get_qdrant_client, get_reranker
from src.database.connection import engine, Base, get_db
from src.auth.dependencies import get_current_user
from src.database.models import User, Document, ChatHistory, QuizHistory, FlashcardHistory, SummaryHistory
from sqlalchemy.orm import Session
from src.auth_api import router as auth_router
from .workspace_api import router as workspace_router
from .workspaces import scope_filters, filter_ids, owned_workspace, touch_workspace
from .database.models import WorkspaceDocument, Workspace

class ScopedRequest(BaseModel):
    workspace_id: int | None = Field(default=None, gt=0)
    document_ids: list[int] | None = Field(default=None, min_length=1, max_length=500)


class AskRequest(ScopedRequest):
    conversation_id: int | None = Field(default=None, gt=0)
    question: str = Field(min_length=1, max_length=20000)
    k: int | None = Field(default=None, ge=1, le=64)
    filters: MetadataFilter | None = None
class SummarizeRequest(ScopedRequest):
    length: Literal["short", "medium", "long"] = "medium"
    focus: str = Field(default="Tổng quan", max_length=200)
    instructions: str = Field(default="", max_length=2000)
    document: str | None = None
    query: str | None = None
    filters: MetadataFilter | None = None
    k: int | None = Field(default=None, ge=1, le=64)

class QuizzRequest(ScopedRequest):
    difficulty: Literal["easy", "medium", "hard"] = "medium"
    document: str | None = None
    query: str | None = None
    filters: MetadataFilter | None = None
    count: int | None = Field(default=None, ge=1, le=50)
    k: int | None = Field(default=None, ge=1, le=64)
class FlashcardsRequest(ScopedRequest):
    document: str | None = None
    query: str | None = None
    filters: MetadataFilter | None = None
    count: int | None = Field(default=None, ge=1, le=50)
    k: int | None = Field(default=None, ge=1, le=64)

@asynccontextmanager
async def lifespan(app: FastAPI):
    from .database.migrations import migrate
    migrate(engine)
    get_qdrant_client()
    if settings.preload_models:
        get_embedding_model()
        get_reranker()
    try:
        yield
    finally:
        get_qdrant_client().close()
        get_qdrant_client.cache_clear()
        from .store import get_vector_store
        get_vector_store.cache_clear()
        engine.dispose()
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()

# KHỞI TẠO FASTAPI APP VỚI LIFESPAN
app = FastAPI(
    title="RAG Learning API",
    description="Generate Q&A, summarize, quizzes and flashcards over indexed PDFs",
    version="0.1.0",
    lifespan=lifespan
)

app.include_router(auth_router)
app.include_router(workspace_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

def enforce_user_filters(req_filters: MetadataFilter | None, document: str | None, current_user_id: int, db: Session) -> MetadataFilter:
    f = req_filters.model_copy(deep=True) if req_filters else MetadataFilter()
    query = db.query(Document).filter(Document.user_id == current_user_id, Document.status.in_(["ready", "indexed"]))
    doc_name = document or f.filename
    if doc_name and doc_name != "Tất cả tài liệu":
        matches = query.filter(Document.original_filename == doc_name).all()
        if not matches:
            raise HTTPException(status_code=404, detail="Không tìm thấy tài liệu sẵn sàng của bạn.")
        if len(matches) > 1:
            raise HTTPException(status_code=409, detail="Tên tài liệu bị trùng. Hãy đổi tên hoặc xóa bản trùng.")
        allowed = [str(matches[0].id)]
    else:
        documents = query.all()
        allowed = [str(d.id) for d in documents]
        if f.filenames:
            allowed = [str(d.id) for d in documents if d.original_filename in f.filenames]
    requested = [f.document_id] if f.document_id else f.document_ids
    if requested:
        allowed = [doc_id for doc_id in allowed if doc_id in requested]
    f.filename = f.filenames = None
    f.document_id = allowed[0] if len(allowed) == 1 else ("none" if not allowed else None)
    f.document_ids = allowed if len(allowed) > 1 else None
    return f

def resolve_request_scope(req, user_id, db):
    if req.workspace_id is not None:
        return scope_filters(db, user_id, req.workspace_id, req.document_ids, req.filters, getattr(req, "document", None))
    filters = req.filters
    if req.document_ids is not None:
        filters = filters.model_copy(deep=True) if filters else MetadataFilter()
        filters.document_ids = [str(i) for i in req.document_ids]
    return enforce_user_filters(filters, getattr(req, "document", None), user_id, db)

@app.get("/health")
def health():
    return {"status": "ok"}

@app.get("/documents", response_model=list[DocumentInfo])
def documents(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    docs = db.query(Document).filter(Document.user_id == current_user.id).all()
    from .config import settings
    return [
        DocumentInfo(
            document_id=str(d.id),
            filename=d.original_filename,
            source=d.stored_filename,
            status=d.status,
            workspaces=[{"id": w.id, "name": w.name} for w in db.query(Workspace).join(WorkspaceDocument, WorkspaceDocument.workspace_id == Workspace.id).filter(WorkspaceDocument.document_id == d.id, Workspace.user_id == current_user.id)],
            created_at=d.created_at.isoformat() + "Z" if d.created_at else None,
            size_bytes=(settings.data_dir / d.stored_filename).stat().st_size if (settings.data_dir / d.stored_filename).exists() else None
        )
        for d in docs
    ]

@app.post("/upload", response_model=UploadResponse)
def upload(
    file: UploadFile = File(...),
    workspace_id: int | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if workspace_id is not None:
        owned_workspace(db, current_user.id, workspace_id)
    content = file.file.read(settings.max_upload_bytes + 1)
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="PDF vượt giới hạn dung lượng cho phép.")
    result = save_and_ingest_pdf(file.filename or "", content, user_id=current_user.id, db=db)
    if workspace_id is not None:
        owned_workspace(db, current_user.id, workspace_id)
        existing_association = db.query(WorkspaceDocument).filter_by(
            workspace_id=workspace_id,
            document_id=int(result["document_id"]),
        ).first()
        if existing_association is None:
            db.add(WorkspaceDocument(workspace_id=workspace_id, document_id=int(result["document_id"])))
            db.commit()
    return result

@app.get("/document-ids/{document_id}/file")
def document_file(document_id: int, download: bool = False, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    document = db.query(Document).filter(Document.id == document_id, Document.user_id == current_user.id).first()
    if not document:
        raise HTTPException(status_code=404, detail="Không tìm thấy tài liệu của bạn.")
    root = settings.data_dir.resolve()
    path = (root / document.stored_filename).resolve()
    if not path.is_relative_to(root) or not path.is_file():
        raise HTTPException(status_code=404, detail="Tệp PDF không còn tồn tại.")
    return FileResponse(
        path, media_type="application/pdf", filename=document.original_filename,
        content_disposition_type="attachment" if download else "inline",
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )

@app.post("/ask", response_model=RagAnswer)
def ask_endpoint(
    req: AskRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    from .conversation_memory import memory_lock
    with memory_lock(current_user.id):
        try:
            if req.conversation_id is not None:
                from .workspaces import owned_conversation
                conversation = owned_conversation(db, current_user.id, req.conversation_id)
                if req.workspace_id is not None and req.workspace_id != conversation.workspace_id:
                    raise HTTPException(422, "Hội thoại không thuộc góc học tập hiện tại.")
                req.workspace_id = conversation.workspace_id
            req.filters = resolve_request_scope(req, current_user.id, db)

            from .context_budget import track_turn
            from .conversation_memory import prepare_context
            with track_turn() as metrics:
                context = None
                if settings.context_enabled:
                    context = prepare_context(db, current_user.id, req.workspace_id, req.conversation_id,
                                              filter_ids(req.filters), req.question)
                    conversation_history = context.recent
                else:
                    conversation_history = []
                    if req.conversation_id is not None:
                        from .database.models import Message
                        rows = db.query(Message).filter(
                            Message.conversation_id == req.conversation_id,
                            Message.user_id == current_user.id,
                        ).order_by(Message.id.desc()).limit(12).all()
                        size = 0
                        for row in reversed(rows):
                            content = row.content[:4000]
                            cost = len(content) + len(row.role) + 2
                            if size + cost > 12000:
                                break
                            conversation_history.append({"role": row.role, "content": content})
                            size += cost
                res = answer(question=req.question, k=req.k, filters=req.filters,
                             conversation_history=conversation_history, memory_context=context)
            res.usage = metrics

            if req.workspace_id is not None:
                resolve_request_scope(req, current_user.id, db)
                from .conversations import persist_answer
                return persist_answer(db, current_user.id, req, res)

            # Legacy unassigned history remains accessible.
            resolved_doc_id = None
            if req.filters and req.filters.document_id:
                try:
                    resolved_doc_id = int(req.filters.document_id)
                except ValueError:
                    pass

            chat_log = ChatHistory(
                user_id=current_user.id,
                document_id=resolved_doc_id,
                question=req.question,
                answer=res.answer
            )
            db.add(chat_log)
            db.commit()

            return res

        except ValueError as e:
            raise HTTPException(status_code=422, detail=str(e)) from e
        except RuntimeError as e:
            raise HTTPException(
                status_code=503,
                detail=str(e)
            )

@app.post("/summarize", response_model=Summary)
def summarize_endpoint(
    req: SummarizeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    try:
        req.filters = resolve_request_scope(req, current_user.id, db)

        res = summarize_learning(
            document=None,
            query=req.query,
            filters=req.filters,
            k=req.k,
            length=req.length,
            focus=req.focus,
            instructions=req.instructions,
        )

        resolved_doc_id = None
        if req.filters and req.filters.document_id:
            try:
                resolved_doc_id = int(req.filters.document_id)
            except ValueError:
                pass

        summary_log = SummaryHistory(
            workspace_id=req.workspace_id, document_ids=filter_ids(req.filters), result_data={**res.model_dump(exclude={"chunks"})},
            user_id=current_user.id,
            document_id=resolved_doc_id,
            summary=res.summary
        )
        resolve_request_scope(req, current_user.id, db)
        touch_workspace(db, current_user.id, req.workspace_id)
        db.add(summary_log)
        db.commit()

        return res

    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    except RuntimeError as e:
        raise HTTPException(
            status_code=503,
            detail=str(e)
        )

@app.post("/quiz", response_model=QuizSet)
def quiz_endpoint(
    req: QuizzRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    try:
        req.filters = resolve_request_scope(req, current_user.id, db)

        res = generate_quiz(
            document=None,
            query=req.query,
            filters=req.filters,
            count=req.count,
            k=req.k,
            difficulty=req.difficulty,
        )

        resolved_doc_id = None
        if req.filters and req.filters.document_id:
            try:
                resolved_doc_id = int(req.filters.document_id)
            except ValueError:
                pass

        items_data = [item.model_dump() for item in res.items]

        quiz_log = QuizHistory(
            workspace_id=req.workspace_id, document_ids=filter_ids(req.filters), result_data={**res.model_dump(exclude={"chunks"}), "difficulty": req.difficulty, "topic": req.query},
            user_id=current_user.id,
            document_id=resolved_doc_id,
            quiz_data={"items": items_data},
            score=None
        )
        resolve_request_scope(req, current_user.id, db)
        touch_workspace(db, current_user.id, req.workspace_id)
        db.add(quiz_log)
        db.commit()
        db.refresh(quiz_log)

        res.id = quiz_log.id
        return res
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    except RuntimeError as e:
        raise HTTPException(
            status_code=503,
            detail=str(e)
        )

@app.post("/flashcards", response_model=FlashcardSet)
def flashcards_endpoint(
    req: FlashcardsRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    try:
        req.filters = resolve_request_scope(req, current_user.id, db)

        res = generate_flashcards(
            document=None,
            query=req.query,
            filters=req.filters,
            count=req.count,
            k=req.k,
        )

        resolved_doc_id = None
        if req.filters and req.filters.document_id:
            try:
                resolved_doc_id = int(req.filters.document_id)
            except ValueError:
                pass

        cards_data = [card.model_dump() for card in res.cards]

        fc_log = FlashcardHistory(
            workspace_id=req.workspace_id, document_ids=filter_ids(req.filters), result_data={**res.model_dump(exclude={"chunks"})},
            user_id=current_user.id,
            document_id=resolved_doc_id,
            flashcards_data={"cards": cards_data}
        )
        resolve_request_scope(req, current_user.id, db)
        touch_workspace(db, current_user.id, req.workspace_id)
        db.add(fc_log)
        db.commit()
        db.refresh(fc_log)

        res.id = fc_log.id
        return res

    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e
    except RuntimeError as e:
        raise HTTPException(
            status_code=503,
            detail=str(e)
        )

@app.delete("/documents/{filename}")
def delete_document_endpoint(
    filename: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    try:
        res = delete_document(filename, user_id=current_user.id, db=db)
        return res
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail="Không thể xóa tài liệu. Có thể thử lại.") from e

@app.delete("/document-ids/{document_id}")
def delete_document_by_id(document_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    try:
        return delete_document("", user_id=current_user.id, db=db, document_id=document_id)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(503, "Không thể xóa tài liệu. Có thể thử lại.") from exc

class ScoreSubmit(BaseModel):
    answers: list[int | None] = Field(max_length=50)

@app.post("/quiz/{quiz_id}/score")
def submit_quiz_score(quiz_id: int, payload: ScoreSubmit, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    quiz = db.query(QuizHistory).filter(QuizHistory.id == quiz_id, QuizHistory.user_id == current_user.id).first()
    if not quiz:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài quiz của bạn.")
    items = quiz.quiz_data.get("items", [])
    if len(payload.answers) != len(items):
        raise HTTPException(status_code=422, detail="Số câu trả lời không khớp bài quiz.")
    for answer, item in zip(payload.answers, items):
        if answer is not None and not 0 <= answer < len(item["options"]):
            raise HTTPException(status_code=422, detail="Lựa chọn đáp án không hợp lệ.")
    score = sum(a == item["correct_index"] for a, item in zip(payload.answers, items))
    from .database.models import QuizAttempt
    attempt = QuizAttempt(user_id=current_user.id, workspace_id=quiz.workspace_id, quiz_id=quiz.id,
                          answers=payload.answers, correct_count=score, incorrect_count=len(items)-score, total_questions=len(items))
    db.add(attempt)
    touch_workspace(db, current_user.id, quiz.workspace_id)
    db.commit()
    return {"status": "success", "score": score, "attempt_id": attempt.id}

@app.post("/flashcards/{set_id}/complete")
def complete_flashcards(set_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    session = db.query(FlashcardHistory).filter(FlashcardHistory.id == set_id, FlashcardHistory.user_id == current_user.id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Không tìm thấy bộ flashcard của bạn.")
    data = dict(session.flashcards_data)
    data.setdefault("completed_at", datetime.utcnow().isoformat() + "Z")
    session.flashcards_data = data
    touch_workspace(db, current_user.id, session.workspace_id)
    db.commit()
    return {"status": "success"}

from datetime import datetime, timedelta, timezone

@app.get("/stats")
def get_dashboard_stats(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    from .history import statistics
    return statistics(db, current_user.id)


@app.post("/conversations/{conversation_id}/messages", response_model=RagAnswer)
def send_conversation_message(conversation_id: int, req: AskRequest, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if req.conversation_id is not None and req.conversation_id != conversation_id:
        raise HTTPException(422, "Conversation ID mismatch.")
    req.conversation_id = conversation_id
    return ask_endpoint(req, current_user, db)
