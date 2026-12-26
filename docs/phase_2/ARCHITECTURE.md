# Phase 2 architecture

React Router adds `/workspaces`, `/workspaces/:workspaceId` and scoped child pages. WorkspaceShell loads owned workspace, documents and statistics, then supplies a scoped AppContext. Existing learning screens and PDF viewer are reused. Chat reads messages from REST; localStorage is used for authentication, not learning history. Legacy global learning URLs redirect to workspace selection.

FastAPI `workspace_api.py` handles CRUD/history read models. `workspaces.py` resolves ownership and document scope before existing RAG functions. `conversations.py` persists question/answer pairs and citations atomically. `history.py` reads learning records and calculates statistics. Existing SQLAlchemy sessions form the persistence boundary; no duplicate repository abstraction was added around simple ORM queries.

Documents and embeddings remain global per account. Workspace-document links carry no PDF or embedding copies. Retrieval, reranking, embedding models and LLM providers are unchanged. Generated results are checked against current workspace membership before persistence.

Conversation history, document knowledge, learning records and user profiles remain separate. Messages expose user/workspace/conversation/message IDs, timestamps and document scope. Phase 3 can add a conversation-context service before retrieval without altering vector storage. No query rewriting, memory extraction, compression, long-term memory, self-evolution or spaced repetition is implemented.
