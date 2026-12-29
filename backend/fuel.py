
from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from database import get_db
from models import FuelLog, Vehicle
from auth import require_permission


router = APIRouter(prefix="/fuel", tags=["Fuel Monitoring"])


class FuelLogCreate(BaseModel):
    vehicle_id: int = Field(gt=0)
    recorded_at: datetime
    quantity_litres: Decimal = Field(
        gt=0, max_digits=10, decimal_places=2
    )
    cost: Decimal = Field(
        ge=0, max_digits=12, decimal_places=2
    )
    odometer_km: Decimal = Field(
        ge=0, max_digits=12, decimal_places=2
    )
    is_full_tank: bool = False
    fuel_station: str | None = Field(default=None, max_length=150)
    notes: str | None = None

    @field_validator("recorded_at")
    @classmethod
    def validate_recorded_at(cls, value):
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError(
                "Recorded date and time must include a timezone"
            )

        if value > datetime.now(timezone.utc):
            raise ValueError("Fuel record cannot be dated in the future")

        return value

    @field_validator("fuel_station", "notes")
    @classmethod
    def clean_optional_text(cls, value):
        if value is not None:
            value = value.strip()
            return value or None
        return value


@router.post("/records", status_code=201)
def create_fuel_record(
    data: FuelLogCreate,
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("fuel:manage"))
):
    vehicle = db.query(Vehicle).filter(
        Vehicle.vehicle_id == data.vehicle_id
    ).first()

    if not vehicle:
        raise HTTPException(
            status_code=404,
            detail="Vehicle not found"
        )

    if vehicle.current_status == "inactive":
        raise HTTPException(
            status_code=400,
            detail="Cannot record fuel for an inactive vehicle"
        )

    previous_record = (
        db.query(FuelLog)
        .filter(FuelLog.vehicle_id == data.vehicle_id)
        .order_by(
            FuelLog.recorded_at.desc(),
            FuelLog.fuel_log_id.desc()
        )
        .first()
    )

    if previous_record:
        if data.recorded_at < previous_record.recorded_at:
            raise HTTPException(
                status_code=400,
                detail="Fuel records must be entered in chronological order"
            )

        if data.odometer_km < previous_record.odometer_km:
            raise HTTPException(
                status_code=400,
                detail="Odometer reading cannot be lower than the previous reading"
            )

    new_record = FuelLog(
        vehicle_id=data.vehicle_id,
        recorded_at=data.recorded_at,
        quantity_litres=data.quantity_litres,
        cost=data.cost,
        odometer_km=data.odometer_km,
        is_full_tank=data.is_full_tank,
        fuel_station=data.fuel_station,
        notes=data.notes,
        recorded_by_user_id=current_user.user_id
    )

    try:
        db.add(new_record)
        db.commit()
        db.refresh(new_record)
        return new_record
    except Exception:
        db.rollback()
        raise


@router.get("/records")
def get_fuel_records(
    vehicle_id: int | None = Query(default=None, gt=0),
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("fuel:read"))
):
    query = db.query(FuelLog)

    if vehicle_id is not None:
        query = query.filter(FuelLog.vehicle_id == vehicle_id)

    return query.order_by(
        FuelLog.recorded_at.desc(),
        FuelLog.fuel_log_id.desc()
    ).all()


@router.get("/analytics")
def get_fuel_analytics(
    vehicle_id: int | None = Query(default=None, gt=0),
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("fuel:read"))
):
    query = db.query(FuelLog)

    if vehicle_id is not None:
        query = query.filter(FuelLog.vehicle_id == vehicle_id)

    records = query.order_by(
        FuelLog.vehicle_id.asc(),
        FuelLog.recorded_at.asc(),
        FuelLog.fuel_log_id.asc()
    ).all()

    total_litres = sum(
        (record.quantity_litres for record in records),
        Decimal("0")
    )

    total_cost = sum(
        (record.cost for record in records),
        Decimal("0")
    )

    vehicle_ids = {record.vehicle_id for record in records}
    vehicle_summaries = []

    for current_vehicle_id in sorted(vehicle_ids):
        vehicle_records = [
            record for record in records
            if record.vehicle_id == current_vehicle_id
        ]

        # Calculate efficiency between consecutive full-tank records.
        # Include every refuelling entry between those two readings.
        previous_full_tank = None
        fuel_since_previous_full_tank = Decimal("0")
        efficiency_values = []

        for record in vehicle_records:
            fuel_since_previous_full_tank += record.quantity_litres

            if record.is_full_tank:
                if previous_full_tank is not None:
                    distance = (
                        record.odometer_km -
                        previous_full_tank.odometer_km
                    )

                    if (
                        distance > 0
                        and fuel_since_previous_full_tank > 0
                    ):
                        efficiency_values.append(
                            distance / fuel_since_previous_full_tank
                        )

                previous_full_tank = record
                fuel_since_previous_full_tank = Decimal("0")

        vehicle = db.query(Vehicle).filter(
            Vehicle.vehicle_id == current_vehicle_id
        ).first()

        average_efficiency = (
            sum(efficiency_values, Decimal("0")) /
            len(efficiency_values)
            if efficiency_values else None
        )

        vehicle_summaries.append({
            "vehicle_id": current_vehicle_id,
            "registration_number": (
                vehicle.registration_number if vehicle else None
            ),
            "fuel_records": len(vehicle_records),
            "total_litres": sum(
                (record.quantity_litres for record in vehicle_records),
                Decimal("0")
            ),
            "total_cost": sum(
                (record.cost for record in vehicle_records),
                Decimal("0")
            ),
            "average_fuel_efficiency_km_per_litre": (
                round(average_efficiency, 2)
                if average_efficiency is not None else None
            ),
            "efficiency_readings": len(efficiency_values)
        })

    return {
        "total_records": len(records),
        "total_litres": round(total_litres, 2),
        "total_fuel_cost": round(total_cost, 2),
        "vehicle_summaries": vehicle_summaries,
        "generated_at": datetime.now(timezone.utc)
    }
