"""Ad-hoc inspection of the Anime RPG SQLite schema and cast data."""
import sqlite3
import sys
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

DB = Path(__file__).resolve().parents[2] / "data" / "anime_rpg.db"

con = sqlite3.connect(str(DB))
con.row_factory = sqlite3.Row

print("=== TABLES ===")
for r in con.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"):
    print(" -", r["name"])

print("\n=== cast_members (full) ===")
for r in con.execute("""
    SELECT cm.id, cm.conversation_id, c.title as conv_title, ch.name as protagonist, cm.name, cm.role, cm.affinity, cm.origin_world_cast_id 
    FROM cast_members cm 
    LEFT JOIN conversations c ON cm.conversation_id = c.id 
    LEFT JOIN characters ch ON c.character_id = ch.id 
    ORDER BY cm.conversation_id, cm.id
"""):
    print(f"Conv {r['conversation_id']} (Protagonista: {r['protagonist']} | '{r['conv_title']}'):")
    print(f"   [ID {r['id']}] {r['name']} | Rol: {r['role']} | Afinidad: {r['affinity']} | Origin World Cast: {r['origin_world_cast_id']}")

print(f"\nTotal cast_members: {con.execute('SELECT COUNT(*) FROM cast_members').fetchone()[0]}")
con.close()

