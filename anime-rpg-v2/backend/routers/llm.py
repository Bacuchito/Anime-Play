"""
LLM router facade — Re-exports from routers.llm_config and routers.chat for backward compatibility.
"""
from fastapi import APIRouter

from routers.llm_config import (
    router as llm_config_router,
    AVAILABLE_PROVIDERS,
    validate_base_url,
    _mask_config,
    get_providers,
    get_config,
    update_config,
    list_presets,
    create_preset,
    update_preset,
    delete_preset,
    activate_preset,
)
from routers.chat import (
    router as chat_router,
    chat_stream,
    regenerate,
    polish_dialogue,
    generate_chat_suggestions,
)

router = APIRouter(tags=["llm"])
router.include_router(llm_config_router)
router.include_router(chat_router)

__all__ = [
    "router",
    "llm_config_router",
    "chat_router",
    "AVAILABLE_PROVIDERS",
    "validate_base_url",
    "_mask_config",
    "get_providers",
    "get_config",
    "update_config",
    "list_presets",
    "create_preset",
    "update_preset",
    "delete_preset",
    "activate_preset",
    "chat_stream",
    "regenerate",
    "polish_dialogue",
    "generate_chat_suggestions",
]
