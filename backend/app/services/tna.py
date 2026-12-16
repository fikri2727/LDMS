"""Who keys in and who approves a Training Need Analysis.

Keyed in by
- own:  executives and above, plus union / contract staff in an office job: they fill in their own TNA
- team: factory staff: one Team TNA per department, by the supervisors of those staff, unless HR or
        the HOD chose who keys it in. The HOD always can
- none: interns

Approved by
- the HOD of the department; a HOD's own TNA (and a Team TNA the HOD keys in) is approved when saved
- no HOD set for the department: the supervisor (HR Master) of whoever it belongs to / keyed it in
- an Admin can always step in
"""

import re

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models import (
    Department,
    Designation,
    EmployeeMaster,
    RoleType,
    StaffStatus,
    Tna,
    TnaRepresentative,
    TnaStatus,
    User,
)


def status_of(tna) -> str:
    """NOT_SUBMITTED / PENDING / RETURNED / APPROVED, for a Tna or a TeamTna."""
    if tna is None:
        return "NOT_SUBMITTED"
    s = tna.status.value if isinstance(tna.status, TnaStatus) else tna.status
    return "RETURNED" if s == "PENDING" and tna.return_note else s


class TnaPeople:
    """Everyone active in LDMS with their HR Master row: answers "who keys in" and "who approves"."""

    def __init__(self, db: Session):
        self.users = {
            u.id: u
            for u in db.scalars(
                select(User).options(joinedload(User.department)).where(User.status == StaffStatus.ACTIVE)
                .order_by(User.staff_name)
            ).all()
        }
        self.by_no = {u.staff_no: u for u in self.users.values()}
        self.master = {m.employee_no: m for m in db.scalars(select(EmployeeMaster)).all()}
        self.departments = {d.id: d for d in db.scalars(select(Department).order_by(Department.name)).all()}
        self.reps: dict[int, set[int]] = {}
        for r in db.scalars(select(TnaRepresentative)).all():
            if r.user_id in self.users:
                self.reps.setdefault(r.department_id, set()).add(r.user_id)

    def kind(self, u: User) -> str | None:
        if u.is_hod:
            return "own"
        m = self.master.get(u.staff_no)
        if u.designation == Designation.TRAINEE or (m and (m.employment_type or "").startswith("Intern")):
            return None
        if m is None:  # not in HR's list, e.g. the system administrator
            office = u.designation in (Designation.EXECUTIVE, Designation.MANAGER)
            return "own" if office and u.role_type != RoleType.ADMIN else None
        if re.match(r"[EMS]", m.job_grade or "", re.IGNORECASE):
            return "own"
        category = (m.category or "").lower()  # Office, Fac_Off, Off_Fac, Executive / Factory
        return "own" if "off" in category or "exec" in category else "team"

    def supervisor(self, u: User) -> User | None:
        m = self.master.get(u.staff_no)
        s = self.by_no.get(m.supervisor_no) if m and m.supervisor_no else self.users.get(u.supervisor_id)
        return s if s and s.id != u.id else None

    def hod(self, department_id: int | None) -> User | None:
        d = self.departments.get(department_id)
        return self.users.get(d.hod_user_id) if d else None

    # ----- own TNA -----

    def approver(self, u: User) -> User | None:
        """Who approves this person's own TNA. A HOD is their own approver. None = only an Admin."""
        return u if u.is_hod else self.hod(u.department_id) or self.supervisor(u)

    # ----- Team TNA -----

    def team(self, department_id: int) -> list[User]:
        return [u for u in self.users.values() if u.department_id == department_id and self.kind(u) == "team"]

    def team_departments(self) -> list[int]:
        ids = {u.department_id for u in self.users.values() if u.department_id and self.kind(u) == "team"}
        return [d for d in self.departments if d in ids]

    def team_supervisors(self, department_id: int) -> list[User]:
        found = {s.id: s for u in self.team(department_id) if (s := self.supervisor(u))}
        return sorted(found.values(), key=lambda s: s.staff_name)

    def keyers(self, department_id: int) -> list[User]:
        """Who keys in the Team TNA: the chosen people, or the supervisors when nobody was chosen."""
        chosen = sorted((self.users[i] for i in self.reps.get(department_id, ())), key=lambda u: u.staff_name)
        return chosen or self.team_supervisors(department_id)

    def can_key_team(self, u: User, department_id: int) -> bool:
        hod = self.hod(department_id)
        return (hod is not None and hod.id == u.id) or any(k.id == u.id for k in self.keyers(department_id))

    def team_approver(self, department_id: int, keyed_by_id: int | None) -> User | None:
        """The HOD; without one, the supervisor of whoever keyed it in. None = only an Admin."""
        if hod := self.hod(department_id):
            return hod
        keyer = self.users.get(keyed_by_id)
        return self.supervisor(keyer) if keyer else None


def submitted(tna: Tna | None) -> bool:
    return status_of(tna) in ("PENDING", "APPROVED")
