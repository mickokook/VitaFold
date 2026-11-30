import json

from .db import json_param, pool, transaction
from .deps import revision_from_row, version_from_row
from .errors import ApiError
from .schemas import PROFILE_KEYS, clone, create_blank_version, normalize_revision, normalize_version
from .utils import js_iso, make_id, now_iso

SECTION_SCALARS = ("title", "content", "order", "priority", "locked", "visible")
SECTION_JSON_FIELDS = ("items", "layout", "style", "sourceRefs")
DOCUMENT_SCALARS = ("template", "fontPair", "density", "pageSize", "theme")


def branch_from_row(row) -> dict:
    return {
        "id": row["id"],
        "versionId": row["version_id"],
        "name": row["name"],
        "headRevisionId": row["head_revision_id"],
        "isDefault": row["is_default"],
        "createdAt": js_iso(row["created_at"]),
        "updatedAt": js_iso(row["updated_at"]),
    }


async def list_branches(user_id: str, version_id: str) -> list[dict]:
    rows = await pool.fetch(
        "SELECT * FROM branches WHERE version_id = $1 AND user_id = $2 ORDER BY is_default DESC, name",
        version_id,
        user_id,
    )
    return [branch_from_row(row) for row in rows]


async def current_branch_id(user_id: str, version_id: str, connection=None) -> str:
    conn = connection if connection is not None else pool
    row = await conn.fetchrow("SELECT current_branch_id FROM versions WHERE id = $1 AND user_id = $2", version_id, user_id)
    if row is None:
        raise ApiError(404, "简历不存在")
    return row["current_branch_id"]


async def save_draft(user_id: str, source: dict) -> dict:
    version = normalize_version({**source, "updatedAt": now_iso()})
    status = await pool.execute(
        "UPDATE versions SET title = $3, jd = $4, document = $5, updated_at = now() WHERE id = $1 AND user_id = $2",
        version["id"],
        user_id,
        version["title"],
        version["jd"],
        json_param(version),
    )
    if status.endswith(" 0"):
        raise ApiError(404, "简历不存在")
    return version


async def create_commit(user_id: str, source: dict, label: str, merge_parent_id: str | None = None) -> dict:
    async with transaction() as conn:
        branch_id = await current_branch_id(user_id, source["id"], conn)
        branch = await conn.fetchrow(
            "SELECT head_revision_id FROM branches WHERE id = $1 AND version_id = $2 AND user_id = $3 FOR UPDATE",
            branch_id,
            source["id"],
            user_id,
        )
        if branch is None:
            raise ApiError(404, "当前分支不存在")
        parent_id = branch["head_revision_id"]
        version = normalize_version({**source, "updatedAt": now_iso()})
        revision_id = make_id("revision")
        await conn.execute(
            "UPDATE versions SET title = $3, jd = $4, document = $5, updated_at = now() WHERE id = $1 AND user_id = $2",
            version["id"],
            user_id,
            version["title"],
            version["jd"],
            json_param(version),
        )
        await conn.execute(
            "INSERT INTO revisions (id, version_id, user_id, branch_id, parent_id, merge_parent_id, label, snapshot) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
            revision_id,
            version["id"],
            user_id,
            branch_id,
            parent_id,
            merge_parent_id or None,
            label[:200],
            json_param(version),
        )
        await conn.execute("UPDATE branches SET head_revision_id = $2, updated_at = now() WHERE id = $1", branch_id, revision_id)
        revision = normalize_revision({
            "id": revision_id,
            "versionId": version["id"],
            "branchId": branch_id,
            "parentId": parent_id,
            "mergeParentId": merge_parent_id or None,
            "label": label[:200],
            "snapshot": version,
            "createdAt": now_iso(),
        })
    return {"version": version, "revision": revision}


async def create_version_record(user_id: str, source: dict, label: str) -> dict:
    revision_id = make_id("revision")
    branch_id = make_id("branch")
    async with transaction() as conn:
        await conn.execute(
            "INSERT INTO versions (id, user_id, title, jd, document, current_branch_id) VALUES ($1, $2, $3, $4, $5, $6)",
            source["id"],
            user_id,
            source["title"],
            source["jd"],
            json_param(source),
            branch_id,
        )
        await conn.execute(
            "INSERT INTO revisions (id, version_id, user_id, branch_id, label, snapshot) VALUES ($1, $2, $3, $4, $5, $6)",
            revision_id,
            source["id"],
            user_id,
            branch_id,
            label,
            json_param(source),
        )
        await conn.execute(
            "INSERT INTO branches (id, version_id, user_id, name, head_revision_id, is_default) VALUES ($1, $2, $3, 'main', $4, true)",
            branch_id,
            source["id"],
            user_id,
            revision_id,
        )
    return source


async def create_branch(user_id: str, version_id: str, name: str) -> dict:
    async with transaction() as conn:
        current_id = await current_branch_id(user_id, version_id, conn)
        current = await conn.fetchrow("SELECT head_revision_id FROM branches WHERE id = $1", current_id)
        version_row = await conn.fetchrow("SELECT document FROM versions WHERE id = $1 AND user_id = $2", version_id, user_id)
        head_id = current["head_revision_id"] if current is not None else None
        document = json.loads(version_row["document"]) if version_row is not None else None
        if head_id:
            head = await conn.fetchrow("SELECT snapshot FROM revisions WHERE id = $1 AND version_id = $2", head_id, version_id)
            if head is not None:
                snapshot = head["snapshot"]
                document = json.loads(snapshot) if isinstance(snapshot, str) else snapshot
        await conn.execute(
            "INSERT INTO branches (id, version_id, user_id, name, head_revision_id) VALUES ($1, $2, $3, $4, $5)",
            make_id("branch"),
            version_id,
            user_id,
            name,
            head_id,
        )
        await conn.execute(
            "UPDATE versions SET current_branch_id = (SELECT id FROM branches WHERE version_id = $1 AND name = $2), document = $3, updated_at = now() WHERE id = $1 AND user_id = $4",
            version_id,
            name,
            json_param(document),
            user_id,
        )
    row = await pool.fetchrow("SELECT document FROM versions WHERE id = $1 AND user_id = $2", version_id, user_id)
    return {"version": version_from_row(row["document"]), "branches": await list_branches(user_id, version_id)}


async def switch_branch(user_id: str, version_id: str, branch_id: str) -> dict:
    async with transaction() as conn:
        branch = await conn.fetchrow(
            "SELECT * FROM branches WHERE id = $1 AND version_id = $2 AND user_id = $3", branch_id, version_id, user_id
        )
        if branch is None:
            raise ApiError(404, "分支不存在")
        version_row = await conn.fetchrow("SELECT document FROM versions WHERE id = $1 AND user_id = $2", version_id, user_id)
        document = json.loads(version_row["document"]) if version_row is not None else None
        head_id = branch["head_revision_id"]
        if head_id:
            head = await conn.fetchrow("SELECT snapshot FROM revisions WHERE id = $1 AND version_id = $2", head_id, version_id)
            if head is not None:
                snapshot = head["snapshot"]
                document = json.loads(snapshot) if isinstance(snapshot, str) else snapshot
        await conn.execute(
            "UPDATE versions SET current_branch_id = $3, document = $4, updated_at = now() WHERE id = $1 AND user_id = $2",
            version_id,
            user_id,
            branch_id,
            json_param(document),
        )
    row = await pool.fetchrow("SELECT document FROM versions WHERE id = $1 AND user_id = $2", version_id, user_id)
    return {"version": version_from_row(row["document"]), "branches": await list_branches(user_id, version_id)}


async def list_revisions(user_id: str, version_id: str) -> list[dict]:
    branch_id = await current_branch_id(user_id, version_id)
    rows = await pool.fetch(
        "SELECT * FROM revisions WHERE version_id = $1 AND user_id = $2 AND branch_id = $3 ORDER BY created_at DESC LIMIT 100",
        version_id,
        user_id,
        branch_id,
    )
    return [revision_from_row(row) for row in rows]


async def list_all_revisions(user_id: str, version_id: str) -> list[dict]:
    rows = await pool.fetch(
        "SELECT * FROM revisions WHERE version_id = $1 AND user_id = $2 ORDER BY created_at DESC LIMIT 200",
        version_id,
        user_id,
    )
    return [revision_from_row(row) for row in rows]


def _json_text(value) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def _put_field(fields: dict, path: str, label: str, value) -> None:
    if value is None:
        fields[path] = {"label": label, "value": None}
    elif isinstance(value, str):
        fields[path] = {"label": label, "value": value}
    else:
        fields[path] = {"label": label, "value": _json_text(value)}


def flatten(document: dict) -> dict:
    fields: dict = {}
    for key in DOCUMENT_SCALARS:
        _put_field(fields, f"document:{key}", f"页面设置 · {key}", document.get(key))
    if "title" in document:
        _put_field(fields, "document:title", "简历名称", document.get("title"))
        _put_field(fields, "document:jd", "岗位 JD", document.get("jd"))
    for key in PROFILE_KEYS:
        _put_field(fields, f"profile:{key}", f"个人信息 · {key}", document["profile"].get(key))
    seen_sections: list[str] = []
    for section in document["sections"]:
        if section["id"] not in seen_sections:
            seen_sections.append(section["id"])
    for section_id in seen_sections:
        section = next(item for item in document["sections"] if item["id"] == section_id)
        for key in SECTION_SCALARS:
            _put_field(fields, f"section:{section_id}:{key}", f"{section['title']} · {key}", section.get(key))
        for key in SECTION_JSON_FIELDS:
            _put_field(fields, f"section:{section_id}:{key}", f"{section['title']} · {key}", section.get(key))
        for entry in section["entries"]:
            for key in ("role", "meta", "subtitle"):
                _put_field(fields, f"entry:{section_id}:{entry['id']}:{key}", f"{entry.get('role') or entry['id']} · {key}", entry.get(key))
            for index, bullet in enumerate(entry["bullets"]):
                _put_field(fields, f"entry:{section_id}:{entry['id']}:bullet:{index}", f"{entry.get('role') or entry['id']} · 第 {index + 1} 条", bullet)
    return fields


def _ordered_union(*groups) -> list:
    result = []
    for group in groups:
        for item in group:
            if item not in result:
                result.append(item)
    return result


def flatten_three_way(base: dict, current: dict, incoming: dict) -> dict:
    result: dict = {}
    documents = (base, current, incoming)
    section_ids = _ordered_union(*[[section["id"] for section in document["sections"]] for document in documents])
    base_flat = flatten(base)
    current_flat = flatten(current)
    incoming_flat = flatten(incoming)

    def section_of(document: dict, section_id: str):
        return next((item for item in document["sections"] if item["id"] == section_id), None)

    def keep_scalar_path(path: str) -> bool:
        parts = path.split(":")
        if parts[0] not in ("section", "entry"):
            return True
        owner_id = parts[1] if parts[0] == "section" else parts[2]
        for document in documents:
            section = section_of(document, parts[1])
            if section is None:
                return False
            if parts[0] == "entry" and not any(entry["id"] == owner_id for entry in section["entries"]):
                return False
        return True

    scalar_paths = [path for path in _ordered_union(base_flat.keys(), current_flat.keys(), incoming_flat.keys()) if keep_scalar_path(path)]
    for path in scalar_paths:
        label = (base_flat.get(path) or {}).get("label") or (current_flat.get(path) or {}).get("label") or (incoming_flat.get(path) or {}).get("label") or path
        result[path] = {
            "label": label,
            "base": (base_flat.get(path) or {}).get("value"),
            "current": (current_flat.get(path) or {}).get("value"),
            "incoming": (incoming_flat.get(path) or {}).get("value"),
        }
    for section_id in section_ids:
        if all(section_of(document, section_id) is not None for document in documents):
            continue
        for suffix, document in (("base", base), ("current", current), ("incoming", incoming)):
            section = section_of(document, section_id)
            path = f"section:{section_id}"
            existing = result.get(path) or {"label": f"模块 · {(section or {}).get('title') or section_id}", "base": None, "current": None, "incoming": None}
            existing[suffix] = _json_text(section) if section is not None else None
            result[path] = existing
        entry_ids = _ordered_union(*[
            [entry["id"] for entry in (section_of(document, section_id) or {"entries": []})["entries"]] for document in documents
        ])
        for entry_id in entry_ids:
            if all(
                any(entry["id"] == entry_id for entry in (section_of(document, section_id) or {"entries": []})["entries"])
                for document in documents
            ):
                continue
            for suffix, document in (("base", base), ("current", current), ("incoming", incoming)):
                section = section_of(document, section_id)
                entry = next((item for item in section["entries"] if item["id"] == entry_id), None) if section is not None else None
                path = f"entry:{section_id}:{entry_id}"
                existing = result.get(path) or {"label": f"经历 · {(entry or {}).get('role') or entry_id}", "base": None, "current": None, "incoming": None}
                existing[suffix] = _json_text(entry) if entry is not None else None
                result[path] = existing
    return result


def set_field(document: dict, path: str, value) -> None:
    parts = path.split(":")
    if parts[0] == "document":
        if parts[1] not in ("title", "jd"):
            document[parts[1]] = value
        else:
            document[parts[1]] = value or ""
        return
    if parts[0] == "profile":
        document["profile"][parts[1]] = value or ""
        return
    if parts[0] == "section":
        if len(parts) == 2:
            if value is None:
                document["sections"] = [section for section in document["sections"] if section["id"] != parts[1]]
            else:
                section = json.loads(value)
                index = next((index for index, item in enumerate(document["sections"]) if item["id"] == parts[1]), -1)
                if index >= 0:
                    document["sections"][index] = section
                else:
                    document["sections"].append(section)
            return
        section = next((item for item in document["sections"] if item["id"] == parts[1]), None)
        if section is None:
            return
        key = parts[2]
        if key in SECTION_JSON_FIELDS:
            if value:
                section[key] = json.loads(value)
            else:
                section[key] = [] if key in ("items", "sourceRefs") else {}
        elif key == "order":
            try:
                section["order"] = int(float(value or 0))
            except (TypeError, ValueError):
                section["order"] = 0
        elif key in ("locked", "visible"):
            section[key] = value == "true"
        else:
            section[key] = value or ""
        return
    if parts[0] == "entry":
        section = next((item for item in document["sections"] if item["id"] == parts[1]), None)
        if section is None:
            return
        if len(parts) == 3:
            if value is None:
                section["entries"] = [entry for entry in section["entries"] if entry["id"] != parts[2]]
            else:
                entry = json.loads(value)
                index = next((index for index, item in enumerate(section["entries"]) if item["id"] == parts[2]), -1)
                if index >= 0:
                    section["entries"][index] = entry
                else:
                    section["entries"].append(entry)
            return
        entry = next((item for item in section["entries"] if item["id"] == parts[2]), None)
        if entry is None:
            return
        if parts[3] == "bullet":
            index = int(float(parts[4]))
            if value is None:
                if 0 <= index < len(entry["bullets"]):
                    entry["bullets"].pop(index)
            else:
                entry["bullets"][index] = value
        else:
            entry[parts[3]] = value or ""


def diff_versions(before: dict, after: dict) -> list[dict]:
    base = flatten(before)
    next_fields = flatten(after)
    changes: list[dict] = []
    for path in _ordered_union(base.keys(), next_fields.keys()):
        previous = (base.get(path) or {}).get("value")
        incoming = (next_fields.get(path) or {}).get("value")
        if previous != incoming:
            label = (base.get(path) or {}).get("label") or (next_fields.get(path) or {}).get("label") or path
            changes.append({"path": path, "label": label, "before": previous or "", "after": incoming or ""})
    return changes


def merge_versions(base: dict, current: dict, incoming: dict, resolutions: list[dict] | None = None) -> dict:
    version = clone(current)
    fields = flatten_three_way(base, current, incoming)
    conflicts: list[dict] = []
    resolution_map = {resolution["path"]: resolution for resolution in (resolutions or [])}
    for path, field in fields.items():
        if field["current"] == field["incoming"]:
            continue
        if field["current"] == field["base"]:
            set_field(version, path, field["incoming"])
        elif field["incoming"] == field["base"]:
            continue
        else:
            conflicts.append({
                "path": path,
                "label": field["label"],
                "base": field["base"] or "",
                "current": field["current"] or "",
                "incoming": field["incoming"] or "",
            })
            resolution = resolution_map.get(path)
            if resolution is not None:
                if resolution["choice"] == "incoming":
                    set_field(version, path, field["incoming"])
                if resolution["choice"] == "custom":
                    set_field(version, path, resolution.get("value") if resolution.get("value") is not None else field["current"])
    version["fitReport"] = None
    return {"version": normalize_version(version), "conflicts": conflicts}


async def revision_snapshot(user_id: str, version_id: str, revision_id: str | None) -> dict | None:
    if not revision_id:
        return None
    row = await pool.fetchrow(
        "SELECT snapshot FROM revisions WHERE id = $1 AND version_id = $2 AND user_id = $3", revision_id, version_id, user_id
    )
    return version_from_row(row["snapshot"]) if row is not None else None


async def merge_base(user_id: str, version_id: str, current_head: str | None, source_head: str | None) -> dict:
    rows = await pool.fetch("SELECT id, parent_id FROM revisions WHERE version_id = $1 AND user_id = $2", version_id, user_id)
    parents = {row["id"]: row["parent_id"] for row in rows}
    source_ancestors: set[str] = set()
    cursor = source_head
    while cursor:
        source_ancestors.add(cursor)
        cursor = parents.get(cursor)
    cursor = current_head
    while cursor:
        if cursor in source_ancestors:
            snapshot = await revision_snapshot(user_id, version_id, cursor)
            if snapshot is not None:
                return snapshot
        cursor = parents.get(cursor)
    return create_blank_version("共同祖先")


async def prepare_merge(user_id: str, current: dict, source_branch_id: str) -> dict:
    branch_id = await current_branch_id(user_id, current["id"])
    current_branch = await pool.fetchrow(
        "SELECT head_revision_id FROM branches WHERE id = $1 AND version_id = $2 AND user_id = $3", branch_id, current["id"], user_id
    )
    source_branch = await pool.fetchrow(
        "SELECT head_revision_id FROM branches WHERE id = $1 AND version_id = $2 AND user_id = $3", source_branch_id, current["id"], user_id
    )
    if source_branch is None:
        raise ApiError(404, "来源分支不存在")
    current_head = current_branch["head_revision_id"] if current_branch is not None else None
    source_head = source_branch["head_revision_id"]
    incoming = await revision_snapshot(user_id, current["id"], source_head)
    if incoming is None:
        raise ApiError(400, "来源分支还没有可合并的提交")
    base = await merge_base(user_id, current["id"], current_head, source_head)
    return {"base": base, "incoming": incoming, "sourceHeadId": source_head}
