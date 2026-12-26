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
    db.commit()
    return result
