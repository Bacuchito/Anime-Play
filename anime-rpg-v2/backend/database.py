"""
Database facade - Compatibility layer re-exporting from db/ package.
"""
from db.connection import get_db, DATABASE_PATH, UPLOADS_DIR
from db.schema import init_db
from db.character_sheet import ensure_character_sheet

__all__ = [
    "get_db",
    "DATABASE_PATH",
    "UPLOADS_DIR",
    "init_db",
    "ensure_character_sheet",
]
