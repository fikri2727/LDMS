"""Sign-in is locked for a while after several wrong passwords in a row. Everything is rolled back."""

from datetime import timedelta

import pytest

from app.models import LoginLock
from app.security import DEFAULT_STAFF_PASSWORD, hash_password
from app.services.login_lock import LOCK, MAX_WRONG
from tests.conftest import login_as

GOOD = "Right-one-1"


@pytest.fixture
def who(db, staff_user):
    staff_user.password = hash_password(GOOD)
    db.query(LoginLock).filter_by(user_id=staff_user.id).delete()
    db.commit()
    return staff_user


def sign_in(client, user, password, **kw):
    client.cookies.clear()
    return client.post("/api/auth/login", json={"staffNo": getattr(user, "staff_no", user), "password": password, **kw})


def test_locks_after_five_wrong_and_opens_again(client, db, who):
    texts = [sign_in(client, who, "nope") for _ in range(MAX_WRONG)]
    assert [r.status_code for r in texts] == [401] * (MAX_WRONG - 1) + [429]
    assert "left" not in texts[0].json()["detail"]
    assert "2 tries left" in texts[2].json()["detail"] and "1 try left" in texts[3].json()["detail"]
    assert "Try again in 15 minutes" in texts[-1].json()["detail"]

    r = sign_in(client, who, GOOD)  # the right password doesn't help while it is locked
    assert r.status_code == 429 and "set-cookie" not in r.headers

    row = db.get(LoginLock, who.id)
    row.locked_until -= LOCK + timedelta(seconds=5)
    row.last_wrong_at -= LOCK + timedelta(seconds=5)
    db.commit()
    assert sign_in(client, who, "nope").status_code == 401  # a fresh start
    assert sign_in(client, who, GOOD).status_code == 200
    assert db.query(LoginLock).filter_by(user_id=who.id).count() == 0


def test_a_right_password_or_time_forgets_mistakes(client, db, who):
    for _ in range(3):
        for _ in range(MAX_WRONG - 1):
            assert sign_in(client, who, "nope").status_code == 401
        assert sign_in(client, who, GOOD).status_code == 200
    for _ in range(MAX_WRONG - 1):
        sign_in(client, who, "nope")
    db.get(LoginLock, who.id).last_wrong_at -= LOCK + timedelta(seconds=5)
    db.commit()
    assert sign_in(client, who, "nope").status_code == 401
    assert db.get(LoginLock, who.id).wrong == 1


def test_hr_reset_unlocks_and_others_are_not_affected(client, db, admin, who):
    for _ in range(MAX_WRONG):
        sign_in(client, who, "nope")
    for _ in range(MAX_WRONG + 2):  # an unknown number just stays wrong
        assert sign_in(client, "ZZNOBODY", "nope").status_code == 401
    client.cookies.clear()
    login_as(client, admin)
    assert client.post(f"/api/staff/{who.id}/reset-password").status_code == 200
    assert sign_in(client, who, DEFAULT_STAFF_PASSWORD).status_code == 200
