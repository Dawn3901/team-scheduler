#!/usr/bin/env python3
"""依赖审计门禁：pip-audit + pnpm audit，只放过已登记且未过期的豁免。"""

from __future__ import annotations

import json
import subprocess
import sys
from datetime import date
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
SERVER = ROOT / "server"
EXEMPTIONS = ROOT / "security" / "audit-exemptions.json"


def _load_exemptions() -> list[dict[str, Any]]:
    data = json.loads(EXEMPTIONS.read_text(encoding="utf-8"))
    return list(data.get("exemptions", []))


def _active(exemption: dict[str, Any], today: date) -> bool:
    try:
        expires = date.fromisoformat(str(exemption["expires"]))
    except (KeyError, ValueError):
        return False
    return expires >= today and bool(exemption.get("reason")) and bool(exemption.get("owner"))


def _pip_audit() -> list[str]:
    result = subprocess.run(
        [sys.executable, "-m", "pip_audit", "-f", "json"],
        cwd=SERVER,
        capture_output=True,
        text=True,
        check=False,
    )
    if not result.stdout.strip():
        raise RuntimeError(result.stderr or "pip-audit 没有输出")
    report = json.loads(result.stdout)
    findings: list[str] = []
    for dependency in report.get("dependencies", []):
        for vuln in dependency.get("vulns", []):
            findings.append(
                f"pip {dependency.get('name')} {dependency.get('version')} {vuln.get('id')}"
            )
    return findings


def _npm_audit() -> list[str]:
    result = subprocess.run(
        ["pnpm", "audit", "--prod", "--json"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
        shell=sys.platform == "win32",
    )
    if not result.stdout.strip():
        raise RuntimeError(result.stderr or "pnpm audit 没有输出")
    report = json.loads(result.stdout)
    findings: list[str] = []
    for package, info in report.get("vulnerabilities", {}).items():
        severity = str(info.get("severity", "unknown"))
        if severity not in {"high", "critical"}:
            continue
        via = info.get("via") or []
        ids = []
        for item in via:
            if isinstance(item, dict):
                ids.append(str(item.get("source") or item.get("url") or item.get("title") or "?"))
            else:
                ids.append(str(item))
        findings.append(f"npm {package} {severity} {'/'.join(ids) or '?'}")
    return findings


def _is_exempt(finding: str, exemptions: list[dict[str, Any]], today: date) -> bool:
    ecosystem = finding.split(" ", 1)[0]
    parts = finding.split()
    package = parts[1] if len(parts) > 1 else ""
    for item in exemptions:
        if item.get("ecosystem") != ecosystem or item.get("package") != package:
            continue
        if not _active(item, today):
            continue
        if ecosystem == "pip" and item.get("id") not in finding:
            continue
        return True
    return False


def main() -> int:
    try:
        exemptions = _load_exemptions()
        findings = [*_pip_audit(), *_npm_audit()]
    except Exception as exc:  # noqa: BLE001 - 审计工具失败要明确阻塞
        print(f"audit gate failed: {exc}", file=sys.stderr)
        return 2

    today = date.today()
    unresolved = [finding for finding in findings if not _is_exempt(finding, exemptions, today)]
    for finding in findings:
        state = "EXEMPT" if finding not in unresolved else "FAIL"
        print(f"[{state}] {finding}")
    if unresolved:
        print("\n未登记豁免的漏洞必须修复或写入 security/audit-exemptions.json", file=sys.stderr)
        return 1
    print(f"audit gate passed: {len(findings)} finding(s), all exempted")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
