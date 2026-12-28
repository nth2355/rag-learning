# Phase 3 architecture

## Scope

Phase 3 adds session-local conversation context to the existing Phase 2 RAG pipeline. SQLite remains authoritative; Qdrant memory vectors are a derived recall index only.

## Flow

`User Query -> Authorization/Scope -> Context Assessment -> Conditional Semantic Recall -> Conditional Query Rewriting -> Document Retrieval -> Reranking -> Context Assembly -> Dynamic Token Budgeting -> Generation -> Citations -> Message/Usage/Memory Update`

- `conversation_memory.py` loads bounded recent messages and persisted summary state.
- `context_resolution.py` performs cheap reference/topic assessment and conditional rewriting.
- `memory_index.py` maintains an incremental, hashed memory collection isolated by user, workspace and conversation.
- `context_budget.py` assembles the final prompt with whole evidence chunks and a hard/soft token budget.
- `rag.py` keeps PDF chunks as the only citation source.
- `conversations.py` persists original messages and turn usage after successful chat generation.

## Persistence

Original `messages` rows are never rewritten or deleted during summarization. `conversation_memory` stores only derived summary/topic/session metadata. `memory_index` records content hashes. `turn_usage` stores provider-reported usage and/or estimates for each persisted answer.

## Isolation

Every load, recall and delete operation is scoped by `user_id`, `workspace_id` and `conversation_id`. Document selection is additionally checked against `document_ids` before context is loaded or recalled. Conversation memory is never used as PDF evidence or citation source.

## Degradation

Rewriting, recall and summarization failures fall back to the original question and the nearest available context. Vector-index failures do not discard an answer. Live provider, embedding and Qdrant failures must not be presented as successful benchmark metrics.
