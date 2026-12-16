"""TNA (Training Need Analysis): one per department, keyed in by its HOD (rules in services/tna.py)."""

import json
from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import delete, func, select
from sqlalchemy.orm import joinedload, selectinload

from app.deps import DB, CurrentUser, require
from app.forms import Form, bad, fint, fstr
from app.models import (
    Department,
    TeamTna,
    TeamTnaItem,
    TnaRepresentative,
    TnaSection,
    TnaTrainingOption,
    TnaTrainingType,
    TnaYear,
    User,
)
from app.rbac import can_manage_tna
from app.serialize import ser
from app.services.tna import (
    MAX_PER_SECTION,
    TnaPeople,
    current_year,
    status_of,
    tna_years,
)
from app.services.util import now_utc

router = APIRouter(prefix="/api/tna", tags=["tna"])

TnaAdmin = Annotated[User, Depends(require(can_manage_tna, "Only HR can do this."))]

PERSON = ("id", "staffNo", "staffName")


# ---------- helpers ----------


def _year(form) -> int:
    year = fint(form, "year")
    if not year:
        raise bad("Invalid year.")
    return year


def _read_items(form) -> list[dict]:
    """The rows of the form, checked."""
    try:
        rows = [
            {
                "section": TnaSection(it["section"]).value,
                "order": int(it["order"]),
                "problem_statement": str(it["problemStatement"]).strip(),
                "training": str(it["training"]).strip(),
                "target_skill": int(it["targetSkill"]),
                "current_skill": int(it["currentSkill"]),
                "training_type": TnaTrainingType(it["trainingType"]).value,
                "month_apply": str(it["monthApply"]),
                "staff_ids": {int(i) for i in it.get("staffIds") or []},
                "departments": {int(i) for i in it.get("departmentIds") or []},  # empty = all in the form
            }
            for it in json.loads(fstr(form, "payload") or "[]")
        ]
    except (ValueError, KeyError, TypeError, AttributeError):
        raise bad("The TNA form data is invalid. Please check every row and try again.")
    if not rows:
        raise bad("Add at least one training need before saving.")
    return rows


# What makes a training on two departments the same line of the form.
SAME = ("section", "order", "problem_statement", "training", "target_skill", "current_skill", "training_type", "month_apply")


def _form_out(db: DB, people: TnaPeople, department_ids: list[int], year: int) -> dict:
    """One form for these departments: the same training saved on several of them is one line."""
    tnas = {d: t for d in department_ids if (t := _find(db, d, year))}
    lines: dict[tuple, dict] = {}
    for d, t in tnas.items():
        for i in t.items:
            line = lines.setdefault(tuple(getattr(i, k) for k in SAME), {**ser(i), "departmentIds": [], "staffIds": []})
            line["departmentIds"].append(d)
            line["staffIds"] += i.staff_ids
    for line in lines.values():
        if len(line["departmentIds"]) == len(department_ids):
            line["departmentIds"] = []  # all of them
    staff = [u for d in department_ids for u in people.staff(d)]
    # People ticked earlier who have moved or left since still show on the rows they are on.
    gone = {i for line in lines.values() for i in line["staffIds"]} - {u.id for u in staff}
    moved = db.scalars(select(User).where(User.id.in_(gone)).order_by(User.staff_name)).all() if gone else []
    return {
        "departments": [
            {"id": d, "name": people.departments[d].name, "staffCount": len(people.staff(d)),
             "version": _iso(tnas[d].updated_at) if d in tnas else "", "returnNote": tnas[d].return_note if d in tnas else None}
            for d in department_ids
        ],
        "items": sorted(lines.values(), key=lambda line: line["order"]),
        "staff": ser([*staff, *moved], (*PERSON, "departmentId")),
    }


def _save_form(db: DB, people: TnaPeople, form, user: User) -> None:
    """action=draft keeps it open; anything else submits every department in the form."""
    year, rows, submit = _year(form), _read_items(form), fstr(form, "action") != "draft"
    if current_year(db) != (year, True):
        raise bad(f"The {year} TNA is closed, so nothing can be changed. Ask HR if you still need to key it in.")
    try:
        versions = {int(k): str(v) for k, v in json.loads(fstr(form, "versions") or "{}").items()}
    except (ValueError, AttributeError):
        versions = {}
    if not versions:
        raise bad("The TNA form data is invalid. Please refresh the page and try again.")
    if submit and any(not r["problem_statement"] or not r["training"] for r in rows):
        raise bad("Every task needs a problem statement and a training.")
    for d, version in versions.items():
        _access(people, d, user)
        t, name = _find(db, d, year), people.departments[d].name
        if status_of(t) == "SUBMITTED":
            raise bad(f"The TNA of {name} has already been submitted. Ask HR to reopen it if something needs to change.")
        # Two people may have the same form open: don't let one overwrite what the other just saved.
        if version != (_iso(t.updated_at) if t else ""):
            raise bad("Someone else changed this TNA while you had it open. Refresh the page and key in your changes again.")
        here = {u.id for u in people.staff(d)} | ({i for it in t.items for i in it.staff_ids} if t else set())
        if t is None:
            t = TeamTna(department_id=d, year=year, status="PENDING")
            db.add(t)
            db.flush()
        db.execute(delete(TeamTnaItem).where(TeamTnaItem.team_tna_id == t.id))
        per_section: dict[str, int] = {}
        for r in rows:
            names = r["staff_ids"] & here
            # With names ticked, it is only for the departments of those people.
            if (r["departments"] and d not in r["departments"]) or (r["staff_ids"] and not names):
                continue
            per_section[r["section"]] = per_section.get(r["section"], 0) + 1
            if per_section[r["section"]] > MAX_PER_SECTION:
                db.rollback()
                raise bad(f"{name} has more than {MAX_PER_SECTION} trainings in one section. Please remove some, "
                          "or change which departments they are for.")
            db.add(TeamTnaItem(team_tna_id=t.id, **{k: r[k] for k in SAME}, staff_ids=sorted(names)))
        t.keyed_by_id, t.updated_at = user.id, now_utc()
        if submit:
            t.status, t.return_note, t.approved_at, t.approved_by_user_id = "APPROVED", None, now_utc(), user.id
    db.commit()


def _find(db: DB, department_id: int, year: int) -> TeamTna | None:
    return db.scalar(
        select(TeamTna)
        .options(selectinload(TeamTna.items), joinedload(TeamTna.keyed_by))
        .where(TeamTna.department_id == department_id, TeamTna.year == year)
    )


def _iso(d) -> str | None:
    return d.isoformat(timespec="milliseconds") + "Z" if d else None


def _rows(db: DB, people: TnaPeople, year: int) -> list[dict]:
    """One line per department that has staff (or already has a TNA this year)."""
    tnas = {t.department_id: t for t in db.scalars(
        select(TeamTna).options(selectinload(TeamTna.items), joinedload(TeamTna.keyed_by)).where(TeamTna.year == year)).all()}
    out = []
    for d in people.departments.values():
        t, staff, hod = tnas.get(d.id), people.staff(d.id), people.hod(d.id)
        if not staff and t is None:
            continue
        out.append({
            "departmentId": d.id, "department": d.name, "staffCount": len(staff),
            "hod": ser(hod, PERSON), "keyers": ser(people.keyers(d.id), PERSON), "chosen": d.id in people.chosen,
            "status": status_of(t), "items": len(t.items) if t else 0,
            "keyedBy": t.keyed_by.staff_name if t and t.keyed_by else None,
            "submittedAt": _iso(t.approved_at) if t else None,
        })
    return out


def _catalogue(db: DB) -> list[dict]:
    return ser(db.scalars(select(TnaTrainingOption).order_by(TnaTrainingOption.order)).all())


def _access(people: TnaPeople, department_id: int, user: User) -> None:
    if department_id not in people.departments:
        raise HTTPException(404, "Department not found.")
    if not can_manage_tna(user) and not people.can_key(user.id, department_id):
        raise HTTPException(403, "You don't key in the TNA of this department.")


# ---------- Page data ----------


def _years(db: DB, year: int) -> dict:
    """For the year picker: the year shown, the current one (closed or not), and all there are."""
    current, is_open = current_year(db)
    return {"year": year, "openYear": current, "closed": not is_open, "years": sorted({year, *tna_years(db)}, reverse=True)}


@router.get("/admin")
def admin_overview(db: DB, _: TnaAdmin, year: int | None = None):
    """HR: every department, and every training need for the Excel report. Any year; the current one if not given."""
    year = year or current_year(db)[0]
    people = TnaPeople(db)
    rows = _rows(db, people, year)
    by_dept = {r["departmentId"]: r for r in rows}
    names = dict(db.execute(select(User.id, User.staff_name)).all())
    report = []
    for t in db.scalars(select(TeamTna).options(selectinload(TeamTna.items)).where(TeamTna.year == year)).all():
        r = by_dept[t.department_id]
        for i in t.items:
            report.append({
                **ser(i), "department": r["department"], "keyedBy": r["keyedBy"], "status": r["status"],
                "submittedAt": r["submittedAt"], "people": len(i.staff_ids),
                "names": ", ".join(sorted(names.get(s, "?") for s in i.staff_ids)),
            })
    return {**_years(db, year), "rows": rows, "reportItems": sorted(report, key=lambda i: i["department"])}


class YearIn(BaseModel):
    year: int


@router.post("/admin/year")
def set_open_year(body: YearIn, db: DB, _: TnaAdmin):
    """HR: the year HODs key in from now on. The others become read-only; nothing is deleted."""
    if not 2020 <= body.year <= 2100:
        raise bad("Enter a year between 2020 and 2100.")
    # Remember the year left behind, also when it was only the calendar year.
    before = current_year(db)[0]
    if before != body.year and db.get(TnaYear, before) is None:
        db.add(TnaYear(year=before, opened_at=now_utc() - timedelta(seconds=1)))
    row = db.get(TnaYear, body.year)
    if row is None:
        db.add(TnaYear(year=body.year, opened_at=now_utc()))
    else:
        row.opened_at, row.closed_at = now_utc(), None
    db.commit()
    return {"ok": True}


@router.post("/admin/year/close")
def close_year(db: DB, _: TnaAdmin):
    """HR: nobody can key in any more, e.g. to export and analyse. Opening the year again undoes it."""
    year, is_open = current_year(db)
    if not is_open:
        raise bad(f"The {year} TNA is already closed.")
    row = db.get(TnaYear, year)
    if row is None:
        row = TnaYear(year=year, opened_at=now_utc())
        db.add(row)
    row.closed_at = now_utc()
    db.commit()
    return {"ok": True}


@router.get("/home")
def home(db: DB, user: CurrentUser):
    """The current year: one form for every department this person still has to submit, and the rest of their
    departments. For everyone else: who does it for theirs."""
    year, is_open = current_year(db)
    people = TnaPeople(db)
    mine = [r for r in _rows(db, people, year) if people.can_key(user.id, r["departmentId"])]
    # A HOD's department that HR gave to someone else is listed, but not in the HOD's form.
    todo = [r["departmentId"] for r in mine
            if is_open and r["status"] != "SUBMITTED" and any(k["id"] == user.id for k in r["keyers"])]
    return {
        "year": year,
        "closed": not is_open,
        "departments": [r for r in mine if r["departmentId"] not in todo],
        "form": _form_out(db, people, todo, year) if todo else None,
        "trainingOptions": _catalogue(db) if todo else [],
        "keyedInBy": ser(people.keyers(user.department_id), PERSON) if not mine else [],
    }


@router.get("/options")
def options(db: DB, _: TnaAdmin):
    return ser(
        db.scalars(select(TnaTrainingOption).order_by(TnaTrainingOption.section, TnaTrainingOption.order)).all(),
        ("id", "section", "groupName", "label"),
    )


@router.get("/summary")
def summary(db: DB, _: TnaAdmin, year: int | None = None, departmentId: int | None = None):
    year = year or current_year(db)[0]
    q = select(TeamTnaItem.section, TeamTnaItem.training_type).join(TeamTna).where(TeamTna.year == year)
    if departmentId:
        q = q.where(TeamTna.department_id == departmentId)
    return {
        **_years(db, year),
        "departments": ser(db.scalars(select(Department).order_by(Department.name)).all(), ("id", "name")),
        "items": [{"section": s, "trainingType": t} for s, t in db.execute(q).all()],
    }


# ---------- The form ----------


@router.get("/department/{department_id}")
def department_tna(department_id: int, db: DB, user: CurrentUser, year: int | None = None):
    current, is_open = current_year(db)
    year = year or current
    people = TnaPeople(db)
    _access(people, department_id, user)
    t = _find(db, department_id, year)
    return {
        "year": year,
        "openYear": current,
        "open": is_open and year == current,
        "form": _form_out(db, people, [department_id], year),
        "status": status_of(t),
        "keyedBy": ser(t.keyed_by, PERSON) if t else None,
        "submittedAt": _iso(t.approved_at) if t else None,
        "canReopen": can_manage_tna(user) and status_of(t) == "SUBMITTED" and is_open and year == current,
        "trainingOptions": _catalogue(db),
    }


@router.post("/form")
def save_form(form: Form, db: DB, user: CurrentUser):
    """Saves the form for every department in `versions` ({department id: version it was opened with})."""
    _save_form(db, TnaPeople(db), form, user)
    return {"ok": True}


class ReopenIn(BaseModel):
    year: int
    note: str = ""


@router.post("/department/{department_id}/reopen")
def reopen_department_tna(department_id: int, body: ReopenIn, db: DB, _: TnaAdmin):
    if current_year(db) != (body.year, True):
        raise bad(f"The {body.year} TNA is closed. Open the year again first.")
    t = _find(db, department_id, body.year)
    if status_of(t) != "SUBMITTED":
        raise bad("Only a submitted TNA can be reopened.")
    note = body.note.strip()[:2000]
    if not note:
        raise bad("Write a note saying what needs to change.")
    t.status, t.return_note, t.approved_at, t.approved_by_user_id, t.updated_at = "PENDING", note, None, None, now_utc()
    db.commit()
    return {"ok": True}


# ---------- Who keys in (HR) ----------


@router.get("/representatives")
def representatives(db: DB, _: TnaAdmin):
    people = TnaPeople(db)
    return {
        "departments": [
            {"id": d.id, "name": d.name, "staffCount": len(people.staff(d.id)), "hod": ser(people.hod(d.id), PERSON),
             "keyers": ser(people.keyers(d.id), PERSON), "chosen": d.id in people.chosen}
            for d in people.departments.values() if people.staff(d.id)
        ],
        "staff": ser([u for u in people.users.values() if not can_manage_tna(u)], PERSON),
    }


class RepsIn(BaseModel):
    userIds: list[int]


@router.put("/representatives/{department_id}")
def set_representatives(department_id: int, body: RepsIn, db: DB, _: TnaAdmin):
    """The complete list of who keys in this department's TNA. Empty = the HOD."""
    people = TnaPeople(db)
    if department_id not in people.departments:
        raise HTTPException(404, "Department not found.")
    wanted = set(body.userIds)
    if not wanted <= people.users.keys():
        raise bad("Choose active staff only.")
    hod = people.hod(department_id)
    if hod and wanted == {hod.id}:
        wanted = set()  # just the HOD = the normal setting, so it keeps following Organization
    db.execute(delete(TnaRepresentative).where(TnaRepresentative.department_id == department_id))
    for i in sorted(wanted):
        db.add(TnaRepresentative(department_id=department_id, user_id=i))
    db.commit()
    return {"ok": True}


# ---------- Training catalogue ----------


def _option_fields(form) -> tuple[str, str | None]:
    label = fstr(form, "label").strip().upper()
    if not label:
        raise bad("Training name is required.")
    group = fstr(form, "groupName").strip()
    return label, (group.upper() if group else None)


@router.post("/options")
def create_option(section: TnaSection, form: Form, db: DB, _: TnaAdmin):
    label, group = _option_fields(form)
    last = db.scalar(select(func.max(TnaTrainingOption.order)).where(TnaTrainingOption.section == section))
    db.add(
        TnaTrainingOption(section=section, group_name=group, label=label, order=(last if last is not None else -1) + 1)
    )
    db.commit()
    return {"ok": True}


@router.post("/options/{option_id}")
def update_option(option_id: int, form: Form, db: DB, _: TnaAdmin):
    label, group = _option_fields(form)
    opt = db.get(TnaTrainingOption, option_id)
    if opt is None:
        raise HTTPException(404, "Training option not found.")
    opt.label, opt.group_name = label, group
    db.commit()
    return {"ok": True}


@router.delete("/options/{option_id}")
def delete_option(option_id: int, db: DB, _: TnaAdmin):
    opt = db.get(TnaTrainingOption, option_id)
    if opt is None:
        raise HTTPException(404, "Training option not found.")
    db.delete(opt)
    db.commit()
    return {"ok": True}
