from datetime import timedelta

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import security
from app.db import now
from app.domain import Approval, Role
from app.models import User
from conftest import PASSWORD


def sign_in(client, email):
    response = client.post("/api/auth/login", json={"email": email, "password": PASSWORD})
    assert response.status_code == 200
    return {"Authorization": "Bearer " + response.json()["access_token"]}


@pytest.mark.parametrize("role", list(Role))
def test_persisted_role_strings_can_authenticate(client, app_db, role):
    email = f"{role.value}@roles.example.com"
    with Session(app_db) as db, db.begin():
        db.add(User(email=email, name="Role Test Account", role=role.value,
                    approval=Approval.APPROVED, password_hash=security.passwords.hash(PASSWORD)))
    headers = sign_in(client, email)
    account = client.get("/api/auth/me", headers=headers)
    assert account.status_code == 200
    assert account.json()["role"] == role.value
    assert client.get("/api/notifications", headers=headers).status_code == 200
    assert client.get("/api/users", headers=headers).status_code == (200 if role == Role.ADMIN else 403)


@pytest.mark.parametrize("change", ({"active": False}, {"role": "invalid"}, {"approval": Approval.REJECTED}))
def test_invalid_accounts_cannot_login_or_reuse_signed_sessions(client, app_db, change):
    email = "officer@college.example.com"
    headers = sign_in(client, email)
    with Session(app_db) as db, db.begin():
        user = db.scalar(select(User).where(User.email == email))
        for field, value in change.items():
            setattr(user, field, value)
    denied = client.get("/api/placements", headers=headers)
    assert denied.status_code == 401
    assert denied.headers["WWW-Authenticate"] == "Bearer"
    again = client.post("/api/auth/login", json={"email": email, "password": PASSWORD})
    assert again.status_code == 401


def test_expired_and_unauthenticated_requests_are_rejected(client, app_db, monkeypatch):
    for path in ("/placements", "/notifications", "/companies/me", "/visits"):
        assert client.get("/api" + path).status_code == 401
    past = now() - timedelta(days=2)
    with monkeypatch.context() as patch, Session(app_db) as db, db.begin():
        patch.setattr(security, "now", lambda: past)
        user = db.scalar(select(User).where(User.email == "officer@college.example.com"))
        token = security.issue_session(db, user)
    denied = client.get("/api/notifications", headers={"Authorization": "Bearer " + token})
    assert denied.status_code == 401

