"""Derived vectors only; message text is loaded from authorized SQL rows."""
import hashlib
import json
from qdrant_client import models as qm
from .store import get_qdrant_client, get_embedding_model
from .config import settings
from .database.models import Message, MemoryIndex, ConversationMemory
from .conversation_memory import scoped_messages, allowed_message, message_data


def fingerprint(message):
    return hashlib.sha256(json.dumps([message.role, message.content, sorted(message.document_ids or []),
                                     settings.embedding_model], ensure_ascii=False).encode()).hexdigest()


def condition(key, value):
    return qm.FieldCondition(key=key, match=qm.MatchValue(value=value))


def sync_index(db, user_id, workspace_id, conversation_id, document_ids):
    client = get_qdrant_client()
    name = settings.memory_collection
    exists = client.collection_exists(name)
    # SQL markers are hints only: a missing collection triggers bounded rebuild.
    query = scoped_messages(db, user_id, workspace_id, conversation_id)
    if exists:
        query = query.outerjoin(MemoryIndex, Message.id == MemoryIndex.message_id).filter(MemoryIndex.id.is_(None))
    rows = []
    for row in query.order_by(Message.id).yield_per(settings.memory_index_batch):
        if allowed_message(row, document_ids):
            rows.append(row)
        if len(rows) >= settings.memory_index_batch:
            break
    if not rows:
        return 0
    existing = {p.id: p for p in client.retrieve(name, ids=[m.id for m in rows], with_payload=True)
                } if exists else {}
    missing = [m for m in rows if m.id not in existing or (existing[m.id].payload or {}).get("content_hash") != fingerprint(m)]
    embeddings = get_embedding_model().embed_documents([m.content for m in missing]) if missing else []
    if not exists:
        client.create_collection(name, vectors_config=qm.VectorParams(size=len(embeddings[0]), distance=qm.Distance.COSINE))
    points = [qm.PointStruct(id=m.id, vector=vector, payload={
        "user_id": user_id, "workspace_id": workspace_id, "conversation_id": conversation_id,
        "message_id": m.id, "document_ids": m.document_ids, "content_hash": fingerprint(m),
    }) for m, vector in zip(missing, embeddings)]
    if points:
        client.upsert(name, points=points, wait=True)
    for m in rows:
        record = db.query(MemoryIndex).filter_by(message_id=m.id).first()
        if record is None:
            db.add(MemoryIndex(message_id=m.id, content_hash=fingerprint(m)))
        else:
            record.content_hash = fingerprint(m)
    db.commit()
    return len(points)


def recall(db, user_id, workspace_id, conversation_id, document_ids, query, excluded=()):
    client = get_qdrant_client()
    if not client.collection_exists(settings.memory_collection):
        return []
    filters = qm.Filter(must=[condition("user_id", user_id), condition("workspace_id", workspace_id),
                             condition("conversation_id", conversation_id)])
    if excluded:
        filters.must_not = [qm.HasIdCondition(has_id=list(excluded))]
    hits = client.query_points(settings.memory_collection,
        query=get_embedding_model().embed_query(query), query_filter=filters,
        limit=settings.memory_recall_k * 3, score_threshold=settings.memory_similarity_threshold,
        with_payload=True, with_vectors=False).points
    result, seen = [], set()
    for hit in hits:
        row = scoped_messages(db, user_id, workspace_id, conversation_id).filter(Message.id == hit.id).first()
        if row is None or row.id in excluded or not allowed_message(row, document_ids):
            continue
        if (hit.payload or {}).get("content_hash") != fingerprint(row):
            continue  # Never return stale vectors for edited or reassigned messages.
        normalized = " ".join(row.content.split())
        if normalized in seen:
            continue
        result.append(message_data(row))
        seen.add(normalized)
        if len(result) == settings.memory_recall_k:
            break
    return result


def delete_vectors(user_id, *, workspace_id=None, conversation_id=None, document_id=None):
    client = get_qdrant_client()
    if not client.collection_exists(settings.memory_collection):
        return
    must = [condition("user_id", user_id)]
    if workspace_id is not None:
        must.append(condition("workspace_id", workspace_id))
    if conversation_id is not None:
        must.append(condition("conversation_id", conversation_id))
    if document_id is not None:
        must.append(qm.FieldCondition(
            key="document_ids",
            match=qm.MatchAny(any=[document_id]),
        ))
    client.delete(settings.memory_collection, points_selector=qm.FilterSelector(filter=qm.Filter(must=must)), wait=True)


def invalidate_document(db, user_id, document_id):
    delete_vectors(user_id, document_id=document_id)
    for state in db.query(ConversationMemory).filter_by(user_id=user_id):
        if document_id in (state.document_ids or []):
            state.summary, state.topic, state.summarized_through, state.document_ids = "", "", 0, []
    # Historical messages stay, but cannot be re-indexed without a currently allowed source.
    ids = [m.id for m in db.query(Message).filter_by(user_id=user_id) if document_id in (m.document_ids or [])]
    if ids:
        db.query(MemoryIndex).filter(MemoryIndex.message_id.in_(ids)).delete(synchronize_session=False)
