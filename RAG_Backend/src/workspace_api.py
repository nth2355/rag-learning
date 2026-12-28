from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, ConfigDict
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from .auth.dependencies import get_current_user
from .database.connection import get_db
from .database.models import User, Document, Workspace, WorkspaceDocument, Conversation, Message, MessageCitation, QuizAttempt, QuizHistory, SummaryHistory, FlashcardHistory
from .workspaces import owned_workspace, owned_conversation

router = APIRouter(tags=["Learning workspaces"])


class ConversationInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    title: str = Field(default="Hội thoại mới", min_length=1, max_length=160)


def conversation_data(row):
    return {"id": row.id, "workspace_id": row.workspace_id, "title": row.title,
            "created_at": row.created_at.isoformat() + "Z", "updated_at": row.updated_at.isoformat() + "Z"}


@router.get("/workspaces/{workspace_id}/conversations")
def conversations(workspace_id: int, q: str = "", user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    owned_workspace(db, user.id, workspace_id)
    return [conversation_data(c) for c in db.query(Conversation).filter_by(user_id=user.id, workspace_id=workspace_id).order_by(Conversation.updated_at.desc()) if q.casefold() in c.title.casefold()]


@router.post("/workspaces/{workspace_id}/conversations", status_code=201)
def create_conversation(workspace_id: int, body: ConversationInput, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    owned_workspace(db, user.id, workspace_id).updated_at = datetime.utcnow()
    row = Conversation(user_id=user.id, workspace_id=workspace_id, title=body.title)
    db.add(row)
    db.commit()
    return conversation_data(row)


@router.patch("/conversations/{conversation_id}")
def rename_conversation(conversation_id: int, body: ConversationInput, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = owned_conversation(db, user.id, conversation_id)
    row.title = body.title
    row.updated_at = datetime.utcnow()
    db.commit()
    return conversation_data(row)


@router.delete("/conversations/{conversation_id}")
def delete_conversation(conversation_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    from .conversation_memory import memory_lock
    with memory_lock(user.id):
        row = owned_conversation(db, user.id, conversation_id)
        from .memory_index import delete_vectors
        try:
            delete_vectors(user.id, conversation_id=conversation_id)
        except Exception as exc:
            raise HTTPException(503, "Không xóa được vector hội thoại; hãy thử lại.") from exc
        db.delete(row)
        db.commit()
        return {"status": "success"}


@router.get("/conversations/{conversation_id}/messages")
def messages(conversation_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    owned_conversation(db, user.id, conversation_id)
    result = []
    for row in db.query(Message).filter_by(conversation_id=conversation_id, user_id=user.id).order_by(Message.id):
        citations = [{**c.snapshot, "document_id": str(c.document_id) if c.document_id else None, "deleted": c.document_id is None}
                     for c in db.query(MessageCitation).filter_by(message_id=row.id).order_by(MessageCitation.id)]
        result.append({"id": str(row.id), "message_id": row.id, "workspace_id": row.workspace_id,
                       "conversation_id": row.conversation_id, "role": row.role, "content": row.content,
                       "timestamp": row.created_at.isoformat() + "Z", "document_ids": row.document_ids, "citations": citations})
    return result


class WorkspaceInput(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=4000)


class WorkspacePatch(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=4000)


class DocumentSelection(BaseModel):
    document_ids: list[int] = Field(min_length=1, max_length=500)


def workspace_data(db, row):
    return {"id": row.id, "name": row.name, "description": row.description,
            "created_at": row.created_at.isoformat() + "Z", "updated_at": row.updated_at.isoformat() + "Z",
            "document_count": db.query(WorkspaceDocument).filter_by(workspace_id=row.id).count(),
            "activity_count": sum(db.query(model).filter_by(workspace_id=row.id).count() for model in (Message, QuizHistory, SummaryHistory, FlashcardHistory))}


@router.get("/workspaces")
def list_workspaces(q: str = "", user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(Workspace).filter_by(user_id=user.id).order_by(Workspace.updated_at.desc()).all()
    return [workspace_data(db, r) for r in rows if q.casefold() in (r.name + " " + r.description).casefold()]


@router.post("/workspaces", status_code=201)
def create_workspace(body: WorkspaceInput, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = Workspace(user_id=user.id, **body.model_dump())
    db.add(row)
    db.commit()
    return workspace_data(db, row)


@router.get("/workspaces/{workspace_id}")
def get_workspace(workspace_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return workspace_data(db, owned_workspace(db, user.id, workspace_id))


@router.patch("/workspaces/{workspace_id}")
def update_workspace(workspace_id: int, body: WorkspacePatch, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = owned_workspace(db, user.id, workspace_id)
    for key, value in body.model_dump(exclude_unset=True).items():
        if value is None:
            raise HTTPException(422, "Tên và mô tả không được là null.")
        setattr(row, key, value)
    row.updated_at = datetime.utcnow()
    db.commit()
    return workspace_data(db, row)


@router.delete("/workspaces/{workspace_id}")
def remove_workspace(workspace_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    from .conversation_memory import memory_lock
    with memory_lock(user.id):
        row = owned_workspace(db, user.id, workspace_id)
        from .memory_index import delete_vectors
        try:
            delete_vectors(user.id, workspace_id=workspace_id)
        except Exception as exc:
            raise HTTPException(503, "Không xóa được vector góc học tập; hãy thử lại.") from exc
        db.delete(row)
        db.commit()
        return {"status": "success"}


@router.get("/workspaces/{workspace_id}/documents")
def workspace_documents(workspace_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    owned_workspace(db, user.id, workspace_id)
    from .api import documents
    ids = {str(r.document_id) for r in db.query(WorkspaceDocument).filter_by(workspace_id=workspace_id)}
    return [d for d in documents(user, db) if d.document_id in ids]


@router.post("/workspaces/{workspace_id}/documents")
def add_documents(workspace_id: int, body: DocumentSelection, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    workspace = owned_workspace(db, user.id, workspace_id)
    ids = set(body.document_ids)
    owned = {d.id for d in db.query(Document).filter(Document.user_id == user.id, Document.id.in_(ids))}
    if owned != ids:
        raise HTTPException(404, "Không tìm thấy tất cả tài liệu của bạn.")
    existing = {r.document_id for r in db.query(WorkspaceDocument).filter_by(workspace_id=workspace_id)}
    for doc_id in ids - existing:
        db.add(WorkspaceDocument(workspace_id=workspace_id, document_id=doc_id))
    workspace.updated_at = datetime.utcnow()
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Liên kết vừa thay đổi; tải lại và thử lại.")
    return {"status": "success"}


@router.delete("/workspaces/{workspace_id}/documents/{document_id}")
def detach_document(workspace_id: int, document_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    from .conversation_memory import memory_lock
    with memory_lock(user.id):
        owned_workspace(db, user.id, workspace_id).updated_at = datetime.utcnow()
        db.query(WorkspaceDocument).filter_by(workspace_id=workspace_id, document_id=document_id).delete()
        db.commit()
        return {"status": "success"}


@router.get("/workspaces/{workspace_id}/history")
def workspace_history(workspace_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    owned_workspace(db, user.id, workspace_id)
    from .history import learning_history
    return learning_history(db, user.id, workspace_id)


@router.get("/workspaces/{workspace_id}/quiz-history")
def quiz_history(workspace_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return workspace_history(workspace_id, user, db)["quizzes"]


@router.get("/workspaces/{workspace_id}/summary-history")
def summary_history(workspace_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return workspace_history(workspace_id, user, db)["summaries"]


@router.get("/workspaces/{workspace_id}/flashcard-history")
def flashcard_history(workspace_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return workspace_history(workspace_id, user, db)["flashcards"]


@router.get("/history")
def all_history(legacy: bool = False, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    from .history import learning_history
    return learning_history(db, user.id, legacy=legacy)


@router.get("/workspaces/{workspace_id}/stats")
def workspace_stats(workspace_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    owned_workspace(db, user.id, workspace_id)
    from .history import statistics
    return statistics(db, user.id, workspace_id)
