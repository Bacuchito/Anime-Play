"""
AnimeRPG Local — FastAPI Backend Entry Point
"""
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from contextlib import asynccontextmanager
from pathlib import Path
import os
import sys

# Ensure UTF-8 console output on Windows to prevent UnicodeEncodeError with emojis
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")

from db.connection import UPLOADS_DIR
from db.schema import init_db
from security import verify_api_key
from routers import conversations, messages, lore, llm_config, chat, cast, worlds, character_sheet, world_cast, gacha, tracker, world_assistant


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Initialize DB on startup."""
    await init_db()
    yield


app = FastAPI(
    title="AnimeRPG Local API",
    description="Backend para la plataforma de roleplay con IA estilo visual novel",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS — allow Vite dev server
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "X-API-Key"],
)

# Serve uploaded images statically
app.mount("/uploads", StaticFiles(directory=UPLOADS_DIR), name="uploads")

# Include routers
app.include_router(worlds.router, dependencies=[Depends(verify_api_key)])
app.include_router(world_assistant.router, dependencies=[Depends(verify_api_key)])
app.include_router(conversations.router, dependencies=[Depends(verify_api_key)])
app.include_router(messages.router, dependencies=[Depends(verify_api_key)])
app.include_router(lore.router, dependencies=[Depends(verify_api_key)])
app.include_router(llm_config.router, dependencies=[Depends(verify_api_key)])
app.include_router(chat.router, dependencies=[Depends(verify_api_key)])
app.include_router(cast.router, dependencies=[Depends(verify_api_key)])
app.include_router(character_sheet.router, dependencies=[Depends(verify_api_key)])
app.include_router(world_cast.router, dependencies=[Depends(verify_api_key)])
app.include_router(gacha.router, dependencies=[Depends(verify_api_key)])
app.include_router(tracker.router, dependencies=[Depends(verify_api_key)])


@app.get("/health")
async def health():
    return {"status": "ok"}


# --- Frontend compilado -------------------------------------------------------
# En el teléfono, app y API comparten el puerto 8000. Este bloque va al final:
# la ruta comodín debe casar después de todas las de la API.
DIST_DIR = Path(__file__).resolve().parent.parent / "frontend" / "dist"
ASSETS_DIR = DIST_DIR / "assets"

if ASSETS_DIR.is_dir():
    app.mount("/assets", StaticFiles(directory=ASSETS_DIR), name="assets")

if DIST_DIR.is_dir():
    # El HTML nunca se guarda: cada build cambia los nombres de /assets y una
    # copia vieja deja la pantalla en blanco.
    SIN_CACHE = {"Cache-Control": "no-cache, must-revalidate"}

    @app.get("/", include_in_schema=False)
    async def index():
        return FileResponse(DIST_DIR / "index.html", headers=SIN_CACHE)

    @app.get("/{full_path:path}", include_in_schema=False)
    async def spa(full_path: str):
        """Devuelve el fichero pedido o index.html, para que decida React Router."""
        if full_path.startswith(("api/", "uploads/", "docs", "openapi.json")):
            raise HTTPException(status_code=404)
        candidate = (DIST_DIR / full_path).resolve()
        if full_path and candidate.is_file() and DIST_DIR.resolve() in candidate.parents:
            return FileResponse(candidate)
        return FileResponse(DIST_DIR / "index.html", headers=SIN_CACHE)

else:

    @app.get("/")
    async def root():
        return {
            "app": "AnimeRPG Local",
            "version": "1.0.0",
            "docs": "/docs",
            "status": "ok",
        }
