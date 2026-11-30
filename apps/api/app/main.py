import time
from collections import deque
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import AI_API_KEY, PORT, WEB_ORIGINS
from .db import close_pool, init_database, init_pool, pool
from .errors import ApiError, ValidationError
from .routers import account, auth, branches, library, settings, versions
from .storage import init_storage

RATE_LIMITS = (("/auth/register", 10), ("/auth/login", 15), ("/settings/ai/models", 12))
_buckets: dict[tuple[str, str], deque] = {}


def _limit_for(path: str) -> int:
    if path.endswith("/analyze") or path.endswith("/tailor"):
        return 10
    for prefix, limit in RATE_LIMITS:
        if path == prefix or path.startswith(prefix + "/"):
            return limit
    return 120


@asynccontextmanager
async def lifespan(_: FastAPI):
    await init_pool()
    await init_database()
    await init_storage()
    yield
    await close_pool()


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

app.add_middleware(
    CORSMiddleware,
    allow_origins=WEB_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["content-type", "authorization"],
)


@app.middleware("http")
async def rate_limit(request: Request, call_next):
    path = request.url.path
    limit = _limit_for(path)
    client = request.client.host if request.client else "unknown"
    key = (client, path if limit != 120 else "*")
    window = _buckets.setdefault(key, deque())
    now = time.monotonic()
    while window and now - window[0] > 60:
        window.popleft()
    if len(window) >= limit:
        return JSONResponse(status_code=429, content={"message": "请求过于频繁，请稍后再试"})
    window.append(now)
    return await call_next(request)


@app.exception_handler(ApiError)
async def handle_api_error(_: Request, exc: ApiError):
    if isinstance(exc, ValidationError):
        return JSONResponse(status_code=400, content={"message": "提交的数据格式不正确", "issues": exc.issues})
    if exc.status_code >= 500:
        return JSONResponse(status_code=exc.status_code, content={"message": "服务器处理失败，请稍后重试"})
    return JSONResponse(status_code=exc.status_code, content={"message": exc.message})


@app.exception_handler(RequestValidationError)
async def handle_request_validation(_: Request, exc: RequestValidationError):
    return JSONResponse(status_code=400, content={"message": "提交的数据格式不正确", "issues": exc.errors()})


@app.exception_handler(Exception)
async def handle_unexpected(_: Request, __: Exception):
    return JSONResponse(status_code=500, content={"message": "服务器处理失败，请稍后重试"})


@app.get("/health")
async def health():
    return {"ok": True, "database": pool is not None, "ai": "configured" if AI_API_KEY else "local-evidence"}


for module in (auth, library, versions, branches, settings, account):
    app.include_router(module.router)
app.include_router(auth.protected)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app.main:app", host="0.0.0.0", port=PORT)
