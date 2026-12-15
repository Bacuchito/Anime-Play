"""
LLM Service - Modular compatibility facade.
Re-exports functions from context_detector, prompt_builder, and llm_adapters.
"""

from services.context_detector import (
    is_explicit_social_action,
    detect_solitude_context,
    detect_erotic_context,
    detect_step_by_step_context,
    detect_combat_context,
    sanitize_history_cliches,
    filter_protagonist_dialogue,
)

from services.prompt_builder import (
    build_system_prompt,
    build_messages,
    clean_llm_output,
    build_intimate_system_prompt,
    build_intimate_messages,
)

from services.llm_adapters import (
    _resolve_provider_config,
    _normalize_model,
    stream_openai,
    stream_anthropic,
    stream_ollama,
    stream_llm_response,
    complete_llm_response,
)

__all__ = [
    "is_explicit_social_action",
    "detect_solitude_context",
    "detect_erotic_context",
    "detect_step_by_step_context",
    "detect_combat_context",
    "sanitize_history_cliches",
    "filter_protagonist_dialogue",
    "build_system_prompt",
    "build_messages",
    "clean_llm_output",
    "build_intimate_system_prompt",
    "build_intimate_messages",
    "_resolve_provider_config",
    "_normalize_model",
    "stream_openai",
    "stream_anthropic",
    "stream_ollama",
    "stream_llm_response",
    "complete_llm_response",
]