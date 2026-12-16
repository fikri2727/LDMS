"""TNA opened to staff. A made-up department replaces real people; everything is rolled back.

HODDEPT: HOD, EXE (executive), UOF (union, office), FAC + CON (factory, under LINE), LINE (supervisor), INT (intern)
NOHOD:   BOSS <- LEAD <- WRK (factory); no HOD set
"""

import json
from pathlib import Path

import pytest
from sqlalchemy import inspect, text
from sqlalchemy.orm import object_session

from app.models import (
    Department,
    Designation,
    Division,
    EmployeeMaster,
    Gender,
    RoleType,
    Tna,
    User,
)
from app.services.tna import TnaPeople
from tests.conftest import login_as as _login_as

YEAR = 2033
Y = {"year": YEAR}


def login_as(client, user):
    """Real requests each get a new session; here they share one, so forget what the last person loaded."""
    object_session(user).expire_all()
    return _login_as(client, user)


def ensure_tna_tables(db):
    """Until migration 011 is applied, create its tables inside the rolled-back test transaction."""
    if not inspect(db.connection()).has_table("TeamTna"):
        db.execute(text((Path(__file__).resolve().parents[1] / "migrations" / "011_tna_for_staff.sql").read_text(encoding="utf-8")))


@pytest.fixture
def co(db):
    ensure_tna_tables(db)
    div = Division(name="ZZ TNA DIV")
    db.add(div)
    db.flush()
    hoddept, nohod = (Department(division_id=div.id, name=n) for n in ("ZZ WITH HOD", "ZZ NO HOD"))
    db.add_all([hoddept, nohod])
    db.flush()
    E, M, N, C, T = (Designation.EXECUTIVE, Designation.MANAGER, Designation.NON_EXECUTIVE, Designation.CONTRACT, Designation.TRAINEE)
    people = {  # key: (department, designation, grade, category, employment type, supervisor)
        "HOD": (hoddept, M, "M3", "Executive", "Permanent", None),
        "LINE": (hoddept, E, "E2", "Office", "Permanent", "HOD"),
        "EXE": (hoddept, E, "E1", "Office", "Permanent", "LINE"),
        "UOF": (hoddept, N, "U2", "Fac_Off", "Permanent", "LINE"),
        "FAC": (hoddept, N, "U1", "Factory", "Permanent", "LINE"),
        "CON": (hoddept, C, "C1", "Factory", "Contract", "LINE"),
        "INT": (hoddept, T, "T1", "Office", "Interns", "LINE"),
        "BOSS": (nohod, M, "M2", "Executive", "Permanent", None),
        "LEAD": (nohod, E, "E1", "Office", "Permanent", "BOSS"),
        "WRK": (nohod, N, "U1", "Factory", "Permanent", "LEAD"),
    }
    out = {}
    for k, (dep, des, grade, cat, typ, sup) in people.items():
        out[k] = User(staff_no=f"ZZ{k}", staff_name=f"ZZ {k}", password="x", gender=Gender.MALE, designation=des,
                      role_type=RoleType.STAFF, department_id=dep.id, is_hod=k == "HOD")
        db.add(out[k])
        db.add(EmployeeMaster(employee_no=f"ZZ{k}", full_name=f"ZZ {k}", job_grade=grade, category=cat, employment_type=typ,
                              supervisor_no=f"ZZ{sup}" if sup else None, status="Confirmed"))
    db.flush()
    hoddept.hod_user_id = out["HOD"].id
    db.commit()
    out["D1"], out["D2"] = hoddept.id, nohod.id
    return out


def item(training="T", section="ESG", staff=()):
    return {"section": section, "order": 0, "problemStatement": "p", "training": training, "targetSkill": 4,
            "currentSkill": 2, "trainingType": "OJT", "monthApply": "Mar", "staffIds": list(staff)}


def form(*items, **extra):
    return {"year": str(YEAR), "payload": json.dumps(items), **extra}


def test_who_keys_in_and_who_approves(db, co):
    p = TnaPeople(db)
    kinds = {k: p.kind(co[k]) for k in ("HOD", "LINE", "EXE", "UOF", "FAC", "CON", "INT", "LEAD", "WRK")}
    assert kinds == {"HOD": "own", "LINE": "own", "EXE": "own", "UOF": "own", "FAC": "team", "CON": "team", "INT": None,
                     "LEAD": "own", "WRK": "team"}
    assert p.approver(co["EXE"]) is co["HOD"] and p.approver(co["HOD"]) is co["HOD"]
    assert p.approver(co["LEAD"]) is co["BOSS"]  # no HOD: the supervisor
    assert {u.staff_no for u in p.team(co["D1"])} == {"ZZFAC", "ZZCON"} and p.team_supervisors(co["D1"]) == [co["LINE"]]
    assert p.team_approver(co["D2"], co["LEAD"].id) is co["BOSS"]


def test_staff_key_in_hod_changes_and_approves(client, db, co):
    login_as(client, co["FAC"])
    assert client.post("/api/tna", data=form(item())).status_code == 400  # factory staff: Team TNA
    assert [x["staffNo"] for x in client.get("/api/tna/home", params=Y).json()["coveredBy"]] == ["ZZLINE"]

    login_as(client, co["EXE"])
    assert client.post("/api/tna", data=form()).status_code == 400  # nothing filled in
    assert client.post("/api/tna", data=form(item("EXCEL"))).status_code == 200
    h = client.get("/api/tna/home", params=Y).json()
    assert h["tna"]["status"] == "PENDING" and h["approver"]["staffNo"] == "ZZHOD" and h["approvals"] == []
    url = f"/api/tna/staff/{co['EXE'].id}"
    assert client.get(url, params=Y).status_code == 403 and client.post(f"{url}/review", data=form(item())).status_code == 403

    login_as(client, co["LINE"])  # the supervisor is not the approver when there is a HOD
    assert client.get(url, params=Y).status_code == 403

    login_as(client, co["HOD"])
    mine = {r["staffNo"]: r for r in client.get("/api/tna/home", params=Y).json()["approvals"] if r["type"] == "own"}
    assert set(mine) == {"ZZLINE", "ZZEXE", "ZZUOF"} and mine["ZZEXE"]["turn"] and mine["ZZUOF"]["status"] == "NOT_SUBMITTED"
    assert client.post(f"{url}/review", data=form(action="return")).status_code == 400  # a note is needed
    assert client.post(f"{url}/review", data=form(action="return", note="Add a safety course")).status_code == 200

    login_as(client, co["EXE"])
    t = client.get("/api/tna/home", params=Y).json()["tna"]
    assert t["status"] == "RETURNED" and t["returnNote"] == "Add a safety course"
    client.post("/api/tna", data=form(item("EXCEL"), item("FIRST AID", "FUNCTIONAL")))
    assert client.get("/api/tna/home", params=Y).json()["tna"]["status"] == "PENDING"

    login_as(client, co["HOD"])
    assert client.post(f"{url}/review", data=form(item("POWER BI", "DATA"), action="approve")).status_code == 200
    # The HOD can also key one in for someone who didn't.
    assert client.post(f"/api/tna/staff/{co['UOF'].id}/review", data=form(item("5S"), action="approve")).status_code == 200

    login_as(client, co["EXE"])
    t = client.get("/api/tna/home", params=Y).json()["tna"]
    assert t["status"] == "APPROVED" and [i["training"] for i in t["items"]] == ["POWER BI"]
    assert t["approvedBy"]["staffNo"] == "ZZHOD"
    assert "already been approved" in client.post("/api/tna", data=form(item())).json()["detail"]

    login_as(client, co["HOD"])  # reopen
    client.post(f"{url}/review", data=form(action="return", note="One more"))
    assert db.query(Tna).filter_by(user_id=co["EXE"].id, year=YEAR).one().approved_at is None


def test_hod_own_is_approved_when_saved(client, co):
    login_as(client, co["HOD"])
    for name in ("A", "B"):  # and can still be changed
        assert client.post("/api/tna", data=form(item(name))).status_code == 200
        t = client.get("/api/tna/home", params=Y).json()["tna"]
        assert t["status"] == "APPROVED" and t["items"][0]["training"] == name


def test_team_tna(client, db, admin, co):
    url, fac, con = f"/api/tna/team/{co['D1']}", co["FAC"].id, co["CON"].id
    login_as(client, co["EXE"])
    assert client.get(url, params=Y).status_code == 403

    # HOD chooses who keys in.
    login_as(client, co["HOD"])
    assert [d["name"] for d in client.get("/api/tna/representatives").json()["departments"]] == ["ZZ WITH HOD"]
    reps = f"/api/tna/representatives/{co['D1']}"
    assert client.put(reps, json={"userIds": [987654321]}).status_code == 400
    assert client.put(f"/api/tna/representatives/{co['D2']}", json={"userIds": []}).status_code == 403
    def listed():
        d = client.get("/api/tna/representatives").json()["departments"][0]
        return [k["staffNo"] for k in d["keyers"]], d["chosen"]

    line = co["LINE"].id
    assert listed() == (["ZZLINE"], False)  # normally the supervisors
    assert client.put(reps, json={"userIds": [fac]}).status_code == 200
    assert listed() == (["ZZFAC"], True)
    login_as(client, co["LINE"])  # removed from the list
    assert client.get(url, params=Y).status_code == 403
    login_as(client, co["HOD"])
    client.put(reps, json={"userIds": [line]})  # same as the supervisors: back to normal
    assert listed() == (["ZZLINE"], False)
    client.put(reps, json={"userIds": [fac, line]})

    login_as(client, co["EXE"])
    assert client.get("/api/auth/me").json()["hasTnaTeam"] is False
    login_as(client, co["FAC"])
    assert client.get("/api/auth/me").json()["hasTnaTeam"] is True
    d = client.get(url, params=Y).json()
    assert d["canKey"] and not d["canReview"] and {m["staffNo"] for m in d["members"]} == {"ZZFAC", "ZZCON"}
    r = client.post(url, data=form(item("FORKLIFT"), version=""))
    assert r.status_code == 400 and "Tick who needs" in r.json()["detail"]
    assert client.post(url, data=form(item("FORKLIFT", staff=[fac, co["EXE"].id]), version="")).status_code == 200
    d = client.get(url, params=Y).json()
    assert d["tna"]["status"] == "PENDING" and d["tna"]["items"][0]["staffIds"] == [fac]  # office staff can't be ticked
    assert client.post(f"{url}/review", data=form(item(staff=[fac]), version=d["tna"]["updatedAt"])).status_code == 403

    # The supervisor edits the same form; an old copy is refused.
    login_as(client, co["LINE"])
    assert "Someone else changed" in client.post(url, data=form(item(staff=[con]), version="")).json()["detail"]
    ok = client.post(url, data=form(item("FORKLIFT", staff=[fac]), item("5S", staff=[fac, con]), version=d["tna"]["updatedAt"]))
    assert ok.status_code == 200, ok.text

    login_as(client, co["HOD"])
    t = client.get(url, params=Y).json()
    assert t["canReview"] and t["selfApproves"]
    assert client.post(f"{url}/review", data=form(action="return", note="Add LOTO")).status_code == 200
    t = client.get(url, params=Y).json()["tna"]
    assert t["status"] == "RETURNED"
    data = form(item("LOTO", "FUNCTIONAL", [fac, con]), action="approve", version=t["updatedAt"])
    assert client.post(f"{url}/review", data=data).status_code == 200
    login_as(client, co["LINE"])
    v = client.get(url, params=Y).json()["tna"]
    assert v["status"] == "APPROVED"
    assert "already been approved" in client.post(url, data=form(item(staff=[fac]), version=v["updatedAt"])).json()["detail"]

    # HR sees it, in the list, the report and the summary.
    login_as(client, admin)
    o = client.get("/api/tna/admin", params=Y).json()
    row = next(r for r in o["rows"] if r["key"] == f"team-{co['D1']}")
    assert row["status"] == "APPROVED" and row["people"] == 2 and row["approvedBy"] == "ZZ HOD"
    rep = [i for i in o["reportItems"] if i["type"] == "team"]
    assert len(rep) == 1 and rep[0]["people"] == 2 and rep[0]["names"] == "ZZ CON, ZZ FAC"
    s = client.get("/api/tna/summary", params={**Y, "departmentId": co["D1"]}).json()["items"]
    assert s == [{"section": "FUNCTIONAL", "trainingType": "OJT"}]


def test_team_tna_without_hod(client, co):
    url, wrk = f"/api/tna/team/{co['D2']}", co["WRK"].id
    login_as(client, co["LEAD"])
    assert client.post(url, data=form(item(staff=[wrk]), version="")).status_code == 200
    d = client.get(url, params=Y).json()
    assert d["tna"]["status"] == "PENDING" and d["approver"]["staffNo"] == "ZZBOSS" and not d["canReview"]
    login_as(client, co["BOSS"])
    assert [r["key"] for r in client.get("/api/tna/home", params=Y).json()["approvals"] if r["turn"]] == [f"team-{co['D2']}"]
    data = form(item(staff=[wrk]), action="approve", version=d["tna"]["updatedAt"])
    assert client.post(f"{url}/review", data=data).status_code == 200
