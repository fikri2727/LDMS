"""Employee Master upload. The two new tables are created inside the test transaction (rolled back
with everything else), so these tests run before the migration is applied and never save anything."""

import io

import pytest
from openpyxl import Workbook

from app.models import Department, EmployeeMaster, EmployeeMasterImport, StaffStatus, User
from app.services.employee_master import department_name, normalize_employee_no

HEADER = [
    "Employee Number",
    "Full Name",
    "New NRIC",
    "Gender",
    "Nationality",
    "Supervisor Employee Number",
    "Status",
    "Employee Status",
    "Department",
    "Branch",
    "Category",
    "Section",
    "Job Position",
    "Job Grade",
    "Date Resigned",
    "Date Joined",
    "Work Email",
]


@pytest.fixture(autouse=True)
def master_tables(db):
    conn = db.connection()
    EmployeeMaster.__table__.create(conn, checkfirst=True)
    EmployeeMasterImport.__table__.create(conn, checkfirst=True)
    # Live now has a real master: start each test from an empty one (rolled back afterwards).
    db.query(EmployeeMasterImport).delete()
    db.query(EmployeeMaster).delete()
    db.flush()


def xlsx(rows: list[dict]) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.append(HEADER)
    for r in rows:
        ws.append([r.get(h) for h in HEADER])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def row_for(u: User, **over) -> dict:
    sup = u.supervisor.staff_no if u.supervisor else None
    r = {
        "Employee Number": "'" + u.staff_no,
        "Full Name": u.staff_name,
        "New NRIC": "900101-10-1234",
        "Gender": "M" if u.gender.value == "MALE" else "F",
        "Nationality": u.nationality,
        "Supervisor Employee Number": int(sup) if sup and sup.isdigit() else sup,
        "Status": "Confirmed" if u.status == StaffStatus.ACTIVE else "Resigned",
        "Employee Status": "Permanent",
        "Department": u.department.name if u.department else None,
        "Category": "Office",
        "Job Position": "EXECUTIVE",
        "Job Grade": "E1",
        "Work Email": u.email,
    }
    r.update(over)
    return r


def upload(client, path: str, data: bytes):
    return client.post(
        f"/api/employee-master/{path}",
        files={"file": ("Master Data.xlsx", data, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )


def pick_staff(db, n: int = 3) -> list[User]:
    return (
        db.query(User)
        .filter(User.status == StaffStatus.ACTIVE, User.department_id.isnot(None), User.staff_no.op("~")(r"^\d{6}$"))
        .order_by(User.id)
        .limit(n)
        .all()
    )


def test_helpers():
    assert normalize_employee_no("'000004") == "000004"
    assert normalize_employee_no(294) == "000294"
    assert normalize_employee_no("0001654") == "001654"
    assert department_name("001b - finance  &  accounts") == "001A - FINANCE & ACCOUNTS"
    assert department_name("A002 - HUMAN RESOURCES") == "A002 - HUMAN RESOURCE"


def test_only_admin(client, staff_user, db):
    from tests.conftest import login_as

    login_as(client, staff_user)
    assert upload(client, "preview", xlsx([])).status_code == 403


def test_preview_writes_nothing_and_rejects_wrong_file(admin_client, db):
    r = upload(admin_client, "preview", b"not excel")
    assert r.status_code == 400
    wb = Workbook()
    wb.active.append(["Staff", "Name"])
    buf = io.BytesIO()
    wb.save(buf)
    r = upload(admin_client, "preview", buf.getvalue())
    assert r.status_code == 400 and "Missing column" in r.json()["detail"]

    a, b, c = pick_staff(db)
    r = upload(admin_client, "preview", xlsx([row_for(a), row_for(b), row_for(c, **{"Full Name": "SOMEONE ELSE"})]))
    assert r.status_code == 200, r.text
    p = r.json()
    assert p["fileRows"] == 3 and p["masterNew"] == 3
    assert any(u["staffNo"] == c.staff_no for u in p["updates"])
    assert db.query(EmployeeMaster).count() == 0
    db.refresh(c)
    assert c.staff_name != "SOMEONE ELSE"


def test_duplicate_ids_block(admin_client, db):
    (a,) = pick_staff(db, 1)
    r = upload(admin_client, "preview", xlsx([row_for(a), row_for(a)]))
    assert r.status_code == 400 and "also on row" in r.json()["detail"]


def test_apply_first_upload_master_wins_and_never_stores_ic(admin_client, db):
    a, b, c = pick_staff(db)
    other_dept = db.query(Department).filter(Department.id != b.department_id).order_by(Department.id).first()
    rows = [
        row_for(a, **{"Full Name": a.staff_name + " BIN TEST"}),
        row_for(b, Department=other_dept.name),
        row_for(c, Status="Resigned", **{"Date Resigned": "05/02/2026"}),
    ]
    r = upload(admin_client, "apply", xlsx(rows))
    assert r.status_code == 200, r.text
    db.expire_all()
    assert a.staff_name.endswith("BIN TEST")
    assert b.department_id == other_dept.id and b.hod_id == other_dept.hod_user_id
    assert c.status == StaffStatus.RESIGN and c.date_resign.strftime("%Y-%m-%d") == "2026-02-05"
    assert db.query(EmployeeMaster).count() == 3
    assert db.query(EmployeeMasterImport).count() == 1
    assert "NRIC" not in str({k: v for m in db.query(EmployeeMaster) for k, v in vars(m).items()})


def test_ldms_edit_kept_until_master_changes_that_field(admin_client, db):
    a, _, _ = pick_staff(db)
    assert upload(admin_client, "apply", xlsx([row_for(a)])).status_code == 200

    # Edit in LDMS only: the master is not touched.
    a.staff_name = "LDMS EDITED NAME"
    a.nationality = "LDMS NATIONALITY"
    db.commit()
    assert db.get(EmployeeMaster, a.staff_no).full_name != "LDMS EDITED NAME"

    # Same master file again: nothing changed in the master, so LDMS edits stay.
    p = upload(admin_client, "preview", xlsx([row_for(a, **{"Full Name": db.get(EmployeeMaster, a.staff_no).full_name, "Nationality": db.get(EmployeeMaster, a.staff_no).nationality})])).json()
    assert p["updates"] == []

    # HR changes the name in the master: the name follows; the nationality edit stays.
    m = db.get(EmployeeMaster, a.staff_no)
    r = upload(admin_client, "apply", xlsx([row_for(a, **{"Full Name": "NEW MASTER NAME", "Nationality": m.nationality})]))
    assert r.status_code == 200
    db.expire_all()
    assert a.staff_name == "NEW MASTER NAME"
    assert a.nationality == "LDMS NATIONALITY"


def test_new_joiner_added_resigned_not_added(admin_client, db):
    (a,) = pick_staff(db, 1)
    rows = [
        row_for(a),
        {
            "Employee Number": "'990001",
            "Full Name": "NEW  JOINER  TEST",
            "Gender": "F",
            "Status": "Probation",
            "Employee Status": "Contract",
            "Category": "Factory",
            "Department": "a002 - human resources",
            "Supervisor Employee Number": int(a.staff_no),
            "Work Email": "990001@vistaemail",
        },
        {"Employee Number": "'990002", "Full Name": "LEFT LONG AGO", "Status": "Resigned", "Department": "X"},
    ]
    p = upload(admin_client, "preview", xlsx(rows)).json()
    assert [n["staffNo"] for n in p["newStaff"]] == ["990001"]
    assert p["inAppraisal"] == 1  # factory contract and resigned are left out

    assert upload(admin_client, "apply", xlsx(rows)).status_code == 200
    u = db.query(User).filter_by(staff_no="990001").one()
    assert u.staff_name == "NEW JOINER TEST" and u.gender.value == "FEMALE"
    assert u.designation.value == "CONTRACT" and u.role_type.value == "STAFF" and u.password_is_default
    assert u.department.name == "A002 - HUMAN RESOURCE" and u.supervisor_id == a.id
    assert u.email is None
    assert db.query(User).filter_by(staff_no="990002").count() == 0
    assert db.get(EmployeeMaster, "990002").status == "Resigned"


def test_list(admin_client, db):
    (a,) = pick_staff(db, 1)
    upload(admin_client, "apply", xlsx([row_for(a)]))
    r = admin_client.get("/api/employee-master")
    assert r.status_code == 200
    body = r.json()
    assert body["lastImport"]["fileName"] == "Master Data.xlsx"
    assert body["rows"][0]["employeeNo"] == a.staff_no and body["rows"][0]["inLdms"]


def test_hr_master_access_tick(client, staff_user, db):
    from tests.conftest import login_as

    login_as(client, staff_user)
    assert client.get("/api/employee-master").status_code == 403
    assert client.get("/api/auth/me").json()["permissions"]["canManageMaster"] is False
    staff_user.hr_master = True
    db.commit()
    assert client.get("/api/employee-master").status_code == 200
    assert client.get("/api/auth/me").json()["permissions"]["canManageMaster"] is True


def test_apply_only_ticked_and_edited(admin_client, db):
    import json

    a, b, _ = pick_staff(db)
    old_email_b = b.email
    rows = [
        row_for(a, **{"Full Name": "WRONG NAME", "Work Email": "personal@gmail.com"}),
        row_for(b, **{"Work Email": "changed@tamco.com.my"}),
        {"Employee Number": "'990003", "Full Name": "NOT ADDED", "Gender": "M", "Status": "Confirmed",
         "Employee Status": "Permanent", "Category": "Office", "Department": "a002 - human resources"},
    ]
    p = upload(admin_client, "preview", xlsx(rows)).json()
    change = next(c for u in p["updates"] if u["staffNo"] == a.staff_no for c in u["changes"] if c["key"] == "email")
    assert change["editable"] is True

    # A bad edited email is refused, and nothing is saved.
    bad = {"edit": {f"{a.staff_no}|email": "not-an-email"}}
    r = admin_client.post("/api/employee-master/apply", data={"decisions": json.dumps(bad)},
                          files={"file": ("m.xlsx", xlsx(rows))})
    assert r.status_code == 400 and "not a valid email" in r.json()["detail"]

    decisions = {
        "skip": [f"{a.staff_no}|staff_name", f"{b.staff_no}|email"],
        "edit": {f"{a.staff_no}|email": " Fixed@TAMCO.com.my "},
        "skipNew": ["990003"],
    }
    r = admin_client.post("/api/employee-master/apply", data={"decisions": json.dumps(decisions)},
                          files={"file": ("m.xlsx", xlsx(rows))})
    assert r.status_code == 200, r.text
    db.expire_all()
    assert a.staff_name != "WRONG NAME" and a.email == "fixed@tamco.com.my"
    assert b.email == old_email_b
    assert db.query(User).filter_by(staff_no="990003").count() == 0
    # The master keeps HR's values, so the next upload of the same file asks nothing again.
    assert db.get(EmployeeMaster, a.staff_no).full_name == "WRONG NAME"
    p = upload(admin_client, "preview", xlsx(rows)).json()
    assert p["updates"] == [] and [n["staffNo"] for n in p["newStaff"]] == ["990003"]


def test_correct_supervisor_department_gender(admin_client, db):
    import json

    a, b, c = pick_staff(db)
    other_dept = db.query(Department).filter(Department.id != a.department_id).order_by(Department.id).first()
    third = db.query(Department).filter(Department.id.notin_([a.department_id, other_dept.id])).order_by(Department.id).first()
    rows = [row_for(a, Department=other_dept.name, Gender="F" if a.gender.value == "MALE" else "M",
                    **{"Supervisor Employee Number": int(c.staff_no)})]
    p = upload(admin_client, "preview", xlsx(rows)).json()
    assert third.name in p["departments"]
    keys = {ch["key"] for u in p["updates"] for ch in u["changes"]}
    assert {"department", "gender", "supervisor"} <= keys

    def apply(edit):
        return admin_client.post("/api/employee-master/apply", data={"decisions": json.dumps({"edit": edit})},
                                 files={"file": ("m.xlsx", xlsx(rows))})

    assert "not in LDMS" in apply({f"{a.staff_no}|department": "NO SUCH DEPT"}).json()["detail"]
    assert "not in LDMS" in apply({f"{a.staff_no}|supervisor": "999999"}).json()["detail"]
    assert "own supervisor" in apply({f"{a.staff_no}|supervisor": a.staff_no}).json()["detail"]
    old_gender = a.gender
    r = apply({f"{a.staff_no}|department": third.name.lower(), f"{a.staff_no}|supervisor": b.staff_no,
               f"{a.staff_no}|gender": old_gender.value.title()})
    assert r.status_code == 200, r.text
    db.expire_all()
    assert a.department_id == third.id and a.hod_id == third.hod_user_id
    assert a.supervisor_id == b.id and a.gender == old_gender


def test_hr_edits_one_employee(admin_client, db):
    a, b = pick_staff(db, 2)
    assert upload(admin_client, "apply", xlsx([row_for(a), row_for(b)])).status_code == 200

    f = admin_client.get(f"/api/employee-master/edit/{a.staff_no}").json()
    assert f["row"]["employee_no"] == a.staff_no and "Resigned" in f["statuses"]

    r = admin_client.post(f"/api/employee-master/edit/{a.staff_no}", json={"values": {
        "full_name": " new   name ", "job_position": "senior executive", "supervisor_no": b.staff_no,
        "status": "Resigned", "date_resigned": "2026-12-31", "in_appraisal": False}})
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["changed"]["job_position"] == ["EXECUTIVE", "SENIOR EXECUTIVE"]
    m = db.get(EmployeeMaster, a.staff_no)
    assert m.full_name == "NEW NAME" and m.status == "Resigned" and not m.in_appraisal
    db.refresh(a)
    assert a.staff_name == "NEW NAME" and a.status == StaffStatus.RESIGN and a.supervisor_id == b.id

    # logged, but the page's "Last upload" still shows the real upload
    hist = admin_client.get(f"/api/employee-master/edit/{a.staff_no}").json()["history"]
    assert hist and hist[0]["changed"]["status"] == ["Confirmed", "Resigned"]
    assert admin_client.get("/api/employee-master").json()["lastImport"]["fileName"] == "Master Data.xlsx"

    # bad values are refused; nothing changed is a no-op
    assert admin_client.post(f"/api/employee-master/edit/{a.staff_no}", json={"values": {"status": "Gone"}}).status_code == 400
    assert admin_client.post(f"/api/employee-master/edit/{a.staff_no}", json={"values": {"supervisor_no": a.staff_no}}).status_code == 400
    assert admin_client.post(f"/api/employee-master/edit/{a.staff_no}", json={"values": {}}).json()["changed"] == {}


def test_who_is_in_the_appraisal():
    from app.services.employee_master import in_appraisal

    row = {"status": "Confirmed", "employment_type": "Permanent", "category": "Office", "job_position": "EXECUTIVE", "job_grade": "E1"}
    assert in_appraisal(row) and in_appraisal({**row, "status": "Probation", "employment_type": "Contract"})
    for out in ({"job_position": "CONSULTANT"}, {"job_grade": "CONSULTANT", "job_position": "GOVERNMENT LIAISON"},
                {"status": "Resigned"}, {"employment_type": "Interns"}, {"category": "Factory", "employment_type": "Contract"}):
        assert not in_appraisal({**row, **out})


def test_hr_adds_one_employee(admin_client, db):
    boss = pick_staff(db, 1)[0]
    assert upload(admin_client, "apply", xlsx([row_for(boss)])).status_code == 200
    dept = db.get(Department, boss.department_id)
    db.query(EmployeeMaster).filter_by(employee_no="009991").delete()
    db.query(User).filter_by(staff_no="009991").delete()
    db.commit()

    c = admin_client.get("/api/employee-master/new").json()
    assert "Resigned" not in c["statuses"] and dept.name in c["departments"] and boss.staff_no in {s["no"] for s in c["supervisors"]}

    good = {"full_name": " new   joiner ", "gender": "F", "department": dept.name, "status": "Probation", "job_position": "engineer",
            "employment_type": "Permanent", "category": "Office", "supervisor_no": boss.staff_no, "work_email": "New@Tamco.com.my",
            "date_joined": "2026-12-01", "in_appraisal": False, "hack": "x"}

    def add(no="9991", **change):
        return admin_client.post("/api/employee-master/new", json={"employeeNo": no, "values": {**good, **change}})

    for change, text in (({"no": "12345678"}, "6 digits"), ({"no": ""}, "6 digits"), ({"full_name": " "}, "Full Name"), ({"gender": ""}, "Gender"), ({"category": ""}, "Category"),
                         ({"department": ""}, "Department"), ({"department": "NO SUCH"}, "not in LDMS"), ({"status": "Resigned"}, "Confirmed or Probation"),
                         ({"supervisor_no": "009991"}, "own supervisor"), ({"work_email": "x"}, "valid email"), ({"no": boss.staff_no}, "already in the HR Master")):
        r = add(**change)
        assert r.status_code == 400 and text in r.json()["detail"], (change, r.text)
    assert db.get(EmployeeMaster, "009991") is None and db.query(User).filter_by(staff_no="009991").count() == 0

    r = add()
    assert r.status_code == 200, r.text
    assert r.json() == {"employeeNo": "009991", "fullName": "NEW JOINER", "inAppraisal": True, "newInLdms": True, "warnings": []}
    m, u = db.get(EmployeeMaster, "009991"), db.query(User).filter_by(staff_no="009991").one()
    assert m.job_position == "ENGINEER" and m.status == "Probation" and m.in_appraisal and m.work_email == "new@tamco.com.my"
    assert u.department_id == dept.id and u.supervisor_id == boss.id and u.password_is_default and u.gender.value == "FEMALE"
    h = admin_client.get("/api/employee-master/edit/009991").json()["history"]
    assert h[0]["changed"]["full_name"] == ["", "NEW JOINER"]
    assert admin_client.get("/api/employee-master").json()["lastImport"]["fileName"] == "Master Data.xlsx"
    assert "already in the HR Master: NEW JOINER" in add().json()["detail"]

    # The same appraisal rule as the upload, and things to check are pointed out.
    r = add(no="9992", job_grade="Consultant", supervisor_no="").json()
    assert r["inAppraisal"] is False and any("009991" in w for w in r["warnings"]) and any("No supervisor" in w for w in r["warnings"])


def test_adding_never_takes_over_someone_in_ldms(admin_client, db):
    a = pick_staff(db, 1)[0]
    db.query(EmployeeMaster).filter_by(employee_no=a.staff_no).delete()
    db.commit()
    values = {"full_name": "SOMEBODY ELSE", "gender": "M", "department": db.get(Department, a.department_id).name, "status": "Confirmed",
              "employment_type": "Permanent", "category": "Office"}
    name = a.staff_name
    r = admin_client.post("/api/employee-master/new", json={"employeeNo": a.staff_no, "values": values})
    assert r.status_code == 400 and name in r.json()["detail"]
    r = admin_client.post("/api/employee-master/new", json={"employeeNo": a.staff_no, "values": {**values, "full_name": name.lower()}})
    assert r.status_code == 200 and r.json()["newInLdms"] is False
    db.refresh(a)
    assert a.staff_name == name


def test_only_hr_adds_staff(client, staff_user):
    from tests.conftest import login_as

    login_as(client, staff_user)
    assert client.get("/api/employee-master/new").status_code == 403
    assert client.post("/api/employee-master/new", json={"employeeNo": "9993", "values": {}}).status_code == 403
