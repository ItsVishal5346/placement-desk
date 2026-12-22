"""Start a fresh, local-only evaluation schema in PostgreSQL."""
import os
from pathlib import Path
from secrets import token_urlsafe
from uuid import uuid4

import uvicorn
from alembic import command
from alembic.config import Config
from dotenv import dotenv_values
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url


def main():
    os.chdir(Path(__file__).parent)
    config = dotenv_values(os.getenv("DEMO_ENV", ".env"))
    url = make_url(os.getenv("DEMO_DATABASE_URL") or config["DATABASE_URL"])
    if url.drivername != "postgresql+psycopg" or url.host not in ("localhost", "127.0.0.1", "::1"):
        raise SystemExit("Choose a local PostgreSQL database using DEMO_DATABASE_URL.")
    schema = "desk_demo_" + uuid4().hex
    bootstrap = create_engine(url)
    with bootstrap.begin() as connection:
        connection.execute(text(f"CREATE SCHEMA {schema}"))
    os.environ.update(
        ENVIRONMENT="development", JWT_SECRET=token_urlsafe(48), SMTP_HOST="", SMTP_SENDER="",
        DATABASE_URL=url.update_query_dict({"options": f"-csearch_path={schema}"}).render_as_string(hide_password=False),
        FRONTEND_ORIGIN="http://127.0.0.1:5180", STORAGE_DIR=str(Path("storage") / schema),
    )
    from app.db import engine
    from app.seed import seed
    try:
        command.upgrade(Config("alembic.ini"), "head")
        seed()
        uvicorn.run("app.main:app", host="127.0.0.1", port=8010)
    finally:
        engine().dispose()
        with bootstrap.begin() as connection:
            connection.execute(text(f"DROP SCHEMA {schema} CASCADE"))
        bootstrap.dispose()


if __name__ == "__main__":
    main()
