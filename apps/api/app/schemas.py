import copy
import re
from typing import Any

from .errors import ValidationError
from .utils import make_id, now_iso

_MISSING = object()

THEMES = ("forest", "ocean", "clementine", "plum", "graphite")
TEMPLATES = ("standard", "modern", "ats")
FONT_PAIRS = ("modern", "classic", "readable")
DENSITIES = ("normal", "compact")
PAGE_SIZES = ("A4", "Letter")
PRIORITIES = ("high", "normal", "low")
STRENGTHS = ("strong", "weak", "missing")
REQUIREMENT_KINDS = ("required", "preferred", "responsibility")
SUGGESTION_FIELDS = ("content", "bullet")
SUGGESTION_STATUSES = ("pending", "accepted", "rejected")
SEVERITIES = ("high", "medium", "low")
ACTION_TYPES = ("compact", "hide", "unresolved")
ALIGNS = ("left", "center", "right")


class _Validator:
    def __init__(self) -> None:
        self.issues: list[dict] = []

    def add(self, path: tuple, message: str, code: str = "invalid_type") -> None:
        self.issues.append({"code": code, "path": [str(part) for part in path], "message": message})

    def raise_if_invalid(self) -> None:
        if self.issues:
            raise ValidationError(self.issues)

    @staticmethod
    def _present(data: Any, key: str) -> bool:
        return isinstance(data, dict) and data.get(key) is not None

    def string(self, data, key, path, *, default=_MISSING, min_len=None, max_len=None, trim=False) -> str:
        if not self._present(data, key):
            if default is _MISSING:
                self.add((*path, key), "Required")
                return ""
            return default
        value = data[key]
        if not isinstance(value, str):
            self.add((*path, key), f"Expected string, received {type(value).__name__}")
            return default if default is not _MISSING else ""
        if trim:
            value = value.strip()
        if min_len is not None and len(value) < min_len:
            self.add((*path, key), f"String must contain at least {min_len} character(s)", "too_small")
        if max_len is not None and len(value) > max_len:
            self.add((*path, key), f"String must contain at most {max_len} character(s)", "too_big")
        return value

    def number(self, data, key, path, *, default=_MISSING, integer=False, min_value=None, max_value=None):
        if not self._present(data, key):
            if default is _MISSING:
                self.add((*path, key), "Required")
                return 0
            return default
        value = data[key]
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            self.add((*path, key), f"Expected number, received {type(value).__name__}")
            return default if default is not _MISSING else 0
        if integer and not float(value).is_integer():
            self.add((*path, key), "Expected integer", "invalid_type")
        if min_value is not None and value < min_value:
            self.add((*path, key), f"Number must be greater than or equal to {min_value}", "too_small")
        if max_value is not None and value > max_value:
            self.add((*path, key), f"Number must be less than or equal to {max_value}", "too_big")
        return int(value) if integer and float(value).is_integer() else value

    def boolean(self, data, key, path, *, default=_MISSING):
        if not self._present(data, key):
            if default is _MISSING:
                self.add((*path, key), "Required")
                return False
            return default
        value = data[key]
        if not isinstance(value, bool):
            self.add((*path, key), f"Expected boolean, received {type(value).__name__}")
            return default if default is not _MISSING else False
        return value

    def enum(self, data, key, path, values: tuple, *, default=_MISSING):
        if not self._present(data, key):
            if default is _MISSING:
                self.add((*path, key), "Required")
                return ""
            return default
        value = data[key]
        if value not in values:
            self.add((*path, key), "Invalid enum value", "invalid_enum_value")
            return default if default is not _MISSING else ""
        return value

    def string_list(self, data, key, path, *, default=_MISSING, max_len=None, min_items=None) -> list[str]:
        if not self._present(data, key):
            if default is _MISSING:
                self.add((*path, key), "Required")
                return []
            return list(default)
        value = data[key]
        if not isinstance(value, list):
            self.add((*path, key), "Expected array")
            return []
        if min_items is not None and len(value) < min_items:
            self.add((*path, key), f"Array must contain at least {min_items} element(s)", "too_small")
        result: list[str] = []
        for index, item in enumerate(value):
            if not isinstance(item, str):
                self.add((*path, key, index), "Expected string")
                continue
            if max_len is not None and len(item) > max_len:
                self.add((*path, key, index), f"String must contain at most {max_len} character(s)", "too_big")
            result.append(item)
        return result


def _profile(v: _Validator, data, path) -> dict:
    return {
        "name": v.string(data, "name", path, max_len=120),
        "role": v.string(data, "role", path, max_len=200),
        "email": v.string(data, "email", path, max_len=200),
        "phone": v.string(data, "phone", path, max_len=100),
        "location": v.string(data, "location", path, max_len=200),
        "website": v.string(data, "website", path, max_len=300, default=""),
    }


def _entry(v: _Validator, data, path) -> dict:
    if not isinstance(data, dict):
        v.add(path or ("entry",), "Expected object")
        data = {}
    return {
        "id": v.string(data, "id", path),
        "role": v.string(data, "role", path, max_len=500),
        "meta": v.string(data, "meta", path, max_len=300),
        "subtitle": v.string(data, "subtitle", path, max_len=500, default=""),
        "bullets": v.string_list(data, "bullets", path, default=[], max_len=5000),
    }


def _layout(v: _Validator, data, path) -> dict:
    if not isinstance(data, dict):
        return {"span": 2, "align": "left"}
    span = data.get("span", 2)
    if span not in (1, 2):
        v.add((*path, "span"), "Invalid literal value", "invalid_literal")
        span = 2
    return {"span": span, "align": v.enum(data, "align", path, ALIGNS, default="left")}


def _style(v: _Validator, data, path) -> dict:
    if not isinstance(data, dict):
        return {"icon": "text", "spacing": 10}
    style: dict = {"icon": v.string(data, "icon", path, max_len=40, default="text")}
    color = data.get("color")
    if color is not None:
        if not isinstance(color, str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", color):
            v.add((*path, "color"), "Invalid")
        else:
            style["color"] = color
    style["spacing"] = v.number(data, "spacing", path, default=10, min_value=0, max_value=40)
    return style


def _sections(v: _Validator, data, path) -> list[dict]:
    if data is None:
        v.add(path, "Required")
        return []
    if not isinstance(data, list):
        v.add(path, "Expected array")
        return []
    return [_section(v, item, (*path, index)) for index, item in enumerate(data)]


def _section(v: _Validator, data, path) -> dict:
    if not isinstance(data, dict):
        v.add(path, "Expected object")
        data = {}
    return {
        "id": v.string(data, "id", path),
        "type": v.string(data, "type", path, min_len=1, max_len=80),
        "title": v.string(data, "title", path, min_len=1, max_len=200),
        "order": v.number(data, "order", path, integer=True, min_value=0),
        "priority": v.enum(data, "priority", path, PRIORITIES),
        "locked": v.boolean(data, "locked", path, default=False),
        "visible": v.boolean(data, "visible", path),
        "content": v.string(data, "content", path, max_len=20000, default=""),
        "entries": _entries(v, data.get("entries"), (*path, "entries")),
        "items": v.string_list(data, "items", path, default=[], max_len=200),
        "layout": _layout(v, data.get("layout"), (*path, "layout")),
        "style": _style(v, data.get("style"), (*path, "style")),
        "sourceRefs": v.string_list(data, "sourceRefs", path, default=[]),
    }


def _entries(v: _Validator, data, path) -> list[dict]:
    if data is None:
        return []
    if not isinstance(data, list):
        v.add(path, "Expected array")
        return []
    return [_entry(v, item, (*path, index)) for index, item in enumerate(data)]


def _fit_report(v: _Validator, data, path):
    if data is None:
        return None
    if not isinstance(data, dict):
        v.add(path, "Expected object")
        return None
    actions = []
    raw_actions = data.get("actions")
    if not isinstance(raw_actions, list):
        v.add((*path, "actions"), "Expected array")
        raw_actions = []
    for index, action in enumerate(raw_actions):
        action_path = (*path, "actions", index)
        if not isinstance(action, dict):
            v.add(action_path, "Expected object")
            continue
        item = {"type": v.enum(action, "type", action_path, ACTION_TYPES)}
        if action.get("sectionId") is not None:
            item["sectionId"] = v.string(action, "sectionId", action_path)
        item["description"] = v.string(action, "description", action_path)
        actions.append(item)
    return {
        "fits": v.boolean(data, "fits", path),
        "pageCount": v.number(data, "pageCount", path, integer=True, min_value=1),
        "percent": v.number(data, "percent", path, min_value=0),
        "actions": actions,
        "hiddenSectionIds": v.string_list(data, "hiddenSectionIds", path, default=[]),
        "measuredAt": v.string(data, "measuredAt", path),
    }


def _requirement_matches(v: _Validator, data, path) -> list[dict]:
    if data is None:
        return []
    if not isinstance(data, list):
        v.add(path, "Expected array")
        return []
    matches = []
    for index, match in enumerate(data):
        match_path = (*path, index)
        if not isinstance(match, dict):
            v.add(match_path, "Expected object")
            continue
        matches.append({
            "ref": v.string(match, "ref", match_path),
            "sectionId": v.string(match, "sectionId", match_path),
            "excerpt": v.string(match, "excerpt", match_path),
            "strength": v.enum(match, "strength", match_path, STRENGTHS),
        })
    return matches


def _requirements(v: _Validator, data, path) -> list[dict]:
    if data is None:
        return []
    if not isinstance(data, list):
        v.add(path, "Expected array")
        return []
    requirements = []
    for index, requirement in enumerate(data):
        requirement_path = (*path, index)
        if not isinstance(requirement, dict):
            v.add(requirement_path, "Expected object")
            continue
        requirements.append({
            "id": v.string(requirement, "id", requirement_path),
            "text": v.string(requirement, "text", requirement_path),
            "kind": v.enum(requirement, "kind", requirement_path, REQUIREMENT_KINDS),
            "keywords": v.string_list(requirement, "keywords", requirement_path, default=[]),
            "matches": _requirement_matches(v, requirement.get("matches"), (*requirement_path, "matches")),
        })
    return requirements


def _suggestion(v: _Validator, data, path) -> dict:
    if not isinstance(data, dict):
        v.add(path, "Expected object")
        data = {}
    suggestion: dict = {
        "id": v.string(data, "id", path),
        "requirementId": v.string(data, "requirementId", path),
        "sectionId": v.string(data, "sectionId", path),
    }
    if data.get("entryId") is not None:
        suggestion["entryId"] = v.string(data, "entryId", path)
    suggestion["field"] = v.enum(data, "field", path, SUGGESTION_FIELDS)
    if data.get("lineIndex") is not None:
        suggestion["lineIndex"] = v.number(data, "lineIndex", path, integer=True, min_value=0)
    suggestion["original"] = v.string(data, "original", path)
    suggestion["proposed"] = v.string(data, "proposed", path)
    suggestion["rationale"] = v.string(data, "rationale", path)
    suggestion["sourceRefs"] = v.string_list(data, "sourceRefs", path, min_items=1)
    suggestion["status"] = v.enum(data, "status", path, SUGGESTION_STATUSES, default="pending")
    return suggestion


def _suggestions(v: _Validator, data, path) -> list[dict]:
    if data is None:
        return []
    if not isinstance(data, list):
        v.add(path, "Expected array")
        return []
    return [_suggestion(v, item, (*path, index)) for index, item in enumerate(data)]


def _match_issues(v: _Validator, data, path) -> list[dict]:
    if data is None:
        return []
    if not isinstance(data, list):
        v.add(path, "Expected array")
        return []
    issues = []
    for index, issue in enumerate(data):
        issue_path = (*path, index)
        if not isinstance(issue, dict):
            v.add(issue_path, "Expected object")
            continue
        issues.append({
            "requirementId": v.string(issue, "requirementId", issue_path),
            "severity": v.enum(issue, "severity", issue_path, SEVERITIES),
            "title": v.string(issue, "title", issue_path),
            "detail": v.string(issue, "detail", issue_path),
            "recommendation": v.string(issue, "recommendation", issue_path),
        })
    return issues


def _match_report(v: _Validator, data, path):
    if data is None:
        return None
    if not isinstance(data, dict):
        v.add(path, "Expected object")
        return None
    return {
        "score": v.number(data, "score", path, integer=True, min_value=0, max_value=100),
        "summary": v.string(data, "summary", path),
        "strongCount": v.number(data, "strongCount", path, integer=True, min_value=0),
        "weakCount": v.number(data, "weakCount", path, integer=True, min_value=0),
        "missingCount": v.number(data, "missingCount", path, integer=True, min_value=0),
        "issues": _match_issues(v, data.get("issues"), (*path, "issues")),
    }


def _document(v: _Validator, data, path) -> dict:
    if not isinstance(data, dict):
        v.add(path or ("document",), "Expected object")
        data = {}
    return {
        "profile": _profile(v, data.get("profile"), (*path, "profile")),
        "sections": _sections(v, data.get("sections"), (*path, "sections")),
        "theme": v.enum(data, "theme", path, THEMES),
        "template": v.enum(data, "template", path, TEMPLATES),
        "fontPair": v.enum(data, "fontPair", path, FONT_PAIRS),
        "density": v.enum(data, "density", path, DENSITIES),
        "pageSize": v.enum(data, "pageSize", path, PAGE_SIZES, default="A4"),
        "fitReport": _fit_report(v, data.get("fitReport"), (*path, "fitReport")),
    }


def _version(v: _Validator, data, path) -> dict:
    if not isinstance(data, dict):
        v.add(path or ("version",), "Expected object")
        data = {}
    version = _document(v, data, path)
    version["id"] = v.string(data, "id", path)
    version["title"] = v.string(data, "title", path, min_len=1, max_len=300)
    version["jd"] = v.string(data, "jd", path, max_len=50000)
    version["requirements"] = _requirements(v, data.get("requirements"), (*path, "requirements"))
    version["suggestions"] = _suggestions(v, data.get("suggestions"), (*path, "suggestions"))
    version["matchReport"] = _match_report(v, data.get("matchReport"), (*path, "matchReport"))
    version["createdAt"] = v.string(data, "createdAt", path)
    version["updatedAt"] = v.string(data, "updatedAt", path)
    return version


def _revision(v: _Validator, data, path) -> dict:
    if not isinstance(data, dict):
        v.add(path or ("revision",), "Expected object")
        data = {}
    return {
        "id": v.string(data, "id", path),
        "versionId": v.string(data, "versionId", path),
        "branchId": v.string(data, "branchId", path, default=None) if data.get("branchId") is not None else None,
        "parentId": v.string(data, "parentId", path) if data.get("parentId") is not None else None,
        "mergeParentId": v.string(data, "mergeParentId", path) if data.get("mergeParentId") is not None else None,
        "label": v.string(data, "label", path),
        "snapshot": _version(v, data.get("snapshot"), (*path, "snapshot")),
        "createdAt": v.string(data, "createdAt", path),
    }


def normalize_document(data: Any) -> dict:
    v = _Validator()
    document = _document(v, data, ())
    v.raise_if_invalid()
    return document


Validator = _Validator


def validate_object(data: Any, builder) -> dict:
    if not isinstance(data, dict):
        raise ValidationError([{"code": "invalid_type", "path": [], "message": "Expected object"}])
    v = _Validator()
    result = builder(v, data)
    v.raise_if_invalid()
    return result


def normalize_version(data: Any) -> dict:
    v = _Validator()
    version = _version(v, data, ())
    v.raise_if_invalid()
    return version


def normalize_revision(data: Any) -> dict:
    v = _Validator()
    revision = _revision(v, data, ())
    v.raise_if_invalid()
    return revision


def normalize_suggestion(data: Any, suggestion_id: str | None = None) -> dict:
    v = _Validator()
    suggestion = _suggestion(v, data, ())
    if suggestion_id is not None:
        suggestion["id"] = suggestion_id
    v.raise_if_invalid()
    return suggestion


def clone(value):
    return copy.deepcopy(value)


PROFILE_KEYS = ("name", "role", "email", "phone", "location", "website")


def _section_stub(section_id: str, section_type: str, title: str, order: int, priority: str, icon: str) -> dict:
    return {
        "id": section_id,
        "type": section_type,
        "title": title,
        "order": order,
        "priority": priority,
        "locked": False,
        "visible": True,
        "content": "",
        "entries": [],
        "items": [],
        "layout": {"span": 2, "align": "left"},
        "style": {"icon": icon, "spacing": 10},
        "sourceRefs": [],
    }


def create_empty_library() -> dict:
    return {
        "profile": {"name": "", "role": "", "email": "", "phone": "", "location": "", "website": ""},
        "theme": "forest",
        "template": "standard",
        "fontPair": "modern",
        "density": "normal",
        "pageSize": "A4",
        "fitReport": None,
        "sections": [
            _section_stub("summary", "summary", "个人简介", 0, "high", "user"),
            _section_stub("experience", "experience", "工作经历", 1, "high", "briefcase"),
            _section_stub("projects", "projects", "项目经历", 2, "normal", "folder"),
            _section_stub("education", "education", "教育经历", 3, "normal", "education"),
            _section_stub("skills", "skills", "技能", 4, "normal", "spark"),
            _section_stub("certificates", "certificates", "证书与奖项", 5, "low", "award"),
        ],
    }


def create_demo_library() -> dict:
    library = create_empty_library()
    library["profile"] = {
        "name": "林知夏",
        "role": "产品经理 / B2B SaaS",
        "email": "lin.zhixia@email.com",
        "phone": "+86 138 0000 2468",
        "location": "上海 · 可远程",
        "website": "",
    }
    library["sections"][0]["content"] = "7 年企业软件产品经验，专注复杂工作流与数据产品。擅长从客户研究、产品策略到落地增长的完整闭环，曾服务 2,000+ 家中大型企业。"
    library["sections"][1]["entries"] = [
        {
            "id": "exp-1",
            "role": "高级产品经理 · 云杉协作",
            "meta": "2022.06 — 至今 · 上海",
            "subtitle": "企业协作与流程平台 · 120 人团队",
            "bullets": [
                "主导审批与知识协作产品线，重构 4 个高频流程；关键任务完成率提升 28%。",
                "基于 36 次客户访谈建立需求分层机制，推动 3 项企业版能力落地，续费率提升 9 个百分点。",
            ],
        },
        {
            "id": "exp-2",
            "role": "产品经理 · 轻舟科技",
            "meta": "2019.07 — 2022.05 · 杭州",
            "subtitle": "面向中小团队的项目管理 SaaS",
            "bullets": [
                "负责从 0 到 1 的项目复盘与报表模块，首年覆盖 800+ 付费团队。",
                "与设计、研发建立双周验证节奏，将需求交付周期缩短 24%。",
            ],
        },
    ]
    library["sections"][2]["entries"] = [{
        "id": "project-1",
        "role": "智能工作流搭建器",
        "meta": "2024.02 — 2024.09",
        "subtitle": "产品负责人 · 云杉协作",
        "bullets": ["将 12 类常用审批场景抽象为可配置节点，客户自助搭建比例达到 63%。"],
    }]
    library["sections"][3]["entries"] = [{
        "id": "edu-1",
        "role": "浙江大学 · 工业设计",
        "meta": "2015 — 2019",
        "subtitle": "工学学士",
        "bullets": [],
    }]
    library["sections"][4]["items"] = ["产品策略", "用户研究", "B 端 SaaS", "SQL", "数据分析", "Figma", "敏捷协作"]
    library["sections"][5]["content"] = "PMP 项目管理专业人士认证 · 2021\n云杉协作年度客户价值奖 · 2023"
    return library


def create_version_from_library(library: dict, title: str = "未命名投递版本", jd: str = "") -> dict:
    document = clone(library)
    document["fitReport"] = None
    stamp = now_iso()
    version = dict(document)
    version["id"] = make_id("version")
    version["title"] = title
    version["jd"] = jd
    version["requirements"] = []
    version["suggestions"] = []
    version["matchReport"] = None
    version["createdAt"] = stamp
    version["updatedAt"] = stamp
    return version


def create_blank_version(title: str, template: str = "standard") -> dict:
    document = create_empty_library()
    document["template"] = template
    document["fontPair"] = "readable" if template == "ats" else "classic" if template == "standard" else "modern"
    return create_version_from_library(document, title)


def get_entry(document: dict, ref: str):
    for section in document["sections"]:
        for entry in section["entries"]:
            if entry["id"] == ref:
                return {"section": section, "entry": entry}
    return None


def entry_text(entry: dict) -> str:
    parts = [entry.get("role", ""), entry.get("meta", ""), entry.get("subtitle", ""), *entry.get("bullets", [])]
    return "\n".join(part for part in parts if part)


def section_plain_text(section: dict) -> str:
    if section["entries"]:
        return "\n".join(
            "\n".join(part for part in [entry.get("role", ""), entry.get("subtitle", ""), *entry.get("bullets", [])] if part)
            for entry in section["entries"]
        )
    return "、".join(section["items"]) if section["type"] == "skills" else section["content"]


def apply_suggestion_to_document(version: dict, suggestion: dict) -> dict:
    from .errors import ApiError

    next_version = clone(version)
    section = next((item for item in next_version["sections"] if item["id"] == suggestion["sectionId"]), None)
    if section is None:
        raise ApiError(500, "建议对应的模块不存在")
    if suggestion["field"] == "content":
        section["content"] = suggestion["proposed"]
    else:
        entry = next((item for item in section["entries"] if item["id"] == suggestion.get("entryId")), None)
        line_index = suggestion.get("lineIndex")
        if entry is None or line_index is None or line_index >= len(entry["bullets"]) or not entry["bullets"][line_index]:
            raise ApiError(500, "建议对应的原始经历不存在")
        entry["bullets"][line_index] = suggestion["proposed"]
    refs = list(section["sourceRefs"])
    for ref in suggestion["sourceRefs"]:
        if ref not in refs:
            refs.append(ref)
    section["sourceRefs"] = refs
    next_version["fitReport"] = None
    return next_version
