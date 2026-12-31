
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from io import BytesIO
from zoneinfo import ZoneInfo
from xml.sax.saxutils import escape

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    LongTable,
    TableStyle,
)

from sqlalchemy.orm import Session

from auth import require_permission
from database import get_db
from models import (
    User,
    Vehicle,
    Shipment,
    ShipmentTrackingHistory,
    Trip,
    Maintenance,
    FuelLog,
)


router = APIRouter(prefix="/reports", tags=["Reports"])

LOCAL_TIMEZONE = ZoneInfo("Asia/Kolkata")

REPORT_TYPES = {
    "fleet",
    "fuel",
    "drivers",
    "deliveries",
    "maintenance",
}

ROLE_REPORT_TYPES = {
    "admin": REPORT_TYPES,
    "fleet_manager": {"fleet", "fuel", "drivers", "maintenance"},
    "dispatcher": {"deliveries"},
}


def ensure_report_access(report_type: str, role: str):
    allowed = ROLE_REPORT_TYPES.get(role, set())

    if report_type not in allowed:
        raise HTTPException(
            status_code=403,
            detail="You do not have permission to access this report.",
        )


def date_bounds(start_date: date | None, end_date: date | None):
    if start_date and end_date and start_date > end_date:
        raise HTTPException(
            status_code=400,
            detail="start_date cannot be later than end_date.",
        )

    start_datetime = (
        datetime.combine(start_date, time.min).replace(
            tzinfo=LOCAL_TIMEZONE
        )
        if start_date else None
    )

    end_datetime = (
        datetime.combine(end_date + timedelta(days=1), time.min).replace(
            tzinfo=LOCAL_TIMEZONE
        )
        if end_date else None
    )

    return start_datetime, end_datetime


def apply_date_filter(query, column, start_datetime, end_datetime):
    if start_datetime:
        query = query.filter(column >= start_datetime)

    if end_datetime:
        query = query.filter(column < end_datetime)

    return query


def number(value):
    if value is None:
        return 0

    if isinstance(value, Decimal):
        return float(value)

    return value


def timestamp(value):
    return value.isoformat() if value else None


def get_report_data(
    report_type: str,
    db: Session,
    start_date: date | None = None,
    end_date: date | None = None,
):
    if report_type not in REPORT_TYPES:
        raise HTTPException(
            status_code=404,
            detail="Report type not found.",
        )

    start_datetime, end_datetime = date_bounds(
        start_date,
        end_date,
    )

    filters = {
        "start_date": start_date.isoformat() if start_date else None,
        "end_date": end_date.isoformat() if end_date else None,
    }

    generated_at = datetime.now(LOCAL_TIMEZONE).isoformat()

    # ---------------------------------------------------------
    # FLEET REPORT
    # ---------------------------------------------------------
    if report_type == "fleet":
        query = db.query(Vehicle)

        query = apply_date_filter(
            query,
            Vehicle.created_at,
            start_datetime,
            end_datetime,
        )

        vehicles = query.order_by(
            Vehicle.registration_number
        ).all()

        driver_ids = {
            vehicle.assigned_driver_id
            for vehicle in vehicles
            if vehicle.assigned_driver_id is not None
        }

        drivers = (
            db.query(User)
            .filter(User.user_id.in_(driver_ids))
            .all()
            if driver_ids else []
        )

        driver_names = {
            driver.user_id: driver.full_name
            for driver in drivers
        }

        records = []

        for vehicle in vehicles:
            records.append({
                "vehicle_id": vehicle.vehicle_id,
                "registration_number": vehicle.registration_number,
                "vehicle_type": vehicle.vehicle_type,
                "capacity": number(vehicle.capacity),
                "fuel_type": vehicle.fuel_type,
                "current_status": vehicle.current_status,
                "assigned_driver": driver_names.get(
                    vehicle.assigned_driver_id
                ),
                "created_at": timestamp(vehicle.created_at),
            })

        status_counts = {}

        for vehicle in vehicles:
            status = vehicle.current_status or "unknown"
            status_counts[status] = status_counts.get(status, 0) + 1

        summary = {
            "total_vehicles": len(vehicles),
            "status_breakdown": status_counts,
            "vehicles_with_assigned_driver": sum(
                1
                for vehicle in vehicles
                if vehicle.assigned_driver_id
            ),
        }

    # ---------------------------------------------------------
    # FUEL REPORT
    # ---------------------------------------------------------
    elif report_type == "fuel":
        period_query = db.query(FuelLog)

        period_query = apply_date_filter(
            period_query,
            FuelLog.recorded_at,
            start_datetime,
            end_datetime,
        )

        period_logs = period_query.order_by(
            FuelLog.recorded_at
        ).all()

        vehicle_ids = {
            log.vehicle_id
            for log in period_logs
        }

        vehicles = (
            db.query(Vehicle)
            .filter(Vehicle.vehicle_id.in_(vehicle_ids))
            .all()
            if vehicle_ids else []
        )

        vehicle_names = {
            vehicle.vehicle_id: vehicle.registration_number
            for vehicle in vehicles
        }

        records = [{
            "fuel_log_id": log.fuel_log_id,
            "vehicle": vehicle_names.get(
                log.vehicle_id,
                "Unknown vehicle",
            ),
            "recorded_at": timestamp(log.recorded_at),
            "quantity_litres": number(log.quantity_litres),
            "cost": number(log.cost),
            "odometer_km": number(log.odometer_km),
            "is_full_tank": log.is_full_tank,
            "fuel_station": log.fuel_station,
            "notes": log.notes,
        } for log in period_logs]

        total_litres = sum(
            number(log.quantity_litres)
            for log in period_logs
        )

        total_cost = sum(
            number(log.cost)
            for log in period_logs
        )

        all_logs = (
            db.query(FuelLog)
            .order_by(
                FuelLog.vehicle_id,
                FuelLog.recorded_at,
                FuelLog.fuel_log_id,
            )
            .all()
        )

        logs_by_vehicle = {}

        for log in all_logs:
            logs_by_vehicle.setdefault(
                log.vehicle_id,
                [],
            ).append(log)

        efficiency_records = []

        for vehicle_id, logs in logs_by_vehicle.items():
            previous_full_index = None

            for index, log in enumerate(logs):
                if not log.is_full_tank:
                    continue

                if previous_full_index is not None:
                    previous_full = logs[previous_full_index]

                    in_period = (
                        (
                            start_datetime is None
                            or log.recorded_at >= start_datetime
                        )
                        and
                        (
                            end_datetime is None
                            or log.recorded_at < end_datetime
                        )
                    )

                    if in_period:
                        fuel_between = sum(
                            number(item.quantity_litres)
                            for item in logs[
                                previous_full_index + 1:index + 1
                            ]
                        )

                        distance = (
                            number(log.odometer_km)
                            - number(previous_full.odometer_km)
                        )

                        if fuel_between > 0 and distance >= 0:
                            efficiency_records.append({
                                "vehicle": vehicle_names.get(
                                    vehicle_id,
                                    str(vehicle_id),
                                ),
                                "distance_km": distance,
                                "fuel_used_litres": fuel_between,
                                "efficiency_km_per_litre": round(
                                    distance / fuel_between,
                                    2,
                                ),
                                "interval_ending": timestamp(
                                    log.recorded_at
                                ),
                            })

                previous_full_index = index

        average_efficiency = (
            round(
                sum(
                    item["efficiency_km_per_litre"]
                    for item in efficiency_records
                ) / len(efficiency_records),
                2,
            )
            if efficiency_records else None
        )

        summary = {
            "fuel_records": len(period_logs),
            "total_fuel_litres": round(total_litres, 2),
            "total_fuel_cost": round(total_cost, 2),
            "full_to_full_efficiency_intervals": len(
                efficiency_records
            ),
            "average_efficiency_km_per_litre": average_efficiency,
            "efficiency_details": efficiency_records,
        }

    # ---------------------------------------------------------
    # DRIVER PERFORMANCE REPORT
    # ---------------------------------------------------------
    elif report_type == "drivers":
        drivers = (
            db.query(User)
            .filter(
                User.role == "driver",
                User.is_active.is_(True),
            )
            .order_by(User.full_name)
            .all()
        )

        trip_query = db.query(Trip)

        trip_query = apply_date_filter(
            trip_query,
            Trip.scheduled_start,
            start_datetime,
            end_datetime,
        )

        trips = trip_query.all()

        trips_by_driver = {}

        for trip in trips:
            if trip.driver_id is not None:
                trips_by_driver.setdefault(
                    trip.driver_id,
                    [],
                ).append(trip)

        records = []

        for driver in drivers:
            driver_trips = trips_by_driver.get(
                driver.user_id,
                [],
            )

            completed = sum(
                1
                for trip in driver_trips
                if trip.status == "completed"
            )

            total = len(driver_trips)

            records.append({
                "driver_id": driver.user_id,
                "driver_name": driver.full_name,
                "email": driver.email,
                "total_trips": total,
                "completed_trips": completed,
                "in_progress_trips": sum(
                    1
                    for trip in driver_trips
                    if trip.status == "in_progress"
                ),
                "cancelled_trips": sum(
                    1
                    for trip in driver_trips
                    if trip.status == "cancelled"
                ),
                "completion_rate_percent": round(
                    completed / total * 100,
                    2,
                ) if total else 0,
            })

        summary = {
            "active_drivers": len(drivers),
            "drivers_with_trips": sum(
                1
                for record in records
                if record["total_trips"] > 0
            ),
            "total_trips_in_period": len(trips),
            "completed_trips": sum(
                1
                for trip in trips
                if trip.status == "completed"
            ),
        }

    # ---------------------------------------------------------
    # DELIVERY REPORT
    # ---------------------------------------------------------
    elif report_type == "deliveries":
        query = db.query(Shipment)

        query = apply_date_filter(
            query,
            Shipment.created_at,
            start_datetime,
            end_datetime,
        )

        shipments = query.order_by(
            Shipment.created_at.desc()
        ).all()

        shipment_ids = [
            shipment.shipment_id
            for shipment in shipments
        ]

        histories = (
            db.query(ShipmentTrackingHistory)
            .filter(
                ShipmentTrackingHistory.shipment_id.in_(
                    shipment_ids
                )
            )
            .order_by(
                ShipmentTrackingHistory.changed_at
            )
            .all()
            if shipment_ids else []
        )

        delivered_dates = {}

        for history in histories:
            if history.new_status == "delivered":
                delivered_dates[history.shipment_id] = (
                    history.changed_at
                )

        records = [{
            "shipment_id": shipment.shipment_id,
            "sender_name": shipment.sender_name,
            "receiver_name": shipment.receiver_name,
            "pickup_address": shipment.pickup_address,
            "delivery_address": shipment.delivery_address,
            "status": shipment.status,
            "estimated_delivery_at": timestamp(
                shipment.estimated_delivery_at
            ),
            "delivered_at": timestamp(
                delivered_dates.get(shipment.shipment_id)
            ),
            "created_at": timestamp(shipment.created_at),
            "updated_at": timestamp(shipment.updated_at),
        } for shipment in shipments]

        summary = {
            "total_shipments": len(shipments),
            "delivered": sum(
                1
                for shipment in shipments
                if shipment.status == "delivered"
            ),
            "in_transit": sum(
                1
                for shipment in shipments
                if shipment.status == "in_transit"
            ),
            "delayed": sum(
                1
                for shipment in shipments
                if shipment.status == "delayed"
            ),
            "cancelled": sum(
                1
                for shipment in shipments
                if shipment.status == "cancelled"
            ),
            "other_statuses": sum(
                1
                for shipment in shipments
                if shipment.status not in {
                    "delivered",
                    "in_transit",
                    "delayed",
                    "cancelled",
                }
            ),
        }

    # ---------------------------------------------------------
    # MAINTENANCE REPORT
    # ---------------------------------------------------------
    else:
        query = db.query(Maintenance)

        query = apply_date_filter(
            query,
            Maintenance.scheduled_start,
            start_datetime,
            end_datetime,
        )

        maintenance_items = query.order_by(
            Maintenance.scheduled_start.desc()
        ).all()

        vehicle_ids = {
            item.vehicle_id
            for item in maintenance_items
        }

        vehicles = (
            db.query(Vehicle)
            .filter(Vehicle.vehicle_id.in_(vehicle_ids))
            .all()
            if vehicle_ids else []
        )

        vehicle_names = {
            vehicle.vehicle_id: vehicle.registration_number
            for vehicle in vehicles
        }

        records = [{
            "maintenance_id": item.maintenance_id,
            "vehicle": vehicle_names.get(
                item.vehicle_id,
                "Unknown vehicle",
            ),
            "maintenance_type": item.maintenance_type,
            "description": item.description,
            "scheduled_start": timestamp(item.scheduled_start),
            "scheduled_end": timestamp(item.scheduled_end),
            "actual_start": timestamp(item.actual_start),
            "actual_end": timestamp(item.actual_end),
            "status": item.status,
            "cost": number(item.cost),
            "service_provider": item.service_provider,
        } for item in maintenance_items]

        summary = {
            "total_maintenance_records": len(
                maintenance_items
            ),
            "scheduled": sum(
                1
                for item in maintenance_items
                if item.status == "scheduled"
            ),
            "in_progress": sum(
                1
                for item in maintenance_items
                if item.status == "in_progress"
            ),
            "completed": sum(
                1
                for item in maintenance_items
                if item.status == "completed"
            ),
            "cancelled": sum(
                1
                for item in maintenance_items
                if item.status == "cancelled"
            ),
            "total_recorded_cost": round(
                sum(
                    number(item.cost)
                    for item in maintenance_items
                ),
                2,
            ),
        }

    return {
        "report_type": report_type,
        "generated_at": generated_at,
        "filters": filters,
        "summary": summary,
        "records": records,
    }


@router.get("/{report_type}")
def get_report(
    report_type: str,
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user=Depends(
        require_permission("reports:read")
    ),
):
    ensure_report_access(report_type, current_user.role)

    return get_report_data(
        report_type,
        db,
        start_date,
        end_date,
    )


# -------------------------------------------------------------
# EXCEL EXPORT
# -------------------------------------------------------------
def create_excel_report(data: dict) -> BytesIO:
    workbook = Workbook()

    summary_sheet = workbook.active
    summary_sheet.title = "Summary"

    summary_sheet.append(["FleetFlow Report"])
    summary_sheet.append([
        "Report type",
        data["report_type"].title(),
    ])
    summary_sheet.append([
        "Generated at",
        data["generated_at"],
    ])
    summary_sheet.append([
        "Start date",
        data["filters"]["start_date"] or "All",
    ])
    summary_sheet.append([
        "End date",
        data["filters"]["end_date"] or "All",
    ])
    summary_sheet.append([])
    summary_sheet.append(["Metric", "Value"])

    for key, value in data["summary"].items():
        if isinstance(value, (dict, list)):
            value = str(value)

        summary_sheet.append([
            key.replace("_", " ").title(),
            value,
        ])

    for cell in summary_sheet[1]:
        cell.font = Font(bold=True, size=16)

    for cell in summary_sheet[7]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill(
            start_color="244A73",
            end_color="244A73",
            fill_type="solid",
        )

    records_sheet = workbook.create_sheet("Records")
    records = data["records"]

    if records:
        headers = list(records[0].keys())
        records_sheet.append(headers)

        for record in records:
            records_sheet.append([
                str(record.get(header))
                if record.get(header) is not None
                else ""
                for header in headers
            ])

        for cell in records_sheet[1]:
            cell.font = Font(bold=True, color="FFFFFF")
            cell.fill = PatternFill(
                start_color="244A73",
                end_color="244A73",
                fill_type="solid",
            )

        records_sheet.freeze_panes = "A2"
        records_sheet.auto_filter.ref = records_sheet.dimensions

    else:
        records_sheet.append([
            "No records found for the selected period."
        ])

    for sheet in workbook.worksheets:
        for column in sheet.columns:
            max_length = max(
                len(str(cell.value or ""))
                for cell in column
            )

            sheet.column_dimensions[
                column[0].column_letter
            ].width = min(
                max(max_length + 2, 14),
                40,
            )

    output = BytesIO()
    workbook.save(output)
    output.seek(0)

    return output


# -------------------------------------------------------------
# PDF EXPORT - FIXED WIDTH AND WRAPPED TABLES
# -------------------------------------------------------------
def create_pdf_report(data: dict) -> BytesIO:
    output = BytesIO()

    page_size = landscape(A4)

    document = SimpleDocTemplate(
        output,
        pagesize=page_size,
        rightMargin=10 * mm,
        leftMargin=10 * mm,
        topMargin=10 * mm,
        bottomMargin=10 * mm,
        allowSplitting=1,
    )

    available_width = (
        page_size[0]
        - document.leftMargin
        - document.rightMargin
    )

    styles = getSampleStyleSheet()

    title_style = ParagraphStyle(
        "FleetFlowTitle",
        parent=styles["Title"],
        alignment=TA_CENTER,
        textColor=colors.HexColor("#244A73"),
        fontSize=17,
        leading=21,
        spaceAfter=5,
    )

    normal_style = ParagraphStyle(
        "FleetFlowNormal",
        parent=styles["Normal"],
        fontSize=8,
        leading=11,
    )

    heading_style = ParagraphStyle(
        "FleetFlowHeading",
        parent=styles["Heading2"],
        fontSize=11,
        leading=14,
        textColor=colors.HexColor("#244A73"),
        spaceBefore=5,
        spaceAfter=6,
    )

    header_style = ParagraphStyle(
        "FleetFlowTableHeader",
        parent=styles["Normal"],
        fontName="Helvetica-Bold",
        fontSize=6.5,
        leading=8,
        textColor=colors.white,
        wordWrap="CJK",
    )

    cell_style = ParagraphStyle(
        "FleetFlowTableCell",
        parent=styles["BodyText"],
        fontName="Helvetica",
        fontSize=6.5,
        leading=8,
        wordWrap="CJK",
    )

    story = []

    story.append(
        Paragraph(
            "FleetFlow - "
            + escape(data["report_type"].title())
            + " Report",
            title_style,
        )
    )

    story.append(
        Paragraph(
            "<b>Generated:</b> "
            + escape(str(data["generated_at"])),
            normal_style,
        )
    )

    story.append(
        Paragraph(
            "<b>Period:</b> "
            + escape(
                data["filters"]["start_date"] or "Beginning"
            )
            + " to "
            + escape(
                data["filters"]["end_date"] or "Present"
            ),
            normal_style,
        )
    )

    story.append(Spacer(1, 8))
    story.append(Paragraph("Summary", heading_style))

    summary_rows = [[
        Paragraph("Metric", header_style),
        Paragraph("Value", header_style),
    ]]

    for key, value in data["summary"].items():
        if isinstance(value, (dict, list)):
            value = str(value)

        summary_rows.append([
            Paragraph(
                escape(key.replace("_", " ").title()),
                cell_style,
            ),
            Paragraph(
                escape(str(value)),
                cell_style,
            ),
        ])

    summary_table = Table(
        summary_rows,
        colWidths=[
            available_width * 0.40,
            available_width * 0.60,
        ],
        repeatRows=1,
        hAlign="LEFT",
    )

    summary_table.setStyle(TableStyle([
        (
            "BACKGROUND",
            (0, 0),
            (-1, 0),
            colors.HexColor("#244A73"),
        ),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.grey),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        (
            "ROWBACKGROUNDS",
            (0, 1),
            (-1, -1),
            [
                colors.white,
                colors.HexColor("#F1F5F9"),
            ],
        ),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))

    story.append(summary_table)
    story.append(Spacer(1, 12))
    story.append(
        Paragraph("Detailed Records", heading_style)
    )

    records = data["records"]

    if records:
        headers = list(records[0].keys())

        column_count = len(headers)

        # Divide the available landscape page width between
        # all columns. This prevents wide reports such as
        # Maintenance (11 columns) from exceeding the page.
        column_width = available_width / column_count

        column_widths = [
            column_width
            for _ in headers
        ]

        table_rows = [[
            Paragraph(
                escape(str(header).replace("_", " ").title()),
                header_style,
            )
            for header in headers
        ]]

        for record in records:
            row = []

            for header in headers:
                value = record.get(header)

                if value is None:
                    value = ""

                # Escape special XML characters before creating
                # ReportLab Paragraphs.
                safe_value = escape(str(value))

                # Preserve line breaks in descriptions and notes.
                safe_value = safe_value.replace(
                    "\n",
                    "<br/>",
                )

                row.append(
                    Paragraph(
                        safe_value,
                        cell_style,
                    )
                )

            table_rows.append(row)

        detail_table = LongTable(
            table_rows,
            colWidths=column_widths,
            repeatRows=1,
            splitByRow=1,
            hAlign="LEFT",
        )

        detail_table.setStyle(TableStyle([
            (
                "BACKGROUND",
                (0, 0),
                (-1, 0),
                colors.HexColor("#244A73"),
            ),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("GRID", (0, 0), (-1, -1), 0.35, colors.grey),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            (
                "ROWBACKGROUNDS",
                (0, 1),
                (-1, -1),
                [
                    colors.white,
                    colors.HexColor("#F1F5F9"),
                ],
            ),
            ("LEFTPADDING", (0, 0), (-1, -1), 3),
            ("RIGHTPADDING", (0, 0), (-1, -1), 3),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ]))

        story.append(detail_table)

    else:
        story.append(
            Paragraph(
                "No records found for the selected period.",
                normal_style,
            )
        )

    document.build(story)

    output.seek(0)

    return output


# -------------------------------------------------------------
# EXPORT ENDPOINT
# -------------------------------------------------------------
@router.get("/{report_type}/export")
def export_report(
    report_type: str,
    format: str = Query(
        default="pdf",
        pattern="^(pdf|excel)$",
    ),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user=Depends(
        require_permission("reports:read")
    ),
):
    ensure_report_access(
        report_type,
        current_user.role,
    )

    data = get_report_data(
        report_type,
        db,
        start_date,
        end_date,
    )

    filename = (
        f"fleetflow_{report_type}_report_"
        f"{datetime.now(LOCAL_TIMEZONE).strftime('%Y%m%d_%H%M%S')}"
    )

    if format == "pdf":
        file_stream = create_pdf_report(data)
        media_type = "application/pdf"
        filename += ".pdf"

    else:
        file_stream = create_excel_report(data)

        media_type = (
            "application/vnd.openxmlformats-officedocument."
            "spreadsheetml.sheet"
        )

        filename += ".xlsx"

    return StreamingResponse(
        file_stream,
        media_type=media_type,
        headers={
            "Content-Disposition": (
                f'attachment; filename="{filename}"'
            )
        },
    )
