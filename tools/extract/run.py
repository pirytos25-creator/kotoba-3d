"""Pełny import: sources/ -> data/generated/*.json + reports/. Uruchom: npm run data:import"""
from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

from import_tom1 import import_tom1
from import_tom2 import cross_check, import_tom2
from reports import write_reports

ROOT = Path(__file__).resolve().parents[2]
SOURCES, DATA, REPORTS = ROOT / "sources", ROOT / "data" / "generated", ROOT / "reports"


def verified(name: str) -> tuple[Path, str]:
    """Nie importuje pliku, który różni się od zapisanego wzorca."""
    expected = dict(reversed(line.split(" *")) for line in (SOURCES / "SHA256SUMS").read_text().splitlines())
    path = SOURCES / name
    actual = hashlib.sha256(path.read_bytes()).hexdigest()
    if actual != expected[name]:
        sys.exit(f"{name}: suma kontrolna się nie zgadza — dokument źródłowy został zmieniony.")
    return path, actual


def main() -> None:
    DATA.mkdir(parents=True, exist_ok=True)
    REPORTS.mkdir(exist_ok=True)
    tom1, problems1 = import_tom1(*verified("tom-1.docx"))
    path2, sha2 = verified("tom-2.pdf")
    tom2, problems2 = import_tom2(path2, sha2)
    problems = problems1 + problems2 + cross_check(path2, tom2)
    for volume in (tom1, tom2):
        target = DATA / f"tom-{volume.volume}.json"
        target.write_text(volume.model_dump_json(indent=2) + "\n", encoding="utf-8", newline="\n")
        print(f"{target.relative_to(ROOT)}: {len(volume.entries)} haseł, {len(volume.sentences)} zdań, "
              f"{len(volume.grammar)} tabel gramatyki")
    summary = write_reports(tom1, tom2, problems, REPORTS, SOURCES / "reference" / "tom-2-generator.json")
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
