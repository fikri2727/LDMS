"""Performance Appraisal: one login with LDMS, staff from the HR Master (see services/appraisal.py).

Every save and step is checked here: who may change which fields at which step, and what must be
complete before moving on. The page's own checks are only for showing them early.
"""

import io
import re
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.deps import DB, CurrentUser, require
from app.forms import bad
from app.models import (
    Appraisal,
    AppraisalCycle,
    AppraisalEvent,
    AppraisalPeer,
    User,
    utcnow,
)
from app.rbac import can_manage_master
from app.services.appraisal import (
    ACTIONS,
    ANSWER_LABEL,
    BEHAV_LABELS,
    BEHAVIOURS,
    DEV_GOAL_MAX,
    GOAL_COUNT,
    GOAL_LABELS,
    KEPT,
    PEER_MAX,
    PEER_MIN_MANAGERS,
    PEER_QS,
    STATUS,
    STATUS_LABEL,
    Directory,
    Person,
    action_checks,
    apply_snapshots,
    as_approved,
    blank_data,
    can_see_report,
    editable_groups,
    handlers,
    hod_changed,
    merge_data,
    owner_no,
    peers_of,
    roles_of,
    score_of,
    today_my,
)

router = APIRouter(prefix="/api/appraisal", tags=["appraisal"])

HrUser = Annotated[User, Depends(require(can_manage_master, "Only HR can open the appraisal admin."))]


# Yearly appraisals belong to a year's cycle. Probation appraisals use the same tables under one
# permanent "cycle" (year 0) that is always open and never listed with the years.
Kind = Literal["yearly", "probation"]
PROBATION_YEAR = 0


# ---------- helpers ----------


def yearly_cycles(db: Session) -> list[AppraisalCycle]:
    return list(db.scalars(
        select(AppraisalCycle).where(AppraisalCycle.year != PROBATION_YEAR).order_by(AppraisalCycle.year.desc())).all())


def current_cycle(db: Session) -> AppraisalCycle | None:
    """The open cycle, else the one HR closed last (so closing 2026 doesn't jump to an unused 2027)."""
    cycles = yearly_cycles(db)
    return next((c for c in cycles if c.status == "OPEN"), max(cycles, key=lambda c: (c.updated_at, c.year), default=None))


def probation_cycle(db: Session, create: bool = False) -> AppraisalCycle:
    """The permanent probation "cycle". Saved the first time somebody starts a probation appraisal;
    until then a stand-in with no records is returned."""
    find = select(AppraisalCycle).where(AppraisalCycle.year == PROBATION_YEAR)
    c = db.scalar(find)
    if c or not create:
        return c or AppraisalCycle(id=-1, year=PROBATION_YEAR, status="PROBATION")
    try:
        with db.begin_nested():
            c = AppraisalCycle(year=PROBATION_YEAR, status="PROBATION")
            db.add(c)
    except IntegrityError:  # two people started the very first one at the same moment
        c = db.scalar(find)
    return c


def is_probation(c: AppraisalCycle | None) -> bool:
    return bool(c) and c.year == PROBATION_YEAR


def is_open(c: AppraisalCycle) -> bool:
    return is_probation(c) or c.status == "OPEN"


def cycle_for(db: Session, kind: Kind, writing: bool = False, create: bool = False, year: int | None = None) -> AppraisalCycle:
    """The yearly cycle of `year` (the current one if not given), or the probation cycle."""
    if kind == "probation":
        return probation_cycle(db, create)
    c = next((c for c in yearly_cycles(db) if c.year == year), None) if year else current_cycle(db)
    if year and not c:
        raise HTTPException(404, f"There is no {year} appraisal.")
    return require_cycle(c, writing)


def is_past(db: Session, cycle: AppraisalCycle) -> bool:
    """A yearly cycle that is not the current one any more."""
    return not is_probation(cycle) and cycle.id != current_cycle(db).id


def has_form(p: Person, a: Appraisal | None, cycle: AppraisalCycle | None) -> bool:
    """Probation staff have the probation appraisal, everyone else the yearly one. Anything already
    started stays where it is when the person's status changes."""
    if not p.appraisee:
        return False
    if is_probation(cycle):
        return p.prob or (a is not None and a.status != "draft")
    return not p.prob or a is not None


def on_record(a: Appraisal | None, cycle: AppraisalCycle) -> bool:
    """Kept in the lists and reports even after the person resigned or left the appraisal group."""
    return a is not None and (a.status == "done" or not is_open(cycle))


def listed(db: Session, d: Directory, cycle: AppraisalCycle | None) -> list[tuple[Person, Appraisal | None]]:
    """Everyone in HR's list and Excel for this cycle. A past year has only the people with an appraisal in it."""
    if not cycle:
        return []
    by_no, past = appraisals_by_no(db, cycle), is_past(db, cycle)
    people = {p.no: p for p in d.appraisees() if has_form(p, by_no.get(p.no), cycle) and (not past or p.no in by_no)}
    for no, a in by_no.items():
        if no not in people and on_record(a, cycle):
            people[no] = d.record(no)
    rows = [(as_approved(p, a.status, a.handled) if (a := by_no.get(no)) else p, a) for no, p in people.items()]
    return sorted(rows, key=lambda r: r[0].name)


def cycle_out(c: AppraisalCycle | None) -> dict | None:
    return {"id": c.id, "year": c.year, "status": c.status, "open": is_open(c)} if c else None


def appraisals_by_no(db: Session, cycle: AppraisalCycle | None) -> dict[str, Appraisal]:
    if not cycle:
        return {}
    return {a.employee_no: a for a in db.scalars(select(Appraisal).where(Appraisal.cycle_id == cycle.id)).all()}


def type_for(p: Person, cycle: AppraisalCycle | None = None) -> str:
    return "Probation" if is_probation(cycle) else "Confirmation" if p.prob else "Annual Review"


def score_brief(a: Appraisal | None) -> dict | None:
    """Score as shown in lists: not while the appraisee is still writing it."""
    if not a or a.status == "draft":
        return None
    r = score_of(a.data)
    return {"total": r["total"], "rating": r["rating"]["n"], "label": r["rating"]["label"]}


def person_out(p: Person, d: Directory, cycle: AppraisalCycle | None = None) -> dict:
    return {
        "no": p.no, "name": p.name, "pos": p.pos, "grade": p.grade, "dept": p.dept, "sec": p.sec, "loc": p.loc,
        "union": p.union, "type": type_for(p, cycle), "joined": p.joined,
    }


def row_out(p: Person, a: Appraisal | None, d: Directory, me_no: str, hr: bool = False, probation: bool = False) -> dict:
    st = a.status if a else "none"
    who = handlers(st, a.handled if a else {}, p)
    turn = bool(a) and st != "done" and owner_no(st, p) == me_no
    roles = roles_of(me_no, p, st, a.handled if a else {})
    return {
        "no": p.no, "name": p.name, "pos": p.pos, "grade": p.grade, "dept": p.dept, "union": p.union,
        "status": st, "statusLabel": STATUS_LABEL[st], "turn": turn, "score": score_brief(a),
        "appraiserNo": who["sup"], "appraiserName": d.name(who["sup"]),
        "hodNo": who["hod"], "hodName": d.name(who["hod"]),
        "canReport": bool(a) and can_see_report(st, roles, hr),
        "updatedAt": a.updated_at if a else None,
        "probation": probation, "joined": p.joined,
    }


def load_person(db: Session, d: Directory, cycle: AppraisalCycle, no: str, reading: bool = False) -> Person:
    p, a = d.get(no), get_appraisal(db, cycle, no)
    if reading and on_record(a, cycle):
        return d.record(no)
    if not p or not has_form(p, a, cycle) or (a is None and is_past(db, cycle)):
        raise HTTPException(404, "No appraisal for this staff number.")
    return p


def get_appraisal(db: Session, cycle: AppraisalCycle | None, no: str) -> Appraisal | None:
    if not cycle:
        return None
    return db.scalar(select(Appraisal).where(Appraisal.cycle_id == cycle.id, Appraisal.employee_no == no))


def require_cycle(cycle: AppraisalCycle | None, writing: bool = False) -> AppraisalCycle:
    if not cycle:
        raise bad("HR has not opened an appraisal cycle yet.")
    if writing and cycle.status != "OPEN":
        raise bad(f"The {cycle.year} appraisal cycle is closed. Nothing can be changed.")
    return cycle


def managers_chosen(db: Session, d: Directory, cycle_id: int, emp_no: str) -> int:
    return sum(1 for x in peers_of(db, cycle_id, emp_no) if (pp := d.get(x.peer_no)) and pp.manager)


def normalize(data: dict) -> dict:
    """Older or partial records get every field the form needs."""
    base = blank_data()
    out = {**base, **(data or {})}
    for k in ("next", "dev", "comments", "dates"):
        out[k] = {**base[k], **(out.get(k) or {})}
    goals = list(out.get("goals") or [])
    out["goals"] = [{**base["goals"][0], **(goals[i] if i < len(goals) else {})} for i in range(GOAL_COUNT)]
    behav = list(out.get("behav") or [])
    out["behav"] = [{**base["behav"][0], **(behav[i] if i < len(behav) else {})} for i in range(len(BEHAVIOURS))]
    out["devGoals"] = (out.get("devGoals") or [base["devGoals"][0]])[:DEV_GOAL_MAX]
    return out


# ---------- home ----------


@router.get("/home")
def home(db: DB, user: CurrentUser):
    d = Directory(db)
    cycle = current_cycle(db)
    hr = can_manage_master(user)
    me_no = user.staff_no
    me = d.get(me_no)
    by_no = appraisals_by_no(db, cycle)
    yearly = [p for p in d.appraisees() if has_form(p, by_no.get(p.no), cycle)]
    pc = probation_cycle(db)
    prob_by_no = appraisals_by_no(db, pc)
    prob = [row_out(p, prob_by_no.get(p.no), d, me_no, hr, True) for p in d.appraisees() if has_form(p, prob_by_no.get(p.no), pc)]
    prob_mine = next((r for r in prob if r["no"] == me_no), None)
    if prob_mine:
        prob_mine["turn"] = prob_mine["status"] == "none" or prob_mine["turn"]

    mine = None
    if me:
        if not me.appraisee:
            mine = {"none": True, "reason": "You are not in this year's appraisal group in the HR Master."
                    if not me.in_appraisal else "The HR Master has no appraiser (supervisor) above you."}
        elif me not in yearly:
            mine = {"none": True, "reason": "You are on probation, so you have a probation appraisal. "
                                            "The yearly appraisal starts after you are confirmed."}
        else:
            a = by_no.get(me_no)
            mine = {"none": False, "type": a.type if a else type_for(me), **row_out(me, a, d, me_no, hr)}
            mine["turn"] = mine["status"] == "none" or mine["turn"]

    team = [row_out(p, by_no.get(p.no), d, me_no, hr) for p in yearly if p.sup == me_no and p.no != me_no]
    division = [row_out(p, by_no.get(p.no), d, me_no, hr) for p in yearly if p.hod == me_no and p.no != me_no]

    def peer_lists(c: AppraisalCycle | None, has_own: bool) -> tuple[list[dict], list[dict]]:
        """Feedback colleagues asked me for, and the colleagues I chose."""
        if not c:
            return [], []
        asked = db.scalars(select(AppraisalPeer).where(AppraisalPeer.cycle_id == c.id, AppraisalPeer.peer_no == me_no)
                           .order_by(AppraisalPeer.id)).all()
        requests = [{"no": p.no, "name": p.name, "pos": p.pos, "dept": p.dept, "done": bool(x.submitted_at)}
                    for x in asked if (p := d.get(x.employee_no))]
        chosen = [
            {**(pp.brief() if (pp := d.get(x.peer_no)) else {"no": x.peer_no, "name": "Not listed", "manager": False}),
             "answered": bool(x.submitted_at)}
            for x in (peers_of(db, c.id, me_no) if has_own else [])
        ]
        return requests, chosen

    peer_requests, my_peers = peer_lists(cycle, me in yearly)
    prob_requests, prob_peers = peer_lists(pc, bool(prob_mine))

    # My own appraisals of earlier years, to read.
    old = db.scalars(select(Appraisal).join(AppraisalCycle).where(
        Appraisal.employee_no == me_no, AppraisalCycle.year != PROBATION_YEAR, AppraisalCycle.id != cycle.id)
        .order_by(AppraisalCycle.year.desc())).all() if cycle else []
    past = [{"year": a.cycle.year, **row_out(as_approved(d.record(me_no), a.status, a.handled), a, d, me_no, hr), "turn": False}
            for a in old]

    return {
        "cycle": cycle_out(cycle),
        "past": past,
        "hr": hr,
        "masterEmpty": not d.people,
        "me": person_out(me, d) if me else {"no": me_no, "name": user.staff_name},
        "mine": mine,
        "team": team,
        "division": division,
        "probation": {
            "mine": prob_mine,
            "myPeers": prob_peers,
            "peerRequests": prob_requests,
            # The supervisor's own staff first, then the rest of the division for its head.
            "staff": sorted((r for r in prob if r["no"] != me_no and me_no in (r["appraiserNo"], r["hodNo"])),
                            key=lambda r: (not r["turn"], r["appraiserNo"] != me_no, r["name"])),
        },
        "peerRequests": peer_requests,
        "myPeers": my_peers,
        "peerMax": PEER_MAX,
        "peerMinManagers": PEER_MIN_MANAGERS,
    }


@router.get("/staff-search")
def staff_search(db: DB, user: CurrentUser, q: str = ""):
    """For choosing peers: working staff matching a name or staff number."""
    q = q.strip().upper()
    if len(q) < 2:
        return []
    d = Directory(db)
    hits = [p for p in d.people.values() if p.no != user.staff_no and (q in p.name.upper() or q in p.no)]
    hits.sort(key=lambda p: (not p.manager, p.name))
    return [p.brief() for p in hits[:12]]


# ---------- the form ----------


def form_out(db: Session, d: Directory, cycle: AppraisalCycle, p: Person, a: Appraisal | None, user: User) -> dict:
    me_no, hr = user.staff_no, can_manage_master(user)
    prob, opened = is_probation(cycle), is_open(cycle)
    st = a.status if a else "none"
    handled = a.handled if a else {}
    roles = roles_of(me_no, p, st, handled)
    if not roles and not hr:
        raise HTTPException(403, "You can only open your own appraisal, your team's or your division's.")
    data = normalize(a.data) if a else blank_data()
    groups = editable_groups("draft" if st == "none" else st, p, me_no, opened)
    if st == "none" and me_no != p.no:
        groups = set()  # only the appraisee starts it
    who = handlers(st, handled, p)
    owner = owner_no("draft" if st == "none" else st, p) if st != "done" else None
    my_turn = st != "done" and owner == me_no and opened

    actions = []
    if my_turn and st != "none":
        for aid, (frm, to, _verb, need_note) in ACTIONS.items():
            if frm == st:
                actions.append({"id": aid, "to": to, "needNote": need_note})
    elif my_turn and st == "none":
        actions.append({"id": "submit", "to": "appraiser", "needNote": False})

    peer_rows = peers_of(db, cycle.id, p.no)
    can_read_answers = bool(roles) or hr
    peers = []
    for x in peer_rows:
        peers.append({
            **d.record(x.peer_no).brief(),
            "answered": bool(x.submitted_at),
            "submittedAt": x.submitted_at,
            "answers": x.answers if (x.submitted_at and can_read_answers) else None,
        })

    history = []
    if a:
        for e in a.events:
            history.append({"at": e.at, "byNo": e.by_no, "byName": d.name(e.by_no), "verb": e.verb, "note": e.note})

    return {
        "cycle": cycle_out(cycle),
        "probation": prob,
        "emp": person_out(as_approved(p, st, handled), d, cycle),
        "exists": bool(a),
        "type": a.type if a else type_for(p, cycle),
        "status": st,
        "statusLabel": STATUS_LABEL[st],
        "step": STATUS.get(st, {}).get("step", 0),
        "data": data,
        "appraiser": {"no": who["sup"], "name": d.name(who["sup"])},
        "hod": {"no": who["hod"], "name": d.name(who["hod"])},
        "owner": {"no": owner, "name": d.name(owner)} if owner else None,
        "roles": sorted(roles),
        "me": me_no,
        "hr": hr,
        "editable": sorted(groups),
        "myTurn": my_turn,
        "actions": actions,
        "peers": peers,
        "peerCanEdit": me_no == p.no and opened,
        "peerMax": PEER_MAX,
        "peerMinManagers": PEER_MIN_MANAGERS,
        "history": history,
        "canReport": bool(a) and can_see_report(st, roles, hr),
        "canReopen": hr and st == "done" and opened,
        "canReset": hr and st != "none" and opened,
        "updatedAt": a.updated_at if a else None,
        "approvedAt": a.approved_at if a else None,
    }


@router.get("/form/{no}")
def get_form(no: str, db: DB, user: CurrentUser, kind: Kind = "yearly", year: int | None = None):
    d = Directory(db)
    cycle = cycle_for(db, kind, year=year)
    p = load_person(db, d, cycle, no, reading=True)
    return form_out(db, d, cycle, p, get_appraisal(db, cycle, no), user)


class SaveIn(BaseModel):
    data: dict[str, Any]


def _save(db: Session, d: Directory, cycle: AppraisalCycle, p: Person, user: User, incoming: dict) -> Appraisal:
    a = get_appraisal(db, cycle, p.no)
    me_no = user.staff_no
    if a is None:
        if me_no != p.no:
            raise HTTPException(403, "Only the staff member can start their appraisal.")
        if is_probation(cycle):
            cycle = probation_cycle(db, create=True)
        a = Appraisal(cycle_id=cycle.id, employee_no=p.no, type=type_for(p, cycle), status="draft", data=blank_data(), handled={})
        db.add(a)
        db.flush()
    groups = editable_groups(a.status, p, me_no, True)
    if not groups:
        raise HTTPException(403, "It's not your turn to change this appraisal.")
    data = merge_data(normalize(a.data), incoming, groups)
    if a.status == "draft" and not data["dates"]["planning"]:
        data["dates"]["planning"] = today_my()  # the day the staff member first filled it in
    r = score_of(data)
    a.data = data
    a.score_total, a.rating_n = r["total"], r["rating"]["n"]
    a.updated_at = utcnow()
    return a


@router.put("/form/{no}")
def save_form(no: str, body: SaveIn, db: DB, user: CurrentUser, kind: Kind = "yearly", year: int | None = None):
    """`year` is the cycle the page was opened with, so an old page can't save into a newer year (same for the steps)."""
    d = Directory(db)
    cycle = cycle_for(db, kind, writing=True, year=year)
    p = load_person(db, d, cycle, no)
    a = _save(db, d, cycle, p, user, body.data)
    db.commit()
    return {"ok": True, "updatedAt": a.updated_at, "status": a.status}


class ActionIn(BaseModel):
    action: str
    note: str = ""
    data: dict[str, Any] | None = None


@router.post("/form/{no}/action")
def do_action(no: str, body: ActionIn, db: DB, user: CurrentUser, kind: Kind = "yearly", year: int | None = None):
    d = Directory(db)
    cycle = cycle_for(db, kind, writing=True, year=year)
    p = load_person(db, d, cycle, no)
    if body.action not in ACTIONS:
        raise bad("Unknown step.")
    frm, to, verb, need_note = ACTIONS[body.action]
    a = get_appraisal(db, cycle, no)
    if body.data is not None and (a is not None or user.staff_no == p.no):
        a = _save(db, d, cycle, p, user, body.data)
    if a is None:
        raise bad("Fill in the appraisal first.")
    if a.status != frm or owner_no(a.status, p) != user.staff_no:
        raise HTTPException(403, "It's not your turn to do this step.")
    note = body.note.strip()[:2000]
    errors = action_checks(body.action, a.data, managers_chosen(db, d, a.cycle_id, p.no))
    if need_note and not note:
        errors.append("Write a note saying what needs to change.")
    if errors:
        raise HTTPException(400, {"message": "Not ready yet.", "errors": errors})

    if body.action == "approve" and hod_changed(a.data):
        verb = "changed some ratings and approved the appraisal"
    data = apply_snapshots(body.action, a.data)
    handled = dict(a.handled or {})
    if body.action == "toHod":
        handled["appraiser"] = user.staff_no
    if body.action == "approve":
        handled["hod"] = user.staff_no
        handled["emp"] = {k: getattr(p, k) for k in KEPT}
        a.approved_at = utcnow()
    if body.action == "hodBack":
        handled.pop("appraiser", None)
    r = score_of(data)
    a.data, a.handled, a.status = data, handled, to
    a.score_total, a.rating_n = r["total"], r["rating"]["n"]
    a.updated_at = utcnow()
    db.add(AppraisalEvent(appraisal_id=a.id, by_no=user.staff_no, action=body.action, verb=verb,
                          from_status=frm, to_status=to, note=note or None))
    db.commit()
    return {"ok": True, "status": to}


class NoteIn(BaseModel):
    note: str = ""


@router.post("/form/{no}/reopen")
def reopen(no: str, body: NoteIn, db: DB, user: HrUser, kind: Kind = "yearly", year: int | None = None):
    """HR: send a completed appraisal back to the Head of Division (reason required, logged)."""
    d = Directory(db)
    cycle = cycle_for(db, kind, writing=True, year=year)
    load_person(db, d, cycle, no)
    a = get_appraisal(db, cycle, no)
    if not a or a.status != "done":
        raise bad("Only a completed appraisal can be reopened.")
    note = body.note.strip()[:2000]
    if not note:
        raise bad("Write the reason for reopening it.")
    handled = {k: v for k, v in (a.handled or {}).items() if k != "hod"}
    a.handled, a.status, a.approved_at, a.updated_at = handled, "hod", None, utcnow()
    db.add(AppraisalEvent(appraisal_id=a.id, by_no=user.staff_no, action="reopen",
                          verb="reopened it for the Head of Division (HR)",
                          from_status="done", to_status="hod", note=note))
    db.commit()
    return {"ok": True}


@router.post("/form/{no}/reset")
def reset(no: str, body: NoteIn, db: DB, user: HrUser, kind: Kind = "yearly", year: int | None = None):
    """HR: wipe an appraisal back to the start (all answers, scores and the peer feedback about this person).

    The staff member fills it in again from step 1. The record itself stays, so the history keeps
    who reset it, when and why.
    """
    d = Directory(db)
    cycle = cycle_for(db, kind, writing=True, year=year)
    p = load_person(db, d, cycle, no)
    a = get_appraisal(db, cycle, no)
    if not a:
        raise bad("This appraisal has not been started, so there is nothing to reset.")
    note = body.note.strip()[:2000]
    if not note:
        raise bad("Write the reason for resetting it.")
    from_status = a.status
    peers = peers_of(db, cycle.id, p.no)
    for x in peers:
        db.delete(x)
    a.type, a.status, a.data, a.handled = type_for(p, cycle), "draft", blank_data(), {}
    a.score_total = a.rating_n = a.approved_at = None
    a.updated_at = utcnow()
    db.add(AppraisalEvent(appraisal_id=a.id, by_no=user.staff_no, action="reset",
                          verb=f"reset it to the start, clearing all answers and {len(peers)} peer feedback (HR)",
                          from_status=from_status, to_status="draft", note=note))
    db.commit()
    return {"ok": True}


# ---------- peer feedback ----------


class PeersIn(BaseModel):
    peers: list[str]


@router.put("/peers")
def set_peers(body: PeersIn, db: DB, user: CurrentUser, kind: Kind = "yearly"):
    """The staff member chooses their own colleagues for peer feedback."""
    d = Directory(db)
    cycle = cycle_for(db, kind, writing=True, create=True)
    me = d.get(user.staff_no)
    if not me or not has_form(me, get_appraisal(db, cycle, me.no), cycle):
        raise HTTPException(403, "Only staff with an appraisal choose peers.")
    wanted: list[str] = []
    for no in body.peers:
        if no not in wanted and no != me.no and d.get(no):
            wanted.append(no)
    if len(wanted) > PEER_MAX:
        raise bad(f"Choose up to {PEER_MAX} colleagues.")
    existing = {x.peer_no: x for x in peers_of(db, cycle.id, me.no)}
    for no, x in existing.items():
        if no not in wanted:
            db.delete(x)
    for no in wanted:
        if no not in existing:
            db.add(AppraisalPeer(cycle_id=cycle.id, employee_no=me.no, peer_no=no))
    db.commit()
    return {"ok": True, "count": len(wanted)}


def _peer_row(db: Session, cycle: AppraisalCycle, emp_no: str, me_no: str) -> AppraisalPeer:
    x = db.scalar(select(AppraisalPeer).where(
        AppraisalPeer.cycle_id == cycle.id, AppraisalPeer.employee_no == emp_no, AppraisalPeer.peer_no == me_no))
    if not x:
        raise HTTPException(404, "This colleague did not choose you for peer feedback.")
    return x


@router.get("/peer-form/{no}")
def get_peer_form(no: str, db: DB, user: CurrentUser, kind: Kind = "yearly"):
    d = Directory(db)
    cycle = cycle_for(db, kind)
    x = _peer_row(db, cycle, no, user.staff_no)
    p = d.get(no)
    return {
        "cycle": cycle_out(cycle),
        "emp": p.brief() if p else {"no": no, "name": "Not listed"},
        "answers": x.answers or {},
        "submittedAt": x.submitted_at,
        "questions": [{"id": q["id"], "text": q["text"], "short": q["short"],
                       "opts": [[k, v] for k, v in q["opts"].items()] if q["opts"] else None} for q in PEER_QS],
    }


class PeerAnswersIn(BaseModel):
    answers: dict[str, str]


@router.post("/peer-form/{no}")
def submit_peer_form(no: str, body: PeerAnswersIn, db: DB, user: CurrentUser, kind: Kind = "yearly"):
    cycle = cycle_for(db, kind, writing=True)
    x = _peer_row(db, cycle, no, user.staff_no)
    answers, missing = {}, []
    for i, q in enumerate(PEER_QS, start=1):
        v = (body.answers.get(q["id"]) or "").strip()
        if q["opts"] and v not in q["opts"]:
            v = ""
        if not v:
            missing.append(f"Answer question {i}.")
        answers[q["id"]] = v[:4000]
    if missing:
        raise HTTPException(400, {"message": "Not finished yet.", "errors": missing})
    x.answers, x.submitted_at = answers, utcnow()
    db.commit()
    return {"ok": True}


# ---------- HR admin ----------


@router.get("/admin")
def admin(db: DB, user: HrUser, kind: Kind = "yearly", year: int | None = None):
    d = Directory(db)
    prob = kind == "probation"
    current = current_cycle(db)
    cycle = cycle_for(db, kind, year=year) if prob or year else current
    peers: dict[str, list[AppraisalPeer]] = {}
    if cycle:
        for x in db.scalars(select(AppraisalPeer).where(AppraisalPeer.cycle_id == cycle.id)).all():
            peers.setdefault(x.employee_no, []).append(x)
    rows = []
    for p, a in listed(db, d, cycle):
        r = row_out(p, a, d, user.staff_no, True, prob)
        chosen = peers.get(p.no, [])
        rows.append({**r, "sec": p.sec, "type": a.type if a else type_for(p, cycle),
                     "peersChosen": len(chosen), "peersAnswered": sum(1 for x in chosen if x.submitted_at)})
    return {"probation": prob, "cycle": cycle_out(cycle), "current": cycle_out(current), "cycles": [cycle_out(c) for c in yearly_cycles(db)], "rows": rows,
            "masterEmpty": not d.people, "thisYear": utcnow().year}


class CycleIn(BaseModel):
    year: int


@router.post("/admin/cycle")
def open_cycle(body: CycleIn, db: DB, user: HrUser):
    """Open a cycle for this year (closing any other open one). Opening an existing year reopens it."""
    if not 2020 <= body.year <= 2100:
        raise bad("Enter a year between 2020 and 2100.")
    for c in db.scalars(select(AppraisalCycle).where(AppraisalCycle.status == "OPEN")).all():
        if c.year != body.year:
            c.status = "CLOSED"
    c = db.scalar(select(AppraisalCycle).where(AppraisalCycle.year == body.year))
    if c:
        c.status = "OPEN"
    else:
        db.add(AppraisalCycle(year=body.year, status="OPEN"))
    db.commit()
    return {"ok": True}


@router.post("/admin/cycle/close")
def close_cycle(db: DB, user: HrUser):
    c = current_cycle(db)
    if not c or c.status != "OPEN":
        raise bad("No cycle is open.")
    c.status = "CLOSED"
    db.commit()
    return {"ok": True}


def _sheet(ws, head: list[str], rows: list[list]):
    ws.append(head)
    for c in ws[1]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="1D8E72")
        c.alignment = Alignment(vertical="top", wrap_text=True)
    for r in rows:
        ws.append(r)
    ws.freeze_panes = "C2"
    ws.auto_filter.ref = ws.dimensions
    for i, h in enumerate(head, start=1):
        ws.column_dimensions[ws.cell(1, i).column_letter].width = min(max(len(h) + 2, 12), 40)


@router.get("/admin/export")
def export(db: DB, user: HrUser, kind: Kind = "yearly", year: int | None = None):
    d = Directory(db)
    cycle = cycle_for(db, kind, year=year)
    prob = is_probation(cycle)
    people = listed(db, d, cycle)
    peer_rows = db.scalars(select(AppraisalPeer).where(AppraisalPeer.cycle_id == cycle.id).order_by(AppraisalPeer.id)).all()
    peers: dict[str, list[AppraisalPeer]] = {}
    for x in peer_rows:
        peers.setdefault(x.employee_no, []).append(x)

    head = ["Staff no", "Name", "Position", "Grade", "Group", "Department", "Section", "Appraisal type", "Date joined" if prob else "Year",
            "Appraiser no", "Appraiser", "Head of Division no", "Head of Division", "Status",
            "Goals score (/100)", "Behaviours score (/100)", "Overall score", "Rating", "Rating label",
            "Planning date", "Review discussion date", "Approved on", "Last updated"]
    for i in range(1, GOAL_COUNT + 1):
        head += [f"Goal {i}", f"Goal {i} objective", f"Goal {i} result", f"Goal {i} weight %", f"Goal {i} evaluation"]
    for i in range(1, DEV_GOAL_MAX + 1):
        head += [f"Development goal {i}", f"Development goal {i} objective", f"Development goal {i} result",
                 f"Development goal {i} evaluation"]
    for b in BEHAVIOURS:
        head += [b, f"{b} - linked goals"]
    head += ["Next year Jan-Jun", "Next year Jul-Dec", "Strengths and development areas", "Development plans",
             "Appraiser comment", "Appraisee comment", "Peers chosen", "Peers answered"]

    rows = []
    for p, a in people:
        st = a.status if a else "none"
        data = normalize(a.data) if a else None
        r = score_of(data) if data and st != "draft" else None
        who = handlers(st, a.handled if a else {}, p)
        row = [p.no, p.name, p.pos, p.grade, "Union" if p.union else "Non-union", p.dept, p.sec,
               a.type if a else type_for(p, cycle),
               (p.joined.strftime("%Y-%m-%d") if p.joined else None) if prob else cycle.year, who["sup"], d.name(who["sup"]), who["hod"], d.name(who["hod"]),
               STATUS_LABEL[st],
               round(r["goalsScore"], 2) if r else None, round(r["behavUsed"], 3) if r else None,
               r["total"] if r else None, r["rating"]["n"] if r else None, r["rating"]["label"] if r else None,
               data["dates"]["planning"] if data else None, data["dates"]["review"] if data else None,
               a.approved_at.strftime("%Y-%m-%d") if a and a.approved_at else None,
               a.updated_at.strftime("%Y-%m-%d") if a else None]
        for i in range(GOAL_COUNT):
            g = data["goals"][i] if data else {}
            row += [g.get("goal"), g.get("objective"), g.get("result"), g.get("weight"), GOAL_LABELS.get(g.get("eval"))]
        for i in range(DEV_GOAL_MAX):
            g = data["devGoals"][i] if data and i < len(data["devGoals"]) else {}
            row += [g.get("goal"), g.get("objective"), g.get("result"), GOAL_LABELS.get(g.get("eval"))]
        for i in range(len(BEHAVIOURS)):
            b = data["behav"][i] if data else {}
            row += [BEHAV_LABELS.get(b.get("rating")), b.get("goals")]
        chosen = peers.get(p.no, [])
        row += [data["next"]["h1"] if data else None, data["next"]["h2"] if data else None,
                data["dev"]["summary"] if data else None, data["dev"]["plans"] if data else None,
                data["comments"]["appraiser"] if data else None, data["comments"]["appraisee"] if data else None,
                len(chosen), sum(1 for x in chosen if x.submitted_at)]
        rows.append(row)

    wb = Workbook()
    _sheet(wb.active, head, rows)
    wb.active.title = "Appraisals"

    phead = ["Staff no", "Name", "Department", "Appraiser", "Head of Division", "Peer staff no", "Peer name",
             "Peer position", "Peer department", "Peer status", "Submitted on"] + [f"Q{i} {q['text']}" for i, q in enumerate(PEER_QS, 1)]
    prows = []
    for p, a in people:
        who = handlers(a.status if a else "none", a.handled if a else {}, p)
        for x in peers.get(p.no, []):
            pp = d.record(x.peer_no)
            done = bool(x.submitted_at)
            prows.append([p.no, p.name, p.dept, d.name(who["sup"]), d.name(who["hod"]), x.peer_no, d.name(x.peer_no),
                          pp.pos, pp.dept, "Answered" if done else "Waiting",
                          x.submitted_at.strftime("%Y-%m-%d") if done else None]
                         + [((x.answers or {}).get(q["id"]) if not q["opts"] else ANSWER_LABEL.get((x.answers or {}).get(q["id"])))
                            if done else None for q in PEER_QS])
    _sheet(wb.create_sheet("Peer feedback"), phead, prows)

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    name = re.sub(r"[^\w .-]", "", "Probation appraisals.xlsx" if prob else f"Appraisal {cycle.year} - all staff.xlsx")
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"content-disposition": f'attachment; filename="{name}"'},
    )
