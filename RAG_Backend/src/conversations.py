from datetime import datetime
from fastapi import HTTPException
from .database.models import Conversation, Message, MessageCitation
from .workspaces import owned_conversation, filter_ids, touch_workspace


def persist_answer(db, user_id, req, result):
    if req.conversation_id is not None:
        conversation = owned_conversation(db, user_id, req.conversation_id)
        if conversation.workspace_id != req.workspace_id:
            raise HTTPException(422, "Hội thoại không thuộc góc học tập hiện tại.")
    else:
        conversation = Conversation(user_id=user_id, workspace_id=req.workspace_id)
        db.add(conversation)
        db.flush()
    if conversation.title == "Hội thoại mới":
        conversation.title = req.question.strip()[:160]
    conversation.updated_at = datetime.utcnow()
    touch_workspace(db, user_id, req.workspace_id)
    ids = filter_ids(req.filters)
    question = Message(user_id=user_id, workspace_id=req.workspace_id, conversation_id=conversation.id,
                       role="user", content=req.question, document_ids=ids)
    reply = Message(user_id=user_id, workspace_id=req.workspace_id, conversation_id=conversation.id,
                    role="assistant", content=result.answer, document_ids=ids)
    db.add_all([question, reply])
    db.flush()
    for citation in result.citations:
        doc_id = int(citation.document_id) if str(citation.document_id).isdigit() else None
        if doc_id not in ids:
            raise HTTPException(502, "Nguồn trả về nằm ngoài phạm vi đã chọn.")
        db.add(MessageCitation(message_id=reply.id, document_id=doc_id, snapshot=citation.model_dump()))
    result.conversation_id = conversation.id
    result.message_id = reply.id
    from .database.models import TurnUsage
    from .conversation_memory import update_session
    from .config import settings
    if settings.context_enabled:
        update_session(db, user_id, req.workspace_id, conversation.id, ids, req.question)
    if result.usage is not None:
        db.add(TurnUsage(message_id=reply.id, metrics=result.usage))
    db.commit()
    # Incremental indexing is derived work: failure must not lose a saved answer.
    from time import perf_counter
    started = perf_counter()
    if settings.context_enabled and settings.context_recall_enabled:
        from .conversation_memory import scoped_messages
        if scoped_messages(db, user_id, req.workspace_id, conversation.id).count() > settings.context_recent_messages:
            try:
                from .memory_index import sync_index
                sync_index(db, user_id, req.workspace_id, conversation.id, ids)
            except Exception:
                db.rollback()
                if result.usage is not None:
                    result.usage["events"].append("index_deferred")
    if result.usage is not None:
        result.usage["memory_update_ms"] = round((perf_counter() - started) * 1000, 2)
        result.usage["latency_ms"] += result.usage["memory_update_ms"]
        usage_row = db.query(TurnUsage).filter_by(message_id=reply.id).first()
        usage_row.metrics = dict(result.usage)
        db.commit()
    if not settings.context_debug:
        result.usage = None
    return result
