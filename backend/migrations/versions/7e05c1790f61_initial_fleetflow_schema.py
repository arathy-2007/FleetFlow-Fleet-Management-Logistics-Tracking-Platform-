
from alembic import op
import sqlalchemy as sa


# Revision identifiers
revision = "7e05c1790f61"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    # Create users table
    op.create_table(
        "users",
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("full_name", sa.String(length=100), nullable=False),
        sa.Column("email", sa.String(length=150), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("role", sa.String(length=30), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=True
        ),
        sa.CheckConstraint(
            "role IN ('admin', 'fleet_manager', 'driver', 'dispatcher')",
            name="valid_user_role"
        ),
        sa.PrimaryKeyConstraint("user_id")
    )

    # Create vehicles table
    op.create_table(
        "vehicles",
        sa.Column("vehicle_id", sa.Integer(), nullable=False),
        sa.Column("registration_number", sa.String(length=30), nullable=False),
        sa.Column("vehicle_type", sa.String(length=50), nullable=False),
        sa.Column("capacity", sa.Float(), nullable=False),
        sa.Column("fuel_type", sa.String(length=30), nullable=False),
        sa.Column("assigned_driver_id", sa.Integer(), nullable=True),
        sa.Column("current_status", sa.String(length=30), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=True
        ),
        sa.CheckConstraint(
            "current_status IN ('available', 'on_trip', "
            "'under_maintenance', 'inactive')",
            name="valid_vehicle_status"
        ),
        sa.ForeignKeyConstraint(
            ["assigned_driver_id"],
            ["users.user_id"],
            name="vehicles_assigned_driver_id_fkey"
        ),
        sa.PrimaryKeyConstraint("vehicle_id")
    )

    # Create indexes for users
    op.create_index(
        "ix_users_user_id",
        "users",
        ["user_id"],
        unique=False
    )

    op.create_index(
        "ix_users_email",
        "users",
        ["email"],
        unique=True
    )

    # Create indexes for vehicles
    op.create_index(
        "ix_vehicles_vehicle_id",
        "vehicles",
        ["vehicle_id"],
        unique=False
    )

    op.create_index(
        "ix_vehicles_registration_number",
        "vehicles",
        ["registration_number"],
        unique=True
    )


def downgrade():
    # Remove vehicles first because it references users
    op.drop_index(
        "ix_vehicles_registration_number",
        table_name="vehicles"
    )
    op.drop_index(
        "ix_vehicles_vehicle_id",
        table_name="vehicles"
    )
    op.drop_table("vehicles")

    # Remove users
    op.drop_index(
        "ix_users_email",
        table_name="users"
    )
    op.drop_index(
        "ix_users_user_id",
        table_name="users"
    )
    op.drop_table("users")
