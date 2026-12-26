# Phase 2 status

## Completed before this session
- Document repository and workspace associations.
- Workspace, conversation, and message CRUD.
- Scoped chat, summary, quiz, flashcard, and history endpoints.
- Additive SQLite migration and quiz attempt preservation.
- Workspace/conversation frontend and neutral color theme.

## Completed during this session
- Added bounded prior-turn context to RAG chat prompts and contextual retrieval.
- Added a conversation-context regression assertion.
- Reworked legacy quiz-attempt migration to validate and preserve JSON without SQLite JSON-function assumptions.

## Phase 2 hotfixes

### BUG-01: duplicate documents across workspaces
- Root cause: upload deduplicated only by filename and always created a new physical file/vector record; workspace association inserts were not idempotent.
- Fix: SHA-256 content identity is stored on documents, identical ready/indexed content is reused, same-name/different-content remains a separate document, and workspace associations are deduplicated. Legacy documents receive hashes through additive migration.

### BUG-02: raw LLM content blocks
- Root cause: `invoke_llm` converted non-string `response.content` with `str(...)`, exposing provider block metadata.
- Fix: added shared content normalization for strings and text content blocks. Assistant answers are now normalized before persistence and JSON features receive only text.

### BUG-03: quiz JSON
- Root cause: structured provider responses reached `_parse_json` as Python representations and were not normalized before JSON parsing.
- Fix: `_parse_json` now normalizes text, strips JSON Markdown fences, extracts the first valid JSON object when the provider adds surrounding text, and validates quiz items through the existing Pydantic schema. Invalid JSON fails without retries or fabricated fields.

## Remaining tasks or blockers
- No known Phase 2 functional blocker.
- The normal frontend build is blocked by a locked existing `RAG_Frontend/dist` file in the shared Windows workspace; this is an environment/file-lock issue, not a compile error.

## Modified files
- `RAG_Backend/src/api.py`
- `RAG_Backend/src/rag.py`
- `RAG_Backend/src/prompts/answer.jinja2`
- `RAG_Backend/src/database/migrations.py`
- `RAG_Backend/src/database/models/document.py`
- `RAG_Backend/src/indexing.py`
- `RAG_Backend/src/llm.py`
- `RAG_Backend/src/learning.py`
- `RAG_Backend/tests/test_local.py`
- `PHASE_2_STATUS.md`

## Test results
- Migration tests: 2/2 passed.
- Frontend tests: 16/16 passed.
- Workspace scope, history, and no-embedding-duplication regressions: 3/3 passed.
- Conversation persistence/context/delete-citation regression: passed.
- Migration suite: 2/2 passed.
- Backend integration suite: 14/14 passed.
- Hotfix regressions cover identical cross-workspace reuse, repeated attachment, same-name/different-content, string/structured LLM normalization, fenced/content-block JSON, invalid JSON, scope isolation, and conversation citations.
- Frontend build: compile reached bundling, then failed because `dist/assets/activityTracker-D0JyqbKR.js` could not be deleted due to a Windows file lock.
- Frontend build verification: passed from a separate output directory (`C:\temp\ragapp-frontend-verify`); temporary output will be removed.

## Known limitations
- Conversation context is bounded to the latest 12 turns and 12,000 characters.
- Legacy chat history remains unassigned; it is not inferred into a workspace.
- Live provider behavior was not exercised; automated verification used mocked LLM responses.
