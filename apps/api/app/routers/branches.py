import re

from fastapi import APIRouter, Depends, Request

from ..body import read_json
from ..db import pool
from ..deps import get_version, require_user
from ..errors import ApiError
from ..schemas import Validator, normalize_version, validate_object
from ..version_control import (
    create_branch,
    create_commit,
    diff_versions,
    list_branches,
    merge_versions,
    prepare_merge,
    switch_branch,
)

router = APIRouter(dependencies=[Depends(require_user)])

BRANCH_NAME = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9/_-]*$")


@router.get("/versions/{version_id}/branches")
async def read_branches(version_id: str, user_id: str = Depends(require_user)):
    row = await pool.fetchrow("SELECT current_branch_id FROM versions WHERE id = $1 AND user_id = $2", version_id, user_id)
    if row is None:
        raise ApiError(404, "简历不存在")
    return {"branches": await list_branches(user_id, version_id), "currentBranchId": row["current_branch_id"]}


def _branch_body(v: Validator, data: dict) -> dict:
    name = v.string(data, "name", (), min_len=1, max_len=60, trim=True)
    if name and not BRANCH_NAME.match(name):
        v.add(("name",), "分支名仅支持字母、数字、斜杠、短横线和下划线", "invalid_string")
    return {"name": name}


@router.post("/versions/{version_id}/branches")
async def add_branch(version_id: str, request: Request, user_id: str = Depends(require_user)):
    body = validate_object(await read_json(request), _branch_body)
    await get_version(user_id, version_id)
    return await create_branch(user_id, version_id, body["name"])


@router.post("/versions/{version_id}/branches/{branch_id}/switch")
async def switch(version_id: str, branch_id: str, user_id: str = Depends(require_user)):
    await get_version(user_id, version_id)
    return await switch_branch(user_id, version_id, branch_id)


def _commit_body(v: Validator, data: dict) -> dict:
    if data.get("version") is None:
        v.add(("version",), "Required")
        return {"version": {}, "label": ""}
    return {
        "version": normalize_version(data["version"]),
        "label": v.string(data, "label", (), min_len=1, max_len=200, trim=True),
    }


@router.post("/versions/{version_id}/commits")
async def commit(version_id: str, request: Request, user_id: str = Depends(require_user)):
    body = validate_object(await read_json(request), _commit_body)
    if body["version"]["id"] != version_id:
        raise ApiError(400, "简历 ID 不一致")
    return await create_commit(user_id, body["version"], body["label"])


def _diff_body(v: Validator, data: dict) -> dict:
    if data.get("candidate") is None:
        v.add(("candidate",), "Required")
        return {"candidate": {}}
    return {"candidate": normalize_version(data["candidate"])}


@router.post("/versions/{version_id}/diff")
async def diff(version_id: str, request: Request, user_id: str = Depends(require_user)):
    body = validate_object(await read_json(request), _diff_body)
    current = await get_version(user_id, version_id)
    return {"changes": diff_versions(current, body["candidate"])}


@router.post("/versions/{version_id}/merge-preview")
async def merge_preview(version_id: str, request: Request, user_id: str = Depends(require_user)):
    payload = await read_json(request)
    body = validate_object(payload, lambda v, data: {"sourceBranchId": v.string(data, "sourceBranchId", ())})
    current = await get_version(user_id, version_id)
    merge = await prepare_merge(user_id, current, body["sourceBranchId"])
    result = merge_versions(merge["base"], current, merge["incoming"])
    return {**result, "sourceBranchId": body["sourceBranchId"]}


def _merge_body(v: Validator, data: dict) -> dict:
    resolutions = data.get("resolutions")
    parsed = []
    if isinstance(resolutions, list):
        for index, resolution in enumerate(resolutions):
            if not isinstance(resolution, dict):
                v.add(("resolutions", index), "Expected object")
                continue
            choice = resolution.get("choice")
            if choice not in ("current", "incoming", "custom"):
                v.add(("resolutions", index, "choice"), "Invalid enum value", "invalid_enum_value")
                continue
            item = {"path": v.string(resolution, "path", ("resolutions", index)), "choice": choice}
            if resolution.get("value") is not None:
                item["value"] = v.string(resolution, "value", ("resolutions", index))
            parsed.append(item)
    elif resolutions is not None:
        v.add(("resolutions",), "Expected array")
    return {"sourceBranchId": v.string(data, "sourceBranchId", ()), "resolutions": parsed}


@router.post("/versions/{version_id}/merge")
async def merge(version_id: str, request: Request, user_id: str = Depends(require_user)):
    body = validate_object(await read_json(request), _merge_body)
    current = await get_version(user_id, version_id)
    merge_context = await prepare_merge(user_id, current, body["sourceBranchId"])
    result = merge_versions(merge_context["base"], current, merge_context["incoming"], body["resolutions"])
    unresolved = [
        conflict
        for conflict in result["conflicts"]
        if not any(resolution["path"] == conflict["path"] for resolution in body["resolutions"])
    ]
    if unresolved:
        return {"conflicts": unresolved}
    source = await pool.fetchrow(
        "SELECT name FROM branches WHERE id = $1 AND version_id = $2 AND user_id = $3",
        body["sourceBranchId"],
        version_id,
        user_id,
    )
    name = source["name"] if source is not None else body["sourceBranchId"]
    return await create_commit(user_id, result["version"], f"合并分支 {name}", merge_context["sourceHeadId"])
