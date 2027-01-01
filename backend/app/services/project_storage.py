"""Private storage boundary. Untrusted files are never executed or extracted."""
import hashlib
import ipaddress
import json
import re
import shutil
import socket
import struct
from datetime import datetime, timezone
from time import monotonic
import unicodedata
import zipfile
from pathlib import Path
from typing import Protocol
from urllib.parse import urlsplit
from uuid import uuid4

import httpx
from fastapi import HTTPException
from app.core.config import get_settings

TEXT = {".txt", ".md", ".py", ".java", ".c", ".cpp", ".h", ".hpp", ".js", ".jsx", ".ts", ".sql", ".csv", ".json", ".ipynb"}
OFFICE = {".docx": "word/document.xml", ".xlsx": "xl/workbook.xml", ".pptx": "ppt/presentation.xml"}
TYPES = {".pdf": "application/pdf", ".zip": "application/zip", ".png": "image/png", ".jpg": "image/jpeg",
         ".jpeg": "image/jpeg", ".mp4": "video/mp4", ".webm": "video/webm",
         ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
         ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
         ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
         **{x: "text/plain" for x in TEXT}, ".csv": "text/csv", ".json": "application/json",
         ".ipynb": "application/json"}
KEY = re.compile(r"projects/[0-9a-f]{32}\Z")


def fail(message, status=422):
    raise HTTPException(status, message)


def new_key():
    return "projects/" + uuid4().hex


def validate(upload, settings):
    name = unicodedata.normalize("NFKC", upload.filename or "")
    # Reject traversal rather than silently reinterpret the supplied path.
    if not name or len(name) > 180 or name.startswith(".") or any(c in name for c in "/\\:") or any(unicodedata.category(c).startswith("C") for c in name):
        fail("Invalid file name.")
    ext = Path(name).suffix.lower()
    if ext not in TYPES:
        fail("Unsupported file extension.")
    declared = (upload.content_type or "").split(";")[0].lower()
    allowed = {"", "application/octet-stream", TYPES[ext]}
    if ext in TEXT: allowed |= {"text/plain", "application/json", "text/javascript", "application/javascript", "text/x-python", "text/x-c", "text/x-java-source", "text/markdown", "application/sql", "application/x-ipynb+json"}
    if ext == ".zip": allowed.add("application/x-zip-compressed")
    if declared not in allowed:
        fail("Declared content type conflicts with the file extension.")
    f = upload.file
    f.seek(0)
    digest, size = hashlib.sha256(), 0
    while chunk := f.read(65536):
        size += len(chunk)
        if size > settings.project_max_file_bytes: fail("File exceeds the upload size limit.", 413)
        digest.update(chunk)
    if not size: fail("Empty files are not accepted.")
    f.seek(0)
    head = f.read(32)
    f.seek(0)
    if ext in TEXT:
        try:
            import codecs
            decoder = codecs.getincrementaldecoder("utf-8")("strict")
            while chunk := f.read(65536):
                if "\x00" in decoder.decode(chunk): raise ValueError
            decoder.decode(b"", final=True)
            f.seek(0)
            if ext in (".json", ".ipynb"):
                value = json.load(f)
                if ext == ".ipynb" and (not isinstance(value, dict) or not isinstance(value.get("cells"), list)): raise ValueError
        except (UnicodeError, ValueError, RecursionError):
            fail("Expected a valid UTF-8 text or JSON file.")
    elif ext == ".pdf":
        if not head.startswith(b"%PDF-"): fail("Invalid PDF signature.")
        f.seek(max(0, size - 2048))
        if b"%%EOF" not in f.read(): fail("Incomplete PDF file.")
    elif ext in OFFICE or ext == ".zip":
        try:
            with zipfile.ZipFile(f) as z:
                infos = z.infolist()
                if not infos or len(infos) > 3000 or sum(x.file_size for x in infos) > 500 * 1024 * 1024:
                    raise ValueError
                names = set()
                normalized_names = set()
                for item in infos:
                    p = item.filename.replace("\\", "/")
                    normalized = unicodedata.normalize("NFKC", p).casefold().rstrip("/")
                    if (not normalized or normalized in normalized_names or any(unicodedata.category(c).startswith("C") for c in p) or p.startswith("/") or ".." in p.split("/") or ":" in p or item.flag_bits & 1
                        or item.file_size > max(1024 * 1024, item.compress_size * 200)
                        or (item.external_attr >> 16) & 0o170000 == 0o120000):
                        raise ValueError
                    names.add(p)
                    normalized_names.add(normalized)
                if ext in OFFICE and not {"[Content_Types].xml", OFFICE[ext]} <= names: raise ValueError
                if ext in OFFICE and any("vbaproject" in n.lower() for n in names): raise ValueError
                # Central-directory validation only. Do not inflate hostile archives.
        except (ValueError, OSError, zipfile.BadZipFile, RuntimeError):
            fail("Invalid, encrypted or unsafe archive structure.")
    elif ext == ".png" and not head.startswith(b"\x89PNG\r\n\x1a\n"): fail("Invalid PNG signature.")
    elif ext in (".jpg", ".jpeg") and not head.startswith(b"\xff\xd8\xff"): fail("Invalid JPEG signature.")
    elif ext == ".mp4" and head[4:8] != b"ftyp": fail("Invalid MP4 signature.")
    elif ext == ".webm" and not head.startswith(b"\x1a\x45\xdf\xa3"): fail("Invalid WebM signature.")
    f.seek(0)
    return dict(original_name=name, extension=ext, content_type=TYPES[ext], size_bytes=size, sha256=digest.hexdigest())


class LocalStorage:
    name = "local"
    def __init__(self, root):
        self.root = Path(root).resolve()
        self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
    def path(self, key):
        if not KEY.fullmatch(key): raise ValueError("Invalid storage key.")
        p = self.root / key
        if p.parent.resolve() != self.root / "projects": raise ValueError("Unsafe storage path.")
        return p
    def put(self, key, stream, size):
        p = self.path(key)
        p.parent.mkdir(mode=0o700, exist_ok=True)
        with p.open("xb") as out:
            shutil.copyfileobj(stream, out, 65536)
    def delete(self, key):
        self.path(key).unlink(missing_ok=True)
    def open(self, key):
        f = self.path(key).open("rb")
        return f, f.close


class SupabaseStorage:
    name = "supabase"
    def __init__(self, url, key, bucket):
        u = urlsplit(url)
        if (u.scheme != "https" or not u.hostname or not re.fullmatch(r"[a-z0-9-]+\.supabase\.co", u.hostname)
                or u.username or u.password or u.port or u.path not in ("", "/") or u.query or u.fragment
                or not re.fullmatch(r"[a-zA-Z0-9_-]{1,80}", bucket)):
            raise ValueError("Invalid Supabase storage configuration.")
        self.base = url.rstrip("/") + "/storage/v1"
        self.bucket = bucket
        self.headers = {"Authorization": "Bearer " + key, "apikey": key}
        # Verify bucket privacy before every object operation; no public URL generation.
        with httpx.Client(timeout=10, follow_redirects=False) as client:
            r = client.get(self.base + "/bucket/" + bucket, headers=self.headers)
            r.raise_for_status()
            if r.json().get("public") is not False:
                raise ValueError("Project bucket must be private.")
    def url(self, key):
        if not KEY.fullmatch(key): raise ValueError("Invalid storage key.")
        return self.base + "/object/" + self.bucket + "/" + key
    def put(self, key, stream, size):
        with httpx.Client(timeout=30, follow_redirects=False) as client:
            response = client.post(self.url(key), headers={**self.headers, "Content-Type": "application/octet-stream",
                "Content-Length": str(size), "x-upsert": "false"}, content=iter(lambda: stream.read(65536), b""))
            response.raise_for_status()
    def delete(self, key):
        with httpx.Client(timeout=20, follow_redirects=False) as client:
            response = client.delete(self.url(key), headers=self.headers)
            if response.status_code != 404: response.raise_for_status()
    def open(self, key):
        client = httpx.Client(timeout=30, follow_redirects=False)
        try:
            response = client.send(client.build_request("GET", self.url(key), headers=self.headers), stream=True)
            response.raise_for_status()
        except Exception:
            client.close()
            raise
        def close():
            response.close()
            client.close()
        return response.iter_bytes(65536), close


def configured():
    s = get_settings()
    return bool((s.project_storage == "local" and s.isolated_database() and s.project_local_root)
                or (s.project_storage == "supabase" and s.project_supabase_url and s.project_supabase_service_key))


def provider(expected=None):
    s = get_settings()
    try:
        if not configured() or expected and s.project_storage != expected: raise ValueError
        if s.project_storage == "local":
            return LocalStorage(s.project_local_root)
        return SupabaseStorage(s.project_supabase_url, s.project_supabase_service_key.get_secret_value(), s.project_supabase_bucket)
    except (ValueError, OSError, httpx.HTTPError):
        fail("Private project storage is unavailable. Contact your administrator.", 503)


class FileScanner(Protocol):
    def scan(self, stream) -> str: ...


# Clamd has no native peer authentication or TLS. Restrict it to explicitly
# private addresses, not merely ipaddress.is_private (which includes reserved
# and metadata ranges). Connect to the validated literal to prevent DNS rebinding.
_CLAMD_NETWORKS = tuple(ipaddress.ip_network(n) for n in (
    "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.0/8",
    "fc00::/7", "::1/128",
))


def private_scanner_address(host, port):
    addresses = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    if not addresses:
        raise ValueError("Scanner has no addresses.")
    for _, _, _, _, address in addresses:
        ip = ipaddress.ip_address(address[0])
        if not any(ip.version == net.version and ip in net for net in _CLAMD_NETWORKS):
            raise ValueError("Clamd must resolve only to a trusted private network.")
    return addresses[0][4][0]


class ClamdScanner:
    """ClamAV INSTREAM protocol; operator must supply a trusted private daemon."""
    def __init__(self, host, port, timeout):
        self.host, self.port, self.timeout = host, port, timeout

    def scan(self, stream):
        deadline = monotonic() + self.timeout
        def remaining():
            left = deadline - monotonic()
            if left <= 0:
                raise TimeoutError("Scanner deadline")
            return left
        try:
            stream.seek(0)
            address = private_scanner_address(self.host, self.port)
            with socket.create_connection((address,self.port), timeout=remaining()) as conn:
                conn.settimeout(remaining())
                conn.sendall(b"zINSTREAM\x00")
                while chunk := stream.read(65536):
                    conn.settimeout(remaining())
                    conn.sendall(struct.pack("!I",len(chunk))+chunk)
                conn.settimeout(remaining())
                conn.sendall(b"\x00"*4)
                reply = bytearray()
                while len(reply) < 4096 and b"\x00" not in reply:
                    conn.settimeout(remaining())
                    chunk=conn.recv(512)
                    if not chunk:
                        break
                    reply.extend(chunk)
                # Only a complete, exact success reply releases a file.
                if reply == b"stream: OK\x00":
                    return "cleared"
                if re.fullmatch(rb"stream: [^\x00\r\n]{1,250} FOUND\x00",reply):
                    return "rejected"
                return "quarantined"
        except (OSError, TimeoutError, ValueError):
            return "quarantined"
        finally:
            stream.seek(0)


def scanner_configured():
    s=get_settings()
    return s.project_scanner=="clamd" and bool(s.project_clamd_host)


def access_status():
    s = get_settings()
    return "isolated_unscanned" if s.project_storage == "local" and s.isolated_database() and s.project_allow_isolated_unscanned else "quarantined"


def scan_file(stream):
    s=get_settings()
    if scanner_configured():
        status=ClamdScanner(s.project_clamd_host,s.project_clamd_port,s.project_scan_timeout_seconds).scan(stream)
        return {"validation_status":status,"scan_engine":"ClamAV","scanned_at":datetime.now(timezone.utc) if status in ("cleared","rejected") else None}
    # No scanner is not a successful scan.
    return {"validation_status":access_status(),"scan_engine":None,"scanned_at":None}


def downloadable(row):
    s = get_settings()
    return (row.validation_status == "cleared" and row.scan_engine == "ClamAV" and row.scanned_at is not None) or (row.validation_status == "isolated_unscanned"
        and row.provider == "local" and s.project_storage == "local" and s.isolated_database() and s.project_allow_isolated_unscanned)
