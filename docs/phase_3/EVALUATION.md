# Phase 3 evaluation

## Offline benchmark

Run:

```powershell
cd RAG_Backend
.\.venv-local\Scripts\python.exe evaluation/run_context.py
```

The default benchmark uses temporary SQLite/Qdrant storage, fixture embeddings and a fixture model. It never calls Gemini or reads account data.

Live benchmark is opt-in:

```dotenv
RAG_LIVE_BENCHMARK=1
```

Run with `python evaluation/run_context.py --live`. Live quality still requires blinded human review.

## Ablations

The fixture report compares Phase 2, Full Phase 3, no rewriting, no semantic recall, no compression and no dynamic budgeting over the same nine conversation cases.

## Metrics

- Context Resolution Accuracy
- Semantic Recall@K
- Answer Correctness
- Citation Accuracy
- Context Retention Accuracy
- Input/output/total tokens
- Provider-reported usage when available
- LLM call count
- Latency
- Memory isolation
- Regression pass rate

Quality fields remain `null` until scored. No synthetic correctness or live provider usage is invented.
