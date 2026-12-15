"""Replace the whole TNA training catalogue with the list in scripts/tna_trainings.txt.

    python -m scripts.replace_tna_trainings           # only shows what would change
    python -m scripts.replace_tna_trainings --apply   # saves a backup file, then replaces the list

Submitted TNA forms are not touched: they keep the training name they were saved with.
"""

import json
import re
import sys
from datetime import datetime
from pathlib import Path

from sqlalchemy import delete, select

from app.db import SessionLocal
from app.models import TnaSection, TnaTrainingOption

SOURCE = Path(__file__).with_name("tna_trainings.txt")
SECTIONS = dict(zip("ABCDEFG", ("ESG", "SELF", "LEAD", "DATA", "FUNCTIONAL", "BUSINESS", "SPECIAL"), strict=True))


def read_list(text: str) -> list[tuple[TnaSection, str | None, str]]:
    """Lines: "A. SECTION", "E1. GROUP", "1. Training". Names are stored in capitals, like the Customize page does.
    "Others - Please Specify" is stored as OTHERS: that exact word opens the form's text box."""
    out: list[tuple[TnaSection, str | None, str]] = []
    section = group = None
    number = 0
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        if m := re.fullmatch(r"([A-G])\. (.+)", line):
            section, group, number = TnaSection(SECTIONS[m[1]]), None, 0
        elif m := re.fullmatch(r"(E\d+)\. (.+)", line):
            group, number = line.upper(), 0
        elif m := re.fullmatch(r"(\d+)\. (.+)", line):
            number += 1
            if section is None or int(m[1]) != number:
                raise SystemExit(f"Unexpected numbering at: {line}")
            label = m[2].strip().upper()
            out.append((section, group, "OTHERS" if label.startswith("OTHERS ") else label))
        else:
            raise SystemExit(f"Can't read this line: {line}")
    return out


def main(apply: bool) -> None:
    rows = read_list(SOURCE.read_text(encoding="utf-8"))
    counts: dict[tuple[str, str | None], int] = {}
    for s, g, _ in rows:
        counts[(s.value, g)] = counts.get((s.value, g), 0) + 1
    for (s, g), n in counts.items():
        print(f"{s:<11}{g or '':<55}{n}")
    with SessionLocal() as db:
        old = db.scalars(select(TnaTrainingOption).order_by(TnaTrainingOption.section, TnaTrainingOption.order)).all()
        print(f"Now in the catalogue: {len(old)}. New list: {len(rows)}.")
        if not apply:
            print("Nothing changed. Add --apply to replace the list.")
            return
        backup = Path(f"tna-trainings-backup-{datetime.now().astimezone():%Y%m%d-%H%M%S}.json")
        backup.write_text(json.dumps(
            [{"id": o.id, "section": o.section.value, "groupName": o.group_name, "label": o.label, "order": o.order} for o in old],
            ensure_ascii=False, indent=1), encoding="utf-8")
        db.execute(delete(TnaTrainingOption))
        order: dict[TnaSection, int] = {}
        for s, g, label in rows:
            order[s] = order.get(s, -1) + 1
            db.add(TnaTrainingOption(section=s, group_name=g, label=label, order=order[s]))
        db.commit()
        print(f"Replaced. Old list saved in {backup.resolve()}")


if __name__ == "__main__":
    main("--apply" in sys.argv)
