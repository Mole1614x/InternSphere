"""Phase 5 integration boundary; no undocumented external calls."""
from typing import Protocol


class MeritonAdapter(Protocol):
    def launch_url(self, external_reference: str) -> str: ...
    def result(self, external_reference: str) -> dict: ...


class MeritonUnavailable:
    def launch_url(self, external_reference: str) -> str:
        raise NotImplementedError("Meriton AI API access has not been configured.")

    def result(self, external_reference: str) -> dict:
        raise NotImplementedError("Meriton AI API access has not been configured.")
