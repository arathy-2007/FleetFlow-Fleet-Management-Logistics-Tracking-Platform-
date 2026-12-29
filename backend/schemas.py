
from typing import Literal, Optional
from datetime import datetime, date
from decimal import Decimal

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    field_validator,
    model_validator
)


# ---------------- USER MANAGEMENT SCHEMAS ----------------

class UserLogin(BaseModel):
    email: EmailStr
    password: str

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value):
        if isinstance(value, str):
            return value.strip().lower()
        return value


class UserCreate(BaseModel):
    full_name: str = Field(min_length=1, max_length=100)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    role: Literal["fleet_manager", "driver", "dispatcher"]
    license_number: str | None = Field(default=None, min_length=3, max_length=80)
    license_expiry_date: date | None = None
    phone_number: str | None = Field(default=None, max_length=25)
    address: str | None = None

    @field_validator("full_name")
    @classmethod
    def normalize_name(cls, value):
        value = value.strip()

        if not value:
            raise ValueError("Full name cannot be empty")

        return value

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value):
        if isinstance(value, str):
            return value.strip().lower()
        return value


class PublicUserCreate(UserCreate):
    role: Literal["admin", "fleet_manager", "driver", "dispatcher"]


class UserStatusUpdate(BaseModel):
    is_active: bool


class UserApprovalUpdate(BaseModel):
    approval_status: Literal["approved", "rejected"]


class UserResponse(BaseModel):
    user_id: int
    full_name: str
    email: str
    role: str
    is_active: bool
    approval_status: str

    model_config = {"from_attributes": True}


class ProfileUpdate(BaseModel):
    full_name: str = Field(min_length=1, max_length=100)

    @field_validator("full_name")
    @classmethod
    def normalize_name(cls, value):
        value = value.strip()

        if not value:
            raise ValueError("Full name cannot be empty")

        return value


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str
    user: UserResponse


class RegistrationResponse(BaseModel):
    status: Literal["approved", "pending"]
    message: str
    access_token: str | None = None
    token_type: str | None = None
    user: UserResponse | None = None


# ---------------- MILESTONE 2: SHIPMENT SCHEMAS ----------------

ShipmentStatus = Literal[
    "created",
    "assigned",
    "in_transit",
    "delayed",
    "delivered",
    "cancelled"
]


class ShipmentCreate(BaseModel):
    sender_name: str = Field(min_length=1, max_length=100)
    receiver_name: str = Field(min_length=1, max_length=100)
    pickup_address: str = Field(min_length=1)
    delivery_address: str = Field(min_length=1)
    estimated_delivery_at: datetime | None = None

    @field_validator(
        "sender_name",
        "receiver_name",
        "pickup_address",
        "delivery_address"
    )
    @classmethod
    def validate_text(cls, value):
        value = value.strip()

        if not value:
            raise ValueError("This field cannot be empty")

        return value


class ShipmentResponse(BaseModel):
    shipment_id: int
    sender_name: str
    receiver_name: str
    pickup_address: str
    delivery_address: str
    status: ShipmentStatus
    estimated_delivery_at: datetime | None
    created_at: datetime
    updated_at: datetime | None

    model_config = {"from_attributes": True}


class ShipmentStatusUpdate(BaseModel):
    status: Literal[
        "assigned",
        "in_transit",
        "delayed",
        "delivered",
        "cancelled"
    ]


class ShipmentETAUpdate(BaseModel):
    estimated_delivery_at: datetime

    @field_validator("estimated_delivery_at")
    @classmethod
    def validate_eta(cls, value):
        if value.tzinfo is None:
            raise ValueError("ETA must include timezone information")
        return value


class ShipmentTrackingHistoryResponse(BaseModel):
    history_id: int
    shipment_id: int
    previous_status: str | None
    new_status: str
    changed_at: datetime
    changed_by_user_id: int
    remarks: str | None

    model_config = {"from_attributes": True}


# ---------------- MILESTONE 2: TRIP SCHEDULING SCHEMAS ----------------

TripStatus = Literal[
    "scheduled",
    "in_progress",
    "completed",
    "cancelled"
]


class TripCreate(BaseModel):
    shipment_id: int = Field(gt=0)
    vehicle_id: int = Field(gt=0)
    driver_id: int = Field(gt=0)
    scheduled_start: datetime
    scheduled_end: datetime

    @model_validator(mode="after")
    def validate_schedule(self):
        if self.scheduled_end <= self.scheduled_start:
            raise ValueError(
                "Scheduled end time must be later than start time"
            )

        return self


class TripResponse(BaseModel):
    trip_id: int
    shipment_id: int
    vehicle_id: int
    driver_id: int
    scheduled_start: datetime
    scheduled_end: datetime
    actual_start: datetime | None
    actual_end: datetime | None
    status: TripStatus
    created_by_user_id: int
    created_at: datetime

    model_config = {"from_attributes": True}


class TripStatusUpdate(BaseModel):
    status: Literal[
        "in_progress",
        "completed",
        "cancelled"
    ]


class TripDriverReassignment(BaseModel):
    driver_id: int = Field(gt=0)


# ---------------- MILESTONE 3: MAINTENANCE SCHEMAS ----------------

class MaintenanceCreate(BaseModel):
    vehicle_id: int = Field(gt=0)
    maintenance_type: Literal[
        "Oil Change",
        "Tire Replacement",
        "Engine Service",
        "Brake Service",
        "General Inspection"
    ]
    description: str = Field(min_length=2)
    scheduled_start: datetime
    scheduled_end: datetime
    cost: Optional[Decimal] = Field(
        default=None,
        ge=0,
        max_digits=12,
        decimal_places=2
    )
    service_provider: Optional[str] = Field(
        default=None,
        max_length=150
    )

    @field_validator("scheduled_start", "scheduled_end")
    @classmethod
    def validate_timezone(cls, value):
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("Date and time must include a timezone")
        return value

    @model_validator(mode="after")
    def validate_schedule(self):
        if self.scheduled_end <= self.scheduled_start:
            raise ValueError("Scheduled end must be after scheduled start")
        return self


class MaintenanceStatusUpdate(BaseModel):
    status: Literal["in_progress", "completed", "cancelled"]
    cost: Optional[Decimal] = Field(
        default=None,
        ge=0,
        max_digits=12,
        decimal_places=2
    )
    service_provider: Optional[str] = Field(
        default=None,
        max_length=150
    )


class MaintenanceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    maintenance_id: int
    vehicle_id: int
    maintenance_type: str
    description: str
    scheduled_start: datetime
    scheduled_end: datetime
    actual_start: Optional[datetime]
    actual_end: Optional[datetime]
    status: str
    cost: Optional[Decimal]
    service_provider: Optional[str]
    created_by_user_id: int
    created_at: datetime
    updated_at: datetime


# ---------------- NOTIFICATION SCHEMAS ----------------

class NotificationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    notification_id: int
    notification_type: str
    title: str
    message: str
    related_entity_type: Optional[str]
    related_entity_id: Optional[int]
    is_read: bool
    created_at: datetime
    read_at: Optional[datetime]


class NotificationUnreadCountResponse(BaseModel):
    unread_count: int


class NotificationReadAllResponse(BaseModel):
    updated_count: int


# ---------------- DRIVER ATTENDANCE SCHEMAS ----------------

class AttendanceAbsentCreate(BaseModel):
    driver_id: int = Field(gt=0)
    attendance_date: date


class AttendanceResponse(BaseModel):
    attendance_id: int
    driver_id: int
    attendance_date: date
    check_in: datetime | None
    check_out: datetime | None
    status: Literal["present", "absent"]
    marked_by_user_id: int | None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AttendanceSummaryResponse(BaseModel):
    total_records: int
    present_count: int
    absent_count: int


# ---------------- DRIVER ACTIVITY LOG SCHEMAS ----------------

class DriverActivityLogResponse(BaseModel):
    activity_id: int
    driver_id: int
    activity_type: Literal[
        "trip_assigned",
        "trip_reassigned",
        "trip_started",
        "trip_completed",
        "trip_cancelled",
        "attendance_check_in",
        "attendance_check_out",
        "attendance_marked_absent"
    ]
    description: str
    related_entity_type: str | None
    related_entity_id: int | None
    performed_by_user_id: int
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
