# Phase 2 API

All endpoints below require Bearer JWT. Foreign resources return 404; malformed requests or invalid document scope return 422. Empty workspaces stop before retrieval. `/docs` provides generated OpenAPI schemas.

| Method and path | Behavior |
|---|---|
| GET /workspaces?q= | Owned workspaces, document/activity counts, newest updated first |
| POST /workspaces | `{name, description?}`; returns workspace, status 201 |
| GET, PATCH, DELETE /workspaces/{id} | Read/update/delete owned workspace |
| GET /documents | Entire owned repository, including unassigned files, size/date/status/workspace usages |
| POST /upload?workspace_id= | Multipart `file`; optional immediate association; returns document_id |
| GET /workspaces/{id}/documents | Workspace documents |
| POST /workspaces/{id}/documents | `{document_ids:[1,2]}`; validate entire batch, idempotent existing links |
| DELETE /workspaces/{id}/documents/{doc} | Detach only |
| GET /document-ids/{id}/file?download=true | Authenticated PDF preview/download |
| DELETE /document-ids/{id} | Permanent repository deletion, vector removal, link cleanup |
| GET, POST /workspaces/{id}/conversations | List/search via `q`; create with optional title |
| PATCH, DELETE /conversations/{id} | Rename `{title}` or delete |
| GET /conversations/{id}/messages | Ordered persisted messages, citations and document scope |
| POST /conversations/{id}/messages | `{question, document_ids?, k?}`; generates and saves answer |
| POST /ask | Existing API plus workspace_id, conversation_id, document_ids; creates conversation when workspace given |
| POST /summarize, /quiz, /flashcards | Existing options plus workspace_id and document_ids |
| POST /quiz/{id}/score | `{answers:[0,null,...]}`; creates new attempt, returns score/count and attempt_id |
| POST /flashcards/{id}/complete | Idempotent completion of the stored set |
| GET /workspaces/{id}/history | Quiz sets/attempts, summaries and flashcards |
| GET /workspaces/{id}/quiz-history | Quiz sets with all attempts |
| GET /workspaces/{id}/summary-history | Stored summary results |
| GET /workspaces/{id}/flashcard-history | Stored flashcard results |
| GET /history?legacy=true | Unassigned legacy history; omit flag for all owned learning records |
| GET /stats, /workspaces/{id}/stats | Backend counts and recent activity |

Omitting document_ids in a scoped request selects all ready/indexed documents in that workspace. Empty explicit selections are rejected. Legacy learning requests without workspace remain supported for API compatibility; new frontend generation always supplies workspace_id. Multi-file upload calls the existing upload endpoint sequentially and reports per-file errors. Search/sort in the repository UI uses the authenticated list.
