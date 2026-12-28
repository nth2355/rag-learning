from .config import settings
from langchain_google_genai import ChatGoogleGenerativeAI
from langchain_openai import ChatOpenAI
from functools import lru_cache
from langchain_core.messages import HumanMessage, SystemMessage
from time import perf_counter
from .context_budget import request_tokens, estimate_tokens, record_call


def normalize_llm_content(content):
    if isinstance(content, str):
        return content.strip()
    if isinstance(content, dict):
        if content.get("type") == "text" and isinstance(content.get("text"), str):
            return content["text"].strip()
        for key in ("text", "content"):
            if isinstance(content.get(key), str):
                return content[key].strip()
        return ""
    if isinstance(content, (list, tuple)):
        parts = []
        for block in content:
            text = normalize_llm_content(block)
            if text:
                parts.append(text)
        return "\n".join(parts).strip()
    return ""

def _build_hf_local():
    import torch
    from transformers import AutoModelForCausalLM, AutoTokenizer, pipeline
    from langchain_huggingface import ChatHuggingFace, HuggingFacePipeline

    tokenizer = AutoTokenizer.from_pretrained(settings.hf_model)
    model = AutoModelForCausalLM.from_pretrained(settings.hf_model, dtype=torch.bfloat16)

    text_gen = pipeline(
        task="text-generation",
        model=model,
        tokenizer=tokenizer,
        device=settings.hf_device,
        return_full_text=False,
    )
    text_gen.generation_config.max_new_tokens = settings.hf_max_new_tokens
    text_gen.generation_config.do_sample = settings.llm_temperature > 0

    return ChatHuggingFace(llm=HuggingFacePipeline(pipeline=text_gen))

def _build_gemini():
    print("GOOGLE API loaded")
    return ChatGoogleGenerativeAI(
        model=settings.gemini_model,
        temperature=settings.llm_temperature,
        google_api_key=settings.google_api_key,
        max_retries=0,
    )

def _build_vllm():
    return ChatOpenAI(
        model=settings.hf_model,
        openai_api_key=settings.vllm_api_key,
        openai_api_base=settings.vllm_api_base,
        temperature=settings.llm_temperature,
    )

@lru_cache(maxsize=3)
def get_llm(provider=None):

    provider = provider or settings.llm_provider

    if provider == "gemini":
        return _build_gemini()

    if provider == "hf_local":
        return _build_hf_local()

    if provider == "vllm":
        return _build_vllm()

    raise ValueError(
        f"Unsupported provider: {provider}"
    )



def invoke_llm(prompt, provider=None, *, system="", max_output_tokens=None, purpose="generation"):
    limit = max_output_tokens or settings.context_output_tokens
    estimated_input = request_tokens(prompt, system)
    if max_output_tokens is not None and estimated_input + limit > settings.context_window_tokens:
        raise ValueError("Yêu cầu vượt giới hạn ngữ cảnh của mô hình.")
    started = perf_counter()
    usage = None
    output = ""
    status = "error"
    print("=" * 50)
    print("PROMPT LENGTH:", len(prompt))
    print("=" * 50)

    try:
        messages = ([SystemMessage(content=system)] if system else []) + [HumanMessage(content=prompt)]
        model = get_llm(provider)
        selected_provider = provider or settings.llm_provider
        kwargs = {"max_output_tokens": limit} if selected_provider == "gemini" else {"max_tokens": limit}
        if max_output_tokens is None:
            kwargs = {}  # Preserve existing summary/quiz/flashcard provider behavior.
        elif purpose in {"rewrite", "summary"} and selected_provider == "gemini" and settings.gemini_model.startswith("gemini-2.5"):
            kwargs["thinking_budget"] = 0
        response = model.invoke(messages, **kwargs)
        raw_usage = getattr(response, "usage_metadata", None)
        if isinstance(raw_usage, dict) and all(isinstance(raw_usage.get(k), int) for k in ("input_tokens", "output_tokens", "total_tokens")):
            usage = {k: raw_usage[k] for k in ("input_tokens", "output_tokens", "total_tokens")}

        text = normalize_llm_content(response.content)
        if not text:
            raise RuntimeError("Mô hình không trả về nội dung văn bản.")
        output = text
        status = "ok"
        return text

    except Exception as e:
        error_msg = str(e)

        # Provider exception strings may contain URLs or credentials.
        print(f"LLM request failed: {type(e).__name__}")

        if "RESOURCE_EXHAUSTED" in error_msg:
            raise RuntimeError(
                "Gemini Free Tier đã hết quota. Vui lòng đợi một lúc hoặc đổi API key."
            )

        if "PERMISSION_DENIED" in error_msg:
            raise RuntimeError(
                "Gemini API Key không hợp lệ hoặc đã bị vô hiệu hóa."
            )

        if "API_KEY_INVALID" in error_msg:
            raise RuntimeError(
                "Gemini API Key không hợp lệ hoặc đã hết hạn."
            )

        raise RuntimeError("Không thể gọi mô hình AI. Kiểm tra kết nối và cấu hình nhà cung cấp.") from e

    finally:
        record_call({"purpose": purpose, "status": status, "estimated_input_tokens": estimated_input,
                     "estimated_output_tokens": estimate_tokens(output), "provider_usage": usage,
                     "latency_ms": round((perf_counter() - started) * 1000, 2)})
