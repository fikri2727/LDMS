from pathlib import Path

import pytest
from sqlalchemy import text

from app.models import RoleType, StaffStatus, User
from tests.conftest import login_as

MIGRATION = Path(__file__).resolve().parents[1] / "migrations" / "010_exit_interview.sql"

FULL = {
    "category": "Executive",
    "reasons": ["better_career", "others", "nonsense"],
    "othersText": "Moving closer to family",
    "plans": "",
    "likedMost": "The team",
    "likedLeast": "Long commute",
    "recommend": "Yes",
    "reapply": "Maybe",
    "ratings": {k: "GOOD" for k in ["salary", "annualLeave", "education", "retirement", "medicalSelf",
                                    "medicalDependents", "lifeInsurance", "dental", "medicalLeave"]},
    "comments": "",
}


@pytest.fixture
def table(db):
    """Create the table inside the rolled-back test transaction (nothing is kept)."""
    db.execute(text(MIGRATION.read_text()))


def _people(db):
    staff = db.query(User).filter(User.status == StaffStatus.ACTIVE, User.role_type == RoleType.STAFF,
                                  User.hr_master.is_(False)).order_by(User.id).limit(3).all()
    leaver, hod, other = staff
    leaver.hod_id = hod.id
    hod.is_hod = True
    db.flush()
    return leaver, hod, other


def test_exit_interview_flow(table, admin_client, client, db, admin):
    leaver, hod, other = _people(db)

    login_as(client, leaver)
    assert client.get("/api/exit/home").json()["show"] is False
    assert client.post("/api/exit/admin/start", json={"staffNo": leaver.staff_no}).status_code == 403

    login_as(client, admin)
    r = client.post("/api/exit/admin/start", json={"staffNo": leaver.staff_no, "endDate": "2026-12-31"})
    assert r.status_code == 200, r.text
    iid = r.json()["id"]
    assert client.post("/api/exit/admin/start", json={"staffNo": leaver.staff_no}).status_code == 400  # one open at a time

    login_as(client, leaver)
    home = client.get("/api/exit/home").json()
    assert home["show"] and home["pendingId"] == iid
    d = client.get(f"/api/exit/{iid}").json()
    assert d["canEdit"] and d["header"]["staffNo"] == leaver.staff_no and d["header"]["endDate"] == "2026-12-31"
    assert "hrNotes" not in d
    assert client.post(f"/api/exit/{iid}/header", json={"header": {"position": "CEO"}}).status_code == 403

    # draft keeps only real fields; submit needs everything required
    saved = client.post(f"/api/exit/{iid}/save", json={"answers": {**FULL, "ratings": {}}}).json()["answers"]
    assert saved["reasons"] == ["better_career", "others"] and saved["ratings"] == {}
    r = client.post(f"/api/exit/{iid}/submit", json={"answers": {**FULL, "ratings": {}}, "confirm": True})
    assert r.status_code == 400 and "Ratings" in r.text
    r = client.post(f"/api/exit/{iid}/submit", json={"answers": {**FULL, "othersText": ""}, "confirm": True})
    assert r.status_code == 400 and "Others" in r.text
    assert client.post(f"/api/exit/{iid}/submit", json={"answers": FULL}).status_code == 400  # not confirmed
    r = client.post(f"/api/exit/{iid}/submit", json={"answers": FULL, "confirm": True})
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "submitted"
    assert client.get("/api/exit/home").status_code == 401  # now Resigned: signed out

    # HOD reads it (no HR notes); someone else can't
    login_as(client, admin)
    assert client.post(f"/api/exit/{iid}/save", json={"answers": FULL}).status_code == 400  # locked
    assert client.post(f"/api/exit/{iid}/notes", json={"notes": "Counter-offer declined"}).json()["hrNotes"]
    login_as(client, hod)
    d = client.get(f"/api/exit/{iid}").json()
    assert d["access"] == "hod" and not d["canEdit"] and "hrNotes" not in d
    assert [x["id"] for x in client.get("/api/exit/mine").json()["team"]] == [iid]
    login_as(client, other)
    assert client.get(f"/api/exit/{iid}").status_code == 403

    # HR: list, Excel, reopen, delete
    login_as(client, admin)
    rows = client.get("/api/exit/admin/list").json()["rows"]
    assert any(x["id"] == iid and x["reasons"] == ["better_career", "others"] for x in rows)
    assert client.get("/api/exit/admin/export.xlsx").status_code == 200
    assert client.post(f"/api/exit/{iid}/reopen").json()["status"] == "draft"
    assert client.delete(f"/api/exit/{iid}").status_code == 200
    assert client.get(f"/api/exit/{iid}").status_code == 404


def test_duration_bands():
    from app.routers.exit_interview import duration_of

    assert duration_of("2026-01-01", "2026-06-01") == "Less than 1yrs"
    assert duration_of("2020-01-01", "2026-06-01") == "5yrs to 10yrs"
    assert duration_of("2010-01-01", "2026-06-01") == "10yrs and beyond"
    assert duration_of("", "2026-06-01") == ""



def test_submit_resigns_and_reopen_restores(table, client, db, admin):
    from app.models import EmployeeMaster, ExitInterview

    leaver, _, _ = _people(db)
    m = db.get(EmployeeMaster, leaver.staff_no)
    before = m.status if m else None
    login_as(client, admin)
    iid = client.post("/api/exit/admin/start", json={"staffNo": leaver.staff_no, "endDate": "2026-12-31"}).json()["id"]
    login_as(client, leaver)
    r = client.post(f"/api/exit/{iid}/submit", json={"answers": FULL, "confirm": True})
    assert r.status_code == 200, r.text
    assert r.json()["resign"]["applied"]

    # Resigned straight away, dated the last working day; they can't use the portal any more
    db.refresh(leaver)
    assert leaver.status == StaffStatus.RESIGN and leaver.date_resign.date().isoformat() == "2026-12-31"
    if m is not None:
        db.refresh(m)
        assert m.status == "Resigned"
    assert client.get("/api/exit/home").status_code == 401

    # HR reopens: active again, HR Master back as it was
    login_as(client, admin)
    assert client.post(f"/api/exit/{iid}/reopen").json()["status"] == "draft"
    db.refresh(leaver)
    assert leaver.status == StaffStatus.ACTIVE and leaver.date_resign is None
    if m is not None:
        db.refresh(m)
        assert m.status == before
    assert not db.get(ExitInterview, iid).header.get("resignApplied")
