
from datetime import date, datetime
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError

import schemas
from auth import require_permission
from database import get_db
from models import DriverAttendance, DriverActivityLog, User


router = APIRouter(
    prefix="/attendance",
    tags=["Driver Attendance"]
)

INDIA_TZ = ZoneInfo("Asia/Kolkata")


def get_india_datetime():
    return datetime.now(INDIA_TZ)


# ---------------- ACTIVITY LOG HELPER ----------------

def add_attendance_activity(
    db: Session,
    attendance: DriverAttendance,
    activity_type: str,
    description: str,
    performed_by_user_id: int
):
    activity = DriverActivityLog(
        driver_id=attendance.driver_id,
        activity_type=activity_type,
        description=description,
        related_entity_type="attendance",
        related_entity_id=attendance.attendance_id,
        performed_by_user_id=performed_by_user_id
    )

    db.add(activity)


# ---------------- DRIVER CHECK-IN ----------------

@router.post(
    "/check-in",
    response_model=schemas.AttendanceResponse,
    status_code=status.HTTP_201_CREATED
)
def driver_check_in(
    db: Session = Depends(get_db),
    current_user=Depends(
        require_permission("attendance:check_in")
    )
):
    today = get_india_datetime().date()

    existing_record = (
        db.query(DriverAttendance)
        .filter(
            DriverAttendance.driver_id == current_user.user_id,
            DriverAttendance.attendance_date == today
        )
        .first()
    )

    if existing_record:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Attendance has already been recorded for today"
        )

    attendance = DriverAttendance(
        driver_id=current_user.user_id,
        attendance_date=today,
        check_in=get_india_datetime(),
        status="present"
    )

    try:
        db.add(attendance)
        db.flush()

        add_attendance_activity(
            db=db,
            attendance=attendance,
            activity_type="attendance_check_in",
            description="Driver checked in for attendance.",
            performed_by_user_id=current_user.user_id
        )

        db.commit()
        db.refresh(attendance)

        return attendance

    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Attendance has already been recorded for today"
        )

    except Exception:
        db.rollback()
        raise


# ---------------- DRIVER CHECK-OUT ----------------

@router.post(
    "/check-out",
    response_model=schemas.AttendanceResponse
)
def driver_check_out(
    db: Session = Depends(get_db),
    current_user=Depends(
        require_permission("attendance:check_out")
    )
):
    today = get_india_datetime().date()

    attendance = (
        db.query(DriverAttendance)
        .filter(
            DriverAttendance.driver_id == current_user.user_id,
            DriverAttendance.attendance_date == today
        )
        .first()
    )

    if not attendance:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Please check in before checking out"
        )

    if attendance.status != "present":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Absent attendance cannot be checked out"
        )

    if attendance.check_out:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You have already checked out today"
        )

    try:
        attendance.check_out = get_india_datetime()

        add_attendance_activity(
            db=db,
            attendance=attendance,
            activity_type="attendance_check_out",
            description="Driver checked out from attendance.",
            performed_by_user_id=current_user.user_id
        )

        db.commit()
        db.refresh(attendance)

        return attendance

    except Exception:
        db.rollback()
        raise


# ---------------- DRIVER: VIEW OWN ATTENDANCE ----------------

@router.get(
    "/me",
    response_model=list[schemas.AttendanceResponse]
)
def get_my_attendance(
    db: Session = Depends(get_db),
    current_user=Depends(
        require_permission("attendance:read_own")
    )
):
    return (
        db.query(DriverAttendance)
        .filter(
            DriverAttendance.driver_id == current_user.user_id
        )
        .order_by(
            DriverAttendance.attendance_date.desc()
        )
        .all()
    )


# ---------------- ADMIN / FLEET MANAGER: VIEW ALL ----------------

@router.get(
    "/",
    response_model=list[schemas.AttendanceResponse]
)
def get_all_attendance(
    driver_id: int | None = None,
    from_date: date | None = None,
    to_date: date | None = None,
    db: Session = Depends(get_db),
    current_user=Depends(
        require_permission("attendance:read_all")
    )
):
    if from_date and to_date and from_date > to_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Start date cannot be later than end date"
        )

    query = db.query(DriverAttendance)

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
            DriverAttendance.driver_id == driver_id
        )

    if from_date:
        query = query.filter(
            DriverAttendance.attendance_date >= from_date
        )

    if to_date:
        query = query.filter(
            DriverAttendance.attendance_date <= to_date
        )

    return (
        query.order_by(
            DriverAttendance.attendance_date.desc(),
            DriverAttendance.driver_id.asc()
        )
        .all()
    )


# ---------------- ADMIN: MARK DRIVER ABSENT ----------------

@router.post(
    "/absent",
    response_model=schemas.AttendanceResponse,
    status_code=status.HTTP_201_CREATED
)
def mark_driver_absent(
    attendance_data: schemas.AttendanceAbsentCreate,
    db: Session = Depends(get_db),
    current_admin=Depends(
        require_permission("attendance:mark_absent")
    )
):
    today = get_india_datetime().date()

    if attendance_data.attendance_date > today:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Attendance cannot be marked for a future date"
        )

    driver = (
        db.query(User)
        .filter(
            User.user_id == attendance_data.driver_id,
            User.role == "driver"
        )
        .first()
    )

    if not driver:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Driver not found"
        )

    existing_record = (
        db.query(DriverAttendance)
        .filter(
            DriverAttendance.driver_id == attendance_data.driver_id,
            DriverAttendance.attendance_date == attendance_data.attendance_date
        )
        .first()
    )

    if existing_record:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Attendance is already recorded for this driver and date"
        )

    attendance = DriverAttendance(
        driver_id=attendance_data.driver_id,
        attendance_date=attendance_data.attendance_date,
        check_in=None,
        check_out=None,
        status="absent",
        marked_by_user_id=current_admin.user_id
    )

    try:
        db.add(attendance)
        db.flush()

        add_attendance_activity(
            db=db,
            attendance=attendance,
            activity_type="attendance_marked_absent",
            description=(
                f"Administrator marked driver #{attendance_data.driver_id} "
                f"absent on {attendance_data.attendance_date}."
            ),
            performed_by_user_id=current_admin.user_id
        )

        db.commit()
        db.refresh(attendance)

        return attendance

    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Attendance is already recorded for this driver and date"
        )

    except Exception:
        db.rollback()
        raise
