import random
import time
from datetime import datetime, timezone

_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz"


def _base36(value: int) -> str:
    digits = ""
    while value:
        value, remainder = divmod(value, 36)
        digits = _ALPHABET[remainder] + digits
    return digits or "0"


def make_id(prefix: str) -> str:
    """与 Node 侧 makeId 保持一致：prefix-<base36 毫秒>-<7 位随机>。"""
    return f"{prefix}-{_base36(int(time.time() * 1000))}-{''.join(random.choice(_ALPHABET) for _ in range(7))}"


def js_iso(value: datetime) -> str:
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    utc = value.astimezone(timezone.utc)
    return utc.strftime("%Y-%m-%dT%H:%M:%S.") + f"{utc.microsecond // 1000:03d}Z"


def now_iso() -> str:
    return js_iso(datetime.now(timezone.utc))
