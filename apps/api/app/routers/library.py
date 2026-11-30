import re

from fastapi import APIRouter, Depends, File, Form, Request, Response, UploadFile

from ..body import read_json
from ..db import json_param, pool, transaction
from ..deps import get_library, require_user, save_library
from ..document_import import extract_text, parse_resume_text
from ..errors import ApiError
from ..storage import get_file, put_file
from ..utils import make_id

router = APIRouter(dependencies=[Depends(require_user)])


@router.get("/library")
async def read_library(user_id: str = Depends(require_user)):
    return {"library": await get_library(user_id)}


@router.put("/library")
async def write_library(request: Request, user_id: str = Depends(require_user)):
    payload = await read_json(request)
    return {"library": await save_library(user_id, payload)}


@router.post("/import")
async def import_library(file: UploadFile | None = File(default=None), user_id: str = Depends(require_user)):
    if file is None:
        raise ApiError(400, "请选择要导入的文件")
    filename = file.filename or "upload"
    mime = file.content_type or "application/octet-stream"
    buffer = await file.read()
    text = extract_text(buffer, mime, filename)
    if not text.strip():
        raise ApiError(422, "没有从文档中提取到文字，请上传包含文本的 PDF 或 DOCX")
    library = parse_resume_text(text)
    file_id = make_id("file")
    storage_key = f"{user_id}/{file_id}-{re.sub(r'[^a-zA-Z0-9._-]', '_', filename)}"
    await put_file(storage_key, buffer, mime)
    async with transaction() as conn:
        await conn.execute(
            "INSERT INTO files (id, user_id, filename, mime, storage_key, size) VALUES ($1, $2, $3, $4, $5, $6)",
            file_id,
            user_id,
            filename,
            mime,
            storage_key,
            len(buffer),
        )
        await conn.execute(
            "UPDATE libraries SET document = $2, updated_at = now() WHERE user_id = $1",
            user_id,
            json_param(library),
        )
    return {"library": library, "fileId": file_id, "filename": filename, "rawText": text, "warning": "解析结果需要人工确认；原始文件已私密保存。"}


@router.get("/files/{file_id}")
async def download_file(file_id: str, user_id: str = Depends(require_user)):
    row = await pool.fetchrow("SELECT * FROM files WHERE id = $1 AND user_id = $2", file_id, user_id)
    if row is None:
        raise ApiError(404, "文件不存在")
    body = await get_file(row["storage_key"])
    return Response(content=body, headers={"content-type": row["mime"]})
