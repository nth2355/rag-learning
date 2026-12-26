# Phase 2 implementation plan

1. Audit source, Windows launchers and baseline tests (Stage 1).
2. Add workspace/association/conversation/message/citation/attempt models and nullable history scope fields. Implement a transactional, versioned additive SQLite migration and backup. Test preservation and repeated application (Stage 2).
3. Add owned workspace CRUD, batch document association and a shared strict scope resolver. Extend existing learning requests with workspace and document IDs. Keep legacy APIs compatible (Stage 3).
4. Add conversation CRUD and message persistence with citation/scope snapshots. Persist successful question/answer pairs atomically; title from first question. No conversational retrieval changes (Stage 4).
5. Append immutable quiz attempts, preserve generated sets, expose learning history and backend statistics. Keep unassigned legacy history accessible (Stage 5).
6. Integrate workspace routes, scoped document list/upload, multi-select, conversation list, history and dashboard using existing components (Stage 6).
7. Replace primary color tokens and nonsemantic hard-coded accent colors with monochrome; retain semantic feedback and light main layout (Stage 7).
8. Run isolated backend authorization/migration/regression tests, frontend tests/build, document API/architecture/limitations and update README (Stage 8).

Each stage's relevant checks must pass before proceeding. No production DB reset, vector reindexing, model/provider changes, new paid services or memory evolution. No commits/pushes. Record actual test outcomes and unresolved limits explicitly.
