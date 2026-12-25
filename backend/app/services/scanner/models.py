from dataclasses import dataclass, field
from typing import List, Optional


@dataclass
class Finding:
    tool: str
    rule_id: str
    title: str
    severity: str                  # critical | high | medium | low
    file_path: str
    line: Optional[int] = None
    cwe: Optional[str] = None
    snippet: Optional[str] = None
    description: Optional[str] = None
    anchor: str = ""               # stable text used for the fingerprint (survives line shifts)
    fingerprint: str = ""


@dataclass
class ToolResult:
    tool: str
    state: str                     # ok | skipped | missing | error
    message: str = ""
    exit_code: Optional[int] = None
    raw: str = ""
    findings: List[Finding] = field(default_factory=list)

    @property
    def executed(self) -> bool:
        """True only when the tool really ran and produced parseable output."""
        return self.state == "ok"
