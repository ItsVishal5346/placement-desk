import csv
from datetime import date
from io import BytesIO, StringIO
from typing import Literal
from xml.sax.saxutils import escape

from fastapi import APIRouter, Response
from openpyxl import Workbook
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import LongTable, Paragraph, SimpleDocTemplate, Spacer, TableStyle
from sqlalchemy import select

from ..models import Application, Job, Placement
from ..security import Admin, DB, error
from ..views import placement_view

router = APIRouter(prefix="/reports", tags=["Reports"])
HEADINGS = ("Student", "Student ID", "Company", "Position", "CTC (LPA)", "Selection date", "Joining date", "Status")


def csv_value(value):
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


def placements_report(db, company_id, date_from, date_to, status):
    query = select(Placement).join(Application).join(Job).order_by(Placement.selection_date.desc(), Placement.id)
    if company_id:
        query = query.where(Job.company_id == company_id)
    if date_from:
        query = query.where(Placement.selection_date >= date_from)
    if date_to:
        query = query.where(Placement.selection_date <= date_to)
    if status:
        query = query.where(Placement.status == status)
    for placement in db.scalars(query.execution_options(yield_per=100)):
        item = placement_view(placement)
        yield tuple(item[key] for key in ("student_name", "student_code", "company_name", "position",
                    "offered_ctc_lpa", "selection_date", "joining_date", "status"))


def placement_pdf(rows):
    stream = BytesIO()
    document = SimpleDocTemplate(stream, pagesize=landscape(A4), title="Placement records", leftMargin=36, rightMargin=36)
    styles = getSampleStyleSheet()
    table_data = [HEADINGS] + [
        [Paragraph(escape(str(value if value is not None else "—")), styles["BodyText"]) for value in row] for row in rows
    ]
    table = LongTable(table_data, colWidths=[116, 82, 110, 134, 67, 82, 76, 83], repeatRows=1, hAlign="LEFT")
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#17233C")), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8), ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F1F4FA")]),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    document.build([Paragraph("Placement records", styles["Title"]), Spacer(1, 14), table])
    return stream.getvalue()


@router.get("/placements")
def export_placements(db: DB, _: Admin, format: Literal["csv", "xlsx", "pdf"] = "csv",
                      company_id: str | None = None, date_from: date | None = None, date_to: date | None = None,
                      status: Literal["selected", "offered", "accepted", "joined", "declined"] | None = None):
    if date_from and date_to and date_from > date_to:
        error(422, "The report end date must follow the start date.")
    rows = placements_report(db, company_id, date_from, date_to, status)
    if format == "csv":
        stream = StringIO()
        writer = csv.writer(stream)
        writer.writerow(HEADINGS)
        writer.writerows(tuple(csv_value(value) for value in row) for row in rows)
        data, mime = stream.getvalue().encode("utf-8-sig"), "text/csv"
    elif format == "xlsx":
        stream = BytesIO()
        workbook = Workbook(write_only=True)
        worksheet = workbook.create_sheet("Placement records")
        worksheet.append(HEADINGS)
        for row in rows:
            worksheet.append(tuple(csv_value(value) for value in row))
        workbook.save(stream)
        data, mime = stream.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    else:
        data, mime = placement_pdf(rows), "application/pdf"
    return Response(data, media_type=mime, headers={"Content-Disposition": f'attachment; filename="placements.{format}"'})

