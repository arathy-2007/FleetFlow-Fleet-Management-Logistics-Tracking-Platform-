
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from pydantic import BaseModel, Field, field_validator
from typing import Literal

from database import get_db
from models import Vehicle, User, Trip, DriverProfile, DriverAttendance
from auth import require_permission

router = APIRouter(prefix="/fleet", tags=["Fleet Management"])


class VehicleCreate(BaseModel):
    registration_number: str = Field(min_length=1, max_length=30)
    vehicle_type: str = Field(min_length=1, max_length=50)
    capacity: float = Field(gt=0)
    fuel_type: str = Field(min_length=1, max_length=30)
    assigned_driver_id: int | None = Field(default=None, gt=0)
    current_status: Literal[
        "available",
        "on_trip",
        "under_maintenance",
        "inactive"
    ] = "available"
    @field_validator("registration_number", "vehicle_type", "fuel_type")
    @classmethod
    def clean_text(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("This field cannot be empty")
        return value


@router.get("/dashboard")
def get_fleet_dashboard(
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("fleet:read"))
):
    total_vehicles = db.query(Vehicle).count()

    available_vehicles = db.query(Vehicle).filter(
        Vehicle.current_status == "available"
    ).count()

    vehicles_on_trip = db.query(Vehicle).filter(
        Vehicle.current_status == "on_trip"
    ).count()

    vehicles_in_maintenance = db.query(Vehicle).filter(
        Vehicle.current_status == "under_maintenance"
    ).count()

    utilization = (
        (vehicles_on_trip / total_vehicles) * 100
        if total_vehicles > 0 else 0
    )

    return {
        "total_vehicles": total_vehicles,
        "available_vehicles": available_vehicles,
        "vehicles_on_trip": vehicles_on_trip,
        "vehicles_in_maintenance": vehicles_in_maintenance,
        "fleet_utilization": round(utilization, 2)
    }


@router.post("/vehicles", status_code=201)
def register_vehicle(
    vehicle_data: VehicleCreate,
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("fleet:manage"))
):
    existing_vehicle = db.query(Vehicle).filter(
        Vehicle.registration_number == vehicle_data.registration_number
    ).first()

    if existing_vehicle:
        raise HTTPException(
            status_code=409,
            detail="A vehicle with this registration number already exists"
        )

    if vehicle_data.assigned_driver_id is not None:
        driver = db.query(User).filter(
            User.user_id == vehicle_data.assigned_driver_id,
            User.role == "driver",
            User.is_active.is_(True)
        ).first()

        if not driver:
            raise HTTPException(
                status_code=400,
                detail="Assigned driver does not exist or is inactive"
            )

    new_vehicle = Vehicle(
        registration_number=vehicle_data.registration_number,
        vehicle_type=vehicle_data.vehicle_type,
        capacity=vehicle_data.capacity,
        fuel_type=vehicle_data.fuel_type,
        assigned_driver_id=vehicle_data.assigned_driver_id,
        current_status=vehicle_data.current_status
    )

    try:
        db.add(new_vehicle)
        db.commit()
        db.refresh(new_vehicle)
        return new_vehicle
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Vehicle registration number already exists"
        )


@router.get("/vehicles")
def get_all_vehicles(
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("fleet:read"))
):
    return db.query(Vehicle).order_by(Vehicle.vehicle_id.desc()).all()


@router.get("/vehicles/{vehicle_id}")
def get_vehicle(
    vehicle_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("fleet:read"))
):
    vehicle = db.query(Vehicle).filter(
        Vehicle.vehicle_id == vehicle_id
    ).first()

    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found")

    return vehicle


@router.get("/drivers")
def get_available_drivers(
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("drivers:read"))
):
    drivers = (
        db.query(User)
        .filter(
            User.role == "driver",
            User.is_active.is_(True)
        )
        .order_by(User.user_id.asc())
        .all()
    )

    result = []
    for driver in drivers:
        profile = db.query(DriverProfile).filter(DriverProfile.driver_id == driver.user_id).first()
        vehicle = db.query(Vehicle).filter(Vehicle.assigned_driver_id == driver.user_id).first()
        driver_trips = db.query(Trip).filter(Trip.driver_id == driver.user_id).all()
        attendance_records = db.query(DriverAttendance).filter(DriverAttendance.driver_id == driver.user_id).count()
        completed = sum(1 for trip in driver_trips if trip.status == "completed")
        result.append({
            "user_id": driver.user_id,
            "driver_id": f"DRV-{driver.user_id:05d}",
            "full_name": driver.full_name,
            "email": driver.email,
            "license_number": profile.license_number if profile else None,
            "license_expiry_date": profile.license_expiry_date if profile else None,
            "assigned_vehicle": vehicle.registration_number if vehicle else None,
            "attendance_records": attendance_records,
            "total_trips": len(driver_trips),
            "completed_trips": completed,
            "performance_rate": round((completed / len(driver_trips)) * 100, 1) if driver_trips else 0,
        })
    return result

class VehicleUpdate(BaseModel):
    registration_number: str = Field(min_length=1, max_length=30)
    vehicle_type: str = Field(min_length=1, max_length=50)
    capacity: float = Field(gt=0)
    fuel_type: str = Field(min_length=1, max_length=30)
    assigned_driver_id: int | None = Field(default=None, gt=0)
    current_status: Literal["available", "on_trip", "under_maintenance", "inactive"]

    @field_validator("registration_number", "vehicle_type", "fuel_type")
    @classmethod
    def clean_update_text(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("This field cannot be empty")
        return value


@router.patch("/vehicles/{vehicle_id}")
def update_vehicle(
    vehicle_id: int,
    vehicle_data: VehicleUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("fleet:manage"))
):
    vehicle = db.query(Vehicle).filter(Vehicle.vehicle_id == vehicle_id).first()
    if not vehicle:
        raise HTTPException(status_code=404, detail="Vehicle not found")

    duplicate = db.query(Vehicle).filter(
        Vehicle.registration_number == vehicle_data.registration_number,
        Vehicle.vehicle_id != vehicle_id
    ).first()
    if duplicate:
        raise HTTPException(status_code=409, detail="Registration number is already in use")

    if vehicle_data.assigned_driver_id is not None:
        driver = db.query(User).filter(
            User.user_id == vehicle_data.assigned_driver_id,
            User.role == "driver",
            User.is_active.is_(True)
        ).first()
        if not driver:
            raise HTTPException(status_code=400, detail="Assigned driver does not exist or is inactive")

    if vehicle.current_status == "on_trip" and vehicle_data.current_status != "on_trip":
        active_trip = db.query(Trip).filter(
            Trip.vehicle_id == vehicle_id,
            Trip.status == "in_progress"
        ).first()
        if active_trip:
            raise HTTPException(status_code=400, detail="Cannot change status while vehicle has an active trip")

    for field in ("registration_number", "vehicle_type", "capacity", "fuel_type", "assigned_driver_id", "current_status"):
        setattr(vehicle, field, getattr(vehicle_data, field))
    db.commit()
    db.refresh(vehicle)
    return vehicle
