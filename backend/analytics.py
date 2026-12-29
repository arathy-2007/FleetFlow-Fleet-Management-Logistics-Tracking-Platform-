from datetime import datetime, timezone
from decimal import Decimal
from collections import defaultdict

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from database import get_db
from auth import require_permission
from models import (
    Vehicle,
    Trip,
    Shipment,
    Maintenance,
    User,
    FuelLog,
)


router = APIRouter(
    prefix="/analytics",
    tags=["Operational Analytics"],
)


@router.get("/overview")
def get_operational_analytics(
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("analytics:read")),
):
    vehicles = db.query(Vehicle).all()
    trips = db.query(Trip).all()
    shipments = db.query(Shipment).all()
    maintenance_records = db.query(Maintenance).all()
    fuel_logs = (
        db.query(FuelLog)
        .order_by(FuelLog.recorded_at.asc())
        .all()
    )

    drivers = (
        db.query(User)
        .filter(
            User.role == "driver",
            User.is_active.is_(True)
        )
        .order_by(User.full_name.asc())
        .all()
    )

    vehicle_lookup = {
        vehicle.vehicle_id: vehicle
        for vehicle in vehicles
    }

    # FLEET ANALYTICS

    vehicle_status_counts = {
        "available": 0,
        "on_trip": 0,
        "under_maintenance": 0,
        "inactive": 0,
    }

    for vehicle in vehicles:
        if vehicle.current_status in vehicle_status_counts:
            vehicle_status_counts[vehicle.current_status] += 1

    total_vehicles = len(vehicles)
    active_fleet = (
        total_vehicles - vehicle_status_counts["inactive"]
    )

    fleet_utilization = (
        vehicle_status_counts["on_trip"] / active_fleet * 100
        if active_fleet else 0
    )

    # TRIP ANALYTICS

    trip_status_counts = {
        "scheduled": 0,
        "in_progress": 0,
        "completed": 0,
        "cancelled": 0,
    }

    for trip in trips:
        if trip.status in trip_status_counts:
            trip_status_counts[trip.status] += 1

    non_cancelled_trips = (
        len(trips) - trip_status_counts["cancelled"]
    )

    trip_completion_rate = (
        trip_status_counts["completed"] / non_cancelled_trips * 100
        if non_cancelled_trips else 0
    )

    # SHIPMENT ANALYTICS

    shipment_status_counts = {
        "created": 0,
        "assigned": 0,
        "in_transit": 0,
        "delayed": 0,
        "delivered": 0,
        "cancelled": 0,
    }

    for shipment in shipments:
        if shipment.status in shipment_status_counts:
            shipment_status_counts[shipment.status] += 1

    active_shipments = (
        shipment_status_counts["assigned"]
        + shipment_status_counts["in_transit"]
        + shipment_status_counts["delayed"]
    )

    non_cancelled_shipments = (
        len(shipments) - shipment_status_counts["cancelled"]
    )

    delivery_completion_rate = (
        shipment_status_counts["delivered"]
        / non_cancelled_shipments * 100
        if non_cancelled_shipments else 0
    )

    # Logistics ETA indicators are based on the ETA values saved on shipments.
    current_time = datetime.now(timezone.utc)
    active_shipment_records = [
        shipment for shipment in shipments
        if shipment.status in {"assigned", "in_transit", "delayed"}
    ]
    shipments_with_eta = [
        shipment for shipment in active_shipment_records
        if shipment.estimated_delivery_at is not None
    ]

    def eta_as_utc(value):
        if value.tzinfo is None or value.utcoffset() is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)

    overdue_shipments = sum(
        1 for shipment in shipments_with_eta
        if eta_as_utc(shipment.estimated_delivery_at) < current_time
    )
    upcoming_eta_shipments = len(shipments_with_eta) - overdue_shipments

    completed_route_records = [
        trip for trip in trips
        if trip.status == "completed" and trip.actual_start and trip.actual_end
    ]
    route_durations = []
    on_time_route_completions = 0

    for trip in completed_route_records:
        actual_start = eta_as_utc(trip.actual_start)
        actual_end = eta_as_utc(trip.actual_end)
        duration_minutes = (actual_end - actual_start).total_seconds() / 60
        if duration_minutes >= 0:
            route_durations.append(duration_minutes)

        if trip.scheduled_end and actual_end <= eta_as_utc(trip.scheduled_end):
            on_time_route_completions += 1

    average_route_duration = (
        sum(route_durations) / len(route_durations)
        if route_durations else 0
    )
    route_on_time_rate = (
        on_time_route_completions / len(completed_route_records) * 100
        if completed_route_records else 0
    )

    # MAINTENANCE ANALYTICS

    maintenance_status_counts = {
        "scheduled": 0,
        "in_progress": 0,
        "completed": 0,
        "cancelled": 0,
    }

    total_maintenance_cost = Decimal("0.00")
    maintenance_cost_by_vehicle = defaultdict(Decimal)

    for record in maintenance_records:
        if record.status in maintenance_status_counts:
            maintenance_status_counts[record.status] += 1

        cost = record.cost or Decimal("0.00")
        total_maintenance_cost += cost
        maintenance_cost_by_vehicle[record.vehicle_id] += cost

    maintenance_vehicle_data = []

    for vehicle_id, cost in maintenance_cost_by_vehicle.items():
        vehicle = vehicle_lookup.get(vehicle_id)

        maintenance_vehicle_data.append({
            "vehicle_id": vehicle_id,
            "registration_number": (
                vehicle.registration_number if vehicle else "Unknown"
            ),
            "total_cost": float(cost),
        })

    # DRIVER PERFORMANCE

    driver_performance = []

    for driver in drivers:
        driver_trips = [
            trip for trip in trips
            if trip.driver_id == driver.user_id
        ]

        completed_trips = sum(
            1 for trip in driver_trips
            if trip.status == "completed"
        )

        non_cancelled_driver_trips = sum(
            1 for trip in driver_trips
            if trip.status != "cancelled"
        )

        completion_rate = (
            completed_trips / non_cancelled_driver_trips * 100
            if non_cancelled_driver_trips else 0
        )

        driver_performance.append({
            "driver_id": driver.user_id,
            "driver_name": driver.full_name,
            "total_trips": len(driver_trips),
            "completed_trips": completed_trips,
            "completion_rate": round(completion_rate, 2),
        })

    # FUEL ANALYTICS

    total_fuel_litres = Decimal("0.00")
    total_fuel_cost = Decimal("0.00")
    fuel_by_vehicle = defaultdict(
        lambda: {
            "total_litres": Decimal("0.00"),
            "total_cost": Decimal("0.00"),
            "entry_count": 0,
        }
    )

    fuel_by_month = defaultdict(
        lambda: {
            "total_litres": Decimal("0.00"),
            "total_cost": Decimal("0.00"),
        }
    )

    fuel_logs_by_vehicle = defaultdict(list)

    for log in fuel_logs:
        quantity = Decimal(str(log.quantity_litres))
        cost = Decimal(str(log.cost))

        total_fuel_litres += quantity
        total_fuel_cost += cost

        fuel_by_vehicle[log.vehicle_id]["total_litres"] += quantity
        fuel_by_vehicle[log.vehicle_id]["total_cost"] += cost
        fuel_by_vehicle[log.vehicle_id]["entry_count"] += 1

        month = log.recorded_at.strftime("%Y-%m")
        fuel_by_month[month]["total_litres"] += quantity
        fuel_by_month[month]["total_cost"] += cost

        fuel_logs_by_vehicle[log.vehicle_id].append(log)

    fuel_vehicle_data = []

    for vehicle_id, values in fuel_by_vehicle.items():
        vehicle = vehicle_lookup.get(vehicle_id)

        average_cost = (
            values["total_cost"] / values["total_litres"]
            if values["total_litres"] > 0
            else Decimal("0.00")
        )

        fuel_vehicle_data.append({
            "vehicle_id": vehicle_id,
            "registration_number": (
                vehicle.registration_number if vehicle else "Unknown"
            ),
            "total_litres": float(values["total_litres"]),
            "total_cost": float(values["total_cost"]),
            "entry_count": values["entry_count"],
            "average_cost_per_litre": round(float(average_cost), 2),
        })

    # FULL-TO-FULL FUEL EFFICIENCY

    efficiency_details = []
    total_efficiency_fuel = Decimal("0.00")
    total_efficiency_distance = Decimal("0.00")

    for vehicle_id, logs in fuel_logs_by_vehicle.items():
        previous_full_tank = None
        fuel_since_previous_full = Decimal("0.00")

        for log in logs:
            quantity = Decimal(str(log.quantity_litres))

            if previous_full_tank is None:
                if log.is_full_tank:
                    previous_full_tank = log
                continue

            fuel_since_previous_full += quantity

            if log.is_full_tank:
                distance = (
                    Decimal(str(log.odometer_km))
                    - Decimal(str(previous_full_tank.odometer_km))
                )

                if distance > 0:
                    efficiency = (
                        fuel_since_previous_full / distance
                    )

                    # This interval uses the full-to-full method:
                    # distance divided by fuel consumed.
                    km_per_litre = (
                        distance / fuel_since_previous_full
                    )

                    vehicle = vehicle_lookup.get(vehicle_id)

                    efficiency_details.append({
                        "vehicle_id": vehicle_id,
                        "registration_number": (
                            vehicle.registration_number
                            if vehicle else "Unknown"
                        ),
                        "distance_km": float(distance),
                        "fuel_litres": float(fuel_since_previous_full),
                        "efficiency_km_per_litre": round(
                            float(km_per_litre), 2
                        ),
                    })

                    total_efficiency_fuel += fuel_since_previous_full
                    total_efficiency_distance += distance

                previous_full_tank = log
                fuel_since_previous_full = Decimal("0.00")

    average_fuel_efficiency = (
        total_efficiency_distance / total_efficiency_fuel
        if total_efficiency_fuel > 0
        else Decimal("0.00")
    )

    monthly_fuel_data = [
        {
            "month": month,
            "total_litres": float(values["total_litres"]),
            "total_cost": float(values["total_cost"]),
        }
        for month, values in sorted(fuel_by_month.items())
    ]

    # RESPONSE: return only the data relevant to the signed-in role.
    response = {
        "generated_at": datetime.now(timezone.utc),
        "fleet": {
            "total_vehicles": total_vehicles,
            "active_fleet_vehicles": active_fleet,
            "vehicle_status": vehicle_status_counts,
            "fleet_utilization_percentage": round(fleet_utilization, 2),
        },
        "trips": {
            "total_trips": len(trips),
            "trip_status": trip_status_counts,
            "trip_completion_rate": round(trip_completion_rate, 2),
        },
        "shipments": {
            "total_shipments": len(shipments),
            "active_shipments": active_shipments,
            "shipment_status": shipment_status_counts,
            "delivery_completion_rate": round(delivery_completion_rate, 2),
        },
        "logistics": {
            "shipments_with_eta": len(shipments_with_eta),
            "overdue_shipments": overdue_shipments,
            "upcoming_eta_shipments": upcoming_eta_shipments,
            "trips_on_route": trip_status_counts["in_progress"],
            "completed_routes": trip_status_counts["completed"],
            "average_route_duration_minutes": round(average_route_duration, 1),
            "on_time_route_completions": on_time_route_completions,
            "route_on_time_rate": round(route_on_time_rate, 2),
        },
        "maintenance": {
            "total_records": len(maintenance_records),
            "maintenance_status": maintenance_status_counts,
            "total_recorded_cost": total_maintenance_cost,
            "cost_by_vehicle": maintenance_vehicle_data,
        },
        "drivers": {
            "active_driver_count": len(drivers),
            "performance": driver_performance,
        },
        "fuel": {
            "total_entries": len(fuel_logs),
            "total_litres": float(total_fuel_litres),
            "total_cost": float(total_fuel_cost),
            "average_cost_per_litre": (
                round(float(total_fuel_cost / total_fuel_litres), 2)
                if total_fuel_litres > 0 else 0
            ),
            "average_efficiency_km_per_litre": round(
                float(average_fuel_efficiency), 2
            ),
            "efficiency_intervals": efficiency_details,
            "by_vehicle": fuel_vehicle_data,
            "monthly": monthly_fuel_data,
        },
    }

    if current_user.role == "fleet_manager":
        return {
            "generated_at": response["generated_at"],
            "fleet": response["fleet"],
            "maintenance": response["maintenance"],
            "fuel": response["fuel"],
        }

    if current_user.role == "dispatcher":
        return {
            "generated_at": response["generated_at"],
            "trips": response["trips"],
            "shipments": response["shipments"],
            "logistics": response["logistics"],
        }

    return response
