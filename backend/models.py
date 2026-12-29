
from sqlalchemy import Numeric
from sqlalchemy import (
    Column,
    Integer,
    String,
    Boolean,
    DateTime,
    Date,
    CheckConstraint,
    UniqueConstraint,
    Float,
    ForeignKey,
    Text
)
from sqlalchemy.sql import func

from database import Base


class User(Base):
    __tablename__ = "users"

    __table_args__ = (
        CheckConstraint(
            "role IN ('admin', 'fleet_manager', 'driver', 'dispatcher')",
            name="valid_user_role"
        ),
        CheckConstraint(
            "approval_status IN ('pending', 'approved', 'rejected')",
            name="valid_approval_status"
        ),
    )

    user_id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(100), nullable=False)
    email = Column(String(150), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(30), nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)

    approval_status = Column(
        String(20),
        default="approved",
        server_default="approved",
        nullable=False
    )

    created_at = Column(DateTime(timezone=True), server_default=func.now())


class DriverProfile(Base):
    __tablename__ = "driver_profiles"

    profile_id = Column(Integer, primary_key=True, index=True)
    driver_id = Column(Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    license_number = Column(String(80), nullable=False, unique=True)
    license_expiry_date = Column(Date, nullable=True)
    phone_number = Column(String(25), nullable=True)
    address = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class Vehicle(Base):
    __tablename__ = "vehicles"

    __table_args__ = (
        CheckConstraint(
            "current_status IN ('available', 'on_trip', 'under_maintenance', 'inactive')",
            name="valid_vehicle_status"
        ),
    )

    vehicle_id = Column(Integer, primary_key=True, index=True)
    registration_number = Column(
        String(30),
        unique=True,
        nullable=False,
        index=True
    )
    vehicle_type = Column(String(50), nullable=False)
    capacity = Column(Float, nullable=False)
    fuel_type = Column(String(30), nullable=False)
    assigned_driver_id = Column(
        Integer,
        ForeignKey("users.user_id"),
        nullable=True
    )
    current_status = Column(
        String(30),
        default="available",
        nullable=False
    )
    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now()
    )


# MILESTONE 2: SHIPMENT MANAGEMENT

class Shipment(Base):
    __tablename__ = "shipments"

    __table_args__ = (
        CheckConstraint(
            "status IN ('created', 'assigned', 'in_transit', "
            "'delayed', 'delivered', 'cancelled')",
            name="valid_shipment_status"
        ),
    )

    shipment_id = Column(Integer, primary_key=True, index=True)
    sender_name = Column(String(100), nullable=False)
    receiver_name = Column(String(100), nullable=False)
    pickup_address = Column(Text, nullable=False)
    delivery_address = Column(Text, nullable=False)
    status = Column(String(30), default="created", nullable=False)
    estimated_delivery_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now()
    )


class ShipmentTrackingHistory(Base):
    __tablename__ = "shipment_tracking_history"

    history_id = Column(Integer, primary_key=True, index=True)
    shipment_id = Column(
        Integer,
        ForeignKey("shipments.shipment_id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    previous_status = Column(String(30), nullable=True)
    new_status = Column(String(30), nullable=False)
    changed_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )
    changed_by_user_id = Column(
        Integer,
        ForeignKey("users.user_id"),
        nullable=False
    )
    remarks = Column(Text, nullable=True)


# MILESTONE 2: TRIP SCHEDULING

class Trip(Base):
    __tablename__ = "trips"

    __table_args__ = (
        CheckConstraint(
            "status IN ('scheduled', 'in_progress', 'completed', 'cancelled')",
            name="valid_trip_status"
        ),
    )

    trip_id = Column(Integer, primary_key=True, index=True)
    shipment_id = Column(
        Integer,
        ForeignKey("shipments.shipment_id"),
        nullable=False,
        index=True
    )
    vehicle_id = Column(
        Integer,
        ForeignKey("vehicles.vehicle_id"),
        nullable=False,
        index=True
    )
    driver_id = Column(
        Integer,
        ForeignKey("users.user_id"),
        nullable=False,
        index=True
    )
    scheduled_start = Column(DateTime(timezone=True), nullable=False)
    scheduled_end = Column(DateTime(timezone=True), nullable=False)
    actual_start = Column(DateTime(timezone=True), nullable=True)
    actual_end = Column(DateTime(timezone=True), nullable=True)
    status = Column(String(30), default="scheduled", nullable=False)
    created_by_user_id = Column(
        Integer,
        ForeignKey("users.user_id"),
        nullable=False
    )
    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )


# MILESTONE 3: MAINTENANCE MANAGEMENT

class Maintenance(Base):
    __tablename__ = "maintenance"

    __table_args__ = (
        CheckConstraint(
            "status IN ('scheduled', 'in_progress', 'completed', 'cancelled')",
            name="valid_maintenance_status"
        ),
        CheckConstraint(
            "scheduled_end > scheduled_start",
            name="valid_maintenance_schedule"
        ),
        CheckConstraint(
            "cost IS NULL OR cost >= 0",
            name="valid_maintenance_cost"
        ),
    )

    maintenance_id = Column(Integer, primary_key=True, index=True)
    vehicle_id = Column(
        Integer,
        ForeignKey("vehicles.vehicle_id"),
        nullable=False,
        index=True
    )
    maintenance_type = Column(String(50), nullable=False)
    description = Column(Text, nullable=False)
    scheduled_start = Column(DateTime(timezone=True), nullable=False)
    scheduled_end = Column(DateTime(timezone=True), nullable=False)
    actual_start = Column(DateTime(timezone=True), nullable=True)
    actual_end = Column(DateTime(timezone=True), nullable=True)
    status = Column(String(30), default="scheduled", nullable=False)
    cost = Column(Numeric(12, 2), nullable=True)
    service_provider = Column(String(150), nullable=True)
    created_by_user_id = Column(
        Integer,
        ForeignKey("users.user_id"),
        nullable=False
    )
    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False
    )


# MILESTONE 3: FUEL MONITORING

class FuelLog(Base):
    __tablename__ = "fuel_logs"

    __table_args__ = (
        CheckConstraint("quantity_litres > 0", name="valid_fuel_quantity"),
        CheckConstraint("cost >= 0", name="valid_fuel_cost"),
        CheckConstraint("odometer_km >= 0", name="valid_fuel_odometer"),
    )

    fuel_log_id = Column(Integer, primary_key=True, index=True)
    vehicle_id = Column(
        Integer,
        ForeignKey("vehicles.vehicle_id"),
        nullable=False,
        index=True
    )
    recorded_at = Column(DateTime(timezone=True), nullable=False, index=True)
    quantity_litres = Column(Numeric(10, 2), nullable=False)
    cost = Column(Numeric(12, 2), nullable=False)
    odometer_km = Column(Numeric(12, 2), nullable=False)
    is_full_tank = Column(Boolean, default=False, nullable=False)
    fuel_station = Column(String(150), nullable=True)
    notes = Column(Text, nullable=True)
    recorded_by_user_id = Column(
        Integer,
        ForeignKey("users.user_id"),
        nullable=False
    )
    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )


# NOTIFICATION MODULE

class Notification(Base):
    __tablename__ = "notifications"

    __table_args__ = (
        CheckConstraint(
            "notification_type IN ("
            "'maintenance', "
            "'delivery', "
            "'driver_assignment', "
            "'shipment_status', "
            "'route_change'"
            ")",
            name="valid_notification_type"
        ),
    )

    notification_id = Column(Integer, primary_key=True, index=True)
    recipient_user_id = Column(
        Integer,
        ForeignKey("users.user_id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    notification_type = Column(String(40), nullable=False)
    title = Column(String(200), nullable=False)
    message = Column(Text, nullable=False)
    related_entity_type = Column(String(50), nullable=True)
    related_entity_id = Column(Integer, nullable=True)
    deduplication_key = Column(String(255), unique=True, nullable=False)
    is_read = Column(Boolean, default=False, nullable=False)
    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )
    read_at = Column(DateTime(timezone=True), nullable=True)


# DRIVER ATTENDANCE MANAGEMENT

class DriverAttendance(Base):
    __tablename__ = "driver_attendance"

    __table_args__ = (
        UniqueConstraint(
            "driver_id",
            "attendance_date",
            name="unique_driver_attendance_per_day"
        ),
        CheckConstraint(
            "status IN ('present', 'absent')",
            name="valid_attendance_status"
        ),
        CheckConstraint(
            "check_out IS NULL OR check_in IS NOT NULL",
            name="valid_attendance_checkout"
        ),
        CheckConstraint(
            "check_out IS NULL OR check_out >= check_in",
            name="valid_attendance_time"
        ),
    )

    attendance_id = Column(Integer, primary_key=True, index=True)
    driver_id = Column(
        Integer,
        ForeignKey("users.user_id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    attendance_date = Column(Date, nullable=False, index=True)
    check_in = Column(DateTime(timezone=True), nullable=True)
    check_out = Column(DateTime(timezone=True), nullable=True)
    status = Column(String(20), default="present", nullable=False)
    marked_by_user_id = Column(
        Integer,
        ForeignKey("users.user_id"),
        nullable=True
    )
    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )


# BACKGROUND JOBS (CELERY)

class BackgroundJob(Base):
    __tablename__ = "background_jobs"

    job_id = Column(Integer, primary_key=True, index=True)
    task_id = Column(String(255), unique=True, nullable=False, index=True)
    task_name = Column(String(150), nullable=False)
    status = Column(String(30), default="PENDING", nullable=False)
    triggered_by_user_id = Column(
        Integer,
        ForeignKey("users.user_id"),
        nullable=False
    )
    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )
    finished_at = Column(DateTime(timezone=True), nullable=True)
    result_summary = Column(Text, nullable=True)
    error_message = Column(Text, nullable=True)


# DRIVER ACTIVITY LOGS

class DriverActivityLog(Base):
    __tablename__ = "driver_activity_logs"

    __table_args__ = (
        CheckConstraint(
            "activity_type IN ("
            "'trip_assigned', "
            "'trip_reassigned', "
            "'trip_started', "
            "'trip_completed', "
            "'trip_cancelled', "
            "'attendance_check_in', "
            "'attendance_check_out', "
            "'attendance_marked_absent'"
            ")",
            name="valid_driver_activity_type"
        ),
    )

    activity_id = Column(Integer, primary_key=True, index=True)
    driver_id = Column(
        Integer,
        ForeignKey("users.user_id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )
    activity_type = Column(String(50), nullable=False)
    description = Column(Text, nullable=False)
    related_entity_type = Column(String(50), nullable=True)
    related_entity_id = Column(Integer, nullable=True)
    performed_by_user_id = Column(
        Integer,
        ForeignKey("users.user_id"),
        nullable=False
    )
    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
        index=True
    )
