"""Application entry point for the InternSphere REST API."""
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import OperationalError

from app.api.health import router as health_router
from app.api.v1.auth import router as auth_router
from app.api.v1.identity import router as identity_router
from app.api.v1.departments import router as department_router
from app.api.v1.interns import router as intern_router
from app.api.v1.assessments import router as assessment_router
from app.api.v1.tasks import router as task_router
from app.api.v1.work import router as work_router
from app.core.config import AuthConfigurationError, DatabaseConfigurationError

app = FastAPI(
    title="InternSphere API",
    description="Internship management and workspace platform.",
    version="0.1.0",
)


@app.exception_handler(RequestValidationError)
async def safe_validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    # Pydantic's default validation response contains the rejected raw value.
    # Never echo submitted passwords, credentials or other request inputs.
    return JSONResponse(status_code=422, content={
        "detail": [{"loc": list(error["loc"]), "type": error["type"],
                    "msg": "Invalid or missing field."} for error in exc.errors()]
    })


@app.exception_handler(AuthConfigurationError)
@app.exception_handler(DatabaseConfigurationError)
@app.exception_handler(OperationalError)
async def unavailable(request: Request, exc: Exception) -> JSONResponse:
    return JSONResponse(status_code=503, content={"detail": "Service unavailable."})


@app.middleware("http")
async def disable_api_caching(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/v1/"):
        response.headers["Cache-Control"] = "no-store"
    return response


app.include_router(health_router)
app.include_router(auth_router, prefix="/api/v1")
app.include_router(identity_router, prefix="/api/v1")
app.include_router(department_router, prefix="/api/v1")
app.include_router(intern_router, prefix="/api/v1")
app.include_router(assessment_router, prefix="/api/v1")
app.include_router(task_router, prefix="/api/v1")
app.include_router(work_router, prefix="/api/v1")

from app.api.v1.projects import router as project_router
app.include_router(project_router, prefix="/api/v1")
from app.core.upload_limit import ProjectUploadLimit
app.add_middleware(ProjectUploadLimit)

from app.api.v1.analytics import router as analytics_router
app.include_router(analytics_router, prefix="/api/v1")

from app.api.v1.notifications import router as notifications_router
app.include_router(notifications_router, prefix="/api/v1")

from app.api.v1.bulk_tasks import router as bulk_tasks_router
app.include_router(bulk_tasks_router, prefix="/api/v1")
