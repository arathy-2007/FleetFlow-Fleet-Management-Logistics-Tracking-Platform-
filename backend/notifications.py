
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from auth import get_current_user
from database import get_db
from models import Notification
import schemas


router = APIRouter(
    prefix="/notifications",
    tags=["Notifications"]
)


@router.get(
    "/",
    response_model=list[schemas.NotificationResponse]
)
def get_my_notifications(
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    notifications = (
        db.query(Notification)
        .filter(
            Notification.recipient_user_id == current_user.user_id
        )
        .order_by(
            Notification.created_at.desc(),
            Notification.notification_id.desc()
        )
        .offset(offset)
        .limit(limit)
        .all()
    )

    return notifications


@router.get(
    "/unread-count",
    response_model=schemas.NotificationUnreadCountResponse
)
def get_my_unread_notification_count(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    unread_count = (
        db.query(Notification)
        .filter(
            Notification.recipient_user_id == current_user.user_id,
            Notification.is_read.is_(False)
        )
        .count()
    )

    return {"unread_count": unread_count}


@router.patch(
    "/{notification_id}/read",
    response_model=schemas.NotificationResponse
)
def mark_notification_as_read(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    notification = (
        db.query(Notification)
        .filter(
            Notification.notification_id == notification_id,
            Notification.recipient_user_id == current_user.user_id
        )
        .first()
    )

    if not notification:
        raise HTTPException(
            status_code=404,
            detail="Notification not found"
        )

    if not notification.is_read:
        notification.is_read = True
        notification.read_at = datetime.now(timezone.utc)

        db.commit()
        db.refresh(notification)

    return notification


@router.patch(
    "/read-all",
    response_model=schemas.NotificationReadAllResponse
)
def mark_all_notifications_as_read(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    now = datetime.now(timezone.utc)

    updated_count = (
        db.query(Notification)
        .filter(
            Notification.recipient_user_id == current_user.user_id,
            Notification.is_read.is_(False)
        )
        .update(
            {
                Notification.is_read: True,
                Notification.read_at: now
            },
            synchronize_session=False
        )
    )

    db.commit()

    return {"updated_count": updated_count}
