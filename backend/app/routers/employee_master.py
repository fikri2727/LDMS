"""Employee Master Data: HR uploads the employee report; LDMS follows it (see services/employee_master.py)."""

import json
from typing import Annotated, Any

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import joinedload

from app.deps import DB, require
from app.forms import Form, bad, ffile, fstr
from app.models import Department, EmployeeMaster, EmployeeMasterImport, User
from app.rbac import can_manage_master
from app.serialize import value
from app.services.employee_master import (
    EDIT_LABELS,
    MANUAL_EDIT,
    RESIGNED,
    STATUSES,
    add_master_row,
    apply_decisions,
    apply_plan,
    build_plan,
    edit_master_row,
    master_row_out,
    parse_master_excel,
    plan_summary,
)

router = APIRouter(prefix="/api/employee-master", tags=["employee-master"])

MasterAdmin = Annotated[
    User, Depends(require(can_manage_master, "You do not have HR Master access."))
]


@router.get("")
def list_master(db: DB, _: MasterAdmin):
    rows = db.scalars(select(EmployeeMaster).order_by(EmployeeMaster.full_name)).all()
    names = {r.employee_no: r.full_name for r in rows}
    in_ldms = set(db.scalars(select(User.staff_no)).all())
    last = db.scalar(
        select(EmployeeMasterImport)
        .options(joinedload(EmployeeMasterImport.uploaded_by))
        .where(
            EmployeeMasterImport.file_name.is_(None)
            | ~EmployeeMasterImport.file_name.startswith(MANUAL_EDIT)
        )
        .order_by(EmployeeMasterImport.uploaded_at.desc())
        .limit(1)
    )
    return {
        "lastImport": None
        if last is None
        else {
            "fileName": last.file_name,
            "uploadedAt": value(last.uploaded_at),
            "uploadedBy": last.uploaded_by.staff_name if last.uploaded_by else None,
            "summary": last.summary,
        },
        "rows": [
            {
                "employeeNo": r.employee_no,
                "fullName": r.full_name,
                "department": r.department,
                "jobPosition": r.job_position,
                "jobGrade": r.job_grade,
                "category": r.category,
                "employmentType": r.employment_type,
                "status": r.status,
                "supervisorNo": r.supervisor_no,
                "supervisorName": names.get(r.supervisor_no or ""),
                "dateJoined": value(r.date_joined),
                "inAppraisal": r.in_appraisal,
                "inLdms": r.employee_no in in_ldms,
            }
            for r in rows
        ],
    }


async def _plan(form, db, session):
    file = ffile(form, "file")
    if file is None:
        raise bad("Please choose the employee report (.xlsx) to upload.")
    rows = parse_master_excel(await file.read())
    return build_plan(db, rows, session), file.filename


@router.post("/preview")
async def preview(form: Form, db: DB, session: MasterAdmin):
    """What an upload would change. Writes nothing."""
    plan, _ = await _plan(form, db, session)
    # LDMS's departments, so a corrected department can be picked from the list.
    departments = sorted(d.name for d in db.scalars(select(Department)).all())
    return plan_summary(plan) | {"departments": departments}


@router.post("/apply")
async def apply(form: Form, db: DB, session: MasterAdmin):
    plan, name = await _plan(form, db, session)
    raw = fstr(form, "decisions")
    try:
        decisions = json.loads(raw) if raw else None
    except ValueError:
        raise bad("Your choices could not be read. Check the file again and retry.")
    return apply_plan(db, apply_decisions(db, plan, decisions), session, name)


def _choices(db: DB, no: str | None = None) -> dict:
    """The lists of the Edit and Add dialogs."""
    rows = db.scalars(select(EmployeeMaster).order_by(EmployeeMaster.full_name)).all()

    def distinct(attr):
        return sorted({getattr(r, attr) for r in rows if getattr(r, attr)})

    return {
        "labels": EDIT_LABELS,
        "statuses": list(STATUSES),
        "departments": sorted(d.name for d in db.scalars(select(Department)).all()),
        "branches": distinct("branch"),
        "categories": distinct("category"),
        "employmentTypes": distinct("employment_type"),
        "supervisors": [
            {"no": r.employee_no, "name": r.full_name}
            for r in rows
            if r.employee_no != no and r.status != RESIGNED
        ],
    }


@router.get("/new")
def new_form(db: DB, _: MasterAdmin):
    """The choices of the Add staff dialog."""
    c = _choices(db)
    return c | {"statuses": [s for s in c["statuses"] if s != RESIGNED]}


@router.get("/edit/{no}")
def edit_form(no: str, db: DB, _: MasterAdmin):
    """One employee for the Edit dialog, the choices, and the last manual edits."""
    m = db.get(EmployeeMaster, no)
    if m is None:
        raise bad("Employee not found in the HR Master.")
    history = db.scalars(
        select(EmployeeMasterImport)
        .options(joinedload(EmployeeMasterImport.uploaded_by))
        .where(EmployeeMasterImport.file_name == MANUAL_EDIT + no)
        .order_by(EmployeeMasterImport.uploaded_at.desc())
        .limit(10)
    ).all()

    return {
        "row": master_row_out(m),
        **_choices(db, no),
        "history": [
            {
                "at": value(h.uploaded_at),
                "by": h.uploaded_by.staff_name if h.uploaded_by else None,
                "changed": ((h.summary or {}).get("manualEdit") or {}).get(
                    "changed", {}
                ),
            }
            for h in history
        ],
    }


class EditIn(BaseModel):
    values: dict[str, Any]


class AddIn(BaseModel):
    employeeNo: str
    values: dict[str, Any]


@router.post("/new")
def add_employee(body: AddIn, db: DB, session: MasterAdmin):
    return add_master_row(db, body.employeeNo, body.values, session)


@router.post("/edit/{no}")
def save_edit(no: str, body: EditIn, db: DB, session: MasterAdmin):
    return edit_master_row(db, no, body.values, session)
