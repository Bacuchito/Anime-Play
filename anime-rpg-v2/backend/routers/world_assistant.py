"""Asistente de creación de mundos: un turno por petición. No guarda nada en la base de datos."""
from typing import List, Literal

import aiosqlite
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from db.connection import get_db
from security import rate_limit
from services.world_assistant import (
    AssistantOutputError,
    AssistantUnavailableError,
    run_assistant_turn,
)

router = APIRouter(prefix="/api/worlds/assistant", tags=["worlds"])


class Mensaje(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=4000)


class Borrador(BaseModel):
    name: str = Field("", max_length=150)
    description: str = Field("", max_length=2000)
    rules: str = Field("", max_length=4000)
    tone: str = Field("", max_length=300)
    world_type: Literal["story_chat", "visual_novel"] = "story_chat"
    visual_style: str = Field("", max_length=500)
    image_prompt: str = Field("", max_length=1000)


class TurnoRequest(BaseModel):
    messages: List[Mensaje] = Field(..., min_length=1, max_length=40)
    draft: Borrador = Field(default_factory=Borrador)


class TurnoResponse(BaseModel):
    reply: str
    draft: Borrador


@router.post("/turn", response_model=TurnoResponse, dependencies=[Depends(rate_limit)])
async def turno_del_asistente(payload: TurnoRequest, db: aiosqlite.Connection = Depends(get_db)):
    """Un turno: el modelo responde y propone cambios al borrador del mundo."""
    cur = await db.execute("SELECT * FROM llm_config WHERE id = 1")
    fila = await cur.fetchone()
    if not fila:
        raise HTTPException(status_code=500, detail="Configuración LLM no encontrada")
    config = dict(fila)

    try:
        reply, borrador = await run_assistant_turn(
            config,
            [m.model_dump() for m in payload.messages],
            payload.draft.model_dump(),
        )
    except AssistantOutputError:
        raise HTTPException(
            status_code=502,
            detail="El asistente devolvió una respuesta que no se pudo leer. Vuelve a intentarlo.",
        )
    except AssistantUnavailableError:
        raise HTTPException(status_code=503, detail="El modelo no está disponible ahora mismo.")

    return TurnoResponse(reply=reply, draft=Borrador(**borrador))
