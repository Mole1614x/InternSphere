"""Liveness and database readiness endpoints."""
from typing import Literal

from fastapi import APIRouter, Response, status
from pydantic import BaseModel, ValidationError
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import DatabaseConfigurationError
from app.db.connection import ping_database

router = APIRouter(tags=["Health"])


class HealthResponse(BaseModel):
    status: Literal["ok"]
    service: str


class ReadinessResponse(BaseModel):
    status: Literal["ready", "unavailable"]
    service: str
    database: Literal["connected", "unavailable"]


@router.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    """Liveness: the API process is running; no database call."""
    return HealthResponse(status="ok", service="InternSphere")


@router.get(
    "/ready",
    response_model=ReadinessResponse,
    responses={503: {"model": ReadinessResponse, "description": "Database unavailable"}},
)
def readiness_check(response: Response) -> ReadinessResponse:
    """Readiness: PostgreSQL is reachable; errors must not expose credentials."""
    try:
        ping_database()
    except (DatabaseConfigurationError, ValidationError, SQLAlchemyError):
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        return ReadinessResponse(
            status="unavailable", service="InternSphere", database="unavailable"
        )
    return ReadinessResponse(
        status="ready", service="InternSphere", database="connected"
    )
