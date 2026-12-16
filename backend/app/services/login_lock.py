"""Locks the sign-in of a staff number for a while after several wrong passwords in a row, so nobody can keep
guessing. It opens again by itself, or when HR resets the password."""

from datetime import timedelta
from math import ceil

from fastapi import HTTPException
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models import LoginLock, User
from app.services.util import now_utc

MAX_WRONG = 5
LOCK = timedelta(minutes=15)


def _row(db: Session, user: User) -> LoginLock | None:
    # with_for_update also makes MySQL read the latest values, not those from when the request started.
    return db.get(LoginLock, user.id, with_for_update=True, populate_existing=True)


def check(db: Session, user: User) -> None:
    """Before looking at the password. Holds the person's row until the request ends, so guesses sent at the same
    moment are counted one after the other."""
    db.execute(select(User.id).where(User.id == user.id).with_for_update())
    row = _row(db, user)
    if row and row.locked_until and row.locked_until > now_utc():
        raise _locked(row)


def wrong_password(db: Session, user: User) -> HTTPException:
    """Counts it and returns the error to raise."""
    now, row = now_utc(), _row(db, user)
    if row is None:
        row = LoginLock(user_id=user.id, wrong=0)
        db.add(row)
    elif row.last_wrong_at < now - LOCK:
        row.wrong = 0  # an old mistake doesn't count any more
    row.wrong, row.last_wrong_at, row.locked_until = row.wrong + 1, now, None
    left = MAX_WRONG - row.wrong
    if left <= 0:
        row.wrong, row.locked_until = 0, now + LOCK
    db.commit()
    if row.locked_until:
        return _locked(row)
    hint = f" {left} {'try' if left == 1 else 'tries'} left before this sign-in is locked for a while." if left <= 2 else ""
    return HTTPException(401, "Invalid staff number or password." + hint)


def clear(db: Session, user_id: int) -> None:
    """After a correct password, or when HR resets it. The caller commits."""
    db.execute(delete(LoginLock).where(LoginLock.user_id == user_id))


def _locked(row: LoginLock) -> HTTPException:
    minutes = max(1, ceil((row.locked_until - now_utc()).total_seconds() / 60))
    return HTTPException(
        429,
        f"Too many wrong passwords. This sign-in is locked. Try again in {minutes} minute{'' if minutes == 1 else 's'}, or contact HR.",
    )
