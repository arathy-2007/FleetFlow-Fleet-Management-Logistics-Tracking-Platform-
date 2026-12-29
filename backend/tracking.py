
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session
import jwt
import math
from datetime import datetime, timezone

import crud
from database import SessionLocal
from models import Shipment
from permissions import has_permission
from security import decode_access_token


router = APIRouter()

ALLOWED_ORIGINS = {
    "http://localhost:5173",
    "http://127.0.0.1:5173",
}


class ConnectionManager:
    def __init__(self):
        self.active_connections = {}

    async def connect(self, shipment_id: int, websocket: WebSocket):
        await websocket.accept()

        if shipment_id not in self.active_connections:
            self.active_connections[shipment_id] = set()

        self.active_connections[shipment_id].add(websocket)

    def disconnect(self, shipment_id: int, websocket: WebSocket):
        if shipment_id in self.active_connections:
            self.active_connections[shipment_id].discard(websocket)

            if not self.active_connections[shipment_id]:
                del self.active_connections[shipment_id]

    async def broadcast(self, shipment_id: int, message: dict):
        connections = self.active_connections.get(shipment_id, set())

        for connection in list(connections):
            try:
                await connection.send_json(message)
            except Exception:
                self.disconnect(shipment_id, connection)


manager = ConnectionManager()


@router.websocket("/ws/shipments/{shipment_id}")
async def shipment_tracking_websocket(
    websocket: WebSocket,
    shipment_id: int,
):
    # Check the browser origin.
    origin = websocket.headers.get("origin")

    if origin not in ALLOWED_ORIGINS:
        await websocket.close(code=1008)
        return

    # The browser sends the JWT as a query parameter.
    token = websocket.query_params.get("token")

    if not token:
        await websocket.close(code=1008)
        return

    db: Session = SessionLocal()

    try:
        # Validate the JWT.
        try:
            payload = decode_access_token(token)
            email = payload.get("sub")

            if not isinstance(email, str) or not email:
                await websocket.close(code=1008)
                return

        except jwt.InvalidTokenError:
            await websocket.close(code=1008)
            return

        # Find the logged-in user.
        user = crud.get_user_by_email(db, email)

        if not user or not user.is_active:
            await websocket.close(code=1008)
            return

        # Only users with shipment-reading permission can connect.
        if not has_permission(user.role, "shipments:read"):
            await websocket.close(code=1008)
            return

        # Confirm that the shipment exists.
        shipment = (
            db.query(Shipment)
            .filter(Shipment.shipment_id == shipment_id)
            .first()
        )

        if not shipment:
            await websocket.close(code=1008)
            return

    finally:
        # Do not keep a database connection open for the
        # entire lifetime of the WebSocket.
        db.close()

    # Authentication and authorization succeeded.
    await manager.connect(shipment_id, websocket)

    try:
        while True:
            data = await websocket.receive_json()

            # Accept only location update messages.
            if not isinstance(data, dict) or data.get("type") != "location":
                await websocket.send_json({
                    "type": "error",
                    "message": "Invalid message type."
                })
                continue

            latitude = data.get("latitude")
            longitude = data.get("longitude")
            progress = data.get("progress")

            # Validate latitude and longitude.
            if (
                isinstance(latitude, bool)
                or not isinstance(latitude, (int, float))
                or not math.isfinite(latitude)
                or not -90 <= latitude <= 90
            ):
                await websocket.send_json({
                    "type": "error",
                    "message": "Invalid latitude."
                })
                continue

            if (
                isinstance(longitude, bool)
                or not isinstance(longitude, (int, float))
                or not math.isfinite(longitude)
                or not -180 <= longitude <= 180
            ):
                await websocket.send_json({
                    "type": "error",
                    "message": "Invalid longitude."
                })
                continue

            if (
                isinstance(progress, bool)
                or not isinstance(progress, (int, float))
                or not math.isfinite(progress)
                or not 0 <= progress <= 100
            ):
                await websocket.send_json({
                    "type": "error",
                    "message": "Invalid route progress."
                })
                continue

            # Prepare the location update.
            location_update = {
                "type": "location",
                "shipment_id": shipment_id,
                "latitude": latitude,
                "longitude": longitude,
                "progress": progress,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }

            # Send the update to everyone tracking this shipment.
            await manager.broadcast(shipment_id, location_update)

    except WebSocketDisconnect:
        manager.disconnect(shipment_id, websocket)

    except Exception:
        manager.disconnect(shipment_id, websocket)
        try:
            await websocket.close(code=1011)
        except Exception:
            pass
