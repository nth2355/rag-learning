# Stage 1 — System audit

Audit date: 2026-12-21. Working tree was clean; no AGENTS.md found in the workspace or its parent.

## Baseline architecture

- React 18 / TypeScript / Vite 6 / Tailwind 4, React Router, Radix primitives, Lucide, Motion, Recharts. AppContext owns authentication, selected filename, documents and statistics. Chat and quiz drafts use sessionStorage. API transport handles JWT, timeout, binary PDF downloads and validation errors.
- FastAPI `src/api.py` hosts document and learning endpoints; `auth_api.py` handles registration/login. SQLAlchemy sessions use SQLite foreign keys. Startup currently only calls create_all. Models: users, documents, chat_history, quiz_history, flashcard_history, summary_history.
- PDF ingestion assigns database IDs to chunk metadata, stores one randomly named file, splits text, embeds via configured GreenNode model and stores in embedded Qdrant. Retrieval fetches 3*k candidates and reranks with BAAI/bge-reranker-large. Gemini is the default LLM; other configured providers remain supported.
- Backend resolves user-owned ready/indexed document IDs before retrieval. Empty matches use a nonmatching ID. Learning uses the same filters for retrieval or scrolling all matching chunks. Cache keys include chunks and generation options; results are copied by the cache.
- Chat rows lack citations and sessions. Quiz score submission overwrites answers/score. Flashcards store cards and a completion timestamp; summaries store only text. No workspace relations exist.
- Documents already support multi-file sequential upload, selection/deletion, authenticated PDF preview/download, size/date/status. Search is client-side; selection for learning uses filenames.
- JWT ownership checks exist on documents, quiz scores and flashcard completion. No migration framework or workspace authorization exists.
- Windows launchers select a working venv and run one backend process; Qdrant must remain single-process.

## Baseline verification

- Frontend: 10/10 Node tests passed; production build passed.
- Both existing Python venv executables reference a missing Python 3.11 installation. A separate official embedded Python 3.11.9 runtime was downloaded into ignored storage for test execution, reusing installed packages. Existing environments were not edited.
- Backend baseline result will be recorded after that run completes.
- Tests use temporary SQLite/PDF/Qdrant and fake AI. Production database contents and secrets have not been printed or changed.

## Reuse and risks

Reuse ingestion, retrieval/reranking, learning generation, scoring, authentication, transport, PDF viewer, exports and existing learning components. Add a scope service before these pipelines instead of embedding workspace knowledge in vector storage.

Migration must be additive, versioned and backed up for file SQLite; legacy history stays unassigned (no invented subjects). Keep citation snapshots when documents disappear. Workspace deletion must never delete repository documents. Generation and workspace deletion can race, so revalidate scope before committing generated records. Browser scope changes must reset pending local component state. Existing source reports are design blueprints, not evidence of implemented behavior.
