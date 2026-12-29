
"""add admin registration approval

Revision ID: 44ad7ae94842
Revises: 91c4f6d2a801
Create Date: 2026-12-23 19:13:44.863197
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "44ad7ae94842"
down_revision: Union[str, Sequence[str], None] = "91c4f6d2a801"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "approval_status",
            sa.String(length=20),
            server_default="approved",
            nullable=False,
        ),
    )

    op.create_check_constraint(
        "valid_approval_status",
        "users",
        "approval_status IN ('pending', 'approved', 'rejected')",
    )


def downgrade() -> None:
    op.drop_constraint(
        "valid_approval_status",
        "users",
        type_="check",
    )

    op.drop_column("users", "approval_status")
