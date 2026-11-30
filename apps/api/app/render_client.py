import httpx

from .config import RENDER_URL
from .errors import ApiError


async def _request_render(pathname: str, document: dict) -> httpx.Response:
    try:
        async with httpx.AsyncClient(timeout=120) as client:
            response = await client.post(f"{RENDER_URL}{pathname}", json={"document": document})
    except httpx.HTTPError as error:
        raise ApiError(502, f"渲染服务请求失败：{error}") from None
    if response.status_code >= 400:
        message = None
        try:
            payload = response.json()
            if isinstance(payload, dict):
                message = payload.get("message")
        except ValueError:
            message = None
        raise ApiError(502, message or f"渲染服务请求失败 ({response.status_code})")
    return response


async def fit_resume(document: dict) -> dict:
    response = await _request_render("/fit", document)
    payload = response.json()
    return {"document": payload["document"], "report": payload["report"]}


async def render_resume_pdf(document: dict) -> dict:
    response = await _request_render("/pdf", document)
    pdf = response.content
    page_count = int(response.headers.get("x-vitafold-pages") or 1)
    if not pdf or not page_count:
        raise ApiError(500, "PDF 导出结果为空")
    return {"pdf": pdf, "document": document, "pageCount": page_count}
