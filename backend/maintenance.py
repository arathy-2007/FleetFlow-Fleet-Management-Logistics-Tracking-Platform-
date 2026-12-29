
from datetime import datetime, timezone, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from database import get_db
from auth import require_permission
from models import Maintenance, Vehicle, Trip
from schemas import (
    MaintenanceCreate,
    MaintenanceResponse,
    MaintenanceStatusUpdate,
)


router = APIRouter(
    prefix="/maintenance",
    tags=["Maintenance Management"],
)


def check_trip_conflicts(
    db: Session,
    vehicle_id: int,
    scheduled_start: datetime,
    scheduled_end: datetime,
):
    conflicting_trip = (
        db.query(Trip)
        .filter(
            Trip.vehicle_id == vehicle_id,
            Trip.status.in_(["scheduled", "in_progress"]),
            Trip.scheduled_start < scheduled_end,
            Trip.scheduled_end > scheduled_start,
        )
        .first()
    )

    if conflicting_trip:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Vehicle already has a scheduled or active trip during this maintenance period.",
        )


def check_maintenance_conflicts(
    db: Session,
    vehicle_id: int,
    scheduled_start: datetime,
    scheduled_end: datetime,
    exclude_id: int = None,
):
    query = db.query(Maintenance).filter(
        Maintenance.vehicle_id == vehicle_id,
        Maintenance.status.in_(["scheduled", "in_progress"]),
        Maintenance.scheduled_start < scheduled_end,
        Maintenance.scheduled_end > scheduled_start,
    )

    if exclude_id is not None:
        query = query.filter(
            Maintenance.maintenance_id != exclude_id
        )

    if query.first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This vehicle already has overlapping maintenance scheduled.",
        )


@router.post(
    "/",
    response_model=MaintenanceResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_maintenance(
    data: MaintenanceCreate,
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("maintenance:manage")),
):
    vehicle = (
        db.query(Vehicle)
        .filter(Vehicle.vehicle_id == data.vehicle_id)
        .first()
    )

    if not vehicle:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Vehicle not found.",
        )

    if vehicle.current_status == "inactive":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Maintenance cannot be scheduled for an inactive vehicle.",
        )

    check_maintenance_conflicts(
        db,
        data.vehicle_id,
        data.scheduled_start,
        data.scheduled_end,
    )

    check_trip_conflicts(
        db,
        data.vehicle_id,
        data.scheduled_start,
        data.scheduled_end,
    )

    record = Maintenance(
        vehicle_id=data.vehicle_id,
        maintenance_type=data.maintenance_type,
        description=data.description,
        scheduled_start=data.scheduled_start,
        scheduled_end=data.scheduled_end,
        cost=data.cost,
        service_provider=data.service_provider,
        status="scheduled",
        created_by_user_id=current_user.user_id,
    )

    try:
        db.add(record)
        db.commit()
        db.refresh(record)
        return record

    except Exception:
        db.rollback()
        raise


@router.get(
    "/",
    response_model=list[MaintenanceResponse],
)
def get_maintenance_records(
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("maintenance:read")),
):
    return (
        db.query(Maintenance)
        .order_by(Maintenance.created_at.desc())
        .all()
    )


# MAINTENANCE ALERTS
@router.get("/alerts")
def get_maintenance_alerts(
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("maintenance:read")),
):
    now = datetime.now(timezone.utc)
    next_seven_days = now + timedelta(days=7)

    upcoming = (
        db.query(Maintenance)
        .filter(
            Maintenance.status == "scheduled",
            Maintenance.scheduled_start >= now,
            Maintenance.scheduled_start <= next_seven_days,
        )
        .order_by(Maintenance.scheduled_start.asc())
        .all()
    )

    overdue = (
        db.query(Maintenance)
        .filter(
            Maintenance.status == "scheduled",
            Maintenance.scheduled_start < now,
        )
        .order_by(Maintenance.scheduled_start.asc())
        .all()
    )

    in_progress = (
        db.query(Maintenance)
        .filter(Maintenance.status == "in_progress")
        .order_by(Maintenance.actual_start.asc())
        .all()
    )

    return {
        "generated_at": now,
        "upcoming_count": len(upcoming),
        "overdue_count": len(overdue),
        "in_progress_count": len(in_progress),
        "upcoming": upcoming,
        "overdue": overdue,
        "in_progress": in_progress,
    }


# MAINTENANCE REPORTS
@router.get("/reports")
def get_maintenance_reports(
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("reports:read")),
):
    records = (
        db.query(Maintenance)
        .order_by(Maintenance.created_at.desc())
        .all()
    )

    status_counts = {
        "scheduled": 0,
        "in_progress": 0,
        "completed": 0,
        "cancelled": 0,
    }

    total_cost = Decimal("0.00")
    vehicle_breakdown = {}

    for record in records:
        if record.status in status_counts:
            status_counts[record.status] += 1

        record_cost = record.cost or Decimal("0.00")
        total_cost += record_cost

        vehicle = (
            db.query(Vehicle)
            .filter(Vehicle.vehicle_id == record.vehicle_id)
            .first()
        )

        registration = (
            vehicle.registration_number if vehicle else "Unknown"
        )

        if record.vehicle_id not in vehicle_breakdown:
            vehicle_breakdown[record.vehicle_id] = {
                "vehicle_id": record.vehicle_id,
                "registration_number": registration,
                "maintenance_count": 0,
                "total_cost": Decimal("0.00"),
            }

        vehicle_breakdown[record.vehicle_id]["maintenance_count"] += 1
        vehicle_breakdown[record.vehicle_id]["total_cost"] += record_cost

    return {
        "total_records": len(records),
        "status_counts": status_counts,
        "total_maintenance_cost": total_cost,
        "vehicle_breakdown": list(vehicle_breakdown.values()),
        "maintenance_history": records,
    }


@router.get(
    "/{maintenance_id}",
    response_model=MaintenanceResponse,
)
def get_maintenance_record(
    maintenance_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("maintenance:read")),
):
    record = (
        db.query(Maintenance)
        .filter(Maintenance.maintenance_id == maintenance_id)
        .first()
    )

    if not record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Maintenance record not found.",
        )

    return record


@router.patch(
    "/{maintenance_id}/status",
    response_model=MaintenanceResponse,
)
def update_maintenance_status(
    maintenance_id: int,
    data: MaintenanceStatusUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("maintenance:manage")),
):
    record = (
        db.query(Maintenance)
        .filter(Maintenance.maintenance_id == maintenance_id)
        .first()
    )

    if not record:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Maintenance record not found.",
        )

    allowed_transitions = {
        "scheduled": {"in_progress", "cancelled"},
        "in_progress": {"completed", "cancelled"},
        "completed": set(),
        "cancelled": set(),
    }

    if data.status not in allowed_transitions.get(record.status, set()):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot change maintenance status from '{record.status}' to '{data.status}'.",
        )

    vehicle = (
        db.query(Vehicle)
        .filter(Vehicle.vehicle_id == record.vehicle_id)
        .first()
    )

    if not vehicle:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Associated vehicle not found.",
        )

    now = datetime.now(timezone.utc)

    if data.status == "in_progress":
        if vehicle.current_status != "available":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Vehicle is not available to start maintenance.",
            )

        active_trip = (
            db.query(Trip)
            .filter(
                Trip.vehicle_id == record.vehicle_id,
                Trip.status == "in_progress",
            )
            .first()
        )

        if active_trip:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Maintenance cannot start while the vehicle is on an active trip.",
            )

        check_trip_conflicts(
            db,
            record.vehicle_id,
            now,
            record.scheduled_end,
        )

        record.actual_start = now
        vehicle.current_status = "under_maintenance"

    if data.status == "completed":
        record.actual_end = now

    if data.status == "cancelled" and record.status == "in_progress":
        record.actual_end = now

    record.status = data.status

    if data.cost is not None:
        record.cost = data.cost

    if data.service_provider is not None:
        record.service_provider = data.service_provider

    if data.status in {"completed", "cancelled"}:
        other_active_maintenance = (
            db.query(Maintenance)
            .filter(
                Maintenance.vehicle_id == record.vehicle_id,
                Maintenance.maintenance_id != record.maintenance_id,
                Maintenance.status == "in_progress",
            )
            .first()
        )

        if (
            vehicle.current_status == "under_maintenance"
            and not other_active_maintenance
        ):
            vehicle.current_status = "available"

    try:
        db.commit()
        db.refresh(record)
        return record

    except Exception:
        db.rollback()
        raise
