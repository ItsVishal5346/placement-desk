from alembic import context

from app import models
from app.config import settings
from app.db import Base, engine

target_metadata = Base.metadata


def run_offline():
    context.configure(url=settings().database_url, target_metadata=target_metadata, literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()


def run_online():
    supplied = context.config.attributes.get("connection")
    if supplied is not None:
        migrate(supplied)
        return
    with engine().connect() as connection:
        migrate(connection)


def migrate(connection):
    context.configure(connection=connection, target_metadata=target_metadata, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()


if context.is_offline_mode():
    run_offline()
else:
    run_online()

