"""
Pydantic models for request/response validation.
"""
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any, Literal
from datetime import datetime


# ─── Worlds ────────────────────────────────────────────────────────────────────

class WorldCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=150)
    description: str = ""
    rules: str = ""
    background_url: str = ""
    world_type: Literal["story_chat", "visual_novel"] = "story_chat"
    tone: str = Field("", max_length=300)
    visual_style: str = Field("", max_length=500)
    protagonist_name: str = Field("", max_length=150)
    protagonist_description: str = ""
    opening_message: str = ""
    has_gacha: bool = False
    gacha_rates: Optional[Dict[str, Any]] = None
    tracker_config: Optional[Dict[str, Any]] = None


class WorldUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    rules: Optional[str] = None
    background_url: Optional[str] = None
    protagonist_name: Optional[str] = None
    protagonist_description: Optional[str] = None
    opening_message: Optional[str] = None
    has_gacha: Optional[bool] = None
    gacha_rates: Optional[Dict[str, Any]] = None
    tracker_config: Optional[Dict[str, Any]] = None


class WorldOut(BaseModel):
    id: int
    name: str
    description: str
    rules: str
    background_url: str
    world_type: str = "story_chat"
    tone: str = ""
    visual_style: str = ""
    protagonist_name: str = ""
    protagonist_description: str = ""
    opening_message: str = ""
    has_gacha: bool = False
    gacha_rates: Optional[Dict[str, Any]] = None
    tracker_config: Optional[Dict[str, Any]] = None
    created_at: str


# ─── Characters ────────────────────────────────────────────────────────────────

class CharacterCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    world_id: Optional[int] = None
    description: str = ""
    avatar_path: str = ""
    background_url: str = ""
    system_prompt: str = ""
    opening_message: str = ""


class CharacterUpdate(BaseModel):
    name: Optional[str] = None
    world_id: Optional[int] = None
    description: Optional[str] = None
    avatar_path: Optional[str] = None
    background_url: Optional[str] = None
    system_prompt: Optional[str] = None
    opening_message: Optional[str] = None


class CharacterOut(BaseModel):
    id: int
    world_id: Optional[int] = None
    name: str
    description: str
    avatar_path: str
    background_url: str
    system_prompt: str
    opening_message: str
    created_at: str


# ─── Conversations ──────────────────────────────────────────────────────────────

class AttributeInit(BaseModel):
    name: str = Field(..., min_length=1, max_length=50)
    rank: str = "F"
    xp: int = Field(0, ge=0, le=100)
    sort_order: int = 0


class ConversationCreate(BaseModel):
    character_id: Optional[int] = None  # legado: si llega, sus datos se copian al protagonista
    world_id: Optional[int] = None
    title: str = "Nueva aventura"
    protagonist_name: str = Field("", max_length=150)
    protagonist_description: str = ""
    protagonist_avatar: str = ""
    protagonist_background_url: str = ""
    system_prompt: str = ""
    opening_message: str = ""
    initial_attributes: Optional[List[AttributeInit]] = None
    initial_inventory: Optional[str] = None


class ConversationOut(BaseModel):
    id: int
    character_id: Optional[int] = None  # legado, siempre vacío
    world_id: Optional[int] = None
    title: str
    protagonist_name: str = ""
    protagonist_description: str = ""
    protagonist_avatar: str = ""
    protagonist_background_url: str = ""
    system_prompt: str = ""
    opening_message: str = ""
    created_at: str
    world_name: Optional[str] = None
    character_name: Optional[str] = None
    world_has_gacha: Optional[bool] = False
    world_gacha_rates: Optional[Dict[str, Any]] = None


# ─── Messages ───────────────────────────────────────────────────────────────────

class MessageCreate(BaseModel):
    role: str = Field(..., pattern="^(user|assistant|system)$")
    content: str


class MessageUpdate(BaseModel):
    content: str
    conversation_id: Optional[int] = None
    role: Optional[str] = None


class MessageOut(BaseModel):
    id: int
    conversation_id: int
    role: str
    content: str
    created_at: str


# ─── Lore Notes ────────────────────────────────────────────────────────────────

class LoreNoteCreate(BaseModel):
    title: str = "Nota"
    content: str = ""
    category: str = "general" # "location", "character", "faction", "general"
    entity_name: str = ""
    world_id: Optional[int] = None
    is_active: bool = True
    sort_order: int = 0


class LoreNoteUpdate(BaseModel):
    title: Optional[str] = None
    content: Optional[str] = None
    category: Optional[str] = None
    entity_name: Optional[str] = None
    world_id: Optional[int] = None
    is_active: Optional[bool] = None
    sort_order: Optional[int] = None


class LoreNoteOut(BaseModel):
    id: int
    conversation_id: Optional[int] = None
    world_id: Optional[int] = None
    title: str
    content: str
    category: str = "general"
    entity_name: str = ""
    is_active: bool
    sort_order: int
    created_at: str


# ─── LLM Config ────────────────────────────────────────────────────────────────

class LLMConfigUpdate(BaseModel):
    provider: Optional[str] = None
    model: Optional[str] = None
    api_key: Optional[str] = None
    base_url: Optional[str] = None
    temperature: Optional[float] = Field(None, ge=0.0, le=2.0)
    max_tokens: Optional[int] = Field(None, ge=64, le=8192)
    context_messages: Optional[int] = Field(None, ge=4, le=200)


class LLMConfigOut(BaseModel):
    id: int
    provider: str
    model: str
    api_key: str
    base_url: str
    temperature: float
    max_tokens: int
    context_messages: int
    updated_at: str


# ─── LLM Presets ───────────────────────────────────────────────────────────────

class LLMPresetCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    provider: str
    model: str
    api_key: Optional[str] = ""
    base_url: Optional[str] = ""
    temperature: float = Field(0.85, ge=0.0, le=2.0)
    max_tokens: int = Field(4096, ge=64, le=8192)
    context_messages: int = Field(80, ge=4, le=200)
    is_active: bool = False

class LLMPresetUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    provider: Optional[str] = None
    model: Optional[str] = None
    api_key: Optional[str] = None
    base_url: Optional[str] = None
    temperature: Optional[float] = Field(None, ge=0.0, le=2.0)
    max_tokens: Optional[int] = Field(None, ge=64, le=8192)
    context_messages: Optional[int] = Field(None, ge=4, le=200)
    is_active: Optional[bool] = None

class LLMPresetOut(BaseModel):
    id: int
    name: str
    provider: str
    model: str
    api_key: str
    base_url: str
    temperature: float
    max_tokens: int
    context_messages: int
    is_active: bool
    created_at: str
    updated_at: str



# ─── Chat Request ───────────────────────────────────────────────────────────────

class ChatRequest(BaseModel):
    conversation_id: int
    message: str
    character_id: Optional[int] = None  # legado: el protagonista vive en la partida
    protagonist_name: Optional[str] = None
    is_intimate: bool = False
    visual_cast_id: Optional[int] = None


# ─── Polish Request ────────────────────────────────────────────────────────────

class PolishRequest(BaseModel):
    text: str
    conversation_id: Optional[int] = None
    character_id: Optional[int] = None

class PolishResponse(BaseModel):
    text: str


class SuggestionsRequest(BaseModel):
    conversation_id: int
    character_id: Optional[int] = None


class SuggestionItem(BaseModel):
    rawText: str
    action: str
    quote: str


class SuggestionsResponse(BaseModel):
    options: List[SuggestionItem]


# ─── Cast Members ───────────────────────────────────────────────────────────────

class CastMemberCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    avatar_path: str = ""
    role: str = ""
    relationship: str = ""
    description: str = ""
    affinity: int = Field(0, ge=-100, le=300)
    track_affinity: bool = True
    is_deceased: bool = False
    sort_order: int = 0

class CastMemberUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    avatar_path: Optional[str] = None
    role: Optional[str] = None
    relationship: Optional[str] = None
    description: Optional[str] = None
    affinity: Optional[int] = Field(None, ge=-100, le=300)
    track_affinity: Optional[bool] = None
    is_deceased: Optional[bool] = None
    sort_order: Optional[int] = None

class CastMemberOut(BaseModel):
    id: int
    conversation_id: int
    name: str
    avatar_path: str
    role: str
    relationship: str = ""
    description: str
    affinity: int = 0
    track_affinity: bool = True
    is_deceased: bool = False
    sort_order: int
    origin_world_cast_id: Optional[int] = None
    created_at: str


# ─── World Cast (Elenco de Mundo) ──────────────────────────────────────────────

class WorldCastCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    role: str = ""
    description: str = ""
    affinity_default: int = Field(0, ge=-100, le=300)
    avatar_path: str = ""
    sort_order: int = 0


class WorldCastUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=100)
    role: Optional[str] = None
    description: Optional[str] = None
    affinity_default: Optional[int] = Field(None, ge=-100, le=300)
    avatar_path: Optional[str] = None
    sort_order: Optional[int] = None


class WorldCastOut(BaseModel):
    id: int
    world_id: int
    name: str
    role: str
    description: str
    affinity_default: int = 0
    avatar_path: str
    sort_order: int
    created_at: str


# ─── RPG Character Sheet & Skills ───────────────────────────────────────────────

class CharacterSheetUpdate(BaseModel):
    tier: Optional[str] = None
    affiliation: Optional[str] = None
    title: Optional[str] = None
    status: Optional[str] = None
    condition: Optional[str] = None
    inventory: Optional[str] = None

class CharacterSheetOut(BaseModel):
    id: int
    conversation_id: int
    tier: str
    affiliation: str
    title: str
    status: str
    condition: str
    inventory: str
    updated_at: str

class SkillCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    rank: str = "F+"
    xp: int = Field(0, ge=0, le=100)
    category: str = "Martial"
    description: str = ""
    sort_order: int = 0

class SkillUpdate(BaseModel):
    name: Optional[str] = None
    rank: Optional[str] = None
    xp: Optional[int] = Field(None, ge=0, le=100)
    category: Optional[str] = None
    description: Optional[str] = None
    sort_order: Optional[int] = None

class SkillOut(BaseModel):
    id: int
    conversation_id: int
    name: str
    rank: str
    xp: int
    category: str
    description: str
    sort_order: int
    created_at: str

class AttributeCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=50)
    rank: str = "F"
    xp: int = Field(0, ge=0, le=100)
    sort_order: int = 0

class AttributeUpdate(BaseModel):
    name: Optional[str] = None
    rank: Optional[str] = None
    xp: Optional[int] = Field(None, ge=0, le=100)
    sort_order: Optional[int] = None

class AttributeOut(BaseModel):
    id: int
    conversation_id: int
    name: str
    rank: str
    xp: int
    sort_order: int
    created_at: str

class CharacterSheetInit(BaseModel):
    attributes: Optional[List[AttributeCreate]] = None
    tier: Optional[str] = None
    affiliation: Optional[str] = None
    title: Optional[str] = None
    status: Optional[str] = None
    condition: Optional[str] = None
    inventory: Optional[str] = None

VALID_SLOTS = [
    "helmet",
    "chest",
    "legs",
    "hands",
    "feet",
    "weapon",
    "offhand",
    "accessory_1",
    "accessory_2",
]


class EquipItemRequest(BaseModel):
    slot: str = Field(..., pattern="^(helmet|chest|legs|hands|feet|weapon|offhand|accessory_1|accessory_2)$")
    item_name: str = Field(..., min_length=1, max_length=100)
    item_rank: str = "F"
    item_rarity: int = Field(1, ge=1, le=5)
    item_element: str = "Neutral"
    item_data_json: Optional[str] = "{}"


class EquipmentSlotOut(BaseModel):
    slot: str
    item_name: str
    item_rank: str
    item_rarity: int
    item_element: str
    item_data_json: str
    equipped_at: str


class EquipmentOut(BaseModel):
    slots: Dict[str, Optional[EquipmentSlotOut]]


class CharacterSheetFull(BaseModel):
    sheet: CharacterSheetOut
    skills: List[SkillOut]
    attributes: List[AttributeOut]
    equipment: Optional[Dict[str, Any]] = None


class InventoryDiscardRequest(BaseModel):
    item_name: str = Field(..., min_length=1)
    count: int = Field(1, ge=1)


class InventorySellRequest(BaseModel):
    item_name: str = Field(..., min_length=1)
    count: int = Field(1, ge=1)
    crystals_earned: Optional[int] = Field(None, ge=0)


class InventoryEquipRequest(BaseModel):
    slot: str = Field(..., pattern="^(helmet|chest|legs|hands|feet|weapon|offhand|accessory_1|accessory_2)$")
    item_name: str = Field(..., min_length=1, max_length=100)
    item_rank: str = "F"
    item_rarity: int = Field(1, ge=1, le=5)
    item_element: str = "Neutral"


class InventoryActionOut(BaseModel):
    inventory: str
    crystals: Optional[int] = None
    crystals_earned: Optional[int] = None
    equipped: Optional[Dict[str, Any]] = None
    message: str


# ─── Gacha Models ──────────────────────────────────────────────────────────────

class UpdateGachaRatesRequest(BaseModel):
    conversation_id: int
    rates: Dict[str, Any]


# ─── World Tracker Models ───────────────────────────────────────────────────────

class TrackerStateUpdate(BaseModel):
    """Partial update for any tracker field. All fields optional."""
    economy_amount: Optional[int] = None
    faction_state: Optional[Dict[str, Any]] = None  # {"Humanos": 40, "Elfos": 30, ...}
    player_rank: Optional[str] = None
    player_faction: Optional[str] = None
    player_affiliation: Optional[str] = None
    active_quest: Optional[str] = None
    active_quest_data: Optional[Dict[str, Any]] = None
    quest_completed: Optional[bool] = None
    quest_failed: Optional[bool] = None
    quest_cancelled: Optional[bool] = None
    active_subobjective: Optional[str] = None
    threat_level: Optional[str] = None
    survival: Optional[Dict[str, Any]] = None  # {"health": 100, "satiety": "Normal", ...}
    reputation_label: Optional[str] = None
    reputation_level: Optional[int] = None
    world_entities: Optional[Dict[str, Any]] = None  # {"Beelzebub": "Alive", ...}
    custom_metric_value: Optional[str] = None
    agenda: Optional[Any] = None


class TrackerStateOut(BaseModel):
    """Full tracker state + world config, returned to the frontend."""
    conversation_id: int
    # World config (which modules are active)
    tracker_config: Optional[Dict[str, Any]] = None
    # State fields
    economy_amount: int = 0
    faction_state: Optional[Dict[str, Any]] = None
    player_rank: str = ""
    player_faction: str = ""
    player_affiliation: str = ""
    active_quest: str = ""
    active_quest_data: Optional[Dict[str, Any]] = None
    active_subobjective: str = ""
    threat_level: str = ""
    survival: Optional[Dict[str, Any]] = None
    reputation_label: str = ""
    reputation_level: int = 1
    world_entities: Optional[Dict[str, Any]] = None
    custom_metric_value: str = ""
    agenda: Optional[Any] = None
    updated_at: str = ""
