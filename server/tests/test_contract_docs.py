"""D1：错误码必须同时出现在实现与 docs/ai/02 契约表中。"""

import re
from pathlib import Path

from app.errors import HTTP_ERROR_CODES

ROOT = Path(__file__).resolve().parents[2]
CONTRACT = ROOT / "docs" / "ai" / "02-接口与数据契约.md"


def _implemented_codes() -> set[str]:
    codes: set[str] = set()
    for path in (ROOT / "server" / "app").glob("**/*.py"):
        source = path.read_text(encoding="utf-8")
        codes |= set(re.findall(r'ApiError\(\s*\d+\s*,\s*"([A-Z_]+)"', source))
        codes |= set(re.findall(r'validate_ids\([^)]*,\s*"([A-Z_]+)"', source))
    return codes


def _documented_codes() -> set[str]:
    text = CONTRACT.read_text(encoding="utf-8")
    section = text.split("## 4. 错误码（不得改名）", 1)[1].split("\n## ", 1)[0]
    return set(re.findall(r"^\|\s*\d{3}\s*\|\s*`([A-Z_]+)`\s*\|", section, re.M))


def test_every_implemented_code_is_documented() -> None:
    missing = sorted(_implemented_codes() - _documented_codes())
    assert not missing, f"以下错误码已在实现中使用，但 docs/ai/02 未登记：{missing}"


def test_documented_domain_codes_are_known() -> None:
    implemented = _implemented_codes()
    known = implemented | set(HTTP_ERROR_CODES.values())
    unknown = sorted(_documented_codes() - known)
    assert not unknown, f"docs/ai/02 登记了实现中不存在的错误码：{unknown}"
