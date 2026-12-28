# Token optimization

## Budgets

The configured hard input limit reserves `RAG_CONTEXT_OUTPUT_TOKENS` for generation. The soft budget is applied when enabled; the hard limit is always enforced. The estimator uses UTF-8 bytes plus a conservative fixed overhead and is not a provider measurement.

## Context allocation

Allocation is data-driven rather than fixed percentages:

1. Preserve system instructions and the original query.
2. Add complete document evidence chunks until the limit is reached.
3. Add only useful recent/bridge/recalled context for dependent questions.
4. Use summary only when it adds content and fits the remaining budget.
5. Reuse and deduplicate context across prompt sections.

Evidence is kept as whole chunks. If a chunk cannot fit without leaving the hard limit, it is omitted rather than split or truncated arbitrarily.

## Conditional work

- Standalone questions bypass rewriting and semantic recall.
- Short follow-ups use a bounded rule-based rewrite.
- Distant references may trigger recall and summarization.
- Summaries update only after the configured threshold and do not overwrite originals.
- Provider usage is reported separately from estimates.

## Metrics

`usage` includes all LLM calls in the turn, provider usage when complete, estimated totals, hard/soft budget fields, events and latency. Estimated values are explicitly labeled and are never presented as provider-reported tokens.
