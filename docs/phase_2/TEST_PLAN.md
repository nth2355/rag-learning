# Verification

Run backend: `python -m unittest discover -s tests -v` from RAG_Backend using a working environment. On this machine the recovered runtime is `storage\python-test-runtime\python.exe`.

Run frontend: `npm.cmd test` and `npm.cmd run build` from RAG_Frontend.

Backend integration tests use temporary SQLite, real embedded Qdrant, fake embeddings/LLM and two accounts. Cover original auth/upload/PDF/scoring/cache regressions, workspace CRUD/link isolation, batch authorization, empty scope, all four generation scopes, foreign-resource endpoint matrix, multi-session persistence, citation tombstones, independent quiz attempts, history/statistics and no vector duplication.

Migration tests cover old chat/summary/flashcard/quiz preservation, unassigned scope, backup creation, idempotency and transactional rollback for malformed legacy data.

Frontend tests cover transport/auth/errors, PDF bytes, all learning scope payloads, detach versus delete, server history reads, result export, multi-select rendering/escaping, deleted citations and reopening saved quiz/flashcards. Component rendering tests are not browser end-to-end tests.

Manual smoke test already observed on Windows Chrome using `tests/ui_fixture.py`: login with temporary test account, workspace list/overview, scoped chat with two PDFs, persisted answer/citation/scope after browser reload. AI output in this optional harness is explicitly fake; production code uses real configured providers. Further screen automation was stopped at the user's request. Mobile visual coverage and real-provider generation remain manual checks.
