
from datetime import datetime, timedelta, timezone

from sqlalchemy.dialects.postgresql import insert

from celery_app import celery_app
from database import SessionLocal
from models import Maintenance, Vehicle, User, Notification, Trip, Shipment


def get_alert_details(maintenance, alert_type, vehicle):
    """Build the maintenance notification title and message."""

    registration = (
        vehicle.registration_number
        if vehicle
        else f"Vehicle ID {maintenance.vehicle_id}"
    )

    if alert_type == "upcoming":
        title = "Upcoming vehicle maintenance"
        message = (
            f"Maintenance ({maintenance.maintenance_type}) for vehicle "
            f"{registration} is scheduled to start on "
            f"{maintenance.scheduled_start.isoformat()}."
        )

    elif alert_type == "overdue":
        title = "Overdue vehicle maintenance"
        message = (
            f"Scheduled maintenance ({maintenance.maintenance_type}) "
            f"for vehicle {registration} has passed its scheduled start "
            f"time and has not been started."
        )

    else:
        title = "Vehicle maintenance in progress"
        message = (
            f"Maintenance ({maintenance.maintenance_type}) for vehicle "
            f"{registration} is currently in progress."
        )

    return title, message


def get_general_recipient_ids(db):
    """Get active Admin, Fleet Manager and Dispatcher accounts."""

    recipients = (
        db.query(User.user_id)
        .filter(
            User.is_active.is_(True),
            User.role.in_([
                "admin",
                "fleet_manager",
                "dispatcher",
            ]),
        )
        .all()
    )

    return {row[0] for row in recipients}


def get_active_driver_ids(db, driver_ids):
    """Return only active accounts belonging to assigned drivers."""

    if not driver_ids:
        return set()

    drivers = (
        db.query(User.user_id)
        .filter(
            User.user_id.in_(driver_ids),
            User.role == "driver",
            User.is_active.is_(True),
        )
        .all()
    )

    return {row[0] for row in drivers}


def create_background_notification(
    db,
    recipient_ids,
    notification_type,
    title,
    message,
    entity_type,
    entity_id,
    event_key,
):
    """Insert notifications while safely ignoring duplicate events."""

    created = 0

    for recipient_id in recipient_ids:
        notification_data = {
            "recipient_user_id": recipient_id,
            "notification_type": notification_type,
            "title": title,
            "message": message,
            "related_entity_type": entity_type,
            "related_entity_id": entity_id,
            "deduplication_key": f"{event_key}:user:{recipient_id}",
            "is_read": False,
        }

        statement = (
            insert(Notification)
            .values(**notification_data)
            .on_conflict_do_nothing(
                index_elements=["deduplication_key"]
            )
        )

        result = db.execute(statement)

        if result.rowcount == 1:
            created += 1

    return created


# ---------------------------------------------------------
# TASK 1: MAINTENANCE ALERTS
# ---------------------------------------------------------

@celery_app.task(
    name="tasks.maintenance_tasks.check_maintenance_alerts"
)
def check_maintenance_alerts():
    """Generate notifications from real maintenance records."""

    db = SessionLocal()

    try:
        now = datetime.now(timezone.utc)
        next_seven_days = now + timedelta(days=7)

        upcoming = (
            db.query(Maintenance)
            .filter(
                Maintenance.status == "scheduled",
                Maintenance.scheduled_start >= now,
                Maintenance.scheduled_start <= next_seven_days,
            )
            .all()
        )

        overdue = (
            db.query(Maintenance)
            .filter(
                Maintenance.status == "scheduled",
                Maintenance.scheduled_start < now,
            )
            .all()
        )

        in_progress = (
            db.query(Maintenance)
            .filter(
                Maintenance.status == "in_progress"
            )
            .all()
        )

        general_recipient_ids = get_general_recipient_ids(db)

        alert_groups = [
            ("upcoming", upcoming),
            ("overdue", overdue),
            ("in_progress", in_progress),
        ]

        notifications_created = 0

        for alert_type, maintenance_records in alert_groups:
            for maintenance in maintenance_records:

                vehicle = (
                    db.query(Vehicle)
                    .filter(
                        Vehicle.vehicle_id == maintenance.vehicle_id
                    )
                    .first()
                )

                recipient_ids = set(general_recipient_ids)

                if vehicle and vehicle.assigned_driver_id:
                    recipient_ids.update(
                        get_active_driver_ids(
                            db,
                            [vehicle.assigned_driver_id],
                        )
                    )

                title, message = get_alert_details(
                    maintenance,
                    alert_type,
                    vehicle,
                )

                scheduled_time = (
                    maintenance.scheduled_start.isoformat()
                )

                event_key = (
                    f"maintenance:{maintenance.maintenance_id}:"
                    f"{alert_type}:{scheduled_time}"
                )

                notifications_created += create_background_notification(
                    db=db,
                    recipient_ids=recipient_ids,
                    notification_type="maintenance",
                    title=title,
                    message=message,
                    entity_type="maintenance",
                    entity_id=maintenance.maintenance_id,
                    event_key=event_key,
                )

        db.commit()

        return {
            "status": "success",
            "upcoming_maintenance_count": len(upcoming),
            "overdue_maintenance_count": len(overdue),
            "in_progress_maintenance_count": len(in_progress),
            "notifications_created": notifications_created,
            "checked_at": now.isoformat(),
        }

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()


# ---------------------------------------------------------
# TASK 2: OVERDUE TRIP MONITORING
# ---------------------------------------------------------

@celery_app.task(
    name="tasks.maintenance_tasks.check_overdue_trips"
)
def check_overdue_trips():
    """Notify relevant users about trips past their scheduled end."""

    db = SessionLocal()

    try:
        now = datetime.now(timezone.utc)

        overdue_trips = (
            db.query(Trip)
            .filter(
                Trip.status == "in_progress",
                Trip.scheduled_end < now,
                Trip.actual_end.is_(None),
            )
            .all()
        )

        general_recipient_ids = get_general_recipient_ids(db)
        notifications_created = 0

        for trip in overdue_trips:
            recipient_ids = set(general_recipient_ids)

            recipient_ids.update(
                get_active_driver_ids(db, [trip.driver_id])
            )

            event_key = (
                f"overdue-trip:{trip.trip_id}:"
                f"{trip.scheduled_end.isoformat()}"
            )

            notifications_created += create_background_notification(
                db=db,
                recipient_ids=recipient_ids,
                notification_type="route_change",
                title="Trip is overdue",
                message=(
                    f"Trip {trip.trip_id} has passed its scheduled "
                    f"end time ({trip.scheduled_end.isoformat()}) "
                    f"but is still marked as in progress."
                ),
                entity_type="trip",
                entity_id=trip.trip_id,
                event_key=event_key,
            )

        db.commit()

        return {
            "status": "success",
            "overdue_trip_count": len(overdue_trips),
            "notifications_created": notifications_created,
            "checked_at": now.isoformat(),
        }

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()


# ---------------------------------------------------------
# TASK 3: OVERDUE SHIPMENT MONITORING
# ---------------------------------------------------------

@celery_app.task(
    name="tasks.maintenance_tasks.check_overdue_shipments"
)
def check_overdue_shipments():
    """Notify relevant users about shipments past their ETA."""

    db = SessionLocal()

    try:
        now = datetime.now(timezone.utc)

        overdue_shipments = (
            db.query(Shipment)
            .filter(
                Shipment.status.in_([
                    "assigned",
                    "in_transit",
                    "delayed",
                ]),
                Shipment.estimated_delivery_at.isnot(None),
                Shipment.estimated_delivery_at < now,
            )
            .all()
        )

        general_recipient_ids = get_general_recipient_ids(db)
        notifications_created = 0

        for shipment in overdue_shipments:

            # Find drivers assigned to non-completed trips
            # associated with this shipment.
            assigned_driver_ids = (
                db.query(Trip.driver_id)
                .filter(
                    Trip.shipment_id == shipment.shipment_id,
                    Trip.status.notin_([
                        "completed",
                        "cancelled",
                    ]),
                )
                .all()
            )

            driver_ids = {
                row[0] for row in assigned_driver_ids
            }

            recipient_ids = set(general_recipient_ids)
            recipient_ids.update(
                get_active_driver_ids(db, driver_ids)
            )

            eta = shipment.estimated_delivery_at.isoformat()

            event_key = (
                f"overdue-shipment:{shipment.shipment_id}:{eta}"
            )

            notifications_created += create_background_notification(
                db=db,
                recipient_ids=recipient_ids,
                notification_type="shipment_status",
                title="Shipment delivery is overdue",
                message=(
                    f"Shipment {shipment.shipment_id} has passed "
                    f"its estimated delivery time ({eta}) "
                    f"and has not been marked as delivered."
                ),
                entity_type="shipment",
                entity_id=shipment.shipment_id,
                event_key=event_key,
            )

        db.commit()

        return {
            "status": "success",
            "overdue_shipment_count": len(overdue_shipments),
            "notifications_created": notifications_created,
            "checked_at": now.isoformat(),
        }

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()
