"""Campus verification, drive logistics and offer milestones."""
from alembic import op
import sqlalchemy as sa

revision = "0002"
down_revision = "0001"


def upgrade():
    op.add_column("students", sa.Column("academic_verified", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("students", sa.Column("correction", sa.Text(), nullable=False, server_default=""))
    op.add_column("jobs", sa.Column("drive_at", sa.DateTime(timezone=True)))
    op.add_column("jobs", sa.Column("venue", sa.String(500)))
    op.add_column("applications", sa.Column("attendance", sa.String(20)))
    for name in ("issued_at", "decided_at"):
        op.add_column("placements", sa.Column(name, sa.DateTime(timezone=True)))


def downgrade():
    for table, names in [("students", ("academic_verified", "correction")), ("jobs", ("drive_at", "venue")),
                         ("applications", ("attendance",)), ("placements", ("issued_at", "decided_at"))]:
        for name in names:
            op.drop_column(table, name)
