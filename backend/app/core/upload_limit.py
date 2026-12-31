"""Bound multipart bodies before Starlette spools them to disk."""
import re
from fastapi.responses import JSONResponse
from app.core.config import get_settings

UPLOAD = re.compile(r"^/api/v1/intern/projects/assignments/\d+/submissions/\d+/files$")
class ProjectUploadLimit:
    def __init__(self, app): self.app=app
    async def __call__(self,scope,receive,send):
        if scope["type"]!="http" or scope.get("method")!="POST" or not UPLOAD.fullmatch(scope.get("path","")):
            return await self.app(scope,receive,send)
        cap=get_settings().project_max_file_bytes+65536
        headers=dict(scope["headers"])
        try:length=int(headers.get(b"content-length",b"-1"))
        except ValueError:length=-1
        if length<0 or length>cap:
            return await JSONResponse({"detail":"Upload requires a bounded Content-Length within the configured limit."},status_code=413)(scope,receive,send)
        seen=0
        async def bounded():
            nonlocal seen
            message=await receive()
            seen+=len(message.get("body",b""))
            if seen>cap or seen>length:
                from starlette.formparsers import MultiPartException
                raise MultiPartException("Upload exceeds configured size.")
            return message
        return await self.app(scope,bounded,send)
