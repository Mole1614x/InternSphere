"""Administrator-only department management; referenced records are retained."""
from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import IntegrityError

from app.api.dependencies import AdminUser, DBSession
from app.models import Department, InternProfile, Role, User
from app.schemas.organization import DepartmentDetail, DepartmentInput, DepartmentPatch, Page

router = APIRouter(prefix="/admin/departments", tags=["Departments"])


def department_rows():
    intern_role = select(Role.id).where(Role.code == "intern").scalar_subquery()
    counts = (
        select(InternProfile.department_id,
               func.count(User.id).label("total"),
               func.count(User.id).filter(User.is_active.is_(True)).label("active"))
        .join(User, and_(User.id == InternProfile.user_id, User.role_id == intern_role))
        .group_by(InternProfile.department_id).subquery()
    )
    return select(Department, func.coalesce(counts.c.total, 0),
                  func.coalesce(counts.c.active, 0)).outerjoin(
        counts, Department.id == counts.c.department_id)


def serialize(row):
    department, total, active = row
    return DepartmentDetail(
        id=department.id, name=department.name, code=department.code,
        description=department.description, is_active=department.is_active,
        total_interns=total, active_interns=active,
        created_at=department.created_at, updated_at=department.updated_at,
    )


def detail(db, department_id):
    row = db.execute(department_rows().where(Department.id == department_id)).one_or_none()
    if row is None:
        raise HTTPException(404, "Department not found.")
    return serialize(row)


def save(db):
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Department name or code is already registered.") from None


@router.get("", response_model=Page[DepartmentDetail])
def list_departments(admin: AdminUser, db: DBSession, q: str = Query("", max_length=120),
                     is_active: bool | None = None, page: int = Query(1, ge=1, le=100000),
                     page_size: int = Query(20, ge=1, le=100)):
    filters = []
    if q.strip():
        search = " ".join(q.split())
        filters.append(or_(Department.name.icontains(search, autoescape=True),
                           Department.code.icontains(search, autoescape=True)))
    if is_active is not None:
        filters.append(Department.is_active == is_active)
    total = db.scalar(select(func.count()).select_from(Department).where(*filters))
    rows = db.execute(department_rows().where(*filters).order_by(Department.name, Department.id)
                      .offset((page - 1) * page_size).limit(page_size))
    return Page(items=[serialize(row) for row in rows], total=total, page=page, page_size=page_size)


@router.post("", response_model=DepartmentDetail, status_code=201)
def create_department(payload: DepartmentInput, admin: AdminUser, db: DBSession):
    department = Department(**payload.model_dump())
    db.add(department)
    save(db)
    return detail(db, department.id)


@router.get("/{department_id}", response_model=DepartmentDetail)
def get_department(department_id: int, admin: AdminUser, db: DBSession):
    return detail(db, department_id)


@router.patch("/{department_id}", response_model=DepartmentDetail)
def update_department(department_id: int, payload: DepartmentPatch, admin: AdminUser, db: DBSession):
    # Serialize with new assignments (which lock the same department row).
    department = db.scalar(select(Department).where(Department.id == department_id).with_for_update())
    if department is None:
        raise HTTPException(404, "Department not found.")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(department, key, value)
    save(db)
    return detail(db, department_id)
