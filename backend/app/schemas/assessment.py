from datetime import date
from typing import Annotated
from pydantic import BaseModel, ConfigDict, Field, StrictInt


class Command(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class DemoSubmission(Command):
    attempt_id: int = Field(gt=0)
    version: int = Field(gt=0)
    answers: list[Annotated[StrictInt,Field(ge=0,le=2)]] = Field(min_length=3,max_length=3)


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
