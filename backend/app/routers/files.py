from io import BytesIO
from pathlib import Path
from warnings import simplefilter, catch_warnings

from fastapi import APIRouter, UploadFile
from fastapi.responses import FileResponse
from PIL import Image, ImageOps, UnidentifiedImageError
from pypdf import PdfReader
from pypdf.errors import PdfReadError
from sqlalchemy import select

from .visits import scoped_visit
from ..config import settings
from ..domain import Role, Stage
from ..models import Application, Company, Job, Student, UploadedFile, uid
from ..schemas import MediaView
from ..security import Actor, DB, company_for, error, fetch, student_for
from ..services.events import audit

router = APIRouter(prefix="/files", tags=["Private uploads"])


def store_path(storage_key):
    return settings().storage_dir.resolve() / storage_key


def inspect_file(upload, kind):
    data = upload.file.read(settings().max_upload_bytes + 1)
    if not data or len(data) > settings().max_upload_bytes:
        error(413, "The file is empty or exceeds the upload size limit.")
    name = Path((upload.filename or "file").replace(chr(92), "/")).name
    name = "".join(char for char in name if char.isprintable()).strip()[:165] or "file"
    if kind == "resume":
        if not name.lower().endswith(".pdf") or not data.startswith(b"%PDF-"):
            error(422, "Upload a PDF resume.")
        try:
            pdf = PdfReader(BytesIO(data))
            if pdf.is_encrypted or not len(pdf.pages):
                error(422, "Upload a readable, unlocked PDF.")
        except (PdfReadError, ValueError, RecursionError, OSError, KeyError):
            error(422, "The PDF could not be read.")
        return data, name, "application/pdf"
    if Path(name).suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp"}:
        error(422, "Upload a JPG, PNG or WebP image.")
    try:
        with catch_warnings():
            simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(data), formats=("JPEG", "PNG", "WEBP")) as source:
                if source.width * source.height > 20_000_000:
                    error(422, "The image is too large.")
                image = ImageOps.exif_transpose(source).convert("RGB")
                image.thumbnail((2000, 2000))
                output = BytesIO()
                image.save(output, format="JPEG", quality=88)
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError, Image.DecompressionBombWarning):
        error(422, "The image could not be read.")
    return output.getvalue(), f"{Path(name).stem}.jpg", "image/jpeg"


def write_file(db, actor, upload, kind, replace=True, **ownership):
    data, filename, mime = inspect_file(upload, kind)
    existing = db.scalar(select(UploadedFile).filter_by(kind=kind, **ownership)) if replace else None
    new_key = uid()
    target = store_path(new_key)
    target.parent.mkdir(parents=True, exist_ok=True)
    old_key = existing.storage_key if existing else None
    record = existing or UploadedFile(kind=kind, **ownership)
    record.uploader_id, record.filename, record.mime_type = actor.id, filename, mime
    record.size, record.storage_key = len(data), new_key
    db.add(record)
    db.flush()
    audit(db, actor, "file.uploaded", "file", record.id, kind)
    try:
        with target.open("xb") as stream:
            stream.write(data)
        db.commit()
    except Exception:
        target.unlink(missing_ok=True)
        raise
    if old_key:
        try:
            store_path(old_key).unlink(missing_ok=True)
        except OSError:
            pass
    return record


@router.put("/student/{kind}", response_model=MediaView)
def upload_student(kind: str, file: UploadFile, db: DB, actor: Actor, student_id: str | None = None):
    if kind not in {"resume", "student_photo"}:
        error(404, "Unknown student file category.")
    if actor.role == Role.ADMIN and student_id:
        student = fetch(db, Student, student_id, lock=True)
    elif actor.role == Role.STUDENT and not student_id:
        student = student_for(db, actor, lock=True)
    else:
        error(403, "You cannot upload to this student profile.")
    return write_file(db, actor, file, kind, student_id=student.id)


@router.put("/company/logo", response_model=MediaView)
def upload_logo(file: UploadFile, db: DB, actor: Actor, company_id: str | None = None):
    if actor.role == Role.ADMIN and company_id:
        company = fetch(db, Company, company_id, lock=True)
    elif actor.role == Role.COMPANY and not company_id:
        company = fetch(db, Company, company_for(db, actor).id, lock=True)
    else:
        error(403, "You cannot upload to this company profile.")
    return write_file(db, actor, file, "company_logo", company_id=company.id)


@router.post("/visit/{visit_id}", response_model=MediaView, status_code=201)
def upload_visit(visit_id: str, file: UploadFile, db: DB, actor: Actor):
    if actor.role not in {Role.ADMIN, Role.COMPANY}:
        error(403, "Company visit access is required.")
    visit = scoped_visit(db, visit_id, actor, lock=True)
    if actor.role == Role.COMPANY and not visit.company_upload_allowed:
        error(403, "The placement cell must enable uploads for this visit.")
    return write_file(db, actor, file, "visit_photo", replace=False, visit_id=visit.id)


def can_download(db, actor, file):
    if actor.role == Role.ADMIN:
        return True
    if actor.role == Role.STUDENT:
        return file.student_id == student_for(db, actor).id
    company = company_for(db, actor, approved=file.kind != "company_logo")
    if file.company_id:
        return file.company_id == company.id
    if file.visit_id:
        return scoped_visit(db, file.visit_id, actor).company_id == company.id
    if file.kind == "resume":
        return bool(db.scalar(select(Application.id).join(Job).where(
            Application.student_id == file.student_id, Application.status != Stage.WITHDRAWN, Job.company_id == company.id
        ).limit(1)))
    return False


@router.get("/{file_id}")
def download(file_id: str, db: DB, actor: Actor):
    file = fetch(db, UploadedFile, file_id)
    if not can_download(db, actor, file):
        error(404, "File not found.")
    path = store_path(file.storage_key)
    if not path.is_file():
        error(404, "File not found in storage.")
    return FileResponse(path, filename=file.filename, media_type=file.mime_type, headers={"X-Content-Type-Options": "nosniff"})


@router.delete("/{file_id}", status_code=204)
def delete_visit_photo(file_id: str, db: DB, actor: Actor):
    file = fetch(db, UploadedFile, file_id, lock=True)
    if not file.visit_id or (actor.role != Role.ADMIN and (file.uploader_id != actor.id or not can_download(db, actor, file))):
        error(404, "Visit photo not found.")
    path = store_path(file.storage_key)
    db.delete(file)
    audit(db, actor, "file.deleted", "file", file_id)
    db.commit()
    try:
        path.unlink(missing_ok=True)
    except OSError:
        pass

