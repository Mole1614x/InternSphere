"""SQLAlchemy engine, database session factory, and connectivity probe."""
from collections.abc import Generator
from functools import lru_cache

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings


@lru_cache(maxsize=1)
def get_engine() -> Engine:
    """Build one connection pool per process; connect only when needed."""
    return create_engine(
        get_settings().database_url(),
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=10,
        hide_parameters=True,
        pool_timeout=5,
        pool_recycle=1800,
        connect_args={"connect_timeout": 3},
    )


@lru_cache(maxsize=1)
def get_session_factory() -> sessionmaker[Session]:
    return sessionmaker(bind=get_engine(), autoflush=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    """Request-scoped ORM session; services must explicitly commit writes."""
    db = get_session_factory()()
    try:
        yield db
    finally:
        db.close()


def ping_database() -> None:
    """Run a tiny query against PostgreSQL using the application's credentials."""
    with get_engine().connect() as connection:
        connection.execute(text("SELECT 1")).scalar_one()
