from sqlalchemy import Column, ForeignKey, Integer, String, Text, JSON, Index
from .base import BaseModel


class ConversationMemory(BaseModel):
    __tablename__ = "conversation_memory"
    conversation_id = Column(Integer, ForeignKey("conversations.id", ondelete="CASCADE"), nullable=False, unique=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    workspace_id = Column(Integer, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    summary = Column(Text, nullable=False, default="")
    summarized_through = Column(Integer, nullable=False, default=0)
    document_ids = Column(JSON, nullable=False, default=list)
    topic = Column(Text, nullable=False, default="")


class MemoryIndex(BaseModel):
    __tablename__ = "memory_index"
    message_id = Column(Integer, ForeignKey("messages.id", ondelete="CASCADE"), nullable=False, unique=True)
    content_hash = Column(String(64), nullable=False)


class TurnUsage(BaseModel):
    __tablename__ = "turn_usage"
    message_id = Column(Integer, ForeignKey("messages.id", ondelete="CASCADE"), nullable=False, unique=True)
    metrics = Column(JSON, nullable=False)


# Scoped range queries avoid scanning the complete message table.
from .workspace import Message
Index("ix_messages_memory_scope", Message.user_id, Message.workspace_id, Message.conversation_id, Message.id)
