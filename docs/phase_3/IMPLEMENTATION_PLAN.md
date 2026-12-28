# Phase 3 plan and baseline

Audit 2026-12-28: working tree clean; no AGENTS.md. Read README, Phase 2 architecture/database/tests/limitations and the active API, ORM, retrieval, prompt, LLM, Qdrant and test paths. Some Phase 2 documents predate later fixes: actual code already sends up to 12 messages / 12,000 characters, supports content-hash deduplication and schema version 3.

Baseline: 16 backend tests passed (2.789 seconds reported by unittest; excludes interpreter/import startup). No live provider benchmark performed. Phase 2 always prefixes retrieval with available history, truncates individual messages to 4,000 characters, budgets only document characters, and does not meter LLM usage. Existing singleton Qdrant client, embeddings, reranker, ownership filters, persistence and citations will be reused.

Sequence:
1. 3.1: version 4 additive memory/index/usage tables; bounded recent-message loading and persisted session state. Validate migration and scoping.
2. 3.2: inexpensive context assessment and conditional short rewrite with fallback. Test standalone, follow-up and topic change.
3. 3.3: incremental ID/hash-based indexing in a separate collection through the existing Qdrant client; SQL-authoritative recall and deletion. Test isolation/idempotency/failure.
4. 3.4: thresholded incremental summary with original messages preserved. Test restart and failed summarization.
5. 3.5: full rendered-prompt budgeting, whole evidence chunks, dynamic optional context, per-call provider/estimated usage. Test hard/soft limits and accounting.
6. 3.6: integrate after authorization and before existing retrieval; persist metrics alongside messages. Preserve frontend API and appearance.
7. 3.7: offline fixtures and ablations, regression tests, frontend tests/build; explicitly label unverified live quality and metrics.

No live API calls by default, production migrations, PDF reindexing, frontend redesign, new dependency, commits or pushes. Token estimates must not be described as provider measurements. SQLite remains authoritative; conversation context is not PDF evidence.

## Current status

- 3.0 Audit: complete
- 3.1 Conversation memory: complete
- 3.2 Conditional rewriting: complete
- 3.3 Semantic recall: complete
- 3.4 Context compression: complete
- 3.5 Dynamic budgeting/accounting: complete
- 3.6 RAG integration/persistence: complete
- 3.7 Offline evaluation and regression coverage: complete

Live benchmark and blinded answer-quality review remain explicitly unverified. The implementation is not declared live-PASS until those measurements are available.
