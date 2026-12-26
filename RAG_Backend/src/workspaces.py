"""Ownership boundary: RAG receives only validated document IDs."""
from datetime import datetime
from fastapi import HTTPException
from .database.models import Workspace, WorkspaceDocument, Document, Conversation
from .filters import MetadataFilter


def owned_workspace(db, user_id, workspace_id):
    row = db.query(Workspace).filter_by(id=workspace_id, user_id=user_id).first()
    if row is None:
        raise HTTPException(404, "Không tìm thấy góc học tập của bạn.")
    return row


def owned_conversation(db, user_id, conversation_id):
    row = db.query(Conversation).filter_by(id=conversation_id, user_id=user_id).first()
    if row is None:
        raise HTTPException(404, "Không tìm thấy hội thoại của bạn.")
    owned_workspace(db, user_id, row.workspace_id)
    return row


def scope_filters(db, user_id, workspace_id, requested=None, filters=None, document=None):
    owned_workspace(db, user_id, workspace_id)
    docs = db.query(Document).join(WorkspaceDocument, WorkspaceDocument.document_id == Document.id).filter(
        WorkspaceDocument.workspace_id == workspace_id, Document.user_id == user_id,
        Document.status.in_(["ready", "indexed"])).all()
    allowed = {str(d.id) for d in docs}
    f = filters.model_copy(deep=True) if filters else MetadataFilter()
    selections = []
    if requested is not None:
        selections.append({str(i) for i in requested})
    if f.document_id:
        selections.append({f.document_id})
    if f.document_ids:
        selections.append(set(f.document_ids))
    for selected in selections:
        if not selected or not selected <= allowed:
            raise HTTPException(422, "Tài liệu được chọn không thuộc góc học tập hoặc chưa sẵn sàng.")
    ids = allowed.copy()
    for selected in selections:
        ids &= selected
    names = f.filenames or ([document or f.filename] if document or f.filename else [])
    if names and names != ["Tất cả tài liệu"]:
        if any(name not in {d.original_filename for d in docs} for name in names):
            raise HTTPException(422, "Tên tài liệu không thuộc góc học tập.")
        ids &= {str(d.id) for d in docs if d.original_filename in names}
    if not ids:
        raise HTTPException(422, "Góc học tập chưa có tài liệu sẵn sàng trong phạm vi được chọn.")
    f.filename = f.filenames = f.document_id = None
    f.document_ids = sorted(ids, key=int)
    return f


def filter_ids(filters):
    return [int(i) for i in (filters.document_ids or ([filters.document_id] if filters.document_id else [])) if str(i).isdigit()]


def touch_workspace(db, user_id, workspace_id):
    if workspace_id is not None:
        owned_workspace(db, user_id, workspace_id).updated_at = datetime.utcnow()
