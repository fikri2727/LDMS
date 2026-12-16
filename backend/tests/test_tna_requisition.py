import pytest

from app.models import TrainingRequisition, User
from tests.conftest import login_as


@pytest.fixture
def hod_and_staff(db):
    hod = db.query(User).filter(User.is_hod.is_(True), User.status == "ACTIVE").first()
    member = db.query(User).filter(User.hod_id == hod.id, User.id != hod.id, User.status == "ACTIVE").first()
    return hod, member


REQ = {"title": "Excel course", "trainingDate": "2031-02-01", "startTime": "09:00", "endTime": "17:00",
       "venue": "KL", "objective": "skills", "fees": "500", "hrdcClaimable": "yes", "underAtp": "no",
       "trainingProvider": "Vendor"}


def test_requisition_flow(client, db, admin, hod_and_staff):
    hod, member = hod_and_staff
    login_as(client, member)
    assert client.post("/api/requisitions", data={**REQ, "participantUserIds": []}).json()["detail"] == "Add at least one participant."
    r = client.post("/api/requisitions", data={**REQ, "participantUserIds": [str(member.id), str(member.id)]})
    assert r.status_code == 200, r.text
    rid = r.json()["id"]
    req = db.get(TrainingRequisition, rid)
    assert req.training_end_date == req.training_date and len(req.participants) == 1 and req.hrdc_claimable
    assert any(x["id"] == rid and x["_count"]["participants"] == 1 for x in client.get("/api/requisitions").json()["myApplications"])
    assert client.post(f"/api/requisitions/{rid}/review", json={"decision": "APPROVED"}).json()["detail"] == "Not authorized to review this requisition."

    other = db.query(User).filter(User.id.notin_([member.id, hod.id]), User.role_type == "STAFF", User.is_hod.is_(False)).first()
    login_as(client, other)
    assert client.get(f"/api/requisitions/{rid}").status_code == 403

    login_as(client, hod)
    assert any(x["id"] == rid for x in client.get("/api/requisitions").json()["pendingForReview"])
    assert client.post(f"/api/requisitions/{rid}/review", json={"decision": "COMPLETED"}).json()["detail"] == "Only an Admin can mark a requisition as Completed."
    assert client.post(f"/api/requisitions/{rid}/review", json={"decision": "APPROVED"}).status_code == 200
    assert client.post(f"/api/requisitions/{rid}/review", json={"decision": "REJECTED"}).json()["detail"] == "This requisition has already been reviewed."

    login_as(client, admin)
    assert client.post(f"/api/requisitions/{rid}/grant-id", json={"grantId": " G-1 "}).status_code == 200
    assert client.post(f"/api/requisitions/{rid}/review", json={"decision": "COMPLETED"}).status_code == 200
    db.refresh(req)
    assert req.grant_id == "G-1" and req.status.value == "COMPLETED" and req.reviewed_by_user_id == admin.id
    assert client.get(f"/api/requisitions/{rid}").json()["participants"][0]["user"]["id"] == member.id
    assert client.get(f"/api/requisitions/{rid}/brochure").status_code == 404
    assert client.delete(f"/api/requisitions/{rid}").status_code == 200
