from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError, OperationalError

from .config import settings
from .routers import auth, campus, dashboard, directory, files, hiring, jobs, notifications, reports, visits
from .security import DB, error

cfg = settings()
app = FastAPI(title="Placement Desk API", version="1.0.0", docs_url="/api/docs", redoc_url=None, openapi_url="/api/openapi.json")
app.add_middleware(CORSMiddleware, allow_origins=[cfg.frontend_origin], allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
                   allow_headers=["Authorization", "Content-Type"], expose_headers=["Content-Disposition"])


@app.middleware("http")
async def private_responses(request: Request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@app.exception_handler(IntegrityError)
async def integrity_conflict(_, __):
    return JSONResponse(status_code=409, content={"detail": "This change conflicts with an existing record."})


@app.exception_handler(RequestValidationError)
async def invalid_request(_, exception):
    details = [{"loc": item["loc"], "msg": item["msg"], "type": item["type"]} for item in exception.errors()]
    return JSONResponse(status_code=422, content={"detail": details})


@app.get("/api/health", tags=["Health"])
def health(db: DB):
    try:
        db.execute(text("SELECT 1"))
    except OperationalError:
        error(503, "The database is unavailable.")
    return {"status": "ok"}


for module in (auth, campus, directory, jobs, hiring, visits, files, notifications, dashboard, reports):
    app.include_router(module.router, prefix="/api")

