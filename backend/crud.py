
import uuid
from datetime import datetime, timezone

from sqlalchemy.orm import Session

from models import (
    User,
    Vehicle,
    Shipment,
    ShipmentTrackingHistory,
    Trip,
    Maintenance,
    Notification,
)

from security import hash_password


# ---------------- NOTIFICATION HELPERS ----------------

def get_notification_recipients(db: Session, driver_ids=None):
    """
    Get active administrators, fleet managers, dispatchers,
    and the specified active drivers.
    """
    recipients = (
        db.query(User.user_id)
        .filter(
            User.is_active.is_(True),
            User.role.in_([
                "admin",
                "fleet_manager",
                "dispatcher"
            ])
        )
        .all()
    )

    recipient_ids = {row[0] for row in recipients}

    if driver_ids:
        drivers = (
            db.query(User.user_id)
            .filter(
                User.user_id.in_(driver_ids),
                User.role == "driver",
                User.is_active.is_(True)
            )
            .all()
        )

        recipient_ids.update(row[0] for row in drivers)

    return recipient_ids


def add_event_notifications(
    db: Session,
    recipient_ids,
    notification_type: str,
    title: str,
    message: str,
    entity_type: str,
    entity_id: int,
    event_key: str
):
    """
    Add notifications to the current transaction.
    The calling function handles commit and rollback.
    """
    for recipient_id in recipient_ids:
        deduplication_key = f"{event_key}-{recipient_id}"

        notification = Notification(
            recipient_user_id=recipient_id,
            notification_type=notification_type,
            title=title,
            message=message,
            related_entity_type=entity_type,
            related_entity_id=entity_id,
            deduplication_key=deduplication_key,
            is_read=False
        )

        db.add(notification)


# ---------------- USER OPERATIONS ----------------

def get_user_by_email(db: Session, email: str):
    return (
        db.query(User)
        .filter(User.email == email)
        .first()
    )


def get_user_by_id(db: Session, user_id: int):
    return (
        db.query(User)
        .filter(User.user_id == user_id)
        .first()
    )


def get_all_users(db: Session):
    return (
        db.query(User)
        .order_by(User.user_id.desc())
        .all()
    )


def count_active_admins(db: Session):
    return (
        db.query(User)
        .filter(
            User.role == "admin",
            User.is_active.is_(True)
        )
        .count()
    )


def create_user(
    db: Session,
    full_name: str,
    email: str,
    password: str,
    role: str
):
    new_user = User(
        full_name=full_name,
        email=email,
        password_hash=hash_password(password),
        role=role
    )

    try:
        db.add(new_user)
        db.commit()
        db.refresh(new_user)

        return new_user

    except Exception:
        db.rollback()
        raise


def update_user_status(
    db: Session,
    user: User,
    is_active: bool
):
    try:
        user.is_active = is_active

        db.commit()
        db.refresh(user)

        return user

    except Exception:
        db.rollback()
        raise


# ---------------- SHIPMENT OPERATIONS ----------------

def create_shipment(
    db: Session,
    shipment_data,
    changed_by_user_id: int
):
    new_shipment = Shipment(
        sender_name=shipment_data.sender_name,
        receiver_name=shipment_data.receiver_name,
        pickup_address=shipment_data.pickup_address,
        delivery_address=shipment_data.delivery_address,
        estimated_delivery_at=shipment_data.estimated_delivery_at
    )

    try:
        db.add(new_shipment)
        db.flush()

        history = ShipmentTrackingHistory(
            shipment_id=new_shipment.shipment_id,
            previous_status=None,
            new_status="created",
            changed_by_user_id=changed_by_user_id,
            remarks="Shipment created"
        )

        db.add(history)
        db.commit()
        db.refresh(new_shipment)

        return new_shipment

    except Exception:
        db.rollback()
        raise


def get_all_shipments(db: Session):
    return (
        db.query(Shipment)
        .order_by(Shipment.shipment_id.desc())
        .all()
    )


def get_shipment_by_id(db: Session, shipment_id: int):
    return (
        db.query(Shipment)
        .filter(Shipment.shipment_id == shipment_id)
        .first()
    )


def get_shipment_tracking_history(db: Session, shipment_id: int):
    return (
        db.query(ShipmentTrackingHistory)
        .filter(
            ShipmentTrackingHistory.shipment_id == shipment_id
        )
        .order_by(
            ShipmentTrackingHistory.changed_at.asc(),
            ShipmentTrackingHistory.history_id.asc()
        )
        .all()
    )


def update_shipment_status(
    db: Session,
    shipment: Shipment,
    new_status: str,
    changed_by_user_id: int
):
    allowed_transitions = {
        "created": ["assigned", "cancelled"],
        "assigned": ["in_transit", "cancelled"],
        "in_transit": ["delayed", "delivered"],
        "delayed": ["in_transit", "delivered", "cancelled"],
        "delivered": [],
        "cancelled": []
    }

    current_status = shipment.status

    if new_status not in allowed_transitions.get(current_status, []):
        raise ValueError(
            f"Cannot change shipment status from "
            f"{current_status} to {new_status}"
        )

    try:
        history = ShipmentTrackingHistory(
            shipment_id=shipment.shipment_id,
            previous_status=current_status,
            new_status=new_status,
            changed_by_user_id=changed_by_user_id
        )

        shipment.status = new_status
        db.add(history)

        assigned_trip = (
            db.query(Trip)
            .filter(Trip.shipment_id == shipment.shipment_id)
            .order_by(Trip.trip_id.desc())
            .first()
        )

        driver_ids = (
            [assigned_trip.driver_id]
            if assigned_trip else []
        )

        recipient_ids = get_notification_recipients(
            db,
            driver_ids
        )

        db.flush()

        if new_status == "delivered":
            notification_type = "delivery"
            title = "Shipment delivered"
            message = (
                f"Shipment #{shipment.shipment_id} "
                f"has been successfully delivered."
            )
        else:
            notification_type = "shipment_status"
            title = "Shipment status updated"
            message = (
                f"Shipment #{shipment.shipment_id} "
                f"status changed from {current_status} "
                f"to {new_status}."
            )

        add_event_notifications(
            db=db,
            recipient_ids=recipient_ids,
            notification_type=notification_type,
            title=title,
            message=message,
            entity_type="shipment",
            entity_id=shipment.shipment_id,
            event_key=f"shipment-history-{history.history_id}"
        )

        db.commit()
        db.refresh(shipment)

        return shipment

    except Exception:
        db.rollback()
        raise


# ---------------- SHIPMENT ETA UPDATE ----------------

def update_shipment_eta(
    db: Session,
    shipment: Shipment,
    new_eta
):
    old_eta = shipment.estimated_delivery_at

    if old_eta == new_eta:
        return shipment

    try:
        shipment.estimated_delivery_at = new_eta

        assigned_trip = (
            db.query(Trip)
            .filter(
                Trip.shipment_id == shipment.shipment_id,
                Trip.status.in_(["scheduled", "in_progress"])
            )
            .order_by(Trip.trip_id.desc())
            .first()
        )

        driver_ids = (
            [assigned_trip.driver_id]
            if assigned_trip else []
        )

        recipient_ids = get_notification_recipients(
            db,
            driver_ids
        )

        old_eta_text = (
            old_eta.isoformat()
            if old_eta else "Not specified"
        )

        new_eta_text = (
            new_eta.isoformat()
            if new_eta else "Not specified"
        )

        add_event_notifications(
            db=db,
            recipient_ids=recipient_ids,
            notification_type="route_change",
            title="Shipment ETA updated",
            message=(
                f"The estimated delivery time for shipment "
                f"#{shipment.shipment_id} has changed from "
                f"{old_eta_text} to {new_eta_text}."
            ),
            entity_type="shipment",
            entity_id=shipment.shipment_id,
            event_key=(
                f"shipment-eta-{shipment.shipment_id}-"
                f"{uuid.uuid4().hex}"
            )
        )

        db.commit()
        db.refresh(shipment)

        return shipment

    except Exception:
        db.rollback()
        raise


# ---------------- TRIP SCHEDULING OPERATIONS ----------------

def get_all_trips(db: Session):
    return (
        db.query(Trip)
        .order_by(Trip.trip_id.desc())
        .all()
    )


def get_trip_by_id(db: Session, trip_id: int):
    return (
        db.query(Trip)
        .filter(Trip.trip_id == trip_id)
        .first()
    )


def get_driver_trips(db: Session, driver_id: int):
    return (
        db.query(Trip)
        .filter(Trip.driver_id == driver_id)
        .order_by(Trip.scheduled_start.asc())
        .all()
    )


def reassign_trip_driver(
    db: Session,
    trip: Trip,
    new_driver_id: int
):
    if trip.status != "scheduled":
        raise ValueError(
            "Driver can only be reassigned while the trip is scheduled"
        )

    driver = (
        db.query(User)
        .filter(
            User.user_id == new_driver_id,
            User.role == "driver",
            User.is_active.is_(True)
        )
        .first()
    )

    if not driver:
        raise ValueError(
            "Selected driver does not exist or is inactive"
        )

    if trip.driver_id == new_driver_id:
        raise ValueError(
            "This driver is already assigned to the trip"
        )

    conflict = (
        db.query(Trip)
        .filter(
            Trip.driver_id == new_driver_id,
            Trip.trip_id != trip.trip_id,
            Trip.status.in_(["scheduled", "in_progress"]),
            Trip.scheduled_start < trip.scheduled_end,
            Trip.scheduled_end > trip.scheduled_start
        )
        .first()
    )

    if conflict:
        raise ValueError(
            "Selected driver is already assigned to another trip during this time"
        )

    try:
        previous_driver_id = trip.driver_id

        trip.driver_id = new_driver_id

        recipient_ids = get_notification_recipients(
            db,
            [previous_driver_id, new_driver_id]
        )

        add_event_notifications(
            db=db,
            recipient_ids=recipient_ids,
            notification_type="driver_assignment",
            title="Trip driver reassigned",
            message=(
                f"Driver assignment for trip #{trip.trip_id} "
                f"has been changed."
            ),
            entity_type="trip",
            entity_id=trip.trip_id,
            event_key=(
                f"trip-{trip.trip_id}-reassignment-"
                f"{uuid.uuid4().hex}"
            )
        )

        db.commit()
        db.refresh(trip)

        return trip

    except Exception:
        db.rollback()
        raise


def create_trip(
    db: Session,
    trip_data,
    created_by_user_id: int
):
    shipment = (
        db.query(Shipment)
        .filter(
            Shipment.shipment_id == trip_data.shipment_id
        )
        .first()
    )

    if not shipment:
        raise ValueError("Shipment not found")

    if shipment.status != "created":
        raise ValueError(
            "This shipment is not available for a new trip"
        )

    vehicle = (
        db.query(Vehicle)
        .filter(
            Vehicle.vehicle_id == trip_data.vehicle_id
        )
        .first()
    )

    if not vehicle:
        raise ValueError("Vehicle not found")

    if vehicle.current_status != "available":
        raise ValueError("Selected vehicle is not available")

    driver = (
        db.query(User)
        .filter(
            User.user_id == trip_data.driver_id
        )
        .first()
    )

    if not driver:
        raise ValueError("Driver not found")

    if driver.role != "driver":
        raise ValueError("Selected user is not a driver")

    if not driver.is_active:
        raise ValueError("Selected driver account is inactive")

    active_statuses = ["scheduled", "in_progress"]

    overlapping_vehicle_trip = (
        db.query(Trip)
        .filter(
            Trip.vehicle_id == trip_data.vehicle_id,
            Trip.status.in_(active_statuses),
            Trip.scheduled_start < trip_data.scheduled_end,
            Trip.scheduled_end > trip_data.scheduled_start
        )
        .first()
    )

    if overlapping_vehicle_trip:
        raise ValueError(
            "Vehicle is already booked during this time"
        )

    overlapping_driver_trip = (
        db.query(Trip)
        .filter(
            Trip.driver_id == trip_data.driver_id,
            Trip.status.in_(active_statuses),
            Trip.scheduled_start < trip_data.scheduled_end,
            Trip.scheduled_end > trip_data.scheduled_start
        )
        .first()
    )

    if overlapping_driver_trip:
        raise ValueError(
            "Driver is already assigned to another trip during this time"
        )

    overlapping_maintenance = (
        db.query(Maintenance)
        .filter(
            Maintenance.vehicle_id == trip_data.vehicle_id,
            Maintenance.status.in_(["scheduled", "in_progress"]),
            Maintenance.scheduled_start < trip_data.scheduled_end,
            Maintenance.scheduled_end > trip_data.scheduled_start
        )
        .first()
    )

    if overlapping_maintenance:
        raise ValueError(
            "Vehicle has scheduled or ongoing maintenance during this trip"
        )

    new_trip = Trip(
        shipment_id=trip_data.shipment_id,
        vehicle_id=trip_data.vehicle_id,
        driver_id=trip_data.driver_id,
        scheduled_start=trip_data.scheduled_start,
        scheduled_end=trip_data.scheduled_end,
        status="scheduled",
        created_by_user_id=created_by_user_id
    )

    try:
        db.add(new_trip)

        shipment.status = "assigned"

        history = ShipmentTrackingHistory(
            shipment_id=shipment.shipment_id,
            previous_status="created",
            new_status="assigned",
            changed_by_user_id=created_by_user_id,
            remarks="Shipment assigned to a trip"
        )

        db.add(history)
        db.flush()

        recipient_ids = get_notification_recipients(
            db,
            [new_trip.driver_id]
        )

        add_event_notifications(
            db=db,
            recipient_ids=recipient_ids,
            notification_type="driver_assignment",
            title="New trip assigned",
            message=(
                f"You have been assigned trip #{new_trip.trip_id}."
            ),
            entity_type="trip",
            entity_id=new_trip.trip_id,
            event_key=f"trip-{new_trip.trip_id}-assignment"
        )

        db.commit()
        db.refresh(new_trip)

        return new_trip

    except Exception:
        db.rollback()
        raise


# ---------------- TRIP STATUS UPDATE ----------------

def update_trip_status(
    db: Session,
    trip: Trip,
    new_status: str,
    changed_by_user_id: int | None = None
):
    allowed_transitions = {
        "scheduled": ["in_progress", "cancelled"],
        "in_progress": ["completed", "cancelled"],
        "completed": [],
        "cancelled": []
    }

    current_status = trip.status

    if new_status not in allowed_transitions.get(current_status, []):
        raise ValueError(
            f"Cannot change trip status from "
            f"{current_status} to {new_status}"
        )

    try:
        vehicle = (
            db.query(Vehicle)
            .filter(Vehicle.vehicle_id == trip.vehicle_id)
            .first()
        )

        driver = (
            db.query(User)
            .filter(User.user_id == trip.driver_id)
            .first()
        )

        actor_id = (
            changed_by_user_id
            if changed_by_user_id is not None
            else trip.created_by_user_id
        )

        shipment_released = None

        if new_status == "in_progress":

            if not vehicle or vehicle.current_status != "available":
                raise ValueError(
                    "Vehicle is not available to start this trip"
                )

            if (
                not driver
                or driver.role != "driver"
                or not driver.is_active
            ):
                raise ValueError(
                    "Assigned driver does not exist, is inactive, "
                    "or is not a driver"
                )

            maintenance_conflict = (
                db.query(Maintenance)
                .filter(
                    Maintenance.vehicle_id == trip.vehicle_id,
                    Maintenance.status.in_(["scheduled", "in_progress"]),
                    Maintenance.scheduled_start < trip.scheduled_end,
                    Maintenance.scheduled_end > trip.scheduled_start
                )
                .first()
            )

            if maintenance_conflict:
                raise ValueError(
                    "Vehicle has scheduled or ongoing maintenance "
                    "during this trip"
                )

            driver_conflict = (
                db.query(Trip)
                .filter(
                    Trip.driver_id == trip.driver_id,
                    Trip.trip_id != trip.trip_id,
                    Trip.status.in_(["scheduled", "in_progress"]),
                    Trip.scheduled_start < trip.scheduled_end,
                    Trip.scheduled_end > trip.scheduled_start
                )
                .first()
            )

            if driver_conflict:
                raise ValueError(
                    "Driver has another overlapping scheduled "
                    "or ongoing trip"
                )

            trip.actual_start = datetime.now(timezone.utc)
            vehicle.current_status = "on_trip"

        elif new_status == "completed":

            trip.actual_end = datetime.now(timezone.utc)

            if vehicle and vehicle.current_status == "on_trip":
                vehicle.current_status = "available"

        elif new_status == "cancelled":

            # If an in-progress trip is cancelled, stop the trip
            # and release its vehicle.
            if current_status == "in_progress":
                trip.actual_end = datetime.now(timezone.utc)

                if vehicle and vehicle.current_status == "on_trip":
                    vehicle.current_status = "available"

            # Release the shipment for BOTH scheduled and
            # in-progress trip cancellations.
            shipment = (
                db.query(Shipment)
                .filter(
                    Shipment.shipment_id == trip.shipment_id
                )
                .first()
            )

            # Only active shipment statuses can be released.
            # Delivered and independently cancelled shipments
            # must not be reopened.
            releasable_statuses = [
                "assigned",
                "in_transit",
                "delayed"
            ]

            if shipment and shipment.status in releasable_statuses:
                previous_shipment_status = shipment.status
                shipment.status = "created"

                shipment_history = ShipmentTrackingHistory(
                    shipment_id=shipment.shipment_id,
                    previous_status=previous_shipment_status,
                    new_status="created",
                    changed_by_user_id=actor_id,
                    remarks=(
                        f"Shipment released from status "
                        f"'{previous_shipment_status}' because "
                        f"trip #{trip.trip_id} was cancelled. "
                        f"Shipment is available for rescheduling."
                    )
                )

                db.add(shipment_history)
                shipment_released = shipment

        trip.status = new_status

        notification_details = {
            "in_progress": (
                "Trip started",
                f"Trip #{trip.trip_id} has started."
            ),
            "completed": (
                "Trip completed",
                f"Trip #{trip.trip_id} has been completed."
            ),
            "cancelled": (
                "Trip cancelled",
                f"Trip #{trip.trip_id} has been cancelled."
            )
        }

        title, message = notification_details[new_status]

        recipient_ids = get_notification_recipients(
            db,
            [trip.driver_id]
        )

        add_event_notifications(
            db=db,
            recipient_ids=recipient_ids,
            notification_type="route_change",
            title=title,
            message=message,
            entity_type="trip",
            entity_id=trip.trip_id,
            event_key=f"trip-{trip.trip_id}-status-{new_status}"
        )

        if shipment_released:
            shipment_recipients = get_notification_recipients(
                db,
                [trip.driver_id]
            )

            db.flush()

            add_event_notifications(
                db=db,
                recipient_ids=shipment_recipients,
                notification_type="shipment_status",
                title="Shipment available for reassignment",
                message=(
                    f"Shipment #{shipment_released.shipment_id} "
                    f"is available for a new trip because "
                    f"trip #{trip.trip_id} was cancelled."
                ),
                entity_type="shipment",
                entity_id=shipment_released.shipment_id,
                event_key=(
                    f"shipment-released-trip-{trip.trip_id}"
                )
            )

        db.commit()
        db.refresh(trip)

        if shipment_released:
            db.refresh(shipment_released)

        return trip

    except Exception:
        db.rollback()
        raise
