
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

import crud
import schemas

from database import get_db
from auth import require_permission


router = APIRouter(
    prefix="/shipments",
    tags=["Shipment Management"]
)


# CREATE SHIPMENT

@router.post(
    "/",
    response_model=schemas.ShipmentResponse,
    status_code=201
)
def create_new_shipment(
    shipment_data: schemas.ShipmentCreate,
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("shipments:manage"))
):
    return crud.create_shipment(
        db,
        shipment_data,
        current_user.user_id
    )


# VIEW ALL SHIPMENTS

@router.get(
    "/",
    response_model=list[schemas.ShipmentResponse]
)
def view_all_shipments(
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("shipments:read"))
):
    return crud.get_all_shipments(db)


# VIEW ONE SHIPMENT

@router.get(
    "/{shipment_id}",
    response_model=schemas.ShipmentResponse
)
def view_shipment(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("shipments:read"))
):
    shipment = crud.get_shipment_by_id(db, shipment_id)

    if not shipment:
        raise HTTPException(
            status_code=404,
            detail="Shipment not found"
        )

    return shipment


# UPDATE SHIPMENT STATUS

@router.patch(
    "/{shipment_id}/status",
    response_model=schemas.ShipmentResponse
)
def change_shipment_status(
    shipment_id: int,
    status_data: schemas.ShipmentStatusUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("shipments:manage"))
):
    shipment = crud.get_shipment_by_id(db, shipment_id)

    if not shipment:
        raise HTTPException(
            status_code=404,
            detail="Shipment not found"
        )

    try:
        return crud.update_shipment_status(
            db,
            shipment,
            status_data.status,
            current_user.user_id
        )

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        )


# VIEW SHIPMENT TRACKING HISTORY

@router.get(
    "/{shipment_id}/history",
    response_model=list[schemas.ShipmentTrackingHistoryResponse]
)
def view_shipment_history(
    shipment_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("shipments:read"))
):
    shipment = crud.get_shipment_by_id(db, shipment_id)

    if not shipment:
        raise HTTPException(
            status_code=404,
            detail="Shipment not found"
        )

    return crud.get_shipment_tracking_history(db, shipment_id)


# UPDATE SHIPMENT ETA

@router.patch(
    "/{shipment_id}/eta",
    response_model=schemas.ShipmentResponse
)
def update_shipment_eta(
    shipment_id: int,
    eta_data: schemas.ShipmentETAUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(require_permission("shipments:manage"))
):
    shipment = crud.get_shipment_by_id(db, shipment_id)

    if not shipment:
        raise HTTPException(
            status_code=404,
            detail="Shipment not found"
        )

    try:
        return crud.update_shipment_eta(
            db,
            shipment,
            eta_data.estimated_delivery_at
        )

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        )
