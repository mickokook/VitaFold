from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, Request

from ..body import read_json
from ..deps import require_user
from ..schemas import Validator, validate_object
from ..settings_ai import fetch_ai_models, get_ai_configuration, public_ai_settings, reset_ai_settings, save_ai_settings

router = APIRouter(dependencies=[Depends(require_user)])


def _http_url(v: Validator, data: dict, key: str) -> str:
    value = v.string(data, key, (), max_len=1000, trim=True)
    if value:
        parts = urlsplit(value)
        if parts.scheme not in ("http", "https") or not parts.netloc:
            v.add((key,), "仅支持 HTTP(S)", "invalid_string")
    return value


def _save_body(v: Validator, data: dict) -> dict:
    return {
        "baseUrl": _http_url(v, data, "baseUrl"),
        "model": v.string(data, "model", (), min_len=1, max_len=300, trim=True),
        "apiKey": v.string(data, "apiKey", (), max_len=2000) if data.get("apiKey") is not None else None,
        "clearApiKey": v.boolean(data, "clearApiKey", (), default=False),
    }


def _models_body(v: Validator, data: dict) -> dict:
    return {
        "baseUrl": _http_url(v, data, "baseUrl"),
        "apiKey": v.string(data, "apiKey", (), max_len=2000) if data.get("apiKey") is not None else None,
    }


@router.get("/settings/ai")
async def read_settings(user_id: str = Depends(require_user)):
    return {"settings": public_ai_settings(await get_ai_configuration(user_id))}


@router.put("/settings/ai")
async def write_settings(request: Request, user_id: str = Depends(require_user)):
    body = validate_object(await read_json(request), _save_body)
    settings = await save_ai_settings(
        user_id,
        body["baseUrl"],
        body["model"],
        api_key=body["apiKey"],
        clear_api_key=body["clearApiKey"],
    )
    return {"settings": settings}


@router.post("/settings/ai/models")
async def list_models(request: Request, user_id: str = Depends(require_user)):
    body = validate_object(await read_json(request), _models_body)
    return {"models": await fetch_ai_models(user_id, body["baseUrl"], body["apiKey"])}


@router.delete("/settings/ai")
async def delete_settings(user_id: str = Depends(require_user)):
    return {"settings": await reset_ai_settings(user_id)}
