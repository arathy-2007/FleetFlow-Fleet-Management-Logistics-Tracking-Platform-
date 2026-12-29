
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
import jwt

import crud
from models import (
    User,
    DriverProfile,
    Vehicle,
    Trip,
    DriverAttendance,
)
import schemas
from database import get_db
from security import (
    verify_password,
    hash_password,
    create_access_token,
    decode_access_token,
)
from permissions import has_permission


router = APIRouter()

bearer_scheme = HTTPBearer(auto_error=False)


# ---------------- AUTHENTICATION HELPERS ----------------

def create_login_response(user):
    access_token = create_access_token({
        "sub": user.email,
        "role": user.role
    })

    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": user
    }


# ---------------- LOGIN ----------------

@router.post(
    "/auth/login",
    response_model=schemas.TokenResponse,
    tags=["Authentication"]
)
def login(
    user_data: schemas.UserLogin,
    db: Session = Depends(get_db)
):
    email = str(user_data.email).strip().lower()

    user = crud.get_user_by_email(db, email)

    if (
        not user
        or not verify_password(
            user_data.password,
            user.password_hash
        )
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password"
        )

    # Approval checks apply only to Admin registrations.
    if user.role == "admin":
        if user.approval_status == "pending":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your administrator registration is awaiting approval."
            )

        if user.approval_status == "rejected":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your administrator registration has been rejected."
            )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is inactive"
        )

    return create_login_response(user)


# ---------------- PUBLIC REGISTRATION ----------------

@router.post(
    "/auth/register",
    response_model=schemas.RegistrationResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Authentication"]
)
def register(
    user_data: schemas.PublicUserCreate,
    db: Session = Depends(get_db)
):
    email = str(user_data.email).strip().lower()

    if crud.get_user_by_email(db, email):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists"
        )

    # Driver-specific validation.
    if (
        user_data.role == "driver"
        and not (user_data.license_number or "").strip()
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="License number is required for driver registration"
        )

    if user_data.role == "driver":
        existing_profile = db.query(DriverProfile).filter(
            DriverProfile.license_number
            == user_data.license_number.strip()
        ).first()

        if existing_profile:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A driver account with this license number already exists"
            )

    # Admin registrations must wait for approval.
    if user_data.role == "admin":
        new_user = User(
            full_name=user_data.full_name,
            email=email,
            password_hash=hash_password(user_data.password),
            role="admin",
            is_active=False,
            approval_status="pending",
        )

        db.add(new_user)
        db.commit()
        db.refresh(new_user)

        return {
            "status": "pending",
            "message": (
                "Administrator registration submitted successfully. "
                "Your account is awaiting approval from an existing administrator."
            ),
            "user": new_user,
        }

    # Existing registration flow for other roles.
    new_user = crud.create_user(
        db=db,
        full_name=user_data.full_name,
        email=email,
        password=user_data.password,
        role=user_data.role
    )

    if user_data.role == "driver":
        profile = DriverProfile(
            driver_id=new_user.user_id,
            license_number=user_data.license_number.strip(),
            license_expiry_date=user_data.license_expiry_date,
            phone_number=(user_data.phone_number or "").strip() or None,
            address=(user_data.address or "").strip() or None,
        )

        db.add(profile)
        db.commit()
        db.refresh(new_user)

    login_response = create_login_response(new_user)

    return {
        "status": "approved",
        "message": "Registration successful.",
        **login_response,
    }


# ---------------- CURRENT USER AUTHENTICATION ----------------

def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme),
    db: Session = Depends(get_db)
):
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials are required",
            headers={"WWW-Authenticate": "Bearer"}
        )

    token = credentials.credentials

    try:
        payload = decode_access_token(token)
        email = payload.get("sub")

        if not isinstance(email, str) or not email:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid authentication token",
                headers={"WWW-Authenticate": "Bearer"}
            )

    except jwt.InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"}
        )

    user = crud.get_user_by_email(db, email)

    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found or inactive",
            headers={"WWW-Authenticate": "Bearer"}
        )

    # Only Admin accounts require administrator approval.
    if (
        user.role == "admin"
        and user.approval_status != "approved"
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This administrator account has not been approved."
        )

    return user


# ---------------- ROLE AND PERMISSION CHECKS ----------------

def require_roles(*allowed_roles):
    def role_checker(
        current_user=Depends(get_current_user)
    ):
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to perform this action"
            )

        return current_user

    return role_checker


def require_permission(permission: str):
    def permission_checker(
        current_user=Depends(get_current_user)
    ):
        if not has_permission(current_user.role, permission):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to perform this action"
            )

        return current_user

    return permission_checker


# ---------------- DRIVER PROFILE ----------------

@router.get(
    "/drivers/me/profile",
    tags=["Driver Management"]
)
def get_my_driver_profile(
    db: Session = Depends(get_db),
    current_user=Depends(require_roles("driver")),
):
    profile = db.query(DriverProfile).filter(
        DriverProfile.driver_id == current_user.user_id
    ).first()

    vehicle = db.query(Vehicle).filter(
        Vehicle.assigned_driver_id == current_user.user_id
    ).first()

    trips = db.query(Trip).filter(
        Trip.driver_id == current_user.user_id
    ).all()

    attendance_count = db.query(DriverAttendance).filter(
        DriverAttendance.driver_id == current_user.user_id
    ).count()

    completed = sum(
        1 for trip in trips
        if trip.status == "completed"
    )

    return {
        "driver_id": f"DRV-{current_user.user_id:05d}",
        "full_name": current_user.full_name,
        "license_number": profile.license_number if profile else None,
        "license_expiry_date": profile.license_expiry_date if profile else None,
        "phone_number": profile.phone_number if profile else None,
        "address": profile.address if profile else None,
        "assigned_vehicle": vehicle.registration_number if vehicle else None,
        "attendance_records": attendance_count,
        "total_trips": len(trips),
        "completed_trips": completed,
        "performance_rate": (
            round((completed / len(trips)) * 100, 1)
            if trips else 0
        ),
    }


# ---------------- ADMIN USER MANAGEMENT ----------------

@router.post(
    "/admin/users",
    response_model=schemas.UserResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Administrator"]
)
def create_user_by_admin(
    user_data: schemas.UserCreate,
    db: Session = Depends(get_db),
    current_admin=Depends(require_permission("users:manage"))
):
    email = str(user_data.email).strip().lower()

    if crud.get_user_by_email(db, email):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists"
        )

    if (
        user_data.role == "driver"
        and not (user_data.license_number or "").strip()
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="License number is required when creating a driver account"
        )

    if user_data.role == "driver":
        existing_profile = db.query(DriverProfile).filter(
            DriverProfile.license_number
            == user_data.license_number.strip()
        ).first()

        if existing_profile:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A driver account with this license number already exists"
            )

    new_user = crud.create_user(
        db=db,
        full_name=user_data.full_name,
        email=email,
        password=user_data.password,
        role=user_data.role
    )

    if user_data.role == "driver":
        db.add(DriverProfile(
            driver_id=new_user.user_id,
            license_number=user_data.license_number.strip(),
            license_expiry_date=user_data.license_expiry_date,
            phone_number=(user_data.phone_number or "").strip() or None,
            address=(user_data.address or "").strip() or None,
        ))

        db.commit()
        db.refresh(new_user)

    return new_user


@router.get(
    "/admin/users",
    response_model=list[schemas.UserResponse],
    tags=["Administrator"]
)
def get_all_registered_users(
    db: Session = Depends(get_db),
    current_admin=Depends(require_permission("users:manage"))
):
    return crud.get_all_users(db)


# ---------------- ADMIN APPROVAL ----------------

@router.patch(
    "/admin/users/{user_id}/approval",
    response_model=schemas.UserResponse,
    tags=["Administrator"]
)
def update_admin_approval(
    user_id: int,
    approval_data: schemas.UserApprovalUpdate,
    db: Session = Depends(get_db),
    current_admin=Depends(require_permission("users:manage"))
):
    user = crud.get_user_by_id(db, user_id)

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User account not found"
        )

    if user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Approval actions are only available for administrator accounts"
        )

    if user.user_id == current_admin.user_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot change your own approval status"
        )

    if user.approval_status != "pending":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This administrator registration is no longer pending"
        )

    if approval_data.approval_status == "approved":
        user.approval_status = "approved"
        user.is_active = True
    else:
        user.approval_status = "rejected"
        user.is_active = False

    db.commit()
    db.refresh(user)

    return user


# ---------------- ADMIN ACCOUNT STATUS ----------------

@router.patch(
    "/admin/users/{user_id}/status",
    response_model=schemas.UserResponse,
    tags=["Administrator"]
)
def change_user_status(
    user_id: int,
    status_data: schemas.UserStatusUpdate,
    db: Session = Depends(get_db),
    current_admin=Depends(require_permission("users:manage"))
):
    user = crud.get_user_by_id(db, user_id)

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User account not found"
        )

    if (
        user.user_id == current_admin.user_id
        and not status_data.is_active
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot deactivate your own account"
        )

    if (
        user.role == "admin"
        and user.is_active
        and not status_data.is_active
        and crud.count_active_admins(db) <= 1
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The last active administrator cannot be deactivated"
        )

    return crud.update_user_status(
        db,
        user,
        status_data.is_active
    )


# ---------------- MY ACCOUNT ----------------

@router.get(
    "/auth/me",
    response_model=schemas.UserResponse,
    tags=["Authentication"]
)
def get_my_account(
    current_user=Depends(get_current_user)
):
    return current_user


@router.patch(
    "/auth/me/profile",
    response_model=schemas.UserResponse,
    tags=["Authentication"]
)
def update_my_profile(
    profile_data: schemas.ProfileUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    current_user.full_name = profile_data.full_name
    db.commit()
    db.refresh(current_user)
    return current_user


@router.patch(
    "/auth/me/password",
    tags=["Authentication"]
)
def change_my_password(
    password_data: schemas.PasswordChange,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user)
):
    if not verify_password(
        password_data.current_password,
        current_user.password_hash
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect"
        )

    current_user.password_hash = hash_password(
        password_data.new_password
    )

    db.commit()

    return {
        "message": "Password updated successfully. Please sign in again."
    }


# ---------------- REMOVE USER ----------------

@router.delete(
    "/admin/users/{user_id}",
    status_code=status.HTTP_200_OK,
    tags=["Administrator"]
)
def remove_user(
    user_id: int,
    db: Session = Depends(get_db),
    current_admin=Depends(require_permission("users:manage"))
):
    """Remove access by deactivating the account while preserving audit history."""

    user = crud.get_user_by_id(db, user_id)

    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User account not found"
        )

    if user.user_id == current_admin.user_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot remove your own account"
        )

    if (
        user.role == "admin"
        and user.is_active
        and crud.count_active_admins(db) <= 1
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The last active administrator cannot be removed"
        )

    crud.update_user_status(db, user, False)

    return {
        "message": "User account removed successfully",
        "user_id": user_id
    }
