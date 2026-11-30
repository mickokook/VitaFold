import json
import math
import re

import httpx

from .errors import ApiError, ValidationError
from .schemas import (
    apply_suggestion_to_document,
    clone,
    entry_text,
    get_entry,
    normalize_suggestion,
    section_plain_text,
)
from .settings_ai import resolve_ai_base_url
from .utils import make_id

KNOWN_KEYWORDS = [
    "产品策略", "用户研究", "客户访谈", "数据分析", "数据分析", "工作流", "项目管理", "企业管理", "B2B", "SaaS",
    "SQL", "Python", "Java", "JavaScript", "TypeScript", "React", "Node.js", "Figma", "Axure", "敏捷", "增长",
    "商业化", "企业版", "知识协作", "审批", "报表", "需求分析", "产品规划", "跨部门", "沟通", "团队管理", "A/B",
    "转化", "留存", "续费", "云服务", "人工智能",
]

SYSTEM_PROMPT = (
    "你是简历证据对齐助手。根据岗位要求精简和重组用户提供的真实经历，把与要求最相关的行动、方法和结果表达得更清晰；"
    "绝不能新增职责、技能、工具、资历或数字，也不能为了匹配 JD 把弱匹配写成已掌握。输出 JSON：{\"suggestions\":[...]}。"
    "每条建议必须含 requirementId、sectionId、entryId（经历建议）、field（content 或 bullet）、lineIndex（bullet 必需）、"
    "original、proposed、rationale、sourceRefs。original 必须与原文逐字一致，sourceRefs 只能使用输入 ref。"
    "没有可靠改动就不要输出建议。不要输出 Markdown。"
)


class InvalidModelResponse(Exception):
    pass


def split_requirements(jd: str) -> list[str]:
    text = jd.replace("\r", "")
    parts = re.split(r"\n+|(?<=[。；;])", text)
    result = []
    for line in parts:
        cleaned = re.sub(r"^\s*(?:\d+[.)、]|[•·▪◦*\-—])\s*", "", line).strip()
        if len(cleaned) >= 4:
            result.append(cleaned)
    return result


def keywords_for(text: str) -> list[str]:
    english = re.findall(r"[A-Za-z][A-Za-z0-9.+#/-]{1,30}", text)
    lowered = text.lower()
    chinese = [keyword for keyword in KNOWN_KEYWORDS if keyword.lower() in lowered]
    seen: list[str] = []
    for keyword in [*english, *chinese]:
        if keyword not in seen:
            seen.append(keyword)
    return seen[:12]


def count_hits(text: str, keywords: list[str]) -> int:
    lowered = text.lower()
    return sum(1 for keyword in keywords if keyword.lower() in lowered)


def match_evidence(version: dict, text: str) -> dict:
    keywords = keywords_for(text)
    matches: list[dict] = []
    for section in version["sections"]:
        if section["entries"]:
            for entry in section["entries"]:
                source = entry_text(entry)
                hits = count_hits(source, keywords)
                if hits > 0:
                    matches.append({
                        "ref": entry["id"],
                        "sectionId": section["id"],
                        "excerpt": source[:360],
                        "strength": "strong" if hits >= 2 else "weak",
                    })
        else:
            source = section_plain_text(section)
            hits = count_hits(source, keywords)
            if hits > 0:
                matches.append({
                    "ref": section["id"],
                    "sectionId": section["id"],
                    "excerpt": source[:360],
                    "strength": "strong" if hits >= 2 else "weak",
                })
    matches.sort(key=lambda match: 0 if match["strength"] == "strong" else 1)
    if not matches:
        matches.append({
            "ref": "",
            "sectionId": "",
            "excerpt": "资料库中未找到可确认的经历证据，请补充事实，不建议编造。",
            "strength": "missing",
        })
    return {"keywords": keywords, "matches": matches[:5]}


def analyze_requirements(version: dict, jd: str) -> list[dict]:
    requirements = []
    for text in split_requirements(jd)[:40]:
        lowered = text.lower()
        if re.search(r"优先|加分|preferred|bonus|plus", lowered):
            kind = "preferred"
        elif re.search(r"必须|要求|必备|熟练|required|must", lowered):
            kind = "required"
        else:
            kind = "responsibility"
        requirements.append({"id": make_id("requirement"), "text": text, "kind": kind, **match_evidence(version, text)})
    return requirements


def build_match_report(requirements: list[dict]) -> dict:
    weights = {"required": 3, "responsibility": 2, "preferred": 1}
    issues: list[dict] = []
    strong_count = 0
    weak_count = 0
    missing_count = 0
    total_weight = 0.0
    matched_weight = 0.0
    for requirement in requirements:
        strengths = [match["strength"] for match in requirement["matches"]]
        if "strong" in strengths:
            strength = "strong"
        elif "weak" in strengths:
            strength = "weak"
        else:
            strength = "missing"
        weight = weights[requirement["kind"]]
        total_weight += weight
        matched_weight += weight * (1 if strength == "strong" else 0.5 if strength == "weak" else 0)
        if strength == "strong":
            strong_count += 1
        if strength == "weak":
            weak_count += 1
        if strength == "missing":
            missing_count += 1
        if strength == "strong":
            continue
        missing = strength == "missing"
        keyword_text = "、".join(requirement["keywords"]) or requirement["text"][:40]
        issues.append({
            "requirementId": requirement["id"],
            "severity": ("high" if requirement["kind"] == "required" else "medium") if missing
            else ("medium" if requirement["kind"] == "required" else "low"),
            "title": ("必备要求缺少经历证据" if requirement["kind"] == "required" else "岗位要求存在信息缺口") if missing
            else "相关经历与岗位的连接较弱",
            "detail": requirement["text"],
            "recommendation": (
                f"如实际具备相关经历，请补充与“{keyword_text}”有关的具体行动和结果；不具备时不要添加。" if missing
                else f"在真实经历中突出与“{keyword_text}”有关的行动、方法和结果，避免只罗列岗位词汇。"
            ),
        })
    order = {"high": 0, "medium": 1, "low": 2}
    issues.sort(key=lambda issue: order[issue["severity"]])
    return {
        "score": math.floor(matched_weight / total_weight * 100 + 0.5) if total_weight else 0,
        "summary": (
            f"共分析 {len(requirements)} 项要求：{strong_count} 项证据充分，{weak_count} 项匹配较弱，{missing_count} 项存在缺口。分数按必备、职责、优先要求加权计算。"
            if requirements else "未识别出独立岗位要求，请补充完整 JD 后重新分析。"
        ),
        "strongCount": strong_count,
        "weakCount": weak_count,
        "missingCount": missing_count,
        "issues": issues,
    }


def refresh_match_report(version: dict) -> None:
    version["requirements"] = [
        {**requirement, **match_evidence(version, requirement["text"])} for requirement in version["requirements"]
    ]
    version["matchReport"] = build_match_report(version["requirements"])


def compact_text(text: str) -> str:
    text = re.sub(r"^(?:负责|主要(?:负责)?|参与)\s*", "", text, count=1)
    text = re.sub(r"，并(?:且)?", "，", text)
    text = re.sub(r"(?:进行|开展了?)", "", text)
    return re.sub(r"\s+", " ", text).strip()


def local_suggestions(version: dict, requirements: list[dict]) -> list[dict]:
    suggestions: list[dict] = []

    def add_suggestion(suggestion: dict) -> None:
        if not any(
            item["sectionId"] == suggestion["sectionId"]
            and item.get("entryId") == suggestion.get("entryId")
            and item["field"] == suggestion["field"]
            and item.get("lineIndex") == suggestion.get("lineIndex")
            for item in suggestions
        ):
            suggestions.append(suggestion)

    for requirement in requirements:
        match = next((item for item in requirement["matches"] if item["strength"] != "missing" and item["ref"]), None)
        if match is None:
            continue
        section = next((item for item in version["sections"] if item["id"] == match["sectionId"]), None)
        source = get_entry(version, match["ref"])
        if source is not None and section is not None:
            bullets = source["entry"]["bullets"]
            hit_index = next((index for index, bullet in enumerate(bullets) if count_hits(bullet, requirement["keywords"]) > 0), -1)
            selected_index = hit_index if hit_index >= 0 else 0
            original = bullets[selected_index] if selected_index < len(bullets) else None
            if not original:
                continue
            proposed = compact_text(original)
            if proposed == original or len(original) < 28:
                continue
            keyword_text = "、".join(requirement["keywords"]) or requirement["text"][:20]
            add_suggestion({
                "id": make_id("suggestion"),
                "requirementId": requirement["id"],
                "sectionId": section["id"],
                "entryId": source["entry"]["id"],
                "field": "bullet",
                "lineIndex": selected_index,
                "original": original,
                "proposed": proposed,
                "rationale": f"精简重复表达，保留与“{keyword_text}”相关的原始事实。",
                "sourceRefs": [source["entry"]["id"]],
                "status": "pending",
            })
        elif section is not None and not section["entries"] and section["type"] != "skills" and len(section["content"]) > 40:
            proposed = compact_text(section["content"])
            if proposed != section["content"]:
                add_suggestion({
                    "id": make_id("suggestion"),
                    "requirementId": requirement["id"],
                    "sectionId": section["id"],
                    "field": "content",
                    "original": section["content"],
                    "proposed": proposed,
                    "rationale": "精简个人描述，不增加原资料库中没有的事实。",
                    "sourceRefs": [section["id"]],
                    "status": "pending",
                })
        if len(suggestions) >= 12:
            break
    return suggestions


def validate_suggestion_facts(version: dict, suggestion: dict) -> bool:
    section = next((item for item in version["sections"] if item["id"] == suggestion["sectionId"]), None)
    if section is None or not suggestion.get("sourceRefs"):
        return False
    source_texts = []
    for ref in suggestion["sourceRefs"]:
        if ref == section["id"]:
            source_texts.append(section_plain_text(section))
            continue
        found = get_entry(version, ref)
        source_texts.append(entry_text(found["entry"]) if found is not None and found["section"]["id"] == section["id"] else "")
    if any(not text for text in source_texts):
        return False
    source_text = "\n".join(source_texts)
    proposed_numbers = re.findall(r"\d+(?:[.,]\d+)?%?", suggestion["proposed"])
    if any(number not in source_text for number in proposed_numbers):
        return False
    if suggestion["field"] == "bullet":
        entry = next((item for item in section["entries"] if item["id"] == suggestion.get("entryId")), None)
        line_index = suggestion.get("lineIndex")
        return bool(entry is not None and line_index is not None and line_index < len(entry["bullets"]) and entry["bullets"][line_index] == suggestion["original"])
    return section["content"] == suggestion["original"]


def _parse_ai_response(content: str) -> list[dict]:
    trimmed = content.strip()
    trimmed = re.sub(r"^```(?:json)?\s*", "", trimmed, count=1, flags=re.IGNORECASE)
    trimmed = re.sub(r"\s*```$", "", trimmed, count=1).strip()
    candidates = [trimmed]
    start = trimmed.find("{")
    end = trimmed.rfind("}")
    if start >= 0 and end > start:
        candidates.append(trimmed[start:end + 1])
    for candidate in candidates:
        try:
            payload = json.loads(candidate)
        except ValueError:
            continue
        if not isinstance(payload, dict) or not isinstance(payload.get("suggestions"), list):
            continue
        parsed = []
        try:
            for raw in payload["suggestions"]:
                if not isinstance(raw, dict):
                    raise ValidationError([])
                parsed.append(normalize_suggestion({**raw, "id": make_id("suggestion")}))
        except ValidationError:
            raise InvalidModelResponse("模型返回内容不是有效的 JSON，已保留要求与证据并使用本地建议") from None
        return parsed
    raise InvalidModelResponse("模型返回内容不是有效的 JSON，已保留要求与证据并使用本地建议")


async def model_suggestions(version: dict, requirements: list[dict], configuration: dict) -> list[dict]:
    experiences = []
    for section in version["sections"]:
        if section["entries"]:
            for entry in section["entries"]:
                experiences.append({"ref": entry["id"], "sectionId": section["id"], "sectionTitle": section["title"], "text": entry_text(entry)})
        elif section["content"] or section["items"]:
            experiences.append({"ref": section["id"], "sectionId": section["id"], "sectionTitle": section["title"], "text": section_plain_text(section)})
    body = {
        "model": configuration["model"],
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": json.dumps({
                "requirements": [
                    {key: requirement[key] for key in ("id", "text", "kind", "matches")} for requirement in requirements
                ],
                "experiences": experiences,
            }, ensure_ascii=False, separators=(",", ":"))},
        ],
    }
    headers = {"content-type": "application/json", "authorization": f"Bearer {configuration['apiKey']}"}
    try:
        async with httpx.AsyncClient(timeout=90) as client:
            response = await client.post(f"{resolve_ai_base_url(configuration['baseUrl'])}/chat/completions", json=body, headers=headers)
    except httpx.HTTPError as error:
        raise ApiError(500, f"模型服务请求失败：{error}") from None
    if response.status_code >= 400:
        raise ApiError(500, f"模型服务请求失败 ({response.status_code})")
    try:
        payload = response.json()
    except ValueError:
        payload = {}
    choices = payload.get("choices") if isinstance(payload, dict) else None
    content = None
    if isinstance(choices, list) and choices and isinstance(choices[0], dict):
        message = choices[0].get("message")
        if isinstance(message, dict):
            content = message.get("content")
    if not content:
        raise ApiError(500, "模型未返回建议")
    parsed = _parse_ai_response(content)
    return [suggestion for suggestion in parsed if validate_suggestion_facts(version, suggestion)][:20]


async def analyze_version(source: dict, jd: str, configuration: dict) -> dict:
    version = clone(source)
    version["jd"] = jd
    version["requirements"] = analyze_requirements(version, jd)
    version["matchReport"] = build_match_report(version["requirements"])
    warning = None
    if configuration["apiKey"]:
        try:
            version["suggestions"] = await model_suggestions(version, version["requirements"], configuration)
        except InvalidModelResponse as error:
            version["suggestions"] = local_suggestions(version, version["requirements"])
            warning = str(error)
    else:
        version["suggestions"] = local_suggestions(version, version["requirements"])
    version["fitReport"] = None
    return {"version": version, "provider": configuration["model"] if configuration["apiKey"] else "local-evidence", "warning": warning}


def apply_and_resolve_suggestion(version: dict, suggestion: dict) -> dict:
    existing = next((item for item in version["suggestions"] if item["id"] == suggestion["id"]), None)
    if existing is None:
        raise ApiError(500, "建议不存在")
    if suggestion["status"] == "accepted":
        next_version = apply_suggestion_to_document(version, {**suggestion, "sourceRefs": existing["sourceRefs"]})
    else:
        next_version = clone(version)
    next_version["suggestions"] = [
        {**suggestion, "sourceRefs": existing["sourceRefs"]} if item["id"] == suggestion["id"] else item
        for item in next_version["suggestions"]
    ]
    refresh_match_report(next_version)
    return next_version


def apply_all_suggestions(source: dict) -> dict:
    version = clone(source)
    applied_count = 0
    skipped_count = 0
    for suggestion in source["suggestions"]:
        if suggestion["status"] != "pending":
            continue
        current = next((item for item in version["suggestions"] if item["id"] == suggestion["id"]), None)
        if current is None or current["status"] != "pending" or not validate_suggestion_facts(version, current):
            skipped_count += 1
            continue
        version = apply_suggestion_to_document(version, current)
        version["suggestions"] = [
            {**current, "status": "accepted"} if item["id"] == current["id"] else item for item in version["suggestions"]
        ]
        applied_count += 1
    refresh_match_report(version)
    return {"version": version, "appliedCount": applied_count, "skippedCount": skipped_count}
