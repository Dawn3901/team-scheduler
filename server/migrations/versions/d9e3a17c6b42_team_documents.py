"""RESOURCE-1 team markdown documents

Revision ID: d9e3a17c6b42
Revises: c8f21d4b7a90
"""

import sqlalchemy as sa
from alembic import op

revision = "d9e3a17c6b42"
down_revision = "c8f21d4b7a90"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "team_documents",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column(
            "team_id", sa.Integer(), sa.ForeignKey("teams.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("title", sa.String(), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("created_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("updated_by", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("version", sa.Integer(), server_default=sa.text("1"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("length(title) BETWEEN 1 AND 100", name="ck_team_documents_title"),
        sa.CheckConstraint("length(content) <= 100000", name="ck_team_documents_content"),
        sa.CheckConstraint("version > 0", name="ck_team_documents_version"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "idx_team_documents_team_updated", "team_documents", ["team_id", "updated_at", "id"]
    )


def downgrade() -> None:
    op.drop_index("idx_team_documents_team_updated", table_name="team_documents")
    op.drop_table("team_documents")
