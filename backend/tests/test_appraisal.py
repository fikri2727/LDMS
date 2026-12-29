"""Performance Appraisal. Tables are created inside the test transaction and everything is rolled back.

A small test company replaces the HR Master for each test:
CEO <- HOD <- APPRAISER <- STAFF, plus two managers (peers) and an intern (not appraised).
"""

import io

import pytest
from fastapi.testclient import TestClient
from openpyxl import load_workbook

from app.main import app
from app.models import (
    Appraisal,
    AppraisalCycle,
    AppraisalEvent,
    AppraisalPeer,
    Designation,
    EmployeeMaster,
    Gender,
    RoleType,
    User,
)
from app.routers.appraisal import normalize
from app.services.appraisal import Directory, action_checks, compute_score, rating_for, today_my
from tests.conftest import login_as

CEO, HOD, APR, STF, MG1, MG2, INT = "T90001", "T90002", "T90003", "T90004", "T90005", "T90006", "T90007"


@pytest.fixture(autouse=True)
def tables(db):
    conn = db.connection()
    for m in (AppraisalCycle, Appraisal, AppraisalEvent, AppraisalPeer):
        m.__table__.create(conn, checkfirst=True)


@pytest.fixture
def company(db):
    # Start from a clean slate inside the test transaction (rolled back afterwards, real data untouched).
    for m in (AppraisalPeer, AppraisalEvent, Appraisal, AppraisalCycle, EmployeeMaster):
        db.query(m).delete()
    people = [
        (CEO, "TEST CEO", "CHIEF EXECUTIVE OFFICER", "M4", None, True),
        (HOD, "TEST HOD", "GENERAL MANAGER", "M3", CEO, True),
        (APR, "TEST APPRAISER", "SENIOR EXECUTIVE", "E2", HOD, True),
        (STF, "TEST STAFF", "EXECUTIVE", "E1", APR, True),
        (MG1, "TEST MANAGER ONE", "MANAGER", "M1", HOD, True),
        (MG2, "TEST MANAGER TWO", "ASSISTANT MANAGER", "M1A", HOD, True),
        (INT, "TEST INTERN", "INTERN", "", APR, False),
    ]
    users = {}
    for no, name, pos, grade, sup, appraised in people:
        db.add(EmployeeMaster(employee_no=no, full_name=name, job_position=pos, job_grade=grade, supervisor_no=sup,
                              status="Confirmed", department="T01 - TEST", in_appraisal=appraised))
        u = User(staff_no=no, staff_name=name, password="x", gender=Gender.MALE, designation=Designation.EXECUTIVE,
                 role_type=RoleType.STAFF)
        db.add(u)
        users[no] = u
    db.add(AppraisalCycle(year=2026, status="OPEN"))
    db.commit()
    return users


def as_(users, no) -> TestClient:
    return login_as(TestClient(app), users[no])


def complete_form() -> dict:
    goals = [{"goal": f"Goal {i}", "objective": f"Objective {i}", "result": "Done", "weight": 20, "eval": "ON"} for i in range(5)]
    dev = [{"goal": "Learn SQL", "objective": "Pass the course", "result": "", "eval": None}]
    return {"goals": goals, "devGoals": dev, "behav": [{"rating": "S", "goals": "1, 2"} for _ in range(5)],
            "next": {"h1": "Plan", "h2": ""}, "comments": {"appraisee": "Thanks", "appraiser": "HACK"}}


# ---------- scoring (same cases as the prototype / Excel v1.1) ----------

EVEN, ALL_ON, ALL_S = [20] * 5, ["ON"] * 5, ["S"] * 5


def g(w, e):
    return [{"weight": a, "eval": b} for a, b in zip(w, e, strict=True)]


@pytest.mark.parametrize(
    ("goals", "behav", "expect"),
    [
        (g(EVEN, ["EX"] * 5), ALL_S, {"weightTotal": 100, "weightOk": True, "goalsScore": 100, "goalsPart": 60, "behavScore": 100, "behavPart": 40, "total": 100, "rating": 5}),
        (g(EVEN, ALL_ON), ALL_S, {"goalsScore": 75, "goalsPart": 45, "total": 85, "rating": 4}),
        (g([30, 25, 20, 15, 10], ["EX", "ON", "PA", "BE", "ON"]), ALL_S, {"weightOk": True, "goalsScore": 71, "goalsPart": 42.6, "total": 82.6, "rating": 4}),
        (g([40, 30, 30, None, None], ["ON", "ON", "ON", None, None]), ALL_S, {"weightOk": True, "goalsScore": 75, "total": 85}),
        (g([30, 30, 30, None, None], ["ON", "ON", "ON", None, None]), ALL_S, {"weightOk": False, "total": 80.5, "rating": 4}),
        (g(EVEN, ["ON", "ON", "ON", "ON", None]), ALL_S, {"goalsScore": 60}),
        (g(EVEN, ALL_ON), ["D"] * 5, {"behavCount": 5, "behavComplete": True, "behavScore": 0, "behavPart": 0, "total": 45}),
        (g(EVEN, ALL_ON), ["D", "S", "D", "D", "D"], {"behavScore": 20, "behavPart": 8, "total": 53}),
        (g(EVEN, ALL_ON), ["S", "S", "S", "D", "D"], {"behavScore": 60, "behavPart": 24, "total": 69}),
        (g(EVEN, ALL_ON), ["S", "S", "S", "S", None], {"behavCount": 4, "behavComplete": False, "behavUsed": 0}),
        (g([50, 25, 25, None, None], ["BE", "ON", "ON", None, None]), ALL_S, {"goalsScore": 50, "total": 70, "rating": 4}),
    ],
)
def test_scoring_matches_excel(goals, behav, expect):
    r = compute_score(goals, behav)
    for k, want in expect.items():
        got = r["rating"]["n"] if k == "rating" else r[k]
        assert got == pytest.approx(want) if isinstance(want, (int, float)) and not isinstance(want, bool) else got == want, k


@pytest.mark.parametrize(("score", "n"), [(100, 5), (90, 5), (89.99, 4), (70, 4), (69.99, 3), (50, 3), (49.99, 2), (30, 2), (29.99, 1), (0, 1)])
def test_rating_bands(score, n):
    assert rating_for(score)["n"] == n


# ---------- staff from the HR Master ----------


def test_directory_head_of_division(db, company):
    d = Directory(db)
    assert d.get(STF).sup == APR and d.get(STF).hod == HOD
    assert d.get(HOD).hod == CEO  # reports straight to the CEO
    assert d.get(MG1).manager and not d.get(STF).manager
    assert not d.get(INT).appraisee and not d.get(CEO).appraisee


def test_home_lists(db, company):
    h = as_(company, APR).get("/api/appraisal/home").json()
    assert h["cycle"]["year"] == 2026 and h["mine"]["status"] == "none"
    assert [r["no"] for r in h["team"]] == [STF]  # the intern is not appraised
    assert {r["no"] for r in as_(company, HOD).get("/api/appraisal/home").json()["division"]} == {APR, STF, MG1, MG2}
    assert as_(company, INT).get("/api/appraisal/home").json()["mine"]["none"] is True


# ---------- the workflow ----------


def test_full_workflow(db, company):
    staff, apr, hod = as_(company, STF), as_(company, APR), as_(company, HOD)

    # Nobody else can start it; strangers can't open it.
    assert apr.put(f"/api/appraisal/form/{STF}", json={"data": complete_form()}).status_code == 403
    assert as_(company, MG1).get(f"/api/appraisal/form/{STF}").status_code == 403

    # The appraisee fills it in. The appraiser's comment in the same request is ignored.
    assert staff.put(f"/api/appraisal/form/{STF}", json={"data": complete_form()}).status_code == 200
    a = db.query(Appraisal).one()
    assert a.data["comments"]["appraiser"] == "" and a.data["comments"]["appraisee"] == "Thanks"

    # Peers can be chosen after sending.
    assert staff.post(f"/api/appraisal/form/{STF}/action", json={"action": "submit"}).status_code == 200
    assert staff.put("/api/appraisal/peers", json={"peers": [MG1, MG2, STF, "NOPE"]}).json()["count"] == 2
    db.expire_all()
    assert a.status == "appraiser" and a.data["goals"][0]["selfEval"] == "ON"

    # Now the appraisee can't change it; the appraiser can.
    assert staff.put(f"/api/appraisal/form/{STF}", json={"data": complete_form()}).status_code == 403
    form = complete_form()
    form["goals"][0]["eval"] = "EX"
    form["comments"] = {"appraiser": "Good year", "appraisee": "CHANGED BY APPRAISER", "hod": "NOT THE HOD"}
    assert apr.put(f"/api/appraisal/form/{STF}", json={"data": form}).status_code == 200
    db.expire_all()
    assert a.data["comments"] == {"appraiser": "Good year", "appraisee": "Thanks", "hod": ""}

    # Development plans are needed before the Head of Division.
    r = apr.post(f"/api/appraisal/form/{STF}/action", json={"action": "toHod"})
    assert r.status_code == 400 and "Write the development plans in Part V." in r.json()["detail"]["errors"]
    form["dev"] = {"summary": "Strong", "plans": "Course"}
    assert apr.post(f"/api/appraisal/form/{STF}/action", json={"action": "toHod", "data": form}).status_code == 200

    # Head of Division: sending back needs a note.
    assert hod.post(f"/api/appraisal/form/{STF}/action", json={"action": "hodBack"}).status_code == 400
    # The appraisee may still add a comment while it is with the Head of Division.
    assert staff.put(f"/api/appraisal/form/{STF}", json={"data": {"comments": {"appraisee": "Agreed"}}}).status_code == 200
    form["dates"] = {"planning": "2020-01-05", "review": "2020-12-01"}  # dates are automatic: ignored
    form["behav"][4]["rating"] = "D"
    form["comments"]["hod"] = "Well done"
    assert hod.post(f"/api/appraisal/form/{STF}/action", json={"action": "approve", "data": form}).status_code == 200
    db.expire_all()
    assert a.status == "done" and (a.handled["appraiser"], a.handled["hod"], a.handled["emp"]["pos"]) == (APR, HOD, "EXECUTIVE") and a.approved_at
    assert a.data["comments"]["appraisee"] == "Agreed" and a.data["comments"]["hod"] == "Well done"
    assert a.data["dates"] == {"planning": today_my(), "review": today_my()}
    assert a.score_total == pytest.approx(compute_score(a.data["goals"], [b["rating"] for b in a.data["behav"]])["total"])
    assert db.query(AppraisalEvent).filter_by(appraisal_id=a.id).order_by(AppraisalEvent.id).all()[-1].verb.startswith("changed some ratings")

    # Locked once approved, for everyone.
    for c in (staff, apr, hod):
        assert c.put(f"/api/appraisal/form/{STF}", json={"data": form}).status_code == 403
    f = staff.get(f"/api/appraisal/form/{STF}").json()
    assert f["status"] == "done" and f["canReport"] and f["editable"] == []


def test_minimum_goals():
    """4 goals at every step; a development goal only when the staff member first sends it."""
    ok = normalize(complete_form()) | {"dev": {"summary": "x", "plans": ""}}
    assert action_checks("submit", ok) == []
    no_dev = {**ok, "devGoals": [{"goal": " ", "objective": "", "result": "", "eval": None}]}
    assert action_checks("submit", no_dev) == ["Write a minimum of 1 development goal."]
    assert action_checks("toHod", no_dev) == action_checks("approve", no_dev) == []

    def with_goals(weights):
        goals = [{**g, "weight": w, "goal": g["goal"] if w else "", "eval": "ON"} for g, w in zip(ok["goals"], weights)]
        return {**ok, "goals": goals}

    assert action_checks("submit", with_goals([25, 25, 25, 25, None])) == []
    three = with_goals([40, 30, 30, None, None])
    assert action_checks("submit", three) == ["Write a minimum of 4 performance goals (you have 3)."]
    assert action_checks("toHod", three) == ["Give a minimum of 4 goals a weight."]
    assert action_checks("approve", three) == ["A minimum of 4 goals need a weight."]


def test_peer_feedback(db, company):
    staff, mg1 = as_(company, STF), as_(company, MG1)
    staff.put("/api/appraisal/peers", json={"peers": [MG1]})
    assert as_(company, MG2).get(f"/api/appraisal/peer-form/{STF}").status_code == 404
    req = mg1.get("/api/appraisal/home").json()["peerRequests"]
    assert req == [{"no": STF, "name": "TEST STAFF", "pos": "EXECUTIVE", "dept": "T01 - TEST", "done": False}]
    r = mg1.post(f"/api/appraisal/peer-form/{STF}", json={"answers": {"q1": "often", "q5": "nonsense"}})
    assert r.status_code == 400 and "Answer question 5." in r.json()["detail"]["errors"]
    answers = {"q1": "often", "q2": "almost", "q3": "often", "q4": "almost", "q5": "meet", "q6": "Start: x"}
    assert mg1.post(f"/api/appraisal/peer-form/{STF}", json={"answers": answers}).status_code == 200
    staff.put(f"/api/appraisal/form/{STF}", json={"data": {"next": {"h1": "x"}}})
    peers = staff.get(f"/api/appraisal/form/{STF}").json()["peers"]
    assert peers[0]["answered"] and peers[0]["answers"]["q5"] == "meet"


def test_hr_admin_export_and_reopen(db, company):
    assert as_(company, STF).get("/api/appraisal/admin").status_code == 403
    company[HOD].hr_master = True  # HR Master access = appraisal HR admin
    db.commit()
    hr = as_(company, HOD)
    body = hr.get("/api/appraisal/admin").json()
    assert {r["no"] for r in body["rows"]} == {HOD, APR, STF, MG1, MG2}
    r = hr.get("/api/appraisal/admin/export")
    assert r.status_code == 200
    wb = load_workbook(io.BytesIO(r.content))
    assert wb.sheetnames == ["Appraisals", "Peer feedback"] and wb["Appraisals"].max_row == 6

    # Reopen: only a completed one, and a reason is needed.
    a = Appraisal(cycle_id=db.query(AppraisalCycle).one().id, employee_no=STF, type="Annual Review", status="done",
                  data={}, handled={"appraiser": APR, "hod": HOD})
    db.add(a)
    db.commit()
    assert hr.post(f"/api/appraisal/form/{STF}/reopen", json={"note": ""}).status_code == 400
    assert hr.post(f"/api/appraisal/form/{STF}/reopen", json={"note": "Wrong rating"}).status_code == 200
    db.expire_all()
    assert a.status == "hod" and "hod" not in a.handled


def test_hr_reset_wipes_answers_and_peer_feedback(db, company):
    company[HOD].hr_master = True
    db.commit()
    hr, staff, mg1 = as_(company, HOD), as_(company, STF), as_(company, MG1)
    assert hr.post(f"/api/appraisal/form/{STF}/reset", json={"note": "x"}).status_code == 400  # not started
    staff.put(f"/api/appraisal/form/{STF}", json={"data": {"next": {"h1": "my plan"}}})
    staff.put("/api/appraisal/peers", json={"peers": [MG1]})
    answers = {"q1": "often", "q2": "almost", "q3": "often", "q4": "almost", "q5": "meet", "q6": "Start: x"}
    assert mg1.post(f"/api/appraisal/peer-form/{STF}", json={"answers": answers}).status_code == 200
    assert staff.post(f"/api/appraisal/form/{STF}/reset", json={"note": "x"}).status_code == 403  # HR only
    assert hr.post(f"/api/appraisal/form/{STF}/reset", json={"note": ""}).status_code == 400  # reason needed
    assert hr.post(f"/api/appraisal/form/{STF}/reset", json={"note": "Wrong person filled it in"}).status_code == 200
    form = staff.get(f"/api/appraisal/form/{STF}").json()
    assert form["status"] == "draft" and form["data"]["next"]["h1"] == "" and form["peers"] == []
    assert form["history"][-1]["note"] == "Wrong person filled it in"
    assert db.query(AppraisalPeer).filter_by(employee_no=STF).count() == 0


def test_closed_cycle_is_read_only(db, company):
    company[HOD].hr_master = True
    db.commit()
    hr = as_(company, HOD)
    assert hr.post("/api/appraisal/admin/cycle/close").status_code == 200
    r = as_(company, STF).put(f"/api/appraisal/form/{STF}", json={"data": complete_form()})
    assert r.status_code == 400 and "closed" in r.json()["detail"]
    assert hr.post("/api/appraisal/admin/cycle", json={"year": 2027}).status_code == 200
    assert as_(company, STF).get("/api/appraisal/home").json()["cycle"]["year"] == 2027


def test_past_years_stay_readable(db, company):
    """2026 done, 2027 opened, then staff resign or change job: the 2026 records and report stay as they were."""
    company[HOD].hr_master = True
    hr, staff = as_(company, HOD), as_(company, STF)
    c26 = db.query(AppraisalCycle).one()
    emp = {"name": "TEST STAFF", "pos": "EXECUTIVE", "grade": "E1", "dept": "T01 - TEST", "sec": "", "loc": ""}
    for no in (STF, MG1):
        db.add(Appraisal(cycle_id=c26.id, employee_no=no, type="Annual Review", status="done", data=complete_form(),
                         handled={"appraiser": APR, "hod": HOD, **({"emp": emp} if no == STF else {})}))
    db.commit()
    assert staff.get("/api/appraisal/home").json()["past"] == []
    assert hr.post("/api/appraisal/admin/cycle", json={"year": 2027}).status_code == 200
    db.get(EmployeeMaster, MG1).status = "Resigned"
    db.get(EmployeeMaster, APR).status = "Resigned"
    db.get(EmployeeMaster, STF).job_position = "SENIOR EXECUTIVE"
    db.get(EmployeeMaster, STF).supervisor_no = HOD
    db.commit()

    # Staff: their own 2026, to read.
    h = staff.get("/api/appraisal/home").json()
    assert h["cycle"]["year"] == 2027 and [(r["year"], r["status"], r["canReport"]) for r in h["past"]] == [(2026, "done", True)]
    f = staff.get(f"/api/appraisal/form/{STF}", params={"year": 2026}).json()
    assert f["emp"]["pos"] == "EXECUTIVE" and f["editable"] == [] and f["appraiser"]["name"] == "TEST APPRAISER"
    assert staff.get(f"/api/appraisal/form/{STF}").json()["emp"]["pos"] == "SENIOR EXECUTIVE"  # 2027
    assert staff.get(f"/api/appraisal/form/{MG1}", params={"year": 2026}).status_code == 403
    assert staff.get(f"/api/appraisal/form/{STF}", params={"year": 2020}).status_code == 404

    # A page left open since 2026 can't save into 2027.
    r = staff.put(f"/api/appraisal/form/{STF}", params={"year": 2026}, json={"data": complete_form()})
    assert r.status_code == 400 and "closed" in r.json()["detail"]
    assert db.query(Appraisal).filter(Appraisal.cycle_id != c26.id).count() == 0

    # HR: 2026 has only the people appraised then, the resigned one included; 2027 has today's staff.
    o = hr.get("/api/appraisal/admin", params={"year": 2026}).json()
    assert {r["no"] for r in o["rows"]} == {STF, MG1} and o["cycle"]["year"] == 2026 and o["current"]["year"] == 2027
    assert [c["year"] for c in o["cycles"]] == [2027, 2026]
    assert MG1 not in {r["no"] for r in hr.get("/api/appraisal/admin").json()["rows"]}
    assert hr.get(f"/api/appraisal/form/{MG1}", params={"year": 2026}).json()["canReport"] is True
    assert hr.get(f"/api/appraisal/form/{APR}", params={"year": 2026}).status_code == 404  # had none
    ws = load_workbook(io.BytesIO(hr.get("/api/appraisal/admin/export", params={"year": 2026}).content))["Appraisals"]
    assert [(r[0], r[2], r[8], r[10]) for r in ws.iter_rows(min_row=2, values_only=True)] == [
        (MG1, "MANAGER", 2026, "TEST APPRAISER"), (STF, "EXECUTIVE", 2026, "TEST APPRAISER")]


def test_resigned_after_approval_stays_in_the_open_year(db, company):
    company[HOD].hr_master = True
    cid = db.query(AppraisalCycle).one().id
    for no, st in ((STF, "done"), (MG1, "draft")):
        db.add(Appraisal(cycle_id=cid, employee_no=no, type="Annual Review", status=st, data=complete_form(), handled={}))
        db.get(EmployeeMaster, no).status = "Resigned"
    db.commit()
    hr = as_(company, HOD)
    assert {r["no"] for r in hr.get("/api/appraisal/admin").json()["rows"]} == {HOD, APR, MG2, STF}
    assert hr.get(f"/api/appraisal/form/{STF}").status_code == 200
    assert hr.get(f"/api/appraisal/form/{MG1}").status_code == 404


def test_closing_a_year_stays_on_that_year(db, company):
    company[HOD].hr_master = True
    db.add(AppraisalCycle(year=2027, status="CLOSED"))  # opened by mistake once, never used
    db.commit()
    hr = as_(company, HOD)
    assert hr.post("/api/appraisal/admin/cycle/close").status_code == 200
    assert as_(company, STF).get("/api/appraisal/home").json()["cycle"] | {"id": 0} == {"id": 0, "year": 2026, "status": "CLOSED", "open": False}
    hr.post("/api/appraisal/admin/cycle", json={"year": 2027})
    hr.post("/api/appraisal/admin/cycle/close")
    assert hr.get("/api/appraisal/admin").json()["cycle"]["year"] == 2027


# ---------- probation ----------


@pytest.fixture
def on_probation(db, company):
    db.get(EmployeeMaster, STF).status = "Probation"
    db.commit()
    return company


P = {"kind": "probation"}


def test_probation_follows_the_yearly_steps(db, on_probation):
    on_probation[MG1].hr_master = True
    db.commit()
    staff, apr, hod, hr = (as_(on_probation, n) for n in (STF, APR, HOD, MG1))
    url = f"/api/appraisal/form/{STF}"
    # Probation staff have the probation appraisal, not the yearly one; it needs no open cycle.
    db.query(AppraisalCycle).update({"status": "CLOSED"})
    db.commit()
    h = staff.get("/api/appraisal/home").json()
    assert h["mine"]["none"] is True and h["probation"]["mine"]["turn"] and h["cycle"]["year"] == 2026
    assert staff.get(url).status_code == 404 and staff.get(url, params=P).json()["type"] == "Probation"
    assert as_(on_probation, MG2).get(f"/api/appraisal/form/{MG2}", params=P).status_code == 404  # confirmed staff
    assert as_(on_probation, MG2).get(url, params=P).status_code == 403
    assert apr.put(url, params=P, json={"data": complete_form()}).status_code == 403  # only the staff member starts it

    # 1. Staff: the form, and peers.
    assert staff.put(url, params=P, json={"data": complete_form()}).status_code == 200
    assert staff.put("/api/appraisal/peers", params=P, json={"peers": [MG1, MG2]}).json()["count"] == 2
    assert staff.put("/api/appraisal/peers", json={"peers": [MG1]}).status_code == 400  # the yearly cycle is closed
    assert [x["no"] for x in hr.get("/api/appraisal/home").json()["probation"]["peerRequests"]] == [STF]
    answers = {"q1": "often", "q2": "almost", "q3": "often", "q4": "almost", "q5": "meet", "q6": "Start: x"}
    assert hr.get(f"/api/appraisal/peer-form/{STF}", params=P).json()["cycle"]["open"]
    assert hr.post(f"/api/appraisal/peer-form/{STF}", params=P, json={"answers": answers}).status_code == 200
    assert staff.post(f"{url}/action", params=P, json={"action": "submit"}).status_code == 200

    # 2. Supervisor. The Head of Division can't act yet.
    assert hod.post(f"{url}/action", params=P, json={"action": "approve"}).status_code == 403
    assert not hod.get(url, params=P).json()["myTurn"]
    assert {x["id"] for x in apr.get(url, params=P).json()["actions"]} == {"toHod", "backToAppraisee"}
    form = {**complete_form(), "dev": {"summary": "Good", "plans": "Course"}}
    assert apr.post(f"{url}/action", params=P, json={"action": "toHod", "data": form}).status_code == 200

    # 3. Head of Division approves.
    row = hod.get("/api/appraisal/home").json()["probation"]["staff"][0]
    assert row["no"] == STF and row["status"] == "hod" and row["turn"]
    assert hod.post(f"{url}/action", params=P, json={"action": "approve"}).status_code == 200
    db.expire_all()
    a = db.query(Appraisal).one()
    assert a.status == "done" and (a.handled["appraiser"], a.handled["hod"], a.handled["emp"]["pos"]) == (APR, HOD, "EXECUTIVE") and a.approved_at and a.score_total == 85
    f = staff.get(url, params=P).json()
    assert f["canReport"] and sum(x["answered"] for x in f["peers"]) == 1
    assert db.get(EmployeeMaster, STF).status == "Probation"  # HR confirms the person in HR Master

    # HR: separate list and export; opening or closing a year leaves probation alone.
    body = hr.get("/api/appraisal/admin", params=P).json()
    assert [r["no"] for r in body["rows"]] == [STF] and [c["year"] for c in body["cycles"]] == [2026]
    assert STF not in {r["no"] for r in hr.get("/api/appraisal/admin").json()["rows"]}
    wb = load_workbook(io.BytesIO(hr.get("/api/appraisal/admin/export", params=P).content))
    assert wb.sheetnames == ["Appraisals", "Peer feedback"] and wb["Appraisals"].max_row == 2
    hr.post("/api/appraisal/admin/cycle", json={"year": 2027})
    hr.post("/api/appraisal/admin/cycle/close")
    assert hr.post(f"{url}/reopen", params=P, json={"note": "Wrong rating"}).status_code == 200
    assert hod.get(url, params=P).json()["myTurn"]
    assert hod.post(f"{url}/action", params=P, json={"action": "approve"}).status_code == 200

    # After confirmation the finished probation appraisal stays, and the yearly one opens up.
    db.get(EmployeeMaster, STF).status = "Confirmed"
    db.commit()
    h = staff.get("/api/appraisal/home").json()
    assert h["probation"]["mine"]["status"] == "done" and h["mine"]["status"] == "none"


def test_probation_reset(db, on_probation):
    on_probation[MG1].hr_master = True
    db.commit()
    staff, hr = as_(on_probation, STF), as_(on_probation, MG1)
    url = f"/api/appraisal/form/{STF}"
    staff.put("/api/appraisal/peers", params=P, json={"peers": [MG1, MG2]})
    assert staff.post(f"{url}/action", params=P, json={"action": "submit", "data": complete_form()}).status_code == 200
    assert hr.post(f"{url}/reset", params=P, json={"note": "Start again"}).status_code == 200
    f = staff.get(url, params=P).json()
    assert f["status"] == "draft" and f["type"] == "Probation" and f["myTurn"] and f["peers"] == []


def test_dates_fill_in_by_themselves(db, on_probation):
    staff, apr = as_(on_probation, STF), as_(on_probation, APR)
    url = f"/api/appraisal/form/{STF}"
    dates = lambda: staff.get(url, params=P).json()["data"]["dates"]
    assert dates() == {"planning": "", "review": ""}
    typed = {"planning": "2020-01-01", "review": "2020-01-02"}
    staff.put(url, params=P, json={"data": {**complete_form(), "dates": typed}})
    assert dates() == {"planning": today_my(), "review": ""}
    # The planning date stays the first day, even when it is sent later.
    a = db.query(Appraisal).one()
    a.data = {**a.data, "dates": {"planning": "2026-12-01", "review": ""}}
    db.commit()
    staff.put("/api/appraisal/peers", params=P, json={"peers": [MG1, MG2]})
    assert staff.post(f"{url}/action", params=P, json={"action": "submit"}).status_code == 200
    form = {"dev": {"summary": "Good", "plans": ""}, "dates": typed}
    assert apr.post(f"{url}/action", params=P, json={"action": "toHod", "data": form}).status_code == 200
    assert dates() == {"planning": "2026-12-01", "review": today_my()}
