
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

import crud
import schemas

from database import get_db
from auth import require_permission
from models import DriverActivityLog


router = APIRouter(
    prefix="/trips",
    tags=["Trip Scheduling"]
)


# ---------------- ACTIVITY LOG HELPER ----------------

def record_driver_activity(
    db: Session,
    driver_id: int,
    activity_type: str,
    description: str,
    performed_by_user_id: int,
    trip_id: int
):
    activity = DriverActivityLog(
        driver_id=driver_id,
        activity_type=activity_type,
        description=description,
        related_entity_type="trip",
        related_entity_id=trip_id,
        performed_by_user_id=performed_by_user_id
    )

    db.add(activity)
    db.commit()


# ---------------- SCHEDULE A TRIP ----------------

@router.post(
    "/",
    response_model=schemas.TripResponse,
    status_code=201
)
def schedule_trip(
    trip_data: schemas.TripCreate,
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("trips:assign"))
):
    try:
        trip = crud.create_trip(
            db,
            trip_data,
            current_user.user_id
        )

        record_driver_activity(
            db=db,
            driver_id=trip.driver_id,
            activity_type="trip_assigned",
            description=(
                f"Trip #{trip.trip_id} was assigned "
                f"to driver #{trip.driver_id}."
            ),
            performed_by_user_id=current_user.user_id,
            trip_id=trip.trip_id
        )

        return trip

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        )


# ---------------- VIEW ALL TRIPS ----------------

@router.get(
    "/",
    response_model=list[schemas.TripResponse]
)
def view_all_trips(
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("trips:read"))
):
    return crud.get_all_trips(db)


# ---------------- VIEW MY ASSIGNED TRIPS ----------------

@router.get(
    "/my",
    response_model=list[schemas.TripResponse]
)
def view_my_trips(
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("trips:read_assigned"))
):
    return crud.get_driver_trips(
        db,
        current_user.user_id
    )


# ---------------- VIEW ONE TRIP ----------------

@router.get(
    "/{trip_id}",
    response_model=schemas.TripResponse
)
def view_trip(
    trip_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("trips:read"))
):
    trip = crud.get_trip_by_id(db, trip_id)

    if not trip:
        raise HTTPException(
            status_code=404,
            detail="Trip not found"
        )

    return trip


# ---------------- UPDATE TRIP STATUS ----------------

@router.patch(
    "/{trip_id}/status",
    response_model=schemas.TripResponse
)
def change_trip_status(
    trip_id: int,
    status_data: schemas.TripStatusUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(
        require_permission("trips:update_assigned")
    )
):
    trip = crud.get_trip_by_id(db, trip_id)

    if not trip:
        raise HTTPException(
            status_code=404,
            detail="Trip not found"
        )

    if (
        current_user.role == "driver"
        and trip.driver_id != current_user.user_id
    ):
        raise HTTPException(
            status_code=403,
            detail="You can only update your assigned trips"
        )

    previous_status = trip.status
    driver_id = trip.driver_id

    try:
        updated_trip = crud.update_trip_status(
            db,
            trip,
            status_data.status,
            current_user.user_id
        )

        activity_types = {
            "in_progress": "trip_started",
            "completed": "trip_completed",
            "cancelled": "trip_cancelled"
        }

        activity_type = activity_types.get(status_data.status)

        if activity_type and previous_status != status_data.status:
            record_driver_activity(
                db=db,
                driver_id=driver_id,
                activity_type=activity_type,
                description=(
                    f"Trip #{trip_id} status changed from "
                    f"{previous_status} to {status_data.status}."
                ),
                performed_by_user_id=current_user.user_id,
                trip_id=trip_id
            )

        return updated_trip

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        )


# ---------------- REASSIGN TRIP DRIVER ----------------

@router.patch(
    "/{trip_id}/driver",
    response_model=schemas.TripResponse
)
def reassign_trip_driver(
    trip_id: int,
    assignment: schemas.TripDriverReassignment,
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("trips:assign"))
):
    trip = crud.get_trip_by_id(db, trip_id)

    if not trip:
        raise HTTPException(
            status_code=404,
            detail="Trip not found"
        )

    previous_driver_id = trip.driver_id

    try:
        updated_trip = crud.reassign_trip_driver(
            db,
            trip,
            assignment.driver_id
        )

        if previous_driver_id != updated_trip.driver_id:
            record_driver_activity(
                db=db,
                driver_id=previous_driver_id,
                activity_type="trip_reassigned",
                description=(
                    f"Trip #{trip_id} was reassigned from "
                    f"driver #{previous_driver_id} to "
                    f"driver #{updated_trip.driver_id}."
                ),
                performed_by_user_id=current_user.user_id,
                trip_id=trip_id
            )

            record_driver_activity(
                db=db,
                driver_id=updated_trip.driver_id,
                activity_type="trip_assigned",
                description=(
                    f"Trip #{trip_id} was assigned to "
                    f"driver #{updated_trip.driver_id}."
                ),
                performed_by_user_id=current_user.user_id,
                trip_id=trip_id
            )

        return updated_trip

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        )
