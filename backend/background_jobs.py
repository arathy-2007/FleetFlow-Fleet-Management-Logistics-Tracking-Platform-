
from datetime import datetime, timezone
import json

from celery.result import AsyncResult
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from auth import require_permission
from database import get_db
from models import BackgroundJob
from celery_app import celery_app
from tasks.maintenance_tasks import check_maintenance_alerts


router = APIRouter(
    prefix="/background-jobs",
    tags=["Background Jobs (Celery)"]
)


# ---------------- WORKER AND SCHEDULER STATUS ----------------

@router.get("/status")
def get_background_job_status(
    current_user=Depends(require_permission("background_jobs:read"))
):
    worker_online = False

    try:
        inspector = celery_app.control.inspect(timeout=1.0)
        response = inspector.ping()
        worker_online = bool(response)
    except Exception:
        worker_online = False

    schedule = celery_app.conf.beat_schedule or {}

    return {
        "worker_status": "online" if worker_online else "offline",
        "scheduler_status": "configured" if schedule else "not_configured",
        "scheduled_tasks": [
            {
                "task_name": item.get("task"),
                "schedule_seconds": item.get("schedule")
            }
            for item in schedule.values()
        ]
    }


# ---------------- RUN MAINTENANCE ALERT TASK ----------------

@router.post("/run-maintenance-check")
def run_maintenance_check(
    current_user=Depends(require_permission("background_jobs:run")),
    db: Session = Depends(get_db)
):
    try:
        task = check_maintenance_alerts.delay()

        job = BackgroundJob(
            task_id=task.id,
            task_name="check_maintenance_alerts",
            status="PENDING",
            triggered_by_user_id=current_user.user_id
        )

        db.add(job)
        db.commit()
        db.refresh(job)

        return {
            "message": "Maintenance alert task queued successfully",
            "job_id": job.job_id,
            "task_id": job.task_id,
            "status": job.status
        }

    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail=f"Could not start background task: {str(e)}"
        )


# ---------------- JOB EXECUTION HISTORY ----------------

@router.get("/history")
def get_background_job_history(
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("background_jobs:read"))
):
    jobs = (
        db.query(BackgroundJob)
        .order_by(BackgroundJob.created_at.desc())
        .all()
    )

    results = []

    for job in jobs:
        try:
            task_result = AsyncResult(job.task_id, app=celery_app)
            celery_status = task_result.state

            if celery_status in ("STARTED", "SUCCESS", "FAILURE", "REVOKED"):
                job.status = celery_status

            if celery_status == "SUCCESS":
                result_data = task_result.result
                job.result_summary = json.dumps(
                    result_data,
                    default=str
                )
                job.finished_at = datetime.now(timezone.utc)

            elif celery_status == "FAILURE":
                job.error_message = str(task_result.result)
                job.finished_at = datetime.now(timezone.utc)

            elif celery_status == "REVOKED":
                job.finished_at = datetime.now(timezone.utc)

        except Exception:
            # Preserve the last status saved in the database.
            pass

        results.append({
            "job_id": job.job_id,
            "task_id": job.task_id,
            "task_name": job.task_name,
            "status": job.status,
            "triggered_by_user_id": job.triggered_by_user_id,
            "created_at": job.created_at,
            "finished_at": job.finished_at,
            "result_summary": job.result_summary,
            "error_message": job.error_message
        })

    db.commit()

    return {
        "total_jobs": len(results),
        "jobs": results
    }
