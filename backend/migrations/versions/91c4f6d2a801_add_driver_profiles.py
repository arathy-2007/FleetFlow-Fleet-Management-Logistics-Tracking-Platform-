"""add driver registration profile details

Revision ID: 91c4f6d2a801
Revises: 6720e0c327df
Create Date: 2026-12-22
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = '91c4f6d2a801'
down_revision: Union[str, Sequence[str], None] = '5b6b164197b1'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'driver_profiles',
        sa.Column('profile_id', sa.Integer(), primary_key=True),
        sa.Column('driver_id', sa.Integer(), sa.ForeignKey('users.user_id', ondelete='CASCADE'), nullable=False, unique=True, index=True),
        sa.Column('license_number', sa.String(length=80), nullable=False, unique=True),
        sa.Column('license_expiry_date', sa.Date(), nullable=True),
        sa.Column('phone_number', sa.String(length=25), nullable=True),
        sa.Column('address', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    )


def downgrade() -> None:
    op.drop_table('driver_profiles')
