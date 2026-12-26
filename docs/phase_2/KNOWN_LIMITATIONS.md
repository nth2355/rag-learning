# Known limitations

- Live embedding/reranker/LLM generation was not re-run; automated tests isolate AI and retain the existing pipeline. Real use needs the configured API key and cached/downloadable models.
- Browser smoke coverage is limited to login/workspace/chat/reload. Full responsive and browser interaction coverage is not claimed; user requested no further screen control.
- Lists/history are not paginated; very large accounts may need pagination and aggregate SQL optimization.
- Upload/indexing remains synchronous and multi-file upload is sequential. Re-uploading an existing filename is rejected; reuse it via repository association. No cross-filename content-hash deduplication.
- Legacy history remains unassigned and may lack citations, key points, answers or earlier attempts that were never stored. No fabricated recovery or subject classification.
- Flashcard statistics count cards in completed sets once; repeated reviews do not add new review-session rows. No spaced repetition.
- Only SQLite migration is supplied. Single backend process per Qdrant directory is required. PDF/vector/SQLite writes are not one distributed transaction; failed deletion stays `deleting` and can be retried.
- Conversation management does not yet include previous messages in RAG context. No long-term memory or MNEMOS Core.
- The current machine's old venv executables reference a missing Python installation. The recovered official runtime is an optional launcher fallback using existing packages; fresh machines must install Python 3.11 and run setup.cmd.
- Production database migration has not been applied during development; startup applies it with a backup. Tests used disposable databases only.
