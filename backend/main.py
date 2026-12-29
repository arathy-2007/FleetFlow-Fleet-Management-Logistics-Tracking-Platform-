
import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from fuel import router as fuel_router
from auth import router as auth_router
from fleet import router as fleet_router
from shipments import router as shipments_router
from trips import router as trips_router
from tracking import router as tracking_router
from maintenance import router as maintenance_router
from analytics import router as analytics_router
from notifications import router as notifications_router
from reports import router as reports_router
from attendance import router as attendance_router
from background_jobs import router as background_jobs_router
from driver_activity import router as driver_activity_router


app = FastAPI(title="FleetFlow API")


cors_origins = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173"
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


app.include_router(auth_router)
app.include_router(fleet_router)
app.include_router(shipments_router)
app.include_router(trips_router)
app.include_router(tracking_router)
app.include_router(maintenance_router)
app.include_router(analytics_router)
app.include_router(fuel_router)
app.include_router(notifications_router)
app.include_router(reports_router)
app.include_router(attendance_router)
app.include_router(background_jobs_router)
app.include_router(driver_activity_router)


@app.get("/")
def root():
    return {"message": "Welcome to FleetFlow Backend!"}


@app.get("/health")
def health_check():
    return {"status": "healthy"}
