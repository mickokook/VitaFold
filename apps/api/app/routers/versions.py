import json
import re
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, Request, Response, UploadFile

from ..ai import analyze_version, apply_all_suggestions, apply_and_resolve_suggestion
from ..body import read_json
from ..db import pool
from ..deps import get_version, require_user, version_from_row
from ..document_import import extract_text, parse_resume_text
from ..errors import ApiError
from ..render_client import fit_resume, render_resume_pdf
from ..schemas import (
    TEMPLATES,
    Validator,
    create_blank_version,
    create_version_from_library,
    normalize_suggestion,
    normalize_version,
    validate_object,
)
from ..settings_ai import get_ai_configuration
from ..storage import put_file
from ..utils import js_iso, make_id
from ..version_control import (
    create_version_record,
    diff_versions,
    list_all_revisions,
    list_branches,
    list_revisions,
    save_draft,
)

router = APIRouter(dependencies=[Depends(require_user)])


def _load(value):
    return json.loads(value) if isinstance(value, str) else value


def _jd_body(v: Validator, data: dict) -> dict:
    return {"jd": v.string(data, "jd", (), min_len=4, max_len=50000)}


@router.get("/versions")
async def list_versions(user_id: str = Depends(require_user)):
    rows = await pool.fetch(
        "SELECT id, title, document, created_at, updated_at FROM versions WHERE user_id = $1 ORDER BY updated_at DESC",
        user_id,
    )
    versions = []
    for row in rows:
        document = _load(row["document"])
        fit_report = document.get("fitReport")
        versions.append({
            "id": row["id"],
            "title": row["title"],
            "createdAt": js_iso(row["created_at"]),
            "updatedAt": js_iso(row["updated_at"]),
            "fits": fit_report.get("fits") if isinstance(fit_report, dict) else None,
        })
    return {"versions": versions}


def _create_body(v: Validator, data: dict) -> dict:
    return {
        "title": v.string(data, "title", (), min_len=1, max_len=300, trim=True),
        "jd": v.string(data, "jd", (), max_len=50000, default=""),
        "template": v.enum(data, "template", (), TEMPLATES, default="standard"),
    }


@router.post("/versions")
async def create_version(request: Request, user_id: str = Depends(require_user)):
    body = validate_object(await read_json(request), _create_body)
    version = create_blank_version(body["title"], body["template"])
    version["jd"] = body["jd"]
    await create_version_record(user_id, version, "创建简历")
    return {"version": version}


@router.post("/versions/import")
async def import_version(
    file: UploadFile | None = File(default=None),
    template: str | None = Form(default=None),
    title: str | None = Form(default=None),
    user_id: str = Depends(require_user),
):
    if file is None:
        raise ApiError(400, "请选择要导入的文件")
    template_value = template if template in TEMPLATES else "standard"
    requested_title = (title or "").strip()
    filename = file.filename or "upload"
    mime = file.content_type or "application/octet-stream"
    buffer = await file.read()
    text = extract_text(buffer, mime, filename)
    if not text.strip():
        raise ApiError(422, "没有从文档中提取到文字，请上传包含文本的 PDF 或 DOCX")
    document = parse_resume_text(text)
    document["template"] = template_value
    document["fontPair"] = "readable" if template_value == "ats" else "classic" if template_value == "standard" else "modern"
    default_title = re.sub(r"\.[^.]+$", "", filename) or "导入的简历"
    version = create_version_from_library(document, requested_title or default_title)
    file_id = make_id("file")
    storage_key = f"{user_id}/{file_id}-{re.sub(r'[^a-zA-Z0-9._-]', '_', filename)}"
    await put_file(storage_key, buffer, mime)
    await create_version_record(user_id, version, f"导入简历 · {filename}")
    await pool.execute(
        "INSERT INTO files (id, user_id, filename, mime, storage_key, size) VALUES ($1, $2, $3, $4, $5, $6)",
        file_id,
        user_id,
        filename,
        mime,
        storage_key,
        len(buffer),
    )
    return {"version": version, "fileId": file_id, "filename": filename, "rawText": text, "warning": "解析结果需要人工确认；原始文件已私密保存。"}


@router.get("/versions/{version_id}")
async def read_version(version_id: str, user_id: str = Depends(require_user)):
    return {"version": await get_version(user_id, version_id)}


def _save_body(v: Validator, data: dict) -> dict:
    if data.get("version") is None:
        v.add(("version",), "Required")
        return {"version": {}, "label": ""}
    return {
        "version": normalize_version(data["version"]),
        "label": v.string(data, "label", (), max_len=200, default="手动保存"),
    }


@router.put("/versions/{version_id}")
async def update_version(version_id: str, request: Request, user_id: str = Depends(require_user)):
    body = validate_object(await read_json(request), _save_body)
    if body["version"]["id"] != version_id:
        raise ApiError(400, "版本 ID 不一致")
    return {"version": await save_draft(user_id, body["version"])}


@router.delete("/versions/{version_id}")
async def delete_version(version_id: str, user_id: str = Depends(require_user)):
    await pool.execute("DELETE FROM versions WHERE id = $1 AND user_id = $2", version_id, user_id)
    return {"ok": True}


@router.get("/versions/{version_id}/revisions")
async def read_revisions(version_id: str, user_id: str = Depends(require_user)):
    await get_version(user_id, version_id)
    return {"revisions": await list_revisions(user_id, version_id)}


@router.get("/versions/{version_id}/history")
async def read_history(version_id: str, user_id: str = Depends(require_user)):
    row = await pool.fetchrow("SELECT current_branch_id FROM versions WHERE id = $1 AND user_id = $2", version_id, user_id)
    if row is None:
        raise ApiError(404, "简历不存在")
    revisions = await list_all_revisions(user_id, version_id)
    branches = await list_branches(user_id, version_id)
    return {"revisions": revisions, "branches": branches, "currentBranchId": row["current_branch_id"]}


@router.post("/versions/{version_id}/restore/{revision_id}")
async def restore_revision(version_id: str, revision_id: str, user_id: str = Depends(require_user)):
    row = await pool.fetchrow(
        "SELECT snapshot FROM revisions WHERE id = $1 AND version_id = $2 AND user_id = $3", revision_id, version_id, user_id
    )
    if row is None:
        raise ApiError(404, "修订记录不存在")
    snapshot = version_from_row(row["snapshot"])
    return {"version": await save_draft(user_id, snapshot)}


@router.post("/versions/{version_id}/tailor")
async def tailor_version(version_id: str, request: Request, user_id: str = Depends(require_user)):
    body = validate_object(await read_json(request), _jd_body)
    current = await get_version(user_id, version_id)
    configuration = await get_ai_configuration(user_id)
    analyzed = await analyze_version(current, body["jd"], configuration)
    generated = apply_all_suggestions(analyzed["version"])
    result = {
        "version": generated["version"],
        "changes": diff_versions(current, generated["version"]),
        "appliedCount": generated["appliedCount"],
        "skippedCount": generated["skippedCount"],
        "provider": analyzed["provider"],
    }
    if analyzed["warning"] is not None:
        result["warning"] = analyzed["warning"]
    return result


@router.post("/versions/{version_id}/analyze")
async def analyze(version_id: str, request: Request, user_id: str = Depends(require_user)):
    body = validate_object(await read_json(request), _jd_body)
    current = await get_version(user_id, version_id)
    configuration = await get_ai_configuration(user_id)
    analyzed = await analyze_version(current, body["jd"], configuration)
    saved = await save_draft(user_id, analyzed["version"])
    result = {"version": saved, "provider": analyzed["provider"]}
    if analyzed["warning"] is not None:
        result["warning"] = analyzed["warning"]
    return result


@router.post("/versions/{version_id}/suggestions/apply-all")
async def apply_all(version_id: str, user_id: str = Depends(require_user)):
    current = await get_version(user_id, version_id)
    result = apply_all_suggestions(current)
    if not result["appliedCount"]:
        return {**result, "version": current}
    return {**result, "version": await save_draft(user_id, result["version"])}


@router.patch("/versions/{version_id}/suggestions/{suggestion_id}")
async def patch_suggestion(version_id: str, suggestion_id: str, request: Request, user_id: str = Depends(require_user)):
    suggestion = normalize_suggestion(await read_json(request), suggestion_id)
    current = await get_version(user_id, version_id)
    next_version = apply_and_resolve_suggestion(current, suggestion)
    return {"version": await save_draft(user_id, next_version)}


@router.post("/versions/{version_id}/fit")
async def fit(version_id: str, user_id: str = Depends(require_user)):
    current = await get_version(user_id, version_id)
    fitted = await fit_resume(current)
    return {"version": await save_draft(user_id, fitted["document"])}


@router.api_route("/versions/{version_id}/export", methods=["GET", "POST"])
async def export_pdf(version_id: str, user_id: str = Depends(require_user)):
    current = await get_version(user_id, version_id)
    result = await render_resume_pdf(current)
    await save_draft(user_id, result["document"])
    filename = quote(f"{current['title']}.pdf", safe="")
    return Response(
        content=result["pdf"],
        media_type="application/pdf",
        headers={
            "content-disposition": f"attachment; filename*=UTF-8''{filename}",
            "x-vitafold-pages": str(result["pageCount"]),
        },
    )
