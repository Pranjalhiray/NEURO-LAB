import hashlib
import time
import os
from collections import deque
from starlette.concurrency import run_in_threadpool
from fastapi import Request
from fastapi.responses import JSONResponse
import tempfile
from pathlib import Path
from . import accounts, users
from .auth import require_staff, session
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException

from .config import APP_VERSION, CORS_ORIGINS, MAX_UPLOAD_BYTES, PROJECT_ROOT, SCRATCH_ROOT
from .activity import activity_ledger
from .auth import ADMIN_SESSION_SECONDS, active_admin_sessions_count, create_admin_session, require_admin, revoke_admin_session
from .imaging import inspect_scan
from .inference import analyze_image, registry
from .schemas import AdminLoginRequest, AdminSessionResponse, AnalysisResult, EvaluationResponse, HealthResponse, ModelStatus, ScanInspection

@asynccontextmanager
async def lifespan(_app):
    SCRATCH_ROOT.mkdir(parents=True, exist_ok=True)
    tempfile.tempdir = str(SCRATCH_ROOT)
    yield


app = FastAPI(title="BTDS Research Workstation API", version=APP_VERSION, lifespan=lifespan)
def restricted():
    return os.getenv("BTDS_ACCESS_MODE", "restricted" if os.getenv("RENDER") else "open") != "open"


def require_directory():
    if restricted() and not accounts.enabled():
        raise HTTPException(503, "Staff directory is unavailable. Contact your administrator.")


def analysis_access(authorization: str | None = Header(None)):
    if restricted():
        require_directory()
        require_staff(authorization)
    else:
        try:
            require_staff(authorization)
        except HTTPException as exc:
            if exc.status_code != 401:
                raise
            users.require_member(authorization)


@app.get("/api/access")
def access_policy():
    return {"restricted": restricted(),
            "accounts": bool(os.getenv("BTDS_USER_DATABASE_URL")) or
                        not (os.getenv("RENDER") or os.getenv("BTDS_HOSTED") == "true")}


app.include_router(users.router)
FRONTEND_DIST = PROJECT_ROOT / "frontend" / "dist"
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(CORS_ORIGINS),
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

# Global budgets are intentionally per process for the single-worker demo.
_limits = {"/api/auth/admin/login": 12, "/api/analyze": 20, "/api/scan/inspect": 20}
_limits.update({"/api/user/" + route: limit for route, limit in (("signup", 6), ("login", 12), ("delete", 12))})
_windows = {path: deque() for path in _limits}
_processing = False


@app.middleware("http")
async def protect_requests(request: Request, call_next):
    global _processing
    path = request.scope["path"].rstrip("/")
    if request.method == "POST" and path == "/api/analyze" and not request.headers.get("authorization"):
        return JSONResponse({"detail": "Staff login required."}, 401, headers={"Cache-Control": "no-store"})
    if request.method == "POST" and path in _limits:
        now = time.monotonic()
        window = _windows[path]
        while window and window[0] <= now - 60:
            window.popleft()
        if len(window) >= _limits[path]:
            return JSONResponse({"detail": "Request limit reached. Try again in a minute."}, 429,
                                headers={"Retry-After": "60"})
        window.append(now)
        limit = MAX_UPLOAD_BYTES + 65536 if path in ("/api/analyze", "/api/scan/inspect") else 4096
        length = request.headers.get("content-length", "")
        if not length.isascii() or not length.isdigit() or len(length) > 12:
            return JSONResponse({"detail": "A valid content length is required."}, 411)
        if int(length) > limit:
            return JSONResponse({"detail": "Request is too large."}, 413)
    analysis = request.method == "POST" and path in ("/api/analyze", "/api/scan/inspect")
    if analysis and _processing:
        return JSONResponse({"detail": "Another scan is processing. Retry shortly."}, 503,
                            headers={"Retry-After": "5"})
    if analysis:
        _processing = True
    try:
        response = await call_next(request)
    finally:
        if analysis:
            _processing = False
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Frame-Options"] = "DENY"
    if path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    elif path.startswith("/assets/") and response.status_code == 200:
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
    elif path not in ("/docs", "/redoc", "/docs/oauth2-redirect"):
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; "
            "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
        )
    return response


@app.get("/")
def root():
    frontend_index = FRONTEND_DIST / "index.html"
    if frontend_index.is_file():
        return FileResponse(frontend_index)
    return {"message": "NEURO/LAB local research workstation API", "version": APP_VERSION, "docs": "/docs"}

@app.get("/api/health", response_model=HealthResponse)
def health():
    return HealthResponse(status="ok", version=APP_VERSION, models=registry.statuses())


@app.get("/api/models", response_model=list[ModelStatus])
def models():
    return registry.statuses()


@app.post("/api/auth/admin/login", response_model=AdminSessionResponse)
def admin_login(payload: AdminLoginRequest):
    require_directory()
    try:
        token = create_admin_session(payload.username, payload.password, payload.code)
    except HTTPException as exc:
        if exc.status_code == 401:
            activity_ledger.increment("failed_signins")
        raise
    activity_ledger.increment("admin_signins")
    return AdminSessionResponse(role=session("Bearer " + token)[1], access_token=token, expires_in=ADMIN_SESSION_SECONDS)


@app.post("/api/auth/admin/logout")
def admin_logout(authorization: str = Header(...), _admin: str = Depends(require_staff)):
    revoke_admin_session(authorization[7:].strip())
    return {"ok": True}


@app.get("/api/admin/activity")
def admin_activity(_admin: str = Depends(require_admin)):
    return {**activity_ledger.snapshot(active_admin_sessions_count()),
            "audit": accounts.recent() if accounts.enabled() else [],
            "database": accounts.enabled(),
            "mfa": accounts.enabled() or bool(os.getenv("BTDS_ADMIN_TOTP_SECRET"))}


@app.get("/api/evaluation", response_model=EvaluationResponse)
def evaluation(_admin: str = Depends(require_staff)):
    folder = PROJECT_ROOT / "assets" / "evaluations"
    recorded = {}
    for task in ("classifier", "segmenter"):
        path = folder / (task + ".json")
        bundled = not path.is_file()
        if bundled:
            path = Path(__file__).with_name(task + ".json")
        if path.is_file():
            try:
                import json
                report = json.loads(path.read_text(encoding="utf-8"))
                if bundled:
                    package = registry.root / task
                    if any(hashlib.sha256((package / name).read_bytes().replace(b"\r\n", b"\n") if name == "model.json" else (package / name).read_bytes()).hexdigest() !=
                           report.get("package_sha256", {}).get(name) for name in ("model.pt", "model.json")):
                        continue
                if report.get("split") == "test" and isinstance(report.get("metrics"), dict):
                    report.get("dataset", {}).pop("manifest", None)
                    recorded[task] = report
            except (OSError, ValueError):
                continue
    if recorded:
        return EvaluationResponse(available=True, metrics=recorded, detail="Recorded BRISC test results. These historical scores do not measure your upload.")
    return EvaluationResponse(available=False, detail="No evaluation results are installed. Metrics appear only after a recorded test-set evaluation.")


@app.post("/api/evaluation/run", response_model=EvaluationResponse)
def run_evaluation(_admin: str = Depends(require_admin)):
    """Rerun test-only evaluation for each compatible, installed local model."""
    if os.getenv("BTDS_HOSTED") == "true":
        raise HTTPException(403, "Evaluation runs require the local research dataset.")
    recorded = {}
    failures = []
    ready_tasks = []
    for task in ("classifier", "segmenter"):
        status = registry.status(task)
        if status.status != "ready":
            failures.append(f"{task}: {status.detail}")
            continue
        ready_tasks.append(task)
    if not ready_tasks:
        return EvaluationResponse(available=False, detail="No compatible local models are ready for evaluation. " + " ".join(failures))
    try:
        from backend.training.evaluate import evaluate_task
    except Exception:
        return EvaluationResponse(available=False, detail="Local evaluation dependencies are unavailable. Install the documented PyTorch and dataset dependencies.")
    for task in ready_tasks:
        try:
            recorded[task] = evaluate_task(task)
        except Exception as exc:
            failures.append(f"{task}: evaluation could not run ({type(exc).__name__}).")
    detail = "Evaluation ran only against the manifest's held-out test split."
    if failures:
        detail += " " + " ".join(failures)
    return EvaluationResponse(available=bool(recorded), metrics=recorded or None, detail=detail)


async def _read_upload(file: UploadFile) -> bytes:
    declared_size = getattr(file, "size", None)
    if declared_size is not None and declared_size > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail=f"File exceeds the {MAX_UPLOAD_BYTES // (1024 * 1024)} MB upload limit.")
    content = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail=f"File exceeds the {MAX_UPLOAD_BYTES // (1024 * 1024)} MB upload limit.")
    return content


@app.post("/api/scan/inspect", response_model=ScanInspection)
async def scan_inspect(file: UploadFile = File(...), _admin: str = Depends(require_admin)):
    try:
        scan, _ = await run_in_threadpool(inspect_scan, file.filename or "upload", await _read_upload(file))
        scan.filename = "sample"
        scan.modality = None
        return scan
    except ValueError as exc:
        raise HTTPException(400, "Unable to inspect this scan.") from exc


@app.post("/api/analyze", response_model=AnalysisResult, dependencies=[Depends(analysis_access)])
async def analyze(file: UploadFile = File(...)):
    content = await _read_upload(file)
    if (file.filename or "").lower().endswith((".nii", ".nii.gz")):
        raise HTTPException(400, "Volumes are available for local preview only.")
    started = time.monotonic()
    try:
        # Keep the event loop responsive while the single CPU worker runs.
        scan, inference = await run_in_threadpool(_process_image, file.filename or "upload", content)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    activity_ledger.record_analysis(inference, time.monotonic() - started)
    return AnalysisResult(scan=scan, models=registry.statuses(), **inference)


def _process_image(filename, content):
    scan, image = inspect_scan(filename, content)
    if image is None:
        raise ValueError("Choose a 2D image.")
    scan.filename = "sample"
    image.info.clear()
    from PIL import ImageStat
    preview = image.convert("L")
    preview.thumbnail((256, 256))
    contrast = ImageStat.Stat(preview).stddev[0]
    if contrast < 2 and any(item.status == "ready" for item in registry.statuses()):
        raise ValueError("Almost uniform image. Choose a clearer MRI sample.")
    result = analyze_image(image)
    if min(image.size) < 128 or contrast < 15:
        result["warnings"].append("Low resolution or contrast. Prefer a clearer original sample.")
    return scan, result


class SPAStaticFiles(StaticFiles):
    async def get_response(self, path, scope):
        try:
            return await super().get_response(path, scope)
        except StarletteHTTPException as exc:
            request_path = scope.get("path", "")
            if exc.status_code != 404 or request_path.startswith(("/api/", "/assets/")):
                raise
            return await super().get_response("index.html", scope)


if (FRONTEND_DIST / "index.html").is_file():
    app.mount("/", SPAStaticFiles(directory=str(FRONTEND_DIST), html=True), name="frontend")
