"""
Progression service - RPG rank and XP calculation logic.
"""

RANKS: list[str] = [
    "F", "F+", "E-", "E", "E+", "D-", "D", "D+",
    "C-", "C", "C+", "B-", "B", "B+", "A-", "A", "A+",
    "S", "SS", "SSS"
]


def calculate_rank_upgrade(current_rank: str, current_xp: int, gained_xp: int):
    """Calculates the new rank and remaining XP after gaining XP."""
    rank = current_rank.strip()
    idx = RANKS.index(rank) if rank in RANKS else 0
    total_xp = current_xp + gained_xp

    while total_xp >= 100 and idx < len(RANKS) - 1:
        idx += 1
        total_xp -= 100

    new_rank = RANKS[idx]
    new_xp = min(max(total_xp, 0), 100)
    did_level_up = (idx > (RANKS.index(rank) if rank in RANKS else 0))
    return new_rank, new_xp, did_level_up
