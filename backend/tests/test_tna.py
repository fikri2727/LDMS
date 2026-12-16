"""TNA: one per department, keyed in by the HOD or whoever HR chose. Everything is rolled back."""

import json

import pytest
from sqlalchemy.orm import object_session

from app.models import (
    Department,
    Designation,
    Division,
    Gender,
    RoleType,
    TnaYear,
    User,
)
from app.services.util import now_utc
from tests.conftest import login_as as _login_as

YEAR = 2033
Y = {"year": YEAR}


def login_as(client, user):
    """Real requests each get a new session; here they share one, so forget what the last person loaded."""
    object_session(user).expire_all()
    return _login_as(client, user)


@pytest.fixture
def co(db):
    """HOD heads A and B; C has no HOD. ANN and BOB work in A, OUT in C."""
    TnaYear.__table__.create(db.connection(), checkfirst=True)
    db.query(TnaYear).delete()
    db.add(TnaYear(year=YEAR))  # the year HR has open
    div = Division(name="ZZ TNA DIV")
    db.add(div)
    db.flush()
    deps = {k: Department(division_id=div.id, name=f"ZZ DEPT {k}") for k in "ABC"}
    db.add_all(deps.values())
    db.flush()
    out = {}
    for k, dep in {"HOD": "A", "ANN": "A", "BOB": "A", "OUT": "C"}.items():
        out[k] = User(staff_no=f"ZZ{k}", staff_name=f"ZZ {k}", password="x", gender=Gender.MALE, role_type=RoleType.STAFF,
                      designation=Designation.EXECUTIVE, department_id=deps[dep].id, is_hod=k == "HOD")
        db.add(out[k])
    db.flush()
    deps["A"].hod_user_id = deps["B"].hod_user_id = out["HOD"].id
    db.commit()
    return {**out, **{k: d.id for k, d in deps.items()}}


def item(training="T", section="ESG", staff=(), problem="p"):
    return {"section": section, "order": 0, "problemStatement": problem, "training": training, "targetSkill": 4,
            "currentSkill": 2, "trainingType": "OJT", "monthApply": "Mar", "staffIds": list(staff)}


SAVE = "/api/tna/form"


def form(versions, *items, **extra):
    """`versions`: {department id: version}, or just one new department's id."""
    v = versions if isinstance(versions, dict) else {versions: ""}
    return {"year": str(YEAR), "payload": json.dumps(items), "versions": json.dumps(v), **extra}


def opened(client, department_id):
    """(status, version, form) as the page gets them."""
    d = client.get(f"/api/tna/department/{department_id}", params=Y).json()
    return d["status"], {department_id: d["form"]["departments"][0]["version"]}, d["form"]


def test_hod_keys_in_drafts_submits_hr_reopens(client, admin, co):
    A, url = co["A"], f"/api/tna/department/{co['A']}"
    login_as(client, co["ANN"])  # staff don't key in
    h = client.get("/api/tna/home", params=Y).json()
    assert h["departments"] == [] and h["form"] is None and [k["staffNo"] for k in h["keyedInBy"]] == ["ZZHOD"]
    assert client.get(url, params=Y).status_code == 403 and client.post(SAVE, data=form(A, item())).status_code == 403

    login_as(client, co["HOD"])
    h = client.get("/api/tna/home", params=Y).json()
    assert [d["name"] for d in h["form"]["departments"]] == ["ZZ DEPT A"]  # B has no staff
    assert {s["staffNo"] for s in h["form"]["staff"]} == {"ZZHOD", "ZZANN", "ZZBOB"} and h["trainingOptions"]

    # A draft may be unfinished; submitting may not.
    assert client.post(SAVE, data=form(A, action="draft")).status_code == 400  # nothing at all
    assert client.post(SAVE, data=form({}, item())).status_code == 400
    assert client.post(SAVE, data=form(A, item(training=""), action="draft")).status_code == 200
    login_as(client, co["HOD"])
    status, v, _ = opened(client, A)
    assert status == "DRAFT"
    assert "Someone else changed" in client.post(SAVE, data=form(A, item())).json()["detail"]
    assert client.post(SAVE, data=form(v, item(training=""))).status_code == 400
    ok = form(v, item("EXCEL", staff=[co["ANN"].id, co["OUT"].id]), item("5S", "FUNCTIONAL"))  # ticks are optional
    assert client.post(SAVE, data=ok).status_code == 200
    login_as(client, co["HOD"])
    status, v, f = opened(client, A)
    assert status == "SUBMITTED" and f["items"][0]["staffIds"] == [co["ANN"].id]  # only the department's staff
    h = client.get("/api/tna/home", params=Y).json()
    assert h["form"] is None and [d["status"] for d in h["departments"]] == ["SUBMITTED"]
    assert "already been submitted" in client.post(SAVE, data=form(v, item())).json()["detail"]
    assert client.post(f"{url}/reopen", json={**Y, "note": "x"}).status_code == 403
    assert client.get("/api/tna/admin", params=Y).status_code == 403

    login_as(client, admin)
    o = client.get("/api/tna/admin", params=Y).json()
    row = {r["department"]: r for r in o["rows"]}
    assert row["ZZ DEPT A"]["keyedBy"] == "ZZ HOD" and row["ZZ DEPT A"]["items"] == 2
    assert row["ZZ DEPT C"]["hod"] is None and row["ZZ DEPT C"]["keyers"] == []
    assert [(i["training"], i["people"], i["names"]) for i in o["reportItems"]] == [("EXCEL", 1, "ZZ ANN"), ("5S", 0, "")]
    s = client.get("/api/tna/summary", params={**Y, "departmentId": A}).json()["items"]
    assert sorted(i["section"] for i in s) == ["ESG", "FUNCTIONAL"]
    assert client.post(f"{url}/reopen", json={**Y, "note": " "}).status_code == 400
    assert client.post(f"{url}/reopen", json={**Y, "note": "Add LOTO"}).status_code == 200

    login_as(client, co["HOD"])
    f = client.get("/api/tna/home", params=Y).json()["form"]
    assert f["departments"][0]["returnNote"] == "Add LOTO"
    assert client.post(SAVE, data=form(opened(client, A)[1], item("LOTO"))).status_code == 200
    login_as(client, co["HOD"])
    assert opened(client, A)[0] == "SUBMITTED"


def test_one_form_for_several_departments(client, db, admin, co):
    A, B, C = co["A"], co["B"], co["C"]
    co["BOB"].department_id = B
    db.get(Department, C).hod_user_id = co["HOD"].id
    db.commit()
    login_as(client, co["HOD"])
    f = client.get("/api/tna/home", params=Y).json()["form"]
    assert [d["name"] for d in f["departments"]] == ["ZZ DEPT A", "ZZ DEPT B", "ZZ DEPT C"]
    rows = [
        item("FOR ALL"),
        {**item("A AND B"), "order": 1, "departmentIds": [A, B]},
        {**item("JUST BOB", staff=[co["BOB"].id]), "order": 2},  # names: only their department
    ]
    assert client.post(SAVE, data=form({A: "", B: "", C: ""}, *rows, action="draft")).status_code == 200

    login_as(client, co["HOD"])  # opens as the same three lines
    f = client.get("/api/tna/home", params=Y).json()["form"]
    assert [(i["training"], i["departmentIds"]) for i in f["items"]] == [("FOR ALL", []), ("A AND B", [A, B]), ("JUST BOB", [B])]
    v = {d["id"]: d["version"] for d in f["departments"]}
    assert client.post(SAVE, data=form(v, *rows)).status_code == 200

    login_as(client, admin)  # HR has it per department
    per = {}
    for i in client.get("/api/tna/admin", params=Y).json()["reportItems"]:
        per.setdefault(i["department"], []).append(i["training"])
    assert per == {"ZZ DEPT A": ["FOR ALL", "A AND B"], "ZZ DEPT B": ["FOR ALL", "A AND B", "JUST BOB"], "ZZ DEPT C": ["FOR ALL"]}
    client.post(f"/api/tna/department/{B}/reopen", json={**Y, "note": "n"})
    client.put(f"/api/tna/representatives/{C}", json={"userIds": [co["OUT"].id]})

    login_as(client, co["HOD"])  # only B is open again
    h = client.get("/api/tna/home", params=Y).json()
    assert [d["id"] for d in h["form"]["departments"]] == [B] and len(h["form"]["items"]) == 3
    assert {d["departmentId"] for d in h["departments"]} == {A, C}


def test_five_trainings_per_section_for_each_department(client, db, co):
    A, B = co["A"], co["B"]
    co["BOB"].department_id = B
    db.commit()
    login_as(client, co["HOD"])

    def rows(n, deps=(), section="ESG", **kw):
        return [{**item(f"T{i}", section, **kw), "order": i, "departmentIds": list(deps)} for i in range(n)]

    def save(*its, action="submit"):
        login_as(client, co["HOD"])
        return client.post(SAVE, data=form({A: "", B: ""}, *its, action=action))

    for action in ("draft", "submit"):
        r = save(*rows(6), action=action)
        assert r.status_code == 400 and "ZZ DEPT A has more than 5" in r.json()["detail"]
    r = save(*rows(4), *rows(2, staff=[co["BOB"].id]))  # names count for their department
    assert r.status_code == 400 and "ZZ DEPT B" in r.json()["detail"]
    assert client.get("/api/tna/home").json()["form"]["items"] == []  # nothing half saved
    # 5 each: more than 5 lines in the form is fine, and every section has its own 5.
    assert save(*rows(5, [A]), *rows(5, [B]), *rows(5, section="DATA")).status_code == 200


def test_hr_chooses_who_keys_in(client, admin, co):
    a, c = f"/api/tna/representatives/{co['A']}", f"/api/tna/representatives/{co['C']}"
    login_as(client, co["HOD"])
    assert client.get("/api/tna/representatives").status_code == 403 and client.put(a, json={"userIds": []}).status_code == 403

    def listed(dep):
        d = next(x for x in client.get("/api/tna/representatives").json()["departments"] if x["id"] == co[dep])
        return [k["staffNo"] for k in d["keyers"]], d["chosen"]

    login_as(client, admin)
    assert listed("A") == (["ZZHOD"], False) and listed("C") == ([], False)
    assert client.put(a, json={"userIds": [987654321]}).status_code == 400
    assert client.put(a, json={"userIds": [co["BOB"].id]}).status_code == 200
    assert client.put(c, json={"userIds": [co["HOD"].id]}).status_code == 200
    assert listed("A") == (["ZZBOB"], True) and listed("C") == (["ZZHOD"], True)

    login_as(client, co["BOB"])
    assert client.post(SAVE, data=form(co["A"], item())).status_code == 200
    login_as(client, co["HOD"])  # C is now in the HOD's form; A went to Bob, but the HOD can still open it
    h = client.get("/api/tna/home", params=Y).json()
    assert [d["name"] for d in h["form"]["departments"]] == ["ZZ DEPT C"]
    assert [d["department"] for d in h["departments"]] == ["ZZ DEPT A"] and opened(client, co["A"])[0] == "SUBMITTED"

    login_as(client, admin)
    client.put(a, json={"userIds": [co["HOD"].id]})  # just the HOD: back to normal
    assert listed("A") == (["ZZHOD"], False)
    assert client.post(SAVE, data=form(co["C"], item())).status_code == 200  # HR can key in any


def test_new_year_keeps_the_old_one(client, db, admin, co):
    A, url, nxt = co["A"], f"/api/tna/department/{co['A']}", {"year": YEAR + 1}
    login_as(client, co["HOD"])
    assert client.post(SAVE, data=form(A, item("OLD YEAR"))).status_code == 200
    assert client.post("/api/tna/admin/year", json=nxt).status_code == 403

    login_as(client, admin)
    assert client.post("/api/tna/admin/year", json={"year": 1999}).status_code == 400
    assert client.post("/api/tna/admin/year", json=nxt).status_code == 200

    login_as(client, co["HOD"])  # starts empty in the new year; the old one is read-only
    h = client.get("/api/tna/home").json()
    assert h["year"] == YEAR + 1 and h["form"]["items"] == [] and h["departments"] == []
    assert "closed" in client.post(SAVE, data=form(A, item())).json()["detail"]
    assert client.post(SAVE, data={**form(A, item("NEW YEAR")), "year": str(YEAR + 1)}).status_code == 200

    login_as(client, admin)
    new, old = client.get("/api/tna/admin").json(), client.get("/api/tna/admin", params=Y).json()
    assert new["year"] == new["openYear"] == old["openYear"] == YEAR + 1 and {YEAR, YEAR + 1} <= set(new["years"])
    assert [i["training"] for i in old["reportItems"]] == ["OLD YEAR"] and [i["training"] for i in new["reportItems"]] == ["NEW YEAR"]
    assert len(client.get("/api/tna/summary", params=Y).json()["items"]) == 1
    d = client.get(url, params=Y).json()
    assert d["status"] == "SUBMITTED" and d["canReopen"] is False and d["openYear"] == YEAR + 1
    assert client.post(f"{url}/reopen", json={**Y, "note": "x"}).status_code == 400

    assert client.post("/api/tna/admin/year", json=Y).status_code == 200  # HR can go back
    assert client.get("/api/tna/admin").json()["year"] == YEAR and client.get(url).json()["canReopen"] is True


def test_close_a_year_without_opening_another(client, db, admin, co):
    A, url = co["A"], f"/api/tna/department/{co['A']}"
    login_as(client, co["HOD"])
    assert client.post(SAVE, data=form(A, item("HALF"), action="draft")).status_code == 200
    assert client.post("/api/tna/admin/year/close").status_code == 403
    login_as(client, admin)
    assert client.post("/api/tna/admin/year/close").status_code == 200
    assert client.post("/api/tna/admin/year/close").status_code == 400  # already closed
    o = client.get("/api/tna/admin").json()
    assert (o["year"], o["openYear"], o["closed"]) == (YEAR, YEAR, True) and YEAR + 1 not in o["years"]
    assert [i["training"] for i in o["reportItems"]] == ["HALF"]  # drafts are still in the report

    login_as(client, co["HOD"])
    h = client.get("/api/tna/home").json()
    assert h["closed"] and h["form"] is None and [d["status"] for d in h["departments"]] == ["DRAFT"]
    d = client.get(url).json()
    assert d["open"] is False
    v = {A: d["form"]["departments"][0]["version"]}
    for year in (YEAR, YEAR + 1):
        assert "closed" in client.post(SAVE, data={**form(v, item()), "year": str(year)}).json()["detail"]

    login_as(client, admin)  # open the same year again: carry on where they were
    assert client.post("/api/tna/admin/year", json=Y).status_code == 200
    login_as(client, co["HOD"])
    h = client.get("/api/tna/home").json()
    assert not h["closed"] and h["form"]["items"][0]["training"] == "HALF"
    assert client.post(SAVE, data=form(v, item("DONE"))).status_code == 200


def test_calendar_year_until_hr_opens_one(client, db, admin, co):
    db.query(TnaYear).delete()
    db.commit()
    login_as(client, admin)
    this = client.get("/api/tna/admin").json()["year"]
    assert this == now_utc().year
    client.post("/api/tna/admin/year", json={"year": this + 1})
    o = client.get("/api/tna/admin").json()
    assert o["openYear"] == this + 1 and this in o["years"]


def test_catalogue(client, db, admin, co):
    from app.models import TnaTrainingOption

    login_as(client, co["HOD"])
    assert client.post("/api/tna/options?section=SELF", data={"label": "x"}).status_code == 403
    login_as(client, admin)
    assert client.post("/api/tna/options?section=SELF", data={"label": "zz time mgmt", "groupName": "soft"}).status_code == 200
    opt = db.query(TnaTrainingOption).filter_by(label="ZZ TIME MGMT").one()
    assert opt.group_name == "SOFT"
    client.post(f"/api/tna/options/{opt.id}", data={"label": "zz time management"})
    db.refresh(opt)
    assert opt.label == "ZZ TIME MANAGEMENT" and opt.group_name is None
    assert client.delete(f"/api/tna/options/{opt.id}").status_code == 200
