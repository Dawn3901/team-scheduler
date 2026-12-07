"""personal event series

Revision ID: c3d4e5f6a7b8
Revises: b7c9e2a1d4f6
Create Date: 2026-12-07 13:30:00.000000

CR-024：个人重复事件。系列只存规则；每个实例仍是 personal_events 行，
复用既有个人日历读写、团队忙闲与软删除语义。
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c3d4e5f6a7b8"
down_revision: str | None = "b7c9e2a1d4f6"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "personal_event_series",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("frequency", sa.String(), nullable=False),
        sa.Column("interval_weeks", sa.Integer(), nullable=False),
        sa.Column("count", sa.Integer(), nullable=False),
        sa.Column("until", sa.Date(), nullable=True),
        sa.Column("timezone", sa.String(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "frequency IN ('weekly','biweekly')", name="ck_personal_series_frequency"
        ),
        sa.CheckConstraint("count >= 1 AND count <= 52", name="ck_personal_series_count"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    with op.batch_alter_table("personal_events", schema=None) as batch_op:
        batch_op.add_column(sa.Column("series_id", sa.Integer(), nullable=True))
        batch_op.add_column(
            sa.Column("original_start", sa.DateTime(timezone=True), nullable=True)
        )
        batch_op.create_index(
            "ix_personal_events_series", ["series_id", "original_start"], unique=False
        )
        batch_op.create_foreign_key(
            "fk_personal_events_series_id",
            "personal_event_series",
            ["series_id"],
            ["id"],
        )


def downgrade() -> None:
    with op.batch_alter_table("personal_events", schema=None) as batch_op:
        batch_op.drop_constraint("fk_personal_events_series_id", type_="foreignkey")
        batch_op.drop_index("ix_personal_events_series")
        batch_op.drop_column("original_start")
        batch_op.drop_column("series_id")

    op.drop_table("personal_event_series")
