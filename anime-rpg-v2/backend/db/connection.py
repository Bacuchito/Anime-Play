"""
Database connection and directory configuration for AnimeRPG Local.
"""
import os
import aiosqlite
from pathlib import Path
from dotenv import load_dotenv

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent.parent
_db_env = os.getenv("DATABASE_PATH", "../data/anime_rpg.db")
DATABASE_PATH = str((BASE_DIR / _db_env).resolve()) if not Path(_db_env).is_absolute() else _db_env

_up_env = os.getenv("UPLOADS_DIR", "../data/uploads")
UPLOADS_DIR = str((BASE_DIR / _up_env).resolve()) if not Path(_up_env).is_absolute() else _up_env

# Ensure directories exist
Path(DATABASE_PATH).parent.mkdir(parents=True, exist_ok=True)
Path(UPLOADS_DIR).mkdir(parents=True, exist_ok=True)


async def get_db():
    """Dependency that provides an async database connection."""
    async with aiosqlite.connect(DATABASE_PATH, timeout=30.0) as db:
        db.row_factory = aiosqlite.Row
        await db.execute("PRAGMA busy_timeout = 30000;")
        yield db
