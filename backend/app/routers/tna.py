"""TNA (Training Need Analysis): staff key in their own, the HOD approves; factory staff are covered by
one Team TNA per department. Who may do what is decided in services/tna.py."""

import json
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
    Tna,
    TnaItem,
    TnaRepresentative,
    TnaSection,
    TnaStatus,
    TnaTrainingOption,
    TnaTrainingType,
    User,
)
from app.rbac import can_manage_tna
from app.serialize import ser
from app.services.tna import TnaPeople, status_of
from app.services.util import now_utc

router = APIRouter(prefix="/api/tna", tags=["tna"])

TnaAdmin = Annotated[
    User, Depends(require(can_manage_tna, "You do not have permission to manage the TNA training catalogue."))
]

LOCKED = "This TNA record has already been approved and can no longer be edited."
PERSON = ("id", "staffNo", "staffName")


def _options(db: DB):
    return ser(db.scalars(select(TnaTrainingOption).order_by(TnaTrainingOption.order)).all())


# ---------- helpers ----------


def _year(form) -> int:
    year = fint(form, "year")
    if not year:
        raise bad("Invalid year.")
    return year


def _read_items(form) -> list[dict]:
    """The rows of the form, checked. Column names shared by TnaItem and TeamTnaItem."""
    try:
        rows = [
            {
                "section": TnaSection(it["section"]),
                "order": int(it["order"]),
                "problem_statement": str(it["problemStatement"]).strip(),
                "training": str(it["training"]).strip(),
                "target_skill": int(it["targetSkill"]),
                "current_skill": int(it["currentSkill"]),
                "training_type": TnaTrainingType(it["trainingType"]),
                "month_apply": str(it["monthApply"]),
                "staff_ids": [int(i) for i in it.get("staffIds") or []],
            }
            for it in json.loads(fstr(form, "payload") or "[]")
        ]
    except (ValueError, KeyError, TypeError, AttributeError):
        raise bad("The TNA form data is invalid. Please check every row and try again.")
    if not rows:
        raise bad("Add at least one training need before saving.")
    if any(not r["problem_statement"] or not r["training"] for r in rows):
        raise bad("Every task needs a problem statement and a training.")
    return rows


def _own_tna(db: DB, user_id: int, year: int) -> Tna | None:
    return db.scalar(
        select(Tna).options(selectinload(Tna.items), joinedload(Tna.approved_by))
        .where(Tna.user_id == user_id, Tna.year == year)
    )


def _team_tna(db: DB, department_id: int, year: int) -> TeamTna | None:
    return db.scalar(
        select(TeamTna)
        .options(selectinload(TeamTna.items), joinedload(TeamTna.approved_by), joinedload(TeamTna.keyed_by))
        .where(TeamTna.department_id == department_id, TeamTna.year == year)
    )


def _tna_out(t: Tna | TeamTna | None) -> dict | None:
    if t is None:
        return None
    return {**ser(t, {"items": True, "approvedBy": PERSON}), "status": status_of(t)}


def _set_status(t: Tna | TeamTna, approver: User | None) -> None:
    """Approved by `approver`, or waiting when None. Either way it is no longer sent back."""
    t.status = TnaStatus.APPROVED if approver else TnaStatus.PENDING
    if isinstance(t, TeamTna):
        t.status = t.status.value
    t.approved_at = now_utc() if approver else None
    t.approved_by_user_id = approver.id if approver else None
    t.return_note = None
    t.updated_at = now_utc()


def _send_back(t: Tna | TeamTna | None, note: str) -> None:
    if t is None:
        raise bad("There is nothing to send back yet.")
    if not note:
        raise bad("Write a note saying what needs to change.")
    _set_status(t, None)
    t.return_note = note[:2000]


def _write_own(db: DB, user_id: int, year: int, rows: list[dict]) -> Tna:
    tna = db.scalar(select(Tna).where(Tna.user_id == user_id, Tna.year == year))
    if tna is None:
        tna = Tna(user_id=user_id, year=year, status=TnaStatus.PENDING)
        db.add(tna)
        db.flush()
    db.execute(delete(TnaItem).where(TnaItem.tna_id == tna.id))
    for r in rows:
        db.add(TnaItem(tna_id=tna.id, **{k: v for k, v in r.items() if k != "staff_ids"}))
    return tna


def _write_team(db: DB, people: TnaPeople, department_id: int, year: int, rows: list[dict], keyer: User, version: str) -> TeamTna:
    team = _team_tna(db, department_id, year)
    # Several people may key in the same form: don't let one overwrite what another just saved.
    if version != (ser(team)["updatedAt"] if team else ""):
        raise bad("Someone else changed this Team TNA while you had it open. Refresh the page and key in your changes again.")
    allowed = {u.id for u in people.team(department_id)}
    if team:
        allowed |= {i for it in team.items for i in it.staff_ids}  # people who moved since stay on old rows
    for r in rows:
        r["staff_ids"] = sorted(set(r["staff_ids"]) & allowed)
        if not r["staff_ids"]:
            raise bad(f"Tick who needs this training: {r['training']}.")
    if team is None:
        team = TeamTna(department_id=department_id, year=year, status="PENDING", keyed_by_id=keyer.id)
        db.add(team)
        db.flush()
    db.execute(delete(TeamTnaItem).where(TeamTnaItem.team_tna_id == team.id))
    for r in rows:
        db.add(TeamTnaItem(team_tna_id=team.id, **{**r, "section": r["section"].value, "training_type": r["training_type"].value}))
    return team


def _own_row(people: TnaPeople, u: User, t: Tna | None, me: User, admin: bool) -> dict:
    a = people.approver(u)
    return {
        "type": "own", "key": f"own-{u.id}", "href": f"/tna/team/staff/{u.id}",
        "departmentId": u.department_id, "department": u.department.name if u.department else None,
        "userId": u.id, "staffNo": u.staff_no, "staffName": u.staff_name, "people": 1,
        "tnaId": t.id if t else None, "status": status_of(t), "items": len(t.items) if t else 0,
        "approver": ser(a, PERSON), "turn": status_of(t) == "PENDING" and (a.id if a else None) == me.id,
        "submittedAt": t.created_at if t else None, "approvedAt": t.approved_at if t else None,
        "approvedBy": t.approved_by.staff_name if t and t.approved_by else None,
        "canReview": admin or (a is not None and a.id == me.id and a.id != u.id),
    }


def _team_row(people: TnaPeople, dep_id: int, t: TeamTna | None, me: User, admin: bool) -> dict:
    a = people.team_approver(dep_id, t.keyed_by_id if t else None)
    return {
        "type": "team", "key": f"team-{dep_id}", "href": f"/tna/team/{dep_id}",
        "departmentId": dep_id, "department": people.departments[dep_id].name,
        "userId": None, "staffNo": None, "staffName": None, "people": len(people.team(dep_id)),
        "tnaId": t.id if t else None, "status": status_of(t), "items": len(t.items) if t else 0,
        "approver": ser(a, PERSON), "turn": status_of(t) == "PENDING" and (a.id if a else None) == me.id,
        "submittedAt": t.created_at if t else None, "approvedAt": t.approved_at if t else None,
        "approvedBy": t.approved_by.staff_name if t and t.approved_by else None,
        "keyedBy": t.keyed_by.staff_name if t and t.keyed_by else None,
        "keyers": [k.staff_name for k in people.keyers(dep_id)],
        "canKey": admin or people.can_key_team(me, dep_id),
        "canReview": admin or (a is not None and a.id == me.id),
    }


def _all_rows(db: DB, people: TnaPeople, year: int, me: User) -> tuple[list[dict], list[dict]]:
    admin = can_manage_tna(me)
    own = {t.user_id: t for t in db.scalars(
        select(Tna).options(selectinload(Tna.items), joinedload(Tna.approved_by)).where(Tna.year == year)).all()}
    teams = {t.department_id: t for t in db.scalars(
        select(TeamTna)
        .options(selectinload(TeamTna.items), joinedload(TeamTna.approved_by), joinedload(TeamTna.keyed_by))
        .where(TeamTna.year == year)).all()}
    own_rows = [_own_row(people, u, own.get(u.id), me, admin) for u in people.users.values()
                if people.kind(u) == "own" or u.id in own]
    team_rows = [_team_row(people, d, teams.get(d), me, admin) for d in people.departments
                 if d in teams or d in set(people.team_departments())]
    return own_rows, team_rows


def _dates(rows: list[dict]) -> list[dict]:
    return [{**r, **{k: r[k].isoformat(timespec="milliseconds") + "Z" if r[k] else None
                     for k in ("submittedAt", "approvedAt")}} for r in rows]


# ---------- Page data ----------


@router.get("/admin")
def admin_overview(year: int, db: DB, user: TnaAdmin):
    """Everything the admin TNA page needs for the given year, and every training need for the Excel report."""
    people = TnaPeople(db)
    own_rows, team_rows = _all_rows(db, people, year, user)
    info = {(r["type"], r["tnaId"]): r for r in _dates(own_rows + team_rows) if r["tnaId"]}
    report = []
    for i in db.scalars(select(TnaItem).join(Tna).options(joinedload(TnaItem.tna).joinedload(Tna.user).joinedload(User.department),
                                                          joinedload(TnaItem.tna).joinedload(Tna.approved_by))
                        .where(Tna.year == year).order_by(TnaItem.tna_id, TnaItem.order)).unique().all():
        u, r = i.tna.user, info.get(("own", i.tna_id), {})
        # Someone who has left since isn't in the list any more, but their needs stay in the report.
        report.append({**ser(i), "type": "own", "department": u.department.name if u.department else None,
                       "staffNo": u.staff_no, "staffName": u.staff_name, "people": 1, "names": u.staff_name,
                       "status": status_of(i.tna), "submittedAt": r.get("submittedAt"), "approvedAt": r.get("approvedAt"),
                       "approvedBy": r.get("approvedBy")})
    teams = db.scalars(select(TeamTna).options(selectinload(TeamTna.items)).where(TeamTna.year == year)).all()
    names = dict(db.execute(select(User.id, User.staff_name)).all())
    for t in teams:
        r = info[("team", t.id)]
        for i in t.items:
            report.append({**ser(i), "type": "team", "department": r["department"], "staffNo": None, "staffName": "Team TNA",
                           "people": len(i.staff_ids), "names": ", ".join(sorted(names.get(s, "?") for s in i.staff_ids)),
                           **{k: r[k] for k in ("status", "submittedAt", "approvedAt", "approvedBy")}})
    return {
        "departments": [{"id": d.id, "name": d.name, "hod": ser(people.hod(d.id), PERSON)} for d in people.departments.values()],
        "rows": _dates(own_rows + team_rows),
        "reportItems": report,
    }


@router.get("/home")
def home(year: int, db: DB, user: CurrentUser):
    """What a staff member sees: their own TNA, Team TNAs they key in, and what waits for their approval."""
    people = TnaPeople(db)
    me = people.users.get(user.id, user)
    kind = people.kind(me)
    own_rows, team_rows = _all_rows(db, people, year, user)
    covers = people.keyers(me.department_id) if kind == "team" else []
    return {
        "kind": kind,
        "isHod": user.is_hod,
        "tna": _tna_out(_own_tna(db, user.id, year)),
        "approver": ser(people.approver(me), PERSON),
        "coveredBy": ser(covers, PERSON),
        "teams": _dates([r for r in team_rows if people.can_key_team(me, r["departmentId"])]),
        "approvals": _dates([r for r in own_rows if r["canReview"]]
                            + [r for r in team_rows if r["canReview"] and not people.can_key_team(me, r["departmentId"])]),
        "canPickReps": user.is_hod and any(d.hod_user_id == user.id for d in people.departments.values()),
        "trainingOptions": _options(db),
    }


@router.get("/options")
def options(db: DB, _: TnaAdmin):
    return ser(
        db.scalars(select(TnaTrainingOption).order_by(TnaTrainingOption.section, TnaTrainingOption.order)).all(),
        ("id", "section", "groupName", "label"),
    )


@router.get("/summary")
def summary(year: int, db: DB, _: TnaAdmin, departmentId: int | None = None):
    q = select(TnaItem.section, TnaItem.training_type).join(Tna).where(Tna.year == year)
    tq = select(TeamTnaItem.section, TeamTnaItem.training_type).join(TeamTna).where(TeamTna.year == year)
    if departmentId:
        q = q.join(User, User.id == Tna.user_id).where(User.department_id == departmentId)
        tq = tq.where(TeamTna.department_id == departmentId)
    return {
        "departments": ser(db.scalars(select(Department).order_by(Department.name)).all(), ("id", "name")),
        "items": [{"section": s.value, "trainingType": t.value} for s, t in db.execute(q).all()]
        + [{"section": s, "trainingType": t} for s, t in db.execute(tq).all()],
    }


# ---------- Own TNA ----------


@router.post("")
def save_tna(form: Form, db: DB, user: CurrentUser):
    """Keying in your own: goes to the HOD (or supervisor). A HOD's own is approved straight away."""
    people = TnaPeople(db)
    me = people.users.get(user.id, user)
    if people.kind(me) != "own":
        raise bad("Your training needs are keyed in by your supervisor, not by you.")
    year, rows = _year(form), _read_items(form)
    old = db.scalar(select(Tna).where(Tna.user_id == user.id, Tna.year == year))
    if old and old.status == TnaStatus.APPROVED and not user.is_hod:
        raise bad(LOCKED)
    _set_status(_write_own(db, user.id, year, rows), user if user.is_hod else None)
    db.commit()
    return {"ok": True}


def _staff_for_review(db: DB, people: TnaPeople, user_id: int, user: User) -> User:
    u = people.users.get(user_id)
    if u is None:
        raise HTTPException(404, "Staff member not found.")
    a = people.approver(u)
    if not can_manage_tna(user) and (a is None or a.id != user.id or u.id == user.id):
        raise HTTPException(403, "You can only open the TNA of staff you approve.")
    return u


@router.get("/staff/{user_id}")
def staff_tna(user_id: int, year: int, db: DB, user: CurrentUser):
    """One person's TNA for whoever approves it (it may not exist yet: they can key it in for them)."""
    people = TnaPeople(db)
    u = _staff_for_review(db, people, user_id, user)
    return {
        "user": ser(u, {"department": ("id", "name")}),
        "approver": ser(people.approver(u), PERSON),
        "tna": _tna_out(_own_tna(db, user_id, year)),
        "trainingOptions": _options(db),
    }


@router.post("/staff/{user_id}/review")
def review_tna(user_id: int, form: Form, db: DB, user: CurrentUser):
    """Approve (with the reviewer's changes) or send back with a note. Also reopens an approved one."""
    _staff_for_review(db, TnaPeople(db), user_id, user)
    year = _year(form)
    if fstr(form, "action") == "return":
        _send_back(_own_tna(db, user_id, year), fstr(form, "note").strip())
    else:
        _set_status(_write_own(db, user_id, year, _read_items(form)), user)
    db.commit()
    return {"ok": True}


# ---------- Team TNA ----------


def _team_access(people: TnaPeople, department_id: int, t: TeamTna | None, user: User) -> tuple[bool, bool]:
    """(may key in, may approve)"""
    if department_id not in people.departments:
        raise HTTPException(404, "Department not found.")
    admin = can_manage_tna(user)
    a = people.team_approver(department_id, t.keyed_by_id if t else None)
    key, review = admin or people.can_key_team(user, department_id), admin or (t is not None and a is not None and a.id == user.id)
    if not key and not review:
        raise HTTPException(403, "You can't open this Team TNA.")
    return key, review


@router.get("/team/{department_id}")
def team_tna(department_id: int, year: int, db: DB, user: CurrentUser):
    people = TnaPeople(db)
    t = _team_tna(db, department_id, year)
    key, review = _team_access(people, department_id, t, user)
    team = people.team(department_id)
    extra = {i for it in (t.items if t else []) for i in it.staff_ids} - {u.id for u in team}
    moved = db.scalars(select(User).where(User.id.in_(extra)).order_by(User.staff_name)).all() if extra else []
    hod = people.hod(department_id)
    return {
        "department": ser(people.departments[department_id], ("id", "name")),
        "tna": _tna_out(t),
        "keyedBy": ser(t.keyed_by, PERSON) if t else None,
        "approver": ser(people.team_approver(department_id, t.keyed_by_id if t else user.id), PERSON),
        "members": ser(team, PERSON) + ser(moved, PERSON),
        "canKey": key,
        "canReview": review,
        "selfApproves": hod is not None and hod.id == user.id,
        "trainingOptions": _options(db),
    }


@router.post("/team/{department_id}")
def save_team_tna(department_id: int, form: Form, db: DB, user: CurrentUser):
    people = TnaPeople(db)
    year, rows = _year(form), _read_items(form)
    old = _team_tna(db, department_id, year)
    key, _ = _team_access(people, department_id, old, user)
    if not key:
        raise HTTPException(403, "You can't key in this Team TNA.")
    hod = people.hod(department_id)
    is_hod = hod is not None and hod.id == user.id
    if old and old.status == "APPROVED" and not is_hod:
        raise bad(LOCKED)
    t = _write_team(db, people, department_id, year, rows, user, fstr(form, "version"))
    t.keyed_by_id = user.id
    _set_status(t, user if is_hod else None)
    db.commit()
    return {"ok": True}


@router.post("/team/{department_id}/review")
def review_team_tna(department_id: int, form: Form, db: DB, user: CurrentUser):
    people = TnaPeople(db)
    year = _year(form)
    old = _team_tna(db, department_id, year)
    _, review = _team_access(people, department_id, old, user)
    if not review:
        raise HTTPException(403, "You can't approve this Team TNA.")
    if fstr(form, "action") == "return":
        _send_back(old, fstr(form, "note").strip())
    else:
        _set_status(_write_team(db, people, department_id, year, _read_items(form), user, fstr(form, "version")), user)
    db.commit()
    return {"ok": True}


# ---------- Representatives ----------


def _rep_departments(people: TnaPeople, user: User) -> list[int]:
    """Admin: every department with factory staff. HOD: their own."""
    return [d for d in people.team_departments() if can_manage_tna(user) or people.departments[d].hod_user_id == user.id]


@router.get("/representatives")
def representatives(db: DB, user: CurrentUser):
    people = TnaPeople(db)
    if not can_manage_tna(user) and not user.is_hod:
        raise HTTPException(403, "Only HR and HODs choose who keys in a Team TNA.")
    rows = []
    for d in _rep_departments(people, user):
        hod, keyers = people.hod(d), people.keyers(d)
        # Without a HOD, the supervisor of whoever keys it in approves.
        approvers = {a.id: a for k in keyers if (a := people.team_approver(d, k.id))}
        rows.append({
            "id": d, "name": people.departments[d].name, "team": len(people.team(d)),
            "hasHod": hod is not None, "approvers": ser(list(approvers.values()), PERSON),
            "keyers": ser(keyers, PERSON), "chosen": bool(people.reps.get(d)),
        })
    return {"departments": rows, "staff": ser(list(people.users.values()), PERSON)}


class RepsIn(BaseModel):
    userIds: list[int]


@router.put("/representatives/{department_id}")
def set_representatives(department_id: int, body: RepsIn, db: DB, user: CurrentUser):
    """The complete list of who keys in this Team TNA. Empty = back to the supervisors."""
    people = TnaPeople(db)
    if department_id not in _rep_departments(people, user):
        raise HTTPException(403, "You can't choose who keys in for this department.")
    wanted = set(body.userIds)
    if not wanted <= people.users.keys():
        raise bad("Choose active staff only.")
    # The same people as the supervisors = the normal list, so it keeps following HR Master.
    if wanted == {s.id for s in people.team_supervisors(department_id)}:
        wanted = set()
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
