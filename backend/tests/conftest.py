import os
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

os.environ.setdefault("DATABASE_URL", "sqlite+pysqlite:///:memory:")
os.environ.setdefault("JWT_SECRET", "test-only-secret-used-for-pytest-token-signing")
os.environ["ENVIRONMENT"] = "test"

from app.config import settings
from app.db import database
from app.domain import Approval, Role
from app.main import app
from app.models import User
from app.security import passwords

PASSWORD = "Fixture-Password123"
BACKEND = Path(__file__).resolve().parents[1]


@pytest.fixture
def app_db(tmp_path, monkeypatch):
    url = os.environ.get("TEST_DATABASE_URL")
    admin_engine = None
    if url:
        assert url.startswith("postgresql+psycopg://")
        schema = f"placement_test_{uuid4().hex}"
        admin_engine = create_engine(url)
        with admin_engine.begin() as connection:
            connection.execute(text(f"CREATE SCHEMA {schema}"))
        test_engine = create_engine(url, connect_args={"options": f"-csearch_path={schema}"})
    else:
        test_engine = create_engine("sqlite+pysqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    try:
        with test_engine.begin() as connection:
            config = Config(str(BACKEND / "alembic.ini"))
            config.attributes["connection"] = connection
            command.upgrade(config, "head")
        monkeypatch.setattr(settings(), "storage_dir", tmp_path)
        monkeypatch.setattr(settings(), "smtp_host", "")
        with Session(test_engine) as db, db.begin():
            db.add(User(name="Placement Officer", email="officer@college.example.com", role=Role.ADMIN,
                        approval=Approval.APPROVED, password_hash=passwords.hash(PASSWORD)))
        yield test_engine
    finally:
        test_engine.dispose()
        if admin_engine:
            with admin_engine.begin() as connection:
                connection.execute(text(f"DROP SCHEMA {schema} CASCADE"))
            admin_engine.dispose()


@pytest.fixture
def client(app_db):
    def test_database():
        with Session(app_db, expire_on_commit=False) as db:
            yield db

    app.dependency_overrides[database] = test_database
    with TestClient(app) as client:
        yield client
    app.dependency_overrides.clear()

