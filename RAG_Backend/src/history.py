"""Read models over learning records, separate from document knowledge and retrieval."""
from datetime import datetime, timedelta, timezone
from .database.models import Document, Workspace, WorkspaceDocument, Conversation, Message, ChatHistory, QuizHistory, QuizAttempt, SummaryHistory, FlashcardHistory


def iso(value):
    if isinstance(value, str):
        value = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return value.replace(tzinfo=timezone.utc).isoformat().replace("+00:00", "Z") if value.tzinfo is None else value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def rows(db, model, user_id, workspace_id=None, legacy=False):
    q = db.query(model).filter(model.user_id == user_id)
    if hasattr(model, "workspace_id"):
        if workspace_id is not None:
            q = q.filter(model.workspace_id == workspace_id)
        elif legacy:
            q = q.filter(model.workspace_id.is_(None))
    return q.order_by(model.created_at.desc(), model.id.desc()).all()


def learning_history(db, user_id, workspace_id=None, legacy=False):
    existing = {str(d.id) for d in rows(db, Document, user_id)}
    def citations(data):
        return [{**c, "deleted": str(c.get("document_id")) not in existing} for c in data]
    result = {"quizzes": [], "summaries": [], "flashcards": [], "chats": []}
    for model, key in [(QuizHistory, "quizzes"), (SummaryHistory, "summaries"), (FlashcardHistory, "flashcards")]:
        for row in rows(db, model, user_id, workspace_id, legacy):
            data = row.result_data or (row.quiz_data if key == "quizzes" else row.flashcards_data if key == "flashcards" else {"summary": row.summary, "key_points": []})
            data = {**data, "id": row.id, "citations": citations(data.get("citations", []))}
            entry = {"id": row.id, "user_id": user_id, "workspace_id": row.workspace_id,
                     "created_at": iso(row.created_at), "document_ids": row.document_ids or ([row.document_id] if row.document_id else []), "result": data}
            if key == "quizzes":
                entry["attempts"] = [{"id": a.id, "quiz_id": a.quiz_id, "user_id": a.user_id, "workspace_id": a.workspace_id,
                    "completed_at": iso(a.completed_at), "answers": a.answers, "correct_count": a.correct_count,
                    "incorrect_count": a.incorrect_count, "total_questions": a.total_questions,
                    "score": round(100 * a.correct_count / a.total_questions, 2) if a.total_questions else 0}
                    for a in db.query(QuizAttempt).filter_by(quiz_id=row.id, user_id=user_id).order_by(QuizAttempt.id.desc())]
            if key == "flashcards":
                entry["completed_at"] = row.flashcards_data.get("completed_at")
            result[key].append(entry)
    if workspace_id is None:
        result["chats"] = [{"id": r.id, "question": r.question, "answer": r.answer, "created_at": iso(r.created_at), "workspace_id": None} for r in rows(db, ChatHistory, user_id)]
    return result


def statistics(db, user_id, workspace_id=None):
    docs = rows(db, Document, user_id)
    if workspace_id is not None:
        linked = {r.document_id for r in db.query(WorkspaceDocument).filter_by(workspace_id=workspace_id)}
        docs = [d for d in docs if d.id in linked]
    events = []
    def add(kind, row, detail, when=None, amount=1, document_ids=None):
        events.append({"id": f"{row.__tablename__}-{row.id}", "type": kind, "user_id": user_id,
            "workspace_id": getattr(row, "workspace_id", None), "conversation_id": getattr(row, "conversation_id", None),
            "message_id": row.id if isinstance(row, Message) else None,
            "document_ids": document_ids if document_ids is not None else getattr(row, "document_ids", []) or [],
            "timestamp": iso(when or row.created_at), "detail": detail, "amount": amount})
    for d in docs:
        add("upload", d, f"Upload: {d.original_filename}", document_ids=[d.id])
    legacy_chats = rows(db, ChatHistory, user_id) if workspace_id is None else []
    for c in legacy_chats:
        add("chat", c, c.question[:100], document_ids=[c.document_id] if c.document_id else [])
    messages = [r for r in rows(db, Message, user_id, workspace_id) if r.role == "user"]
    for m in messages:
        add("chat", m, m.content[:100])
    for s in rows(db, SummaryHistory, user_id, workspace_id):
        add("summarize", s, "Tạo bản tóm tắt")
    attempts = rows(db, QuizAttempt, user_id, workspace_id)
    for a in attempts:
        quiz = db.get(QuizHistory, a.quiz_id)
        add("quiz_complete", a, f"Quiz: {a.correct_count}/{a.total_questions} câu đúng", a.completed_at, document_ids=quiz.document_ids or [])
    total_cards = 0
    for f in rows(db, FlashcardHistory, user_id, workspace_id):
        if f.flashcards_data.get("completed_at"):
            count = len(f.flashcards_data.get("cards", []))
            total_cards += count
            add("flashcard_session", f, f"Ôn {count} flashcard", f.flashcards_data["completed_at"], count)
    vn = timezone(timedelta(hours=7))
    today = datetime.now(vn).date()
    chart = []
    for offset in range(6, -1, -1):
        day = today - timedelta(days=offset)
        entry = {"day": ["T2", "T3", "T4", "T5", "T6", "T7", "CN"][day.weekday()], "questions": 0, "quizzes": 0, "flashcards": 0}
        for e in events:
            key = {"chat": "questions", "quiz_complete": "quizzes", "flashcard_session": "flashcards"}.get(e["type"])
            if key and datetime.fromisoformat(e["timestamp"].replace("Z", "+00:00")).astimezone(vn).date() == day:
                entry[key] += e["amount"]
        chart.append(entry)
    return {"totalDocuments": len(docs), "totalWorkspaces": db.query(Workspace).filter_by(user_id=user_id).count(),
        "totalConversations": len(rows(db, Conversation, user_id, workspace_id)), "totalQuestions": len(messages) + len(legacy_chats),
        "totalQuizzes": len(attempts), "totalFlashcards": total_cards,
        "recentActivity": sorted(events, key=lambda e: e["timestamp"], reverse=True)[:30], "chartData": chart}
