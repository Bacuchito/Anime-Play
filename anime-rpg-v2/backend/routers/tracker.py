"""
World Tracker Router — manages per-conversation world tracker state.

GET  /api/conversations/{conv_id}/tracker  → returns config + current state
PATCH /api/conversations/{conv_id}/tracker → manually update any tracker field
"""
from fastapi import APIRouter, Depends, HTTPException
import aiosqlite
import json
from database import get_db
from models import TrackerStateOut, TrackerStateUpdate
from services.tracker_service import _parse_json_field, get_or_create_tracker

router = APIRouter(prefix="/api/conversations", tags=["tracker"])


async def _get_or_create_tracker(db: aiosqlite.Connection, conversation_id: int):
    """
    Returns (state_dict, tracker_config) for a conversation.
    Raises HTTPException 404 if the conversation does not exist.
    """
    state, tracker_config = await get_or_create_tracker(db, conversation_id)
    if not state:
        raise HTTPException(status_code=404, detail="Conversacion no encontrada")
    return state, tracker_config


def _build_tracker_out(conversation_id: int, state: dict, tracker_config) -> TrackerStateOut:
    return TrackerStateOut(
        conversation_id=conversation_id,
        tracker_config=tracker_config,
        economy_amount=state.get("economy_amount", 0),
        faction_state=_parse_json_field(state.get("faction_state_json"), None),
        player_rank=state.get("player_rank", ""),
        player_faction=state.get("player_faction", ""),
        player_affiliation=state.get("player_affiliation", ""),
        active_quest=state.get("active_quest", ""),
        active_quest_data=_parse_json_field(state.get("active_quest_json"), None),
        active_subobjective=state.get("active_subobjective", ""),
        threat_level=state.get("threat_level", ""),
        survival=_parse_json_field(state.get("survival_json"), None),
        reputation_label=state.get("reputation_label", ""),
        reputation_level=state.get("reputation_level", 1),
        world_entities=_parse_json_field(state.get("world_entities_json"), None),
        custom_metric_value=state.get("custom_metric_value", ""),
        agenda=_parse_json_field(state.get("agenda_json"), None) or state.get("agenda"),
        updated_at=state.get("updated_at", ""),
    )


@router.get("/{conversation_id}/tracker", response_model=TrackerStateOut)
async def get_tracker(
    conversation_id: int,
    db: aiosqlite.Connection = Depends(get_db),
):
    """Get the current tracker state + world config for a conversation."""
    state, tracker_config = await _get_or_create_tracker(db, conversation_id)
    return _build_tracker_out(conversation_id, state, tracker_config)


@router.patch("/{conversation_id}/tracker", response_model=TrackerStateOut)
async def update_tracker(
    conversation_id: int,
    data: TrackerStateUpdate,
    db: aiosqlite.Connection = Depends(get_db),
):
    """Manually update one or more tracker fields for a conversation."""
    await _get_or_create_tracker(db, conversation_id)

    dump = data.model_dump(exclude_unset=True)
    if not dump:
        state, tracker_config = await _get_or_create_tracker(db, conversation_id)
        return _build_tracker_out(conversation_id, state, tracker_config)

    # If quest lifecycle updates are involved, route through tracker service
    if dump.get("quest_completed") or dump.get("quest_failed") or dump.get("quest_cancelled") or dump.get("active_quest") == "Ninguna" or "active_quest_data" in dump:
        from services.tracker_service import apply_tracker_update
        state = await apply_tracker_update(db, conversation_id, dump)
        _, tracker_config = await _get_or_create_tracker(db, conversation_id)
        return _build_tracker_out(conversation_id, state, tracker_config)

    # Map model field names to DB columns
    json_fields = {
        "faction_state": "faction_state_json",
        "survival": "survival_json",
        "world_entities": "world_entities_json",
        "active_quest_data": "active_quest_json",
        "agenda": "agenda_json",
    }
    scalar_fields = {
        "economy_amount": "economy_amount",
        "player_rank": "player_rank",
        "player_faction": "player_faction",
        "player_affiliation": "player_affiliation",
        "active_quest": "active_quest",
        "active_subobjective": "active_subobjective",
        "threat_level": "threat_level",
        "reputation_label": "reputation_label",
        "reputation_level": "reputation_level",
        "custom_metric_value": "custom_metric_value",
    }

    fields = []
    values = []
    for model_key, value in dump.items():
        if model_key in json_fields:
            fields.append(f"{json_fields[model_key]} = ?")
            values.append(json.dumps(value) if value is not None else "{}")
        elif model_key in scalar_fields:
            fields.append(f"{scalar_fields[model_key]} = ?")
            values.append(value)

    if fields:
        fields.append("updated_at = datetime('now')")
        values.append(conversation_id)
        await db.execute(
            f"UPDATE conversation_tracker_state SET {', '.join(fields)} WHERE conversation_id = ?",
            values,
        )
        await db.commit()

    state, tracker_config = await _get_or_create_tracker(db, conversation_id)
    return _build_tracker_out(conversation_id, state, tracker_config)


@router.post("/{conversation_id}/tracker/complete-quest", response_model=TrackerStateOut)
async def complete_quest_endpoint(
    conversation_id: int,
    db: aiosqlite.Connection = Depends(get_db),
):
    """Deterministically completes the active quest and disburses its gold and faction rewards."""
    from services.tracker_service import complete_active_quest
    state = await complete_active_quest(db, conversation_id)
    _, tracker_config = await _get_or_create_tracker(db, conversation_id)
    return _build_tracker_out(conversation_id, state, tracker_config)


@router.post("/{conversation_id}/tracker/fail-quest", response_model=TrackerStateOut)
async def fail_quest_endpoint(
    conversation_id: int,
    db: aiosqlite.Connection = Depends(get_db),
):
    """Marks the active quest as failed."""
    from services.tracker_service import fail_active_quest
    state = await fail_active_quest(db, conversation_id)
    _, tracker_config = await _get_or_create_tracker(db, conversation_id)
    return _build_tracker_out(conversation_id, state, tracker_config)


@router.post("/{conversation_id}/tracker/cancel-quest", response_model=TrackerStateOut)
async def cancel_quest_endpoint(
    conversation_id: int,
    db: aiosqlite.Connection = Depends(get_db),
):
    """Cancels or rejects the active quest without reward or penalty."""
    from services.tracker_service import cancel_active_quest
    state = await cancel_active_quest(db, conversation_id)
    _, tracker_config = await _get_or_create_tracker(db, conversation_id)
    return _build_tracker_out(conversation_id, state, tracker_config)


