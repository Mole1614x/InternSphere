"""Provider boundary. No undocumented Meriton AI network calls.

The local demo adapter is opt-in, with versioned fictional questions. Results are
derived on the server and never accepted as a user-supplied score. Live mode
remains unavailable until authorised contract details and credentials exist.
"""
from dataclasses import dataclass
from typing import Protocol
from urllib.parse import urlsplit
from uuid import uuid4
from app.core.config import get_settings


class ProviderError(RuntimeError):
    pass


class ProviderUnavailable(ProviderError):
    pass


@dataclass(frozen=True)
class Launch:
    assessment_reference: str
    attempt_reference: str
    destination: str


class MeritonAdapter(Protocol):
    mode: str
    def launch(self, schedule_id: int) -> Launch: ...
    def launch_url(self, external_reference: str) -> str: ...
    def result(self, attempt) -> dict | None: ...


QUESTIONS = (
    ("Which HTTP method normally retrieves a resource?", ("POST", "GET", "DELETE"), 1),
    ("Which SQL clause filters rows before grouping?", ("WHERE", "ORDER BY", "SELECT"), 0),
    ("Which value is a Python boolean?", ("'true'", "42", "True"), 2),
)


class MeritonUnavailable:
    mode = "unavailable"
    def launch(self, schedule_id: int) -> Launch:
        raise ProviderUnavailable("Meriton AI access is not configured.")
    def launch_url(self, external_reference: str) -> str:
        raise ProviderUnavailable("Meriton AI access is not configured.")
    def result(self, attempt) -> dict:
        raise ProviderUnavailable("Meriton AI access is not configured.")


class DemonstrationProvider:
    mode = "demo"

    def launch(self, schedule_id: int) -> Launch:
        ref = "demo-v1-" + uuid4().hex
        return Launch(f"demo-schedule-{schedule_id}", ref, self.launch_url(ref))

    def launch_url(self, external_reference: str) -> str:
        if not external_reference.startswith("demo-v1-"):
            raise ProviderError("Unrecognised demonstration reference.")
        return "/intern/assessments"

    def questions(self):
        return [{"id": i, "prompt": q, "options": list(options)} for i, (q, options, _) in enumerate(QUESTIONS)]

    def submit(self, answers: list[int]) -> int:
        if len(answers) != len(QUESTIONS) or any(type(a) is not int or a not in range(len(QUESTIONS[i][1])) for i, a in enumerate(answers)):
            raise ProviderError("Invalid demonstration answers.")
        return sum(a == QUESTIONS[i][2] for i, a in enumerate(answers))

    def result(self, attempt) -> dict | None:
        if attempt.provider_mode != self.mode or attempt.demo_score is None:
            raise ProviderError("Submission is not confirmed by the demonstration provider.")
        if attempt.status == "submitted":
            return None  # a separate, auditable evaluation-pending transition
        return {"provider_result_id": f"{attempt.external_attempt_reference}-result",
                "external_attempt_reference": attempt.external_attempt_reference,
                "external_assessment_reference": attempt.external_assessment_reference,
                "obtained_score": attempt.demo_score, "maximum_score": len(QUESTIONS),
                "feedback": "Fictional demonstration evaluation. Not a Meriton AI result.",
                "outcome": None}


def adapter() -> MeritonAdapter:
    settings = get_settings()
    if settings.meriton_mode == "demo" and settings.meriton_demo_enabled and settings.isolated_database():
        return DemonstrationProvider()
    # No real provider implementation without the official, authorised contract.
    return MeritonUnavailable()


def validate_destination(destination: str, mode: str, trusted_origins=()) -> str:
    if mode == "demo" and destination == "/intern/assessments":
        return destination
    if not isinstance(destination, str) or any(ord(c) < 33 for c in destination) or "\\" in destination:
        raise ProviderError("Invalid launch destination.")
    try:
        parts = urlsplit(destination)
        origin = f"{parts.scheme}://{parts.netloc}"
        if (mode != "real" or parts.scheme != "https" or not parts.hostname or parts.username or parts.password
                or origin not in trusted_origins or parts.fragment):
            raise ProviderError("Untrusted launch destination.")
    except ValueError:
        raise ProviderError("Invalid launch destination.") from None
    return destination
