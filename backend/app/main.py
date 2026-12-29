"""Application entry point for the InternSphere REST API."""
from fastapi import FastAPI

from app.api.health import router as health_router

app = FastAPI(
    title="InternSphere API",
    description="Internship management and workspace platform.",
    version="0.1.0",
)

app.include_router(health_router)
