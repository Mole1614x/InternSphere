from datetime import date
from typing import Annotated
from pydantic import BaseModel, ConfigDict, Field, StrictInt, model_validator


class Command(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class DemoSubmission(Command):
    attempt_id: int = Field(gt=0)
    version: int = Field(gt=0)
    answers: list[Annotated[StrictInt,Field(ge=0,le=5)] | None] = Field(min_length=1,max_length=60)


class ExceptionCommand(Command):
    version: int = Field(gt=0)
    reason: str = Field(min_length=5,max_length=1000)
    confirmed: bool

    def assert_confirmation(self):
        if not self.confirmed:
            from fastapi import HTTPException
            raise HTTPException(422,"Confirm this administrative exception.")


class RescheduleCommand(ExceptionCommand):
    scheduled_date: date

class DemoQuestionInput(Command):
    prompt: str = Field(min_length=5,max_length=1000)
    options: list[Annotated[str,Field(min_length=1,max_length=300)]] = Field(min_length=2,max_length=6)
    correct_index: int = Field(ge=0,le=5,strict=True)

    @model_validator(mode="after")
    def valid_answer(self):
        if any(not x.strip() for x in self.options) or len(set(self.options))!=len(self.options) or self.correct_index>=len(self.options):
            raise ValueError("Provide unique nonempty options and a valid correct option.")
        return self

class DemoTemplateInput(Command):
    department_id: int = Field(gt=0)
    sequence: int = Field(ge=0,le=1000)
    title: str = Field(min_length=3,max_length=180)
    duration_seconds: int = Field(ge=60,le=10800)
    questions: list[DemoQuestionInput] = Field(min_length=1,max_length=60)

class DemoTemplateUpdate(DemoTemplateInput):
    version: int = Field(gt=0)
