"""Exit Interview: the TAMCO Employee Exit Interview Form, in the portal.

HR (Admin, or staff with HR Master access) starts one for a leaving staff member; only then can that
person open it. The top of the form comes from LDMS / the HR Master and only HR can change it. The staff
member fills in Part I, Part II and the ratings (usually in front of HR) and submits; after that it is
locked unless HR reopens it. HR adds private notes. The staff member's HOD can read submitted answers
(not HR's notes).
"""

import io
from datetime import date, datetime, timedelta, timezone
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.deps import DB, CurrentUser, require
from app.forms import bad
from app.models import (
    EmployeeMaster,
    ExitInterview,
    RoleType,
    StaffStatus,
    User,
    utcnow,
)
from app.rbac import can_manage_master

router = APIRouter(prefix="/api/exit", tags=["exit-interview"])

HrUser = Annotated[
    User,
    Depends(require(can_manage_master, "Only HR can open the exit interview admin.")),
]

# ---------- The form (same wording and order as the paper form) ----------

CATEGORIES = ["Manager", "Executive", "Non-executive", "Unionize"]

REASONS = [
    ("better_career", "Found better career opportunity"),
    ("no_growth", "Lack of growth opportunities"),
    ("role_not_expected", "Job role not as expected"),
    ("relocation", "Job relocation"),
    ("work_life", "Work-life balance issues"),
    ("restructuring", "Company restructuring"),
    ("personal", "Personal reasons"),
    ("health", "Health related reasons"),
    ("contract", "Contract / Temporary position"),
    ("education", "Higher education pursuit"),
    ("commute", "Commute-related concerns"),
    ("management", "Dissatisfaction with management"),
    ("retirement", "Retirement"),
    ("team", "Team dynamics"),
    ("recognition", "Lack of recognition or appreciation"),
    ("emigration", "Emigration / Leave country"),
    ("compensation", "Compensation dissatisfaction"),
    ("others", "Others"),
]
REASON_LABEL = dict(REASONS)

QUESTIONS = [
    ("likedMost", "What did you like most about your job?"),
    ("likedLeast", "What did you like least about your job?"),
    (
        "recommend",
        "Would you recommend our company as a potential employer to others? Please explain why or why not.",
    ),
    (
        "reapply",
        "Based upon your experience, would you be open to reapplying to future opportunities with our company? Please explain.",
    ),
]

RATING_ITEMS = [
    ("salary", "Rate of salary for your job"),
    ("annualLeave", "No. of annual leave"),
    ("education", "Education assistance plan"),
    ("retirement", "Retirement plan"),
    ("medicalSelf", "Medical coverage for self"),
    ("medicalDependents", "Medical coverage for dependents"),
    ("lifeInsurance", "Life insurance"),
    ("dental", "Dental benefits"),
    ("medicalLeave", "Medical leave"),
]
RATINGS = ["POOR", "FAIR", "GOOD", "EXCELLENT"]

DURATIONS = [
    "Less than 1yrs",
    "1yrs to 2yrs",
    "2yrs to 3yrs",
    "3yrs to 5yrs",
    "5yrs to 10yrs",
    "10yrs and beyond",
]

HEADER_FIELDS = [
    "name",
    "staffNo",
    "position",
    "department",
    "supervisor",
    "startDate",
    "endDate",
]

STATUS_LABEL = {"draft": "Not submitted yet", "submitted": "Submitted"}


def form_spec() -> dict:
    return {
        "categories": CATEGORIES,
        "reasons": [{"key": k, "label": v} for k, v in REASONS],
        "questions": [{"key": k, "label": v} for k, v in QUESTIONS],
        "ratingItems": [{"key": k, "label": v} for k, v in RATING_ITEMS],
        "ratings": RATINGS,
        "durations": DURATIONS,
    }


# ---------- helpers ----------


def _text(v: Any, limit: int = 4000) -> str:
    return str(v or "").strip()[:limit]


def _iso(v: Any) -> str:
    """A YYYY-MM-DD date or ''."""
    s = _text(v, 10)
    try:
        return date.fromisoformat(s).isoformat() if s else ""
    except ValueError:
        raise bad(f"Not a valid date: {s}")


def duration_of(start: str, end: str) -> str:
    """Length of service band from the start and end dates (blank if either is missing)."""
    if not start or not end:
        return ""
    a, b = date.fromisoformat(start), date.fromisoformat(end)
    years = (b - a).days / 365.25
    for limit, label in (
        (1, DURATIONS[0]),
        (2, DURATIONS[1]),
        (3, DURATIONS[2]),
        (5, DURATIONS[3]),
        (10, DURATIONS[4]),
    ):
        if years < limit:
            return label
    return DURATIONS[5]


def clean_answers(raw: dict) -> dict:
    """Only the form's own fields, each checked against its allowed values."""
    raw = raw or {}
    reasons = [k for k, _ in REASONS if k in set(raw.get("reasons") or [])]
    ratings_in = raw.get("ratings") or {}
    ratings = {
        k: ratings_in[k] for k, _ in RATING_ITEMS if ratings_in.get(k) in RATINGS
    }
    category = raw.get("category") if raw.get("category") in CATEGORIES else ""
    out = {
        "category": category,
        "reasons": reasons,
        "othersText": _text(raw.get("othersText")) if "others" in reasons else "",
        "plans": _text(raw.get("plans")),
        "ratings": ratings,
        "comments": _text(raw.get("comments")),
    }
    for k, _ in QUESTIONS:
        out[k] = _text(raw.get(k))
    return out


def missing_for_submit(a: dict) -> list[str]:
    """What must be filled in before submitting (the optional boxes are Plans and Additional comments)."""
    out = []
    if not a.get("category"):
        out.append("Tick your staff category.")
    if not a.get("reasons"):
        out.append("Part I: tick at least one reason for leaving.")
    if "others" in a.get("reasons", []) and not a.get("othersText"):
        out.append('Part I: you ticked "Others" - please explain.')
    for k, label in QUESTIONS:
        if not a.get(k):
            out.append(f'Part II: answer "{label}"')
    left = [label for k, label in RATING_ITEMS if k not in a.get("ratings", {})]
    if left:
        out.append(f"Ratings: rate {', '.join(left)}.")
    return out


def _date_str(d: datetime | None) -> str:
    return d.strftime("%Y-%m-%d") if d else ""


def header_for(db: Session, u: User) -> dict:
    """The top of the form, from the HR Master when the person is in it, else from LDMS."""
    m = db.get(EmployeeMaster, u.staff_no)
    sup_name = ""
    if m and m.supervisor_no:
        sm = db.get(EmployeeMaster, m.supervisor_no)
        sup_name = sm.full_name if sm else ""
    if not sup_name and u.supervisor:
        sup_name = u.supervisor.staff_name
    return {
        "name": (m.full_name if m else u.staff_name) or "",
        "staffNo": u.staff_no,
        "position": (m.job_position if m else "") or "",
        "department": (
            m.department
            if m and m.department
            else (u.department.name if u.department else "")
        )
        or "",
        "supervisor": sup_name,
        "startDate": _date_str(m.date_joined) if m else "",
        "endDate": _date_str((m.date_resigned if m else None) or u.date_resign),
    }


MYT = timezone(timedelta(hours=8))


def today_myt() -> date:
    return datetime.now(MYT).date()


def resign_on_submit(db: Session, x: ExitInterview) -> None:
    """Submitting the exit interview marks the person Resigned in LDMS and the HR Master straight away,
    dated their last working day (today if HR left the End Date empty). What was there before is kept in
    "resignApplied" so HR's Reopen can put it back. Admin accounts are left alone (HR does those by hand)."""
    u = x.user
    if u.role_type == RoleType.ADMIN or u.status != StaffStatus.ACTIVE:
        return
    h = x.header or {}
    last_day = datetime.fromisoformat(h.get("endDate") or today_myt().isoformat())
    m = db.get(EmployeeMaster, u.staff_no)
    before = {"at": utcnow().strftime("%Y-%m-%d %H:%M"), "masterStatus": m.status if m else None,
              "masterDate": _date_str(m.date_resigned) if m else None}  # fmt: skip
    u.status = StaffStatus.RESIGN
    u.date_resign = last_day
    if m is not None:
        m.status = "Resigned"
        m.date_resigned = last_day
    x.header = {**h, "resignApplied": before}


def undo_resign(db: Session, x: ExitInterview) -> None:
    """HR reopened the interview: make the person active again, as they were before submitting."""
    h = x.header or {}
    before = h.get("resignApplied")
    if not before:
        return
    u = x.user
    u.status = StaffStatus.ACTIVE
    u.date_resign = None
    m = db.get(EmployeeMaster, u.staff_no)
    if m is not None:
        m.status = before.get("masterStatus")
        md = before.get("masterDate")
        m.date_resigned = datetime.fromisoformat(md) if md else None
    x.header = {k: v for k, v in h.items() if k != "resignApplied"}


def resign_info(x: ExitInterview) -> dict:
    """What the page says about the automatic resignation."""
    h = x.header or {}
    applied = h.get("resignApplied") or {}
    return {
        "endDate": h.get("endDate") or "",
        "applied": applied.get("at", ""),
        "admin": x.user.role_type == RoleType.ADMIN,
    }


def get_interview(db: Session, iid: int) -> ExitInterview:
    x = db.scalar(
        select(ExitInterview)
        .options(joinedload(ExitInterview.user))
        .where(ExitInterview.id == iid)
    )
    if x is None:
        raise HTTPException(404, "Exit interview not found.")
    return x


def access_of(x: ExitInterview, user: User) -> str | None:
    """'hr', 'owner' or 'hod' (the staff member's HOD, once submitted); None = no access."""
    if can_manage_master(user):
        return "hr"
    if x.user_id == user.id:
        return "owner"
    if x.status == "submitted" and x.user.hod_id == user.id:
        return "hod"
    return None


def interview_out(x: ExitInterview, access: str) -> dict:
    h = x.header or {}
    out = {
        "id": x.id,
        "status": x.status,
        "statusLabel": STATUS_LABEL.get(x.status, x.status),
        "header": h,
        "duration": duration_of(h.get("startDate", ""), h.get("endDate", "")),
        "answers": x.answers or {},
        "submittedAt": x.submitted_at,
        "updatedAt": x.updated_at,
        "access": access,
        "resign": resign_info(x),
        "canEdit": x.status == "draft" and access in ("owner", "hr"),
        "isHr": access == "hr",
        "spec": form_spec(),
    }
    if access == "hr":
        out["hrNotes"] = x.hr_notes or ""
        out["startedBy"] = x.started_by.staff_name if x.started_by else None
    return out


def row_out(x: ExitInterview) -> dict:
    h, a = x.header or {}, x.answers or {}
    done = x.status == "submitted"
    return {
        "id": x.id,
        "name": h.get("name") or x.user.staff_name,
        "staffNo": h.get("staffNo") or x.user.staff_no,
        "position": h.get("position", ""),
        "department": h.get("department", ""),
        "endDate": h.get("endDate", ""),
        "status": x.status,
        "statusLabel": STATUS_LABEL.get(x.status, x.status),
        "category": a.get("category", "") if done else "",
        "reasons": a.get("reasons", []) if done else [],
        "ratings": a.get("ratings", {}) if done else {},
        "submittedAt": x.submitted_at,
        "createdAt": x.created_at,
    }


# ---------- staff / HOD ----------


@router.get("/home")
def home(db: DB, user: CurrentUser):
    """Whether to show the Exit Interview card: HR, anyone HR started one for, or a HOD with a submitted one."""
    hr = can_manage_master(user)
    mine = db.scalars(
        select(ExitInterview)
        .where(ExitInterview.user_id == user.id)
        .order_by(ExitInterview.id.desc())
    ).all()
    team = 0
    if user.is_hod:
        team = len(db.scalars(
            select(ExitInterview.id).join(User, ExitInterview.user_id == User.id)
            .where(User.hod_id == user.id, ExitInterview.status == "submitted")
        ).all())  # fmt: skip
    pending = next((x.id for x in mine if x.status == "draft"), None)
    return {
        "show": hr or bool(mine) or team > 0,
        "hr": hr,
        "pendingId": pending,
        "team": team,
    }


@router.get("/mine")
def mine(db: DB, user: CurrentUser):
    """The person's own exit interview(s) and, for a HOD, the submitted ones of their staff."""
    own = db.scalars(select(ExitInterview).options(joinedload(ExitInterview.user))
                     .where(ExitInterview.user_id == user.id).order_by(ExitInterview.id.desc())).all()  # fmt: skip
    team = []
    if user.is_hod:
        team = db.scalars(
            select(ExitInterview).join(User, ExitInterview.user_id == User.id).options(joinedload(ExitInterview.user))
            .where(User.hod_id == user.id, ExitInterview.status == "submitted")
            .order_by(ExitInterview.submitted_at.desc())
        ).all()  # fmt: skip
    return {
        "mine": [row_out(x) for x in own],
        "team": [row_out(x) for x in team],
        "hr": can_manage_master(user),
    }


@router.get("/{iid}")
def detail(iid: int, db: DB, user: CurrentUser):
    x = get_interview(db, iid)
    access = access_of(x, user)
    if access is None:
        raise HTTPException(403, "You do not have access to this exit interview.")
    return interview_out(x, access)


class AnswersIn(BaseModel):
    answers: dict = {}


def _editable(x: ExitInterview, user: User) -> str:
    access = access_of(x, user)
    if access not in ("owner", "hr"):
        raise HTTPException(403, "You do not have access to this exit interview.")
    if x.status != "draft":
        raise bad(
            "This exit interview has been submitted. Ask HR to reopen it to make changes."
        )
    return access


@router.post("/{iid}/save")
def save(iid: int, body: AnswersIn, db: DB, user: CurrentUser):
    x = get_interview(db, iid)
    access = _editable(x, user)
    x.answers = clean_answers(body.answers)
    db.commit()
    return interview_out(x, access)


class SubmitIn(AnswersIn):
    confirm: bool = False


@router.post("/{iid}/submit")
def submit(iid: int, body: SubmitIn, db: DB, user: CurrentUser):
    x = get_interview(db, iid)
    access = _editable(x, user)
    a = clean_answers(body.answers)
    x.answers = a
    problems = missing_for_submit(a)
    if not body.confirm:
        problems.append("Tick the confirmation box before submitting.")
    if problems:
        db.commit()  # keep what was typed
        raise bad("Please complete the form:\n" + "\n".join(problems))
    a["submittedByNo"] = user.staff_no
    x.answers = dict(a)
    x.status = "submitted"
    x.submitted_at = utcnow()
    resign_on_submit(db, x)
    db.commit()
    return interview_out(x, access)


# ---------- HR ----------


@router.get("/admin/list")
def admin_list(db: DB, _: HrUser):
    rows = db.scalars(select(ExitInterview).options(joinedload(ExitInterview.user))
                      .order_by(ExitInterview.created_at.desc())).all()  # fmt: skip
    open_ids = {x.user_id for x in rows if x.status == "draft"}
    staff = db.scalars(select(User).order_by(User.staff_name)).all()
    options = [
        {
            "staffNo": u.staff_no,
            "staffName": u.staff_name,
            "resigned": u.status != StaffStatus.ACTIVE,
        }
        for u in staff
        if u.id not in open_ids
    ]
    return {
        "rows": [row_out(x) for x in rows],
        "staffOptions": options,
        "spec": form_spec(),
    }


class StartIn(BaseModel):
    staffNo: str
    endDate: str = ""


@router.post("/admin/start")
def start(body: StartIn, db: DB, user: HrUser):
    """Start an exit interview for one staff member; the card then appears on their home screen."""
    u = db.scalar(select(User).options(joinedload(User.department), joinedload(User.supervisor))
                  .where(User.staff_no == body.staffNo.strip()))  # fmt: skip
    if u is None:
        raise bad("Staff member not found.")
    if db.scalar(
        select(ExitInterview.id).where(
            ExitInterview.user_id == u.id, ExitInterview.status == "draft"
        )
    ):
        raise bad(
            f"{u.staff_name} already has an exit interview that is not submitted yet."
        )
    h = header_for(db, u)
    end = _iso(body.endDate)
    if end:
        h["endDate"] = end
    x = ExitInterview(
        user_id=u.id, status="draft", header=h, answers={}, started_by_id=user.id
    )
    db.add(x)
    db.commit()
    return {"id": x.id}


class HeaderIn(BaseModel):
    header: dict


@router.post("/{iid}/header")
def set_header(iid: int, body: HeaderIn, db: DB, user: HrUser):
    """HR corrects the top of the form (staff can't)."""
    x = get_interview(db, iid)
    h = dict(x.header or {})
    for k in HEADER_FIELDS:
        if k in body.header and k != "staffNo":
            h[k] = (
                _iso(body.header[k])
                if k in ("startDate", "endDate")
                else _text(body.header[k], 200)
            )
    if h.get("startDate") and h.get("endDate") and h["endDate"] < h["startDate"]:
        raise bad("End date is before the start date.")
    x.header = h
    db.commit()
    return interview_out(x, "hr")


class NotesIn(BaseModel):
    notes: str = ""


@router.post("/{iid}/notes")
def set_notes(iid: int, body: NotesIn, db: DB, user: HrUser):
    """HR's private notes (only HR sees them)."""
    x = get_interview(db, iid)
    x.hr_notes = _text(body.notes, 8000) or None
    db.commit()
    return interview_out(x, "hr")


@router.post("/{iid}/reopen")
def reopen(iid: int, db: DB, user: HrUser):
    x = get_interview(db, iid)
    if x.status != "submitted":
        raise bad("This exit interview is not submitted.")
    if db.scalar(
        select(ExitInterview.id).where(
            ExitInterview.user_id == x.user_id, ExitInterview.status == "draft"
        )
    ):
        raise bad("This staff member already has another exit interview open.")
    x.status = "draft"
    x.submitted_at = None
    undo_resign(db, x)
    db.commit()
    return interview_out(x, "hr")


@router.delete("/{iid}")
def remove(iid: int, db: DB, user: HrUser):
    x = get_interview(db, iid)
    db.delete(x)
    db.commit()
    return {"ok": True}


@router.get("/admin/export.xlsx")
def export(db: DB, _: HrUser):
    rows = db.scalars(select(ExitInterview).options(joinedload(ExitInterview.user))
                      .order_by(ExitInterview.created_at.desc())).all()  # fmt: skip
    wb = Workbook()
    ws = wb.active
    ws.title = "Exit interviews"
    head = (["Staff No", "Name", "Last Position", "Department", "Supervisor/Manager", "Start Date", "End Date",
             "Duration", "Staff Category", "Status", "Submitted"]
            + [label for _, label in REASONS] + ["Others (explain)", "Plans after leaving"]
            + [label for _, label in QUESTIONS] + [label for _, label in RATING_ITEMS]
            + ["Additional comments", "HR notes"])  # fmt: skip
    ws.append(head)
    for c in ws[1]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="0A2D5E")
        c.alignment = Alignment(wrap_text=True, vertical="top")
    for x in rows:
        h, a = x.header or {}, x.answers or {}
        reasons = set(a.get("reasons", []))
        ws.append(
            [h.get("staffNo", ""), h.get("name", ""), h.get("position", ""), h.get("department", ""),
             h.get("supervisor", ""), h.get("startDate", ""), h.get("endDate", ""),
             duration_of(h.get("startDate", ""), h.get("endDate", "")), a.get("category", ""),
             STATUS_LABEL.get(x.status, x.status), x.submitted_at.strftime("%Y-%m-%d %H:%M") if x.submitted_at else ""]
            + ["Yes" if k in reasons else "" for k, _ in REASONS] + [a.get("othersText", ""), a.get("plans", "")]
            + [a.get(k, "") for k, _ in QUESTIONS] + [a.get("ratings", {}).get(k, "") for k, _ in RATING_ITEMS]
            + [a.get("comments", ""), x.hr_notes or ""]
        )  # fmt: skip
    for col in ws.columns:
        ws.column_dimensions[col[0].column_letter].width = 18
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="exit-interviews.xlsx"'},
    )
