
import os
from celery import Celery

REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")

celery_app = Celery(
    "fleetflow",
    broker=REDIS_URL,
    backend=REDIS_URL,
    include=["tasks.maintenance_tasks"],
)

celery_app.conf.update(
    task_track_started=True,
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    timezone="UTC",
    enable_utc=True,

    beat_schedule={
        "check-maintenance-alerts-hourly": {
            "task": "tasks.maintenance_tasks.check_maintenance_alerts",
            "schedule": 60 * 60,
        },

        "check-overdue-trips-every-15-minutes": {
            "task": "tasks.maintenance_tasks.check_overdue_trips",
            "schedule": 15 * 60,
        },

        "check-overdue-shipments-every-30-minutes": {
            "task": "tasks.maintenance_tasks.check_overdue_shipments",
            "schedule": 30 * 60,
        },
    },
)
