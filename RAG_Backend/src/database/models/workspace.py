from datetime import datetime
from sqlalchemy import Column, ForeignKey, Integer, String, Text, JSON, DateTime, UniqueConstraint
from .base import BaseModel


class Workspace(BaseModel):
    __tablename__ = "workspaces"
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(120), nullable=False)
    description = Column(Text, nullable=False, default="")
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class WorkspaceDocument(BaseModel):
    __tablename__ = "workspace_documents"
    __table_args__ = (UniqueConstraint("workspace_id", "document_id"), {"sqlite_autoincrement": True})
    workspace_id = Column(Integer, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    document_id = Column(Integer, ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)


class Conversation(BaseModel):
    __tablename__ = "conversations"
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    workspace_id = Column(Integer, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(160), nullable=False, default="Hội thoại mới")
    updated_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class Message(BaseModel):
    __tablename__ = "messages"
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    workspace_id = Column(Integer, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    conversation_id = Column(Integer, ForeignKey("conversations.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String(16), nullable=False)
    content = Column(Text, nullable=False)
    document_ids = Column(JSON, nullable=False, default=list)


class MessageCitation(BaseModel):
    __tablename__ = "message_citations"
    message_id = Column(Integer, ForeignKey("messages.id", ondelete="CASCADE"), nullable=False, index=True)
    document_id = Column(Integer, ForeignKey("documents.id", ondelete="SET NULL"), nullable=True, index=True)
    snapshot = Column(JSON, nullable=False)


class QuizAttempt(BaseModel):
    __tablename__ = "quiz_attempts"
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    workspace_id = Column(Integer, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=True, index=True)
    quiz_id = Column(Integer, ForeignKey("quiz_history.id", ondelete="CASCADE"), nullable=False, index=True)
    answers = Column(JSON, nullable=False)
    correct_count = Column(Integer, nullable=False)
    incorrect_count = Column(Integer, nullable=False)
    total_questions = Column(Integer, nullable=False)
    completed_at = Column(DateTime, nullable=False, default=datetime.utcnow)


class LearningScopeMixin:
    workspace_id = Column(Integer, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=True, index=True)
    document_ids = Column(JSON, nullable=True)
    result_data = Column(JSON, nullable=True)
