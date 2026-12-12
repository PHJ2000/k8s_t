"""읽기 전용 FastAPI 호스트. 입력한 시계열과 설정은 브라우저를 벗어나지 않는다."""

from __future__ import annotations

import time
from threading import Lock

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response

from . import VERSION
from .bundle import bundle

app = FastAPI(
    title="스케일노트", version=VERSION, docs_url=None, redoc_url=None, openapi_url=None
)
PAGE, POLICY = bundle()
HEADERS = {
    "Content-Security-Policy": POLICY + "; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-cache",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
}
LOCK = Lock()
started = time.time()
hits = 0


@app.get("/")
async def home(request: Request):
    global hits
    with LOCK:
        hits += 1
    if "application/json" in request.headers.get(
        "accept", ""
    ) and "text/html" not in request.headers.get("accept", ""):
        return JSONResponse(
            {"message": "Hello from FastAPI in Kubernetes!", "version": VERSION},
            headers={"Vary": "Accept", **HEADERS},
        )
    return Response(PAGE, media_type="text/html", headers={"Vary": "Accept", **HEADERS})


@app.get("/healthz")
async def health():
    return {"status": "up", "version": VERSION}


@app.get("/readyz")
async def ready():
    return {"status": "ready"}


@app.get("/metrics")
async def metrics():
    with LOCK:
        current = hits
    data = (
        "# HELP scalenote_page_requests_total Number of root requests handled by this process.\n"
        "# TYPE scalenote_page_requests_total counter\n"
        f"scalenote_page_requests_total {current}\n"
        "# HELP scalenote_process_start_seconds Server start timestamp.\n"
        "# TYPE scalenote_process_start_seconds gauge\n"
        f"scalenote_process_start_seconds {started:.3f}\n"
    )
    return Response(data, media_type="text/plain; version=0.0.4; charset=utf-8")
