# Phase 2 changelog

- Added workspace CRUD, many-to-many document links and strict server-side retrieval scopes.
- Added durable conversations/messages/citation snapshots and document-scope history.
- Added immutable quiz attempts, learning history APIs and workspace/global statistics.
- Added versioned additive SQLite migration, backup and legacy compatibility.
- Integrated global repository associations, workspace navigation, multi-select, conversation list and history viewers into existing React screens.
- Changed primary theme to monochrome and retained semantic feedback colors.
- Removed local activity-tracker writes; statistics come from backend.
- Added authorization, scope, vector-sharing, persistence, migration and frontend rendering regressions.
- Added optional local recovered-Python launcher fallback; preserved CMD entry points and original environments.

## Toast notifications

- Replaced inline operation feedback with a shared React Toastify container and deduplicated success/error/info/warning messages.
- Kept deletion confirmations, loading states, and unavailable-page states.
- Added feedback for workspace/document/conversation operations, learning results, authentication, exports and clipboard failures.
- Login/register use client navigation so notifications survive route changes.
- Frontend verification: 19 tests passed and production build succeeded; no browser automation or live backend required.
