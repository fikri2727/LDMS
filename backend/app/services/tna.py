"""Training Need Analysis: one per department and year, keyed in by its HOD.

- HR (Admin) chooses the HOD in Organization. For the TNA only, HR can choose other people per department
  ("Who keys in", TnaRepresentative); the HOD can always key in too.
- Someone with several departments fills in ONE form for all of them; each training says which departments
  it is for, and is saved on each of those departments. So HR always has the result per department.
- HR opens one TNA year at a time, and can close it without opening another. Only the open year can be keyed
  in or reopened; the others are read-only.
- A department gets at most MAX_PER_SECTION trainings in each section.
- Submitting makes it final. HR can reopen a department with a note.
- A department's TNA is a TeamTna row. (Tna / TnaItem are the older one-per-person records, kept as history.)
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    Department,
    RoleType,
    StaffStatus,
    TeamTna,
    TnaRepresentative,
    TnaYear,
    User,
)
from app.services.util import now_utc

MAX_PER_SECTION = 5  # for each department; also in frontend/src/lib/tna-options.ts


def current_year(db: Session) -> tuple[int, bool]:
    """(year, open): the last year HR opened, else the calendar year. Not open = HR closed it."""
    y = db.scalar(select(TnaYear).order_by(TnaYear.opened_at.desc()).limit(1))
    return (y.year, y.closed_at is None) if y else (now_utc().year, True)


def tna_years(db: Session) -> list[int]:
    """Every year there is something to see, newest first."""
    return sorted({current_year(db)[0], *db.scalars(select(TnaYear.year)), *db.scalars(select(TeamTna.year).distinct())}, reverse=True)


def status_of(t: TeamTna | None) -> str:
    """NOT_STARTED / DRAFT / RETURNED (HR reopened it) / SUBMITTED. Stored as PENDING until it is submitted."""
    if t is None:
        return "NOT_STARTED"
    if t.status == "APPROVED":
        return "SUBMITTED"
    return "RETURNED" if t.return_note else "DRAFT"


class TnaPeople:
    """Active staff, departments, and who keys in each department's TNA."""

    def __init__(self, db: Session):
        self.users = {
            u.id: u
            for u in db.scalars(select(User).where(User.status == StaffStatus.ACTIVE).order_by(User.staff_name)).all()
        }
        self.departments = {d.id: d for d in db.scalars(select(Department).order_by(Department.name)).all()}
        self.chosen: dict[int, set[int]] = {}
        for r in db.scalars(select(TnaRepresentative)).all():
            if r.user_id in self.users:
                self.chosen.setdefault(r.department_id, set()).add(r.user_id)

    def hod(self, department_id: int | None) -> User | None:
        d = self.departments.get(department_id)
        return self.users.get(d.hod_user_id) if d else None

    def staff(self, department_id: int) -> list[User]:
        return [u for u in self.users.values() if u.department_id == department_id and u.role_type != RoleType.ADMIN]

    def keyers(self, department_id: int) -> list[User]:
        """The people HR chose, or else the HOD. Empty = no HOD set yet: only HR can key it in."""
        ids = self.chosen.get(department_id)
        if ids:
            return sorted((self.users[i] for i in ids), key=lambda u: u.staff_name)
        hod = self.hod(department_id)
        return [hod] if hod else []

    def can_key(self, user_id: int, department_id: int) -> bool:
        hod = self.hod(department_id)
        return (hod is not None and hod.id == user_id) or any(k.id == user_id for k in self.keyers(department_id))
