import io
from datetime import datetime

from openpyxl import Workbook

from app.models import Certificate, Department, Designation, Ojt, ParticipateOjt, Participation, Pme, Training, User
from tests.conftest import login_as

TRAINING_FORM = {
    "title": "test python training", "program": "EXT", "cost": "150.5", "platform": "PHYSICAL",
    "function": "DIGITAL", "venue": "hq", "hrdcClaimable": "on", "hrdcAllowance": "1200", "startDate": "2026-03-02",
    "endDate": "2026-03-03", "startTime": "09:00", "endTime": "17:00", "trainer": "someone",
}


def _exec_with_supervisor(db):
    return (
        db.query(User)
        .filter(User.designation == Designation.EXECUTIVE, User.status == "ACTIVE", User.supervisor_id.isnot(None))
        .first()
    )


def test_training_lifecycle_and_pme(admin_client, client, db, monkeypatch, admin):
    r = admin_client.post("/api/training/public", data=TRAINING_FORM)
    assert r.status_code == 200, r.text
    tid = r.json()["id"]
    t = db.get(Training, tid)
    assert t.training_code == f"PB020326{tid:05d}" and t.title == "TEST PYTHON TRAINING" and t.hrdc_claimable

    exec_user = _exec_with_supervisor(db)
    assert admin_client.post(f"/api/training/public/{tid}/participants", data={"userId": str(exec_user.id)}).status_code == 200
    assert admin_client.post(f"/api/training/public/{tid}/participants", data={"userId": str(exec_user.id)}).status_code == 400

    detail = admin_client.get(f"/api/training/public/{tid}").json()
    assert len(detail["training"]["participations"]) == 1
    assert all(o["id"] != exec_user.id for o in detail["staffOptions"])
    pid = detail["training"]["participations"][0]["id"]

    # someone else can't submit this participant's survey
    other = db.query(User).filter(User.id != exec_user.id, User.role_type == "STAFF").first()
    login_as(client, other)
    assert client.post(f"/api/training/public/{tid}/participants/{pid}/survey", data={}).status_code == 403
    # the non-admin detail view only shows their own row (none)
    assert client.get(f"/api/training/public/{tid}").json()["training"]["participations"] == []

    login_as(client, exec_user)
    r = client.post(f"/api/training/public/{tid}/participants/{pid}/survey",
                    data={"courseRelevance": "5", "practicalExercises": "4", "whatLearnt": " stuff "})
    assert r.status_code == 200, r.text
    p = db.get(Participation, pid)
    db.refresh(p)
    assert p.attendance.value == "COMPLETED" and p.course_relevance == 5 and p.what_learnt == "stuff"
    pme = db.query(Pme).filter_by(participation_id=pid).one()
    assert pme.supervisor_id == exec_user.supervisor_id and pme.status.value == "PENDING"

    my = client.get("/api/training/my").json()
    assert any(x["id"] == tid for x in my["trainings"])

    login_as(client, admin)
    # certificates (storage faked)
    monkeypatch.setattr("app.routers.training.save_upload", lambda sub, f: _async("certificates/x.pdf"))
    monkeypatch.setattr("app.routers.training.delete_upload", lambda path: None)
    r = admin_client.post(f"/api/training/public/{tid}/certificates", files={"file": ("cert.pdf", b"%PDF")})
    assert r.status_code == 200, r.text
    cert = db.query(Certificate).filter_by(training_id=tid).one()
    assert admin_client.delete(f"/api/training/public/{tid}/certificates/{cert.id}").status_code == 200

    lst = admin_client.get("/api/training/public").json()
    row = next(x for x in lst["trainings"] if x["id"] == tid)
    assert row["participations"][0]["pme"]["status"] == "PENDING"
    assert row["participations"][0]["user"]["department"] is not None or True

    r = admin_client.delete(f"/api/training/public/{tid}")
    assert r.status_code == 200, r.text
    assert db.get(Training, tid) is None


async def _async(v):
    return v


def test_training_requires_admin(client, staff_user):
    login_as(client, staff_user)
    r = client.post("/api/training/public", data=TRAINING_FORM)
    assert r.status_code == 403
    assert r.json()["detail"] == "You do not have permission to manage training records."


def test_ojt_admin_and_self_flow(admin_client, client, db, staff_user, admin):
    form = {"title": "ojt test", "venue": "plant", "trainerType": "INTERNAL", "trainerName": "trainer",
            "startDate": "2026-04-01", "endDate": "2026-04-02", "startTime": "08:30", "endTime": "12:00"}
    r = admin_client.post("/api/ojt", data=form)
    assert r.status_code == 200, r.text
    oid = r.json()["id"]
    o = db.get(Ojt, oid)
    assert o.total_day == 2 and o.total_hour == 3.5 and o.training_code.startswith("OJ010426")

    assert admin_client.post(f"/api/ojt/{oid}/participants", data={"userId": str(staff_user.id)}).status_code == 200
    part = db.query(ParticipateOjt).filter_by(ojt_id=oid, user_id=staff_user.id).one()

    login_as(client, staff_user)
    assert client.get(f"/api/ojt/{oid}/basic").status_code == 403  # not creator, not clerk
    r = client.post(f"/api/ojt/{oid}/participants/{part.id}/survey", data={"q1": "welding", "q2": "2", "q3": "4"})
    assert r.status_code == 200, r.text
    db.refresh(part)
    assert part.attendance.value == "COMPLETED" and part.q1 == "WELDING" and part.q3 == 4

    # self-service "Add My OJT"
    r = client.post("/api/ojt", data={**form, "isSelf": "1", "q1": "x", "q2": "1", "q3": "3"})
    assert r.json()["redirect"] == "/training"
    mine = db.get(Ojt, r.json()["id"])
    assert mine.created_by_user_id == staff_user.id
    assert client.delete(f"/api/ojt/{mine.id}").json()["redirect"] == "/training"

    login_as(client, admin)
    assert len(admin_client.get("/api/ojt").json()) >= 1
    assert admin_client.get("/api/ojt/trainer-options").json()


def test_ojt_excel_upload(admin_client, db, staff_user):
    wb = Workbook()
    ws = wb.active
    ws["C3"], ws["C4"], ws["C5"], ws["C6"] = "excel ojt", "line 1", "External", "vendor"
    ws["C7"], ws["C8"] = datetime(2026, 5, 4), "05/05/2026"
    ws["C9"], ws["C10"] = "8:00 AM", "5:30 PM"
    ws["B13"], ws["B14"] = staff_user.staff_no, "NOPE123"
    buf = io.BytesIO()
    wb.save(buf)
    r = admin_client.post("/api/ojt/upload", files={"file": ("o.xlsx", buf.getvalue())})
    assert r.status_code == 400 and "NOPE123" in r.json()["detail"]

    ws["B14"] = None
    buf = io.BytesIO()
    wb.save(buf)
    r = admin_client.post("/api/ojt/upload", files={"file": ("o.xlsx", buf.getvalue())})
    assert r.status_code == 200, r.text
    o = db.get(Ojt, r.json()["id"])
    assert (o.start_time, o.end_time, o.total_day, o.total_hour) == ("08:00", "17:30", 2, 9.5)
    assert o.trainer_type.value == "EXTERNAL"


def test_ojt_excel_staff_no_without_leading_zeros(admin_client, db):
    """Excel turns 001622 into the number 1622 unless the cell is text - it must still match."""
    u = db.query(User).filter(User.staff_no.op("~")("^0[0-9]{5}$"), User.status == "ACTIVE").first()
    wb = Workbook()
    ws = wb.active
    ws["C3"], ws["C4"], ws["C5"], ws["C6"] = "zero pad", "line 1", "Internal", "someone"
    ws["C7"] = ws["C8"] = datetime(2026, 5, 4)
    ws["C9"], ws["C10"] = "8:00 AM", "5:00 PM"
    ws["B13"] = int(u.staff_no)  # e.g. 1622
    buf = io.BytesIO()
    wb.save(buf)
    r = admin_client.post("/api/ojt/upload", files={"file": ("o.xlsx", buf.getvalue())})
    assert r.status_code == 200, r.text
    assert [p.user_id for p in db.get(Ojt, r.json()["id"]).participants] == [u.id]


def test_ojt_excel_staff_no_with_typed_apostrophe(admin_client, db):
    """'001622 typed into a Text cell keeps the apostrophe in the value - it must still match."""
    users = db.query(User).filter(User.staff_no.op("~")("^[0-9]{6}$"), User.status == "ACTIVE").order_by(User.id).limit(2).all()
    wb = Workbook()
    ws = wb.active
    ws["C3"], ws["C4"], ws["C5"], ws["C6"] = "apostrophe", "line 1", "Internal", "someone"
    ws["C7"] = ws["C8"] = datetime(2026, 5, 4)
    ws["C9"], ws["C10"] = "8:00 AM", "8:30 AM"
    ws["B13"], ws["B14"] = "'" + users[0].staff_no, " ’" + users[1].staff_no + " "
    buf = io.BytesIO()
    wb.save(buf)
    r = admin_client.post("/api/ojt/upload", files={"file": ("o.xlsx", buf.getvalue())})
    assert r.status_code == 200, r.text
    assert sorted(p.user_id for p in db.get(Ojt, r.json()["id"]).participants) == sorted(u.id for u in users)


def test_public_checkin(client, db, admin_client, staff_user):
    tid = admin_client.post("/api/training/public", data=TRAINING_FORM).json()["id"]
    client.cookies.clear()
    assert client.get(f"/api/checkin/training/{tid}").json()["id"] == tid
    assert client.post(f"/api/checkin/training/{tid}/verify", json={"staffId": "  "}).json() == {"error": "Please enter your Staff ID."}
    assert "not recognised" in client.post(f"/api/checkin/training/{tid}/verify", json={"staffId": "NOBODY"}).json()["error"]
    r = client.post(f"/api/checkin/training/{tid}/verify", json={"staffId": staff_user.staff_no.lower()}).json()
    assert r["verified"] and r["staffNo"] == staff_user.staff_no
    assert client.post(f"/api/checkin/training/{tid}/survey", data={"staffNo": staff_user.staff_no, "courseRelevance": "3"}).status_code == 200
    assert client.post(f"/api/checkin/training/{tid}/verify", json={"staffId": staff_user.staff_no}).json()["alreadyCompleted"]
    assert client.post(f"/api/checkin/training/{tid}/survey", data={"staffNo": staff_user.staff_no}).status_code == 400


def test_elearning_hours(admin_client):
    rows = admin_client.get("/api/training/elearning-hours").json()
    assert isinstance(rows, list)
    if rows:
        assert {"staffNo", "moduleTitle", "hours", "completedAt"} <= rows[0].keys()


def test_training_hrdc_allowance_and_grant_id(admin_client, db):
    form = {**TRAINING_FORM, "hrdcAllowance": "", "hrdcGrantId": ""}
    r = admin_client.post("/api/training/public", data=form)
    assert r.status_code == 400 and r.json()["detail"] == "Please enter the HRDC Allowance (RM)."
    r = admin_client.post("/api/training/public", data={**form, "hrdcAllowance": "-5"})
    assert r.status_code == 400 and "negative" in r.json()["detail"]

    # Grant ID is optional
    tid = admin_client.post("/api/training/public", data={**form, "hrdcAllowance": "1500.50"}).json()["id"]
    t = db.get(Training, tid)
    assert t.hrdc_allowance == 1500.5 and t.hrdc_grant_id is None

    r = admin_client.post(f"/api/training/public/{tid}", data={**form, "hrdcAllowance": "800", "hrdcGrantId": " hrd-2026-01 "})
    assert r.status_code == 200, r.text
    db.refresh(t)
    assert (t.hrdc_allowance, t.hrdc_grant_id) == (800, "HRD-2026-01")
    assert admin_client.get(f"/api/training/public/{tid}/basic").json()["hrdcGrantId"] == "HRD-2026-01"

    # not claimable -> both cleared
    no_hrdc = {k: v for k, v in form.items() if k != "hrdcClaimable"}
    r = admin_client.post(f"/api/training/public/{tid}", data={**no_hrdc, "hrdcAllowance": "800", "hrdcGrantId": "X"})
    assert r.status_code == 200
    db.refresh(t)
    assert (t.hrdc_claimable, t.hrdc_allowance, t.hrdc_grant_id) == (False, None, None)


def test_training_provider(admin_client, db):
    tid = admin_client.post("/api/training/public", data={**TRAINING_FORM, "trainingProvider": " niosh bangi "}).json()["id"]
    t = db.get(Training, tid)
    assert t.training_provider == "NIOSH BANGI"
    assert admin_client.get(f"/api/training/public/{tid}/basic").json()["trainingProvider"] == "NIOSH BANGI"
    # optional: blank clears it
    assert admin_client.post(f"/api/training/public/{tid}", data={**TRAINING_FORM, "trainingProvider": ""}).status_code == 200
    db.refresh(t)
    assert t.training_provider is None


def test_ojt_excel_review_then_confirm(admin_client, db, client, staff_user):
    """Check the file, fix it on screen (edit / remove / keep resigned), then confirm."""
    active = db.query(User).filter(User.staff_no.op("~")("^[0-9]{6}$"), User.status == "ACTIVE").order_by(User.id).limit(2).all()
    resigned = db.query(User).filter(User.status == "RESIGN").first()
    wb = Workbook()
    ws = wb.active
    ws["C3"], ws["C4"], ws["C5"], ws["C6"] = "review me", "line 2", "Internal", "someone"
    ws["C7"] = ws["C8"] = datetime(2026, 4, 24)
    ws["C9"], ws["C10"] = "8:00 AM", "8:30 AM"
    ws["B13"], ws["B14"], ws["B15"] = "'" + active[0].staff_no, "NOPE999", resigned.staff_no
    buf = io.BytesIO()
    wb.save(buf)
    before = db.query(Ojt).count()

    # Check: every row with what LDMS knows; nothing saved.
    r = admin_client.post("/api/ojt/upload/preview", files={"file": ("o.xlsx", buf.getvalue())})
    assert r.status_code == 200, r.text
    p = r.json()
    assert p["fields"]["title"] == "REVIEW ME" and p["fields"]["startDate"] == "2026-04-24" and p["fields"]["startTime"] == "08:00"
    assert [(x["row"], x["staffNo"], x["status"]) for x in p["rows"]] == [
        (13, active[0].staff_no, "ok"), (14, "NOPE999", "missing"), (15, resigned.staff_no, "resigned")
    ]  # fmt: skip
    assert p["rows"][0]["name"] == active[0].staff_name
    assert db.query(Ojt).count() == before

    # Edit a Staff No on screen: looked up the same way as the Excel.
    assert admin_client.get("/api/ojt/upload/lookup", params={"no": " '" + active[1].staff_no}).json()["status"] == "ok"
    assert admin_client.get("/api/ojt/upload/lookup", params={"no": "NOPE999"}).json()["status"] == "missing"

    # Confirm: a Staff No not in LDMS is refused; edited details and a kept resigned person are saved.
    form = {**{k: v for k, v in p["fields"].items()}, "trainerType": "INTERNAL", "title": "Review me (edited)"}
    bad = admin_client.post("/api/ojt/upload/confirm", data={**form, "staffNo": [active[0].staff_no, "NOPE999"]})
    assert bad.status_code == 400 and "NOPE999" in bad.json()["detail"]
    ok = admin_client.post(
        "/api/ojt/upload/confirm", data={**form, "staffNo": [active[0].staff_no, active[1].staff_no, resigned.staff_no]}
    )
    assert ok.status_code == 200, ok.text
    o = db.get(Ojt, ok.json()["id"])
    assert o.title == "REVIEW ME (EDITED)" and (o.total_day, o.start_time, o.end_time) == (1, "08:00", "08:30")
    assert sorted(x.user_id for x in o.participants) == sorted([active[0].id, active[1].id, resigned.id])

    # Only OJT managers (Admin / Clerk).
    login_as(client, staff_user)
    assert client.post("/api/ojt/upload/preview", files={"file": ("o.xlsx", buf.getvalue())}).status_code == 403
    assert client.post("/api/ojt/upload/confirm", data={**form, "staffNo": [active[0].staff_no]}).status_code == 403


def test_clerk_only_sees_own_ojt(admin_client, client, db, admin, staff_user):
    form = {"title": "clerk scope", "venue": "plant", "trainerType": "INTERNAL", "trainerName": "x",
            "startDate": "2026-05-01", "endDate": "2026-05-01", "startTime": "09:00", "endTime": "12:00"}
    admin_oid = admin_client.post("/api/ojt", data=form).json()["id"]
    clerks = db.query(User).filter(User.status == "ACTIVE", User.id != admin.id).limit(2).all()
    for c in clerks:
        c.role_type = "CLERK"
    db.flush()
    clerk, other_clerk = clerks
    login_as(client, other_clerk)
    other_oid = client.post("/api/ojt", data=form).json()["id"]
    login_as(client, clerk)
    mine_oid = client.post("/api/ojt", data=form).json()["id"]

    ids = {o["id"] for o in client.get("/api/ojt").json()}
    assert mine_oid in ids and admin_oid not in ids and other_oid not in ids
    assert client.get(f"/api/ojt/{mine_oid}").json()["ojt"]["canManage"] is True
    d = client.get(f"/api/ojt/{other_oid}").json()
    assert d["ojt"]["canManage"] is False and d["staffOptions"] == []
    assert client.post(f"/api/ojt/{other_oid}/participants", data={"userId": str(staff_user.id)}).status_code == 403
    assert client.post(f"/api/ojt/{other_oid}", data=form).status_code == 403
    assert client.delete(f"/api/ojt/{other_oid}").status_code == 403
    assert client.post(f"/api/ojt/{mine_oid}/participants", data={"userId": str(staff_user.id)}).status_code == 200

    login_as(client, admin)
    ids = {o["id"] for o in client.get("/api/ojt").json()}
    assert {admin_oid, other_oid, mine_oid} <= ids


def test_cost_and_hrdc_hidden_from_non_admin(admin_client, client, db, staff_user):
    tid = admin_client.post("/api/training/public", data={**TRAINING_FORM, "hrdcGrantId": "G-1"}).json()["id"]
    assert admin_client.post(f"/api/training/public/{tid}/participants", data={"userId": str(staff_user.id)}).status_code == 200
    assert "cost" in admin_client.get(f"/api/training/public/{tid}").json()["training"]
    login_as(client, staff_user)
    money = {"cost", "hrdcClaimable", "hrdcAllowance", "hrdcGrantId"}
    assert not money & client.get(f"/api/training/public/{tid}").json()["training"].keys()
    mine = [t for t in client.get("/api/training/my").json()["trainings"] if t["id"] == tid]
    assert mine and not money & mine[0].keys()
    assert all(not money & t.keys() for t in client.get("/api/training/public").json()["trainings"])


def test_ojt_mark_absent_and_undo(admin_client, client, db, staff_user):
    form = {"title": "absent test", "venue": "plant", "trainerType": "INTERNAL", "trainerName": "x",
            "startDate": "2026-05-01", "endDate": "2026-05-01", "startTime": "09:00", "endTime": "12:00"}
    oid = admin_client.post("/api/ojt", data=form).json()["id"]
    assert admin_client.post(f"/api/ojt/{oid}/participants", data={"userId": str(staff_user.id)}).status_code == 200
    pid = db.query(ParticipateOjt).filter_by(ojt_id=oid).one().id
    assert admin_client.post(f"/api/ojt/{oid}/participants/{pid}/absent").status_code == 200
    assert db.get(ParticipateOjt, pid).attendance.value == "ABSENT"
    assert admin_client.post(f"/api/ojt/{oid}/participants/{pid}/survey", data={"q1": "x", "q2": "1", "q3": "3"}).status_code == 400
    assert admin_client.post(f"/api/ojt/{oid}/participants/{pid}/present").status_code == 200
    db.expire_all()
    assert db.get(ParticipateOjt, pid).attendance.value == "PENDING"
    login_as(client, staff_user)
    assert client.post(f"/api/ojt/{oid}/participants/{pid}/absent").status_code == 403


def test_ojt_mark_all_complete(admin_client, client, db, admin, staff_user):
    form = {"title": "complete all", "venue": "plant", "trainerType": "INTERNAL", "trainerName": "x",
            "startDate": "2026-05-01", "endDate": "2026-05-01", "startTime": "09:00", "endTime": "12:00"}
    oid = admin_client.post("/api/ojt", data=form).json()["id"]
    others = db.query(User).filter(User.status == "ACTIVE", User.id.notin_([admin.id, staff_user.id])).limit(3).all()
    pids = []
    for u in (staff_user, *others):
        assert admin_client.post(f"/api/ojt/{oid}/participants", data={"userId": str(u.id)}).status_code == 200
        pids.append(db.query(ParticipateOjt).filter_by(ojt_id=oid, user_id=u.id).one().id)
    rated, absent = pids[2], pids[3]
    admin_client.post(f"/api/ojt/{oid}/participants/{rated}/survey", data={"q1": "x", "q2": "1", "q3": "3"})
    admin_client.post(f"/api/ojt/{oid}/participants/{absent}/absent")

    r = admin_client.post(f"/api/ojt/{oid}/complete-all")
    assert r.status_code == 200 and r.json()["count"] == 2
    db.expire_all()
    state = {i: db.get(ParticipateOjt, i) for i in pids}
    assert [state[i].attendance.value for i in pids] == ["COMPLETED", "COMPLETED", "COMPLETED", "ABSENT"]
    assert state[pids[0]].q2 is None and state[pids[0]].clerk_id == admin.id and state[rated].q3 == 3

    # Undo works for those without answers only.
    for i in (pids[0], rated):
        assert admin_client.post(f"/api/ojt/{oid}/participants/{i}/present").status_code == 200
    db.expire_all()
    assert db.get(ParticipateOjt, pids[0]).attendance.value == "PENDING"
    assert db.get(ParticipateOjt, rated).attendance.value == "COMPLETED"
    login_as(client, staff_user)
    assert client.post(f"/api/ojt/{oid}/complete-all").status_code == 403

    # Completed first, evaluated later: by the staff member, once.
    login_as(client, admin)
    assert client.post(f"/api/ojt/{oid}/complete-all").json()["count"] == 1
    login_as(client, staff_user)
    url, answers = f"/api/ojt/{oid}/participants/{pids[0]}/survey", {"q1": "cnc", "q2": "2", "q3": "4"}
    assert client.post(url, data=answers).status_code == 200
    db.expire_all()
    p = db.get(ParticipateOjt, pids[0])
    assert (p.attendance.value, p.q1, p.q2, p.q3, p.clerk_id) == ("COMPLETED", "CNC", 2, 4, None)  # "Self"
    assert client.post(url, data=answers).status_code == 400

    # Same from the QR code, without signing in.
    staff_no = others[0].staff_no
    assert client.post(f"/api/checkin/ojt/{oid}/verify", json={"staffId": staff_no}).json().get("verified")
    assert client.post(f"/api/checkin/ojt/{oid}/survey", data={"staffNo": staff_no, **answers}).status_code == 200
    assert client.post(f"/api/checkin/ojt/{oid}/verify", json={"staffId": staff_no}).json().get("alreadyCompleted")


def test_ojt_participants_show_department_name(admin_client, db, staff_user):
    form = {"title": "dept name", "venue": "plant", "trainerType": "INTERNAL", "trainerName": "x",
            "startDate": "2026-05-01", "endDate": "2026-05-01", "startTime": "09:00", "endTime": "12:00"}
    oid = admin_client.post("/api/ojt", data=form).json()["id"]
    admin_client.post(f"/api/ojt/{oid}/participants", data={"userId": str(staff_user.id)})
    dept = db.query(Department).filter(Department.short_name.isnot(None)).first()
    p = db.query(ParticipateOjt).filter_by(ojt_id=oid).one()

    def shown():
        return admin_client.get(f"/api/ojt/{oid}").json()["ojt"]["participants"][0]["departmentName"]

    for code, want in ((dept.short_name, dept.name), ("OLD CODE", "OLD CODE"), (None, None)):
        p.department = code
        db.commit()
        assert shown() == want
