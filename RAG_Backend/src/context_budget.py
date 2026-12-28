"""Conservative, dependency-free budgeting of the complete rendered request.

UTF-8 byte counts are estimates (deliberately conservative), NOT provider tokens.
No remote countTokens call is made. Messages/chunks are included whole.
"""
from contextlib import contextmanager
from contextvars import ContextVar
from time import perf_counter
from .config import settings

_turn = ContextVar("rag_turn_usage", default=None)


def estimate_tokens(text):
    return len(text.encode("utf-8")) if text else 0


def request_tokens(prompt, system=""):
    return estimate_tokens(prompt) + estimate_tokens(system) + 64


@contextmanager
def track_turn():
    record = {"calls": [], "events": [], "estimator": "utf8_bytes_plus_64", "budget": {}}
    token = _turn.set(record)
    started = perf_counter()
    try:
        yield record
    finally:
        record["latency_ms"] = round((perf_counter() - started) * 1000, 2)
        record["llm_calls"] = len(record["calls"])
        record["estimated_input_tokens"] = sum(c["estimated_input_tokens"] for c in record["calls"])
        record["estimated_output_tokens"] = sum(c["estimated_output_tokens"] for c in record["calls"])
        record["estimated_total_tokens"] = record["estimated_input_tokens"] + record["estimated_output_tokens"]
        measured = [c for c in record["calls"] if c.get("provider_usage")]
        record["provider_reported_calls"] = len(measured)
        record["provider_usage_complete"] = bool(measured) and len(measured) == len(record["calls"])
        record["provider_usage"] = ({key: sum(c["provider_usage"].get(key, 0) for c in measured)
                                      for key in ("input_tokens", "output_tokens", "total_tokens")} if measured else None)
        _turn.reset(token)


def event(name):
    if _turn.get() is not None:
        _turn.get()["events"].append(name)


def record_call(data):
    if _turn.get() is not None:
        _turn.get()["calls"].append(data)


def assemble(question, system, render, chunks, recent=(), summary="", recall=(), dependent=False):
    hard = settings.context_window_tokens - settings.context_output_tokens
    soft = min(hard, settings.context_soft_tokens) if settings.context_budget_enabled else hard
    selected, history, recalled, condensed = [], [], [], ""
    def prompt():
        return render(question=question, chunks=selected, conversation_history=history,
                      conversation_summary=condensed, recalled_messages=recalled)
    base = request_tokens(prompt(), system)
    if base > hard:
        raise ValueError("Câu hỏi và chỉ dẫn vượt ngân sách ngữ cảnh. Hãy rút ngắn câu hỏi.")
    limit = max(soft, base)
    seen = set()
    # A short bridge can be essential to understand the original question. Its
    # actual size (not a fixed percentage) is considered alongside evidence.
    bridge = None
    if dependent:
        bridge = next((m for m in recall if m["role"] == "user"), None) or next(
            (m for m in reversed(list(recent)) if m["role"] == "user"), None)
    bridge_cost = estimate_tokens(str(bridge)) + 32 if bridge else 0
    # Evidence first. Preserve chunk text and renumber citations after packing.
    for chunk in chunks:
        identity = " ".join(chunk.text.split())
        if identity in seen:
            continue
        selected.append(chunk)
        cost = request_tokens(prompt(), system)
        if cost + bridge_cost > limit:
            if len(selected) == 1 and cost <= hard:
                limit = min(hard, max(limit, cost + bridge_cost))
            else:
                selected.pop()
                continue
        seen.add(identity)
    # No fixed percentages. Only useful conversation context spends remaining space.
    if dependent:
        if bridge:
            history.append(bridge)
            if request_tokens(prompt(), system) > limit:
                history.pop()
            else:
                seen.add(" ".join(bridge["content"].split()))
        for item in reversed(list(recent)):
            text = " ".join(item["content"].split())
            if text in seen:
                continue
            history.insert(0, item)
            if request_tokens(prompt(), system) > limit:
                history.pop(0)
            else:
                seen.add(text)
        history.sort(key=lambda item: item.get("id", 0))
        for item in recall:
            text = " ".join(item["content"].split())
            if text in seen:
                continue
            recalled.append(item)
            if request_tokens(prompt(), system) > limit:
                recalled.pop()
            else:
                seen.add(text)
        if summary and " ".join(summary.split()) not in seen:
            condensed = summary
            if request_tokens(prompt(), system) > limit:
                condensed = ""
    result = prompt()
    cost = request_tokens(result, system)
    assert cost <= hard
    if _turn.get() is not None:
        _turn.get()["budget"] = {"estimated_input_tokens": cost, "hard_input_limit": hard,
            "soft_input_budget": soft, "reserved_output_tokens": settings.context_output_tokens,
            "evidence_chunks": len(selected), "recent_messages": len(history),
            "recalled_messages": len(recalled), "summary_used": bool(condensed)}
    return result, selected
