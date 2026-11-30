import io
import re

from .errors import ApiError
from .schemas import create_empty_library
from .utils import make_id

SECTION_NAMES = {
    "summary": ["个人简介", "个人总结", "职业概述", "summary", "profile"],
    "experience": ["工作经历", "工作经验", "实习经历", "experience", "employment"],
    "projects": ["项目经历", "项目经验", "projects"],
    "education": ["教育经历", "教育背景", "education"],
    "skills": ["技能", "专业技能", "skills"],
    "certificates": ["证书与奖项", "荣誉证书", "证书", "奖项", "awards", "certificates"],
}

ENTRY_SECTION_TYPES = ("experience", "projects", "education")


def markdown_to_plain_text(text: str) -> str:
    lines = []
    for line in text.replace("\r", "").split("\n"):
        line = re.sub(r"^\s*#{1,6}\s+", "", line)
        line = re.sub(r"^\s*(?:[-*+]|\d+[.)])\s+", "• ", line)
        line = re.sub(r"^\s*>\s?", "", line)
        line = re.sub(r"!\[([^\]]*)\]\([^)]*\)", r"\1", line)
        line = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r"\1 \2", line)
        line = re.sub(r"(\*\*|__|~~|`)", "", line)
        lines.append(line.strip())
    return "\n".join(lines)


def extract_text(buffer: bytes, mime: str, filename: str) -> str:
    extension = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""
    if mime == "application/pdf" or extension == "pdf":
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(buffer))
        return "\n".join((page.extract_text() or "") for page in reader.pages)
    if mime == "application/msword" or extension == "doc":
        raise ApiError(422, "暂不支持旧版 .doc 文件，请另存为 .docx 后重新上传")
    if mime == "application/vnd.openxmlformats-officedocument.wordprocessingml.document" or extension == "docx":
        from docx import Document

        document = Document(io.BytesIO(buffer))
        return "\n".join(paragraph.text for paragraph in document.paragraphs)
    if extension in ("md", "markdown") or mime == "text/markdown":
        return markdown_to_plain_text(buffer.decode("utf-8", errors="replace"))
    if mime.startswith("text/") or extension == "txt":
        return buffer.decode("utf-8", errors="replace")
    raise ApiError(422, "仅支持 PDF、DOCX、Markdown 或 TXT 文件")


def match_section(line: str) -> str | None:
    normalized = re.sub(r"[:：|丨]", "", line.strip()).lower()
    if len(normalized) > 24:
        return None
    for section_type, names in SECTION_NAMES.items():
        for name in names:
            if normalized == name.lower() or name.lower() in normalized:
                return section_type
    return None


def _last_entry(section: dict) -> dict | None:
    return section["entries"][-1] if section["entries"] else None


def _ensure_entry(section: dict) -> dict:
    entry = _last_entry(section)
    if entry is None:
        entry = {"id": make_id("entry"), "role": "", "meta": "", "subtitle": "", "bullets": []}
        section["entries"].append(entry)
    return entry


def parse_resume_text(text: str) -> dict:
    document = create_empty_library()
    clean_text = re.sub(r"[\x00-\x08\x0B\x0C\x0E-\x1F]", "", text)
    lines = [line.strip() for line in clean_text.replace("\r", "").split("\n") if line.strip()]
    email = re.search(r"[A-Za-z0-9_.+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", clean_text)
    phone = re.search(r"(?:\+?\d[\d\s()-]{7,}\d)", clean_text)
    website = re.search(r"https?://[^\s)]+", clean_text)
    document["profile"]["email"] = email.group(0) if email else ""
    document["profile"]["phone"] = phone.group(0).strip() if phone else ""
    document["profile"]["website"] = website.group(0) if website else ""

    first_section_index = next((index for index, line in enumerate(lines) if match_section(line)), -1)
    head_lines = lines[:first_section_index] if first_section_index >= 0 else lines[:8]
    first_lines = [line for line in head_lines if not match_section(line)]
    document["profile"]["name"] = next(
        (line for line in first_lines if len(line) <= 30 and "@" not in line and not re.search(r"\d{7,}", line)), ""
    )
    document["profile"]["role"] = next(
        (line for line in first_lines if line != document["profile"]["name"] and len(line) <= 80 and "@" not in line and not re.search(r"\d{7,}", line)), ""
    )

    current = None
    content_lines = lines[first_section_index:] if first_section_index >= 0 else lines[len(first_lines):]
    for line in content_lines:
        section_type = match_section(line)
        if section_type:
            current = next((section for section in document["sections"] if section["type"] == section_type), None)
            continue
        if current is None or line == document["profile"]["email"] or line == document["profile"]["phone"]:
            continue
        if current["type"] == "skills":
            content = re.sub(r"^[•·▪◦*\-—]\s*", "", line)
            for item in re.split(r"[,，、|丨;；]", content):
                if item.strip():
                    current["items"].append(item.strip())
            continue
        if current["type"] in ENTRY_SECTION_TYPES:
            bullet = re.match(r"^[•·▪◦*\-—]\s*(.+)$", line)
            if bullet:
                _ensure_entry(current)["bullets"].append(bullet.group(1))
                continue
            has_date = re.search(r"(?:19|20)\d{2}", line) is not None
            last = _last_entry(current)
            if has_date or last is None or (not last["role"] and not last["meta"]):
                if last is None or last["role"] or last["meta"] or last["bullets"]:
                    current["entries"].append({"id": make_id("entry"), "role": "", "meta": "", "subtitle": "", "bullets": []})
                entry = _ensure_entry(current)
                if has_date:
                    date_index = re.search(r"(?:19|20)\d{2}", line).start()
                    entry["role"] = line[:date_index].strip()
                    entry["meta"] = line[date_index:].strip()
                else:
                    entry["role"] = line
            elif not last["subtitle"]:
                last["subtitle"] = line
            else:
                last["bullets"].append(line)
        else:
            current["content"] += ("\n" if current["content"] else "") + line

    for index, section in enumerate(document["sections"]):
        section["order"] = index
    return document
