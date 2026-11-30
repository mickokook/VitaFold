from .errors import ApiError


async def read_json(request) -> dict:
    try:
        payload = await request.json()
    except Exception:
        raise ApiError(400, "请求体不是有效的 JSON") from None
    if not isinstance(payload, dict):
        raise ApiError(400, "提交的数据格式不正确")
    return payload
