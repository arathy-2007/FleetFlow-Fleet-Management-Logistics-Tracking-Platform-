
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

import schemas
from auth import require_permission
from database import get_db
from models import DriverActivityLog, User


router = APIRouter(
    prefix="/driver-activity",
    tags=["Driver Activity Logs"]
)


# ---------------- DRIVER: VIEW OWN ACTIVITY ----------------

@router.get(
    "/me",
    response_model=list[schemas.DriverActivityLogResponse]
)
def get_my_driver_activity(
    db: Session = Depends(get_db),
    current_user=Depends(
        require_permission("driver_activity:read_own")
    )
):
    return (
        db.query(DriverActivityLog)
        .filter(
            DriverActivityLog.driver_id == current_user.user_id
        )
        .order_by(
            DriverActivityLog.created_at.desc()
        )
        .all()
    )


# ---------------- ADMIN / FLEET MANAGER: VIEW ALL ACTIVITY ----------------

@router.get(
    "/",
    response_model=list[schemas.DriverActivityLogResponse]
)
def get_all_driver_activity(
    driver_id: int | None = None,
    db: Session = Depends(get_db),
    current_user=Depends(
        require_permission("driver_activity:read_all")
    )
):
    query = db.query(DriverActivityLog)

    if driver_id is not None:
        driver = (
            db.query(User)
            .filter(
                User.user_id == driver_id,
                User.role == "driver"
            )
            .first()
        )

        if not driver:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Driver not found"
            )

        query = query.filter(
            DriverActivityLog.driver_id == driver_id
        )

    return (
        query.order_by(
            DriverActivityLog.created_at.desc()
        )
        .all()
    )
