"""RESOURCE-2 resource kinds and file metadata

Revision ID: f3a7c2e91b54
Revises: d9e3a17c6b42
"""

import sqlalchemy as sa
from alembic import op

revision = "f3a7c2e91b54"
down_revision = "d9e3a17c6b42"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 只加列与加表：旧 Markdown 数据 kind 默认 markdown，无需数据迁移。
    with op.batch_alter_table("team_documents") as batch:
        batch.add_column(
            sa.Column(
                "kind",
                sa.String(length=16),
                nullable=False,
                server_default=sa.text("'markdown'"),
            )
        )
        batch.create_check_constraint(
            "ck_team_documents_kind", "kind IN ('markdown', 'spreadsheet', 'file')"
        )
    op.create_table(
        "team_document_files",
        sa.Column(
            "document_id",
            sa.Integer(),
            sa.ForeignKey("team_documents.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("filename", sa.String(), nullable=False),
        sa.Column("mime", sa.String(), nullable=False),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("sha256", sa.String(), nullable=False),
        sa.Column("stored_name", sa.String(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("size > 0", name="ck_team_document_files_size"),
    )


def downgrade() -> None:
    op.drop_table("team_document_files")
    with op.batch_alter_table("team_documents") as batch:
        batch.drop_constraint("ck_team_documents_kind", type_="check")
        batch.drop_column("kind")
