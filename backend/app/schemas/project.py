"""Validated project commands; lifecycle state is never client-controlled."""
from datetime import date
from typing import Annotated, Literal
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator
from urllib.parse import urlsplit

Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=180)]
Content = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=10000)]
Note = Annotated[str, StringConstraints(strip_whitespace=True, max_length=5000)]
Reason = Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=2000)]

class Command(BaseModel):
    model_config = ConfigDict(extra="forbid")

class ProjectCreate(Command):
    title: Title
    description: Content
    objectives: Content
    instructions: Content
    deliverables: Content
    department_id: int = Field(gt=0)
    available_on: date
    deadline: date

class PersonalProjectCreate(Command):
    title: Title
    description: Content
    deadline: date

class Version(Command):
    version: int = Field(gt=0)

class ProjectEdit(Version):
    title: Title | None = None
    description: Content | None = None
    objectives: Content | None = None
    instructions: Content | None = None
    deliverables: Content | None = None
    deadline: date | None = None
    reason: Reason | None = None
    confirm: bool = False

class Allocate(Version):
    intern_user_ids: list[Annotated[int, Field(gt=0)]] = Field(default_factory=list, max_length=200)
    all_department: bool = False
    confirm: bool = False

class Deadline(Version):
    deadline: date
    reason: Reason
    confirm: Literal[True]

class Archive(Version):
    reason: Reason
    confirm: Literal[True]

class Draft(Version):
    description: Note = ""
    note: Note = ""
    repository_url: str | None = Field(default=None, max_length=500)
    @field_validator("repository_url")
    @classmethod
    def repository(cls, url):
        if not url: return None
        try:
            p = urlsplit(url)
            if (p.scheme != "https" or p.hostname not in ("github.com", "gitlab.com", "bitbucket.org")
                    or p.username or p.password or p.port or p.query or p.fragment or "\\" in url
                    or any(c.isspace() or ord(c)<32 for c in url)
                    or len(p.path.strip("/").split("/")) < 2 or ".." in p.path.split("/")): raise ValueError
        except ValueError:
            raise ValueError("Use an HTTPS repository URL from an allowed Git hosting site.") from None
        return url

class Submit(Version):
    submission_id: int = Field(gt=0)
    confirm: Literal[True]

class Review(Submit):
    decision: Literal["under_review", "feedback", "revision_required", "approved"]
    feedback: Note = ""
    revised_deadline: date | None = None
    deadline_reason: Reason | None = None
