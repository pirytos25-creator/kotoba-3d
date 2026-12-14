"""Import Tomu II z PDF. Tabele mają linie, więc komórki wyznacza siatka, a nie odstępy w tekście."""
from __future__ import annotations

import re
from pathlib import Path

import pdfplumber
import pymupdf

from models import Collector, Section, Volume, clean

VOCAB = ["Polski", "Romaji", "Gr."] * 2
SENTENCES = ["Romaji", "Polski"]
SUMMARY = ["Nr", "Dział", "Dawniej (Tom I)", "Było", "Doch.", "Razem"]
SECTION = re.compile(r"^(\d+)\.\s+(.+)$")
SECTION_COUNT = re.compile(r"dochodzi (\d+)|Nowy dział · (\d+)")
TOPIC = re.compile(r"^Temat:\s+(.+?)\s*·\s*(\d+)$")


def lines_and_tables(page):
    """Nagłówki spoza tabel i tabele w kolejności czytania (z góry na dół)."""
    tables = page.find_tables()
    boxes = [t.bbox for t in tables]

    def outside(obj):
        if obj["object_type"] != "char":
            return True
        middle = (obj["top"] + obj["bottom"]) / 2
        return not any(b[0] - 1 <= obj["x0"] <= b[2] and b[1] <= middle <= b[3] for b in boxes)

    items: list[tuple[float, str | list[list[str]]]] = [(line["top"], clean(line["text"])) for line in page.filter(outside).extract_text_lines()]
    items += [(t.bbox[1], [[clean(c) for c in r] for r in t.extract()]) for t in tables]
    return sorted(items, key=lambda i: i[0])


def import_tom2(path: Path, sha256: str) -> tuple[Volume, list[dict]]:
    out = Collector(2, "tom-2.pdf")
    sections: list[Section] = []
    topic: str | None = None
    mode = ""
    table_no = row_no = 0

    with pdfplumber.open(path) as pdf:
        for page_no, page in enumerate(pdf.pages, 1):
            for _, value in lines_and_tables(page):
                if isinstance(value, str):
                    if value.startswith("Słownik japoński · Tom II · s."):
                        continue
                    if m := SECTION.match(value):
                        sections.append(Section(index=int(m[1]), title=m[2], declared=None, topics=[]))
                        topic, mode = None, ""
                    elif m := TOPIC.match(value):
                        topic, mode = m[1], "new"
                        sections[-1].topics.append({"title": topic, "declared": int(m[2]), "actual": 0})
                    elif "Zdania ćwiczeniowe" in value:
                        topic, mode = None, "new"
                    elif sections and (m := SECTION_COUNT.search(value)):
                        sections[-1].declared = int(m[1] or m[2])
                    elif sections:
                        out.problem("unknown-line", value, page=page_no)
                    continue

                header = value[0]
                if header == SUMMARY:
                    continue
                if header not in (VOCAB, SENTENCES):
                    out.problem("unknown-table", f"Nieznany nagłówek {header!r}", page=page_no)
                    continue
                # Tabela bez własnego tytułu to ciąg dalszy z poprzedniej strony (nagłówek jest powtórzony).
                if mode == "new":
                    table_no, row_no, mode = table_no + 1, 0, "open"
                for cells in value[1:]:
                    row_no += 1
                    where = {"section": sections[-1].index, "table": table_no, "row": row_no, "page": page_no}
                    if header == VOCAB:
                        before = len(out.entries)
                        out.vocabulary_row(cells, has_group=True, topic=topic, **where)
                        sections[-1].topics[-1]["actual"] += len(out.entries) - before
                    else:
                        out.sentence_row(cells, **where)

    return Volume(volume=2, document=path.name, sha256=sha256, title="Tom II · 1500 słówek na co dzień",
                  declaredTotal=1500, sections=sections, entries=out.entries, sentences=out.sentences,
                  grammar=[]), out.problems


def cross_check(path: Path, volume: Volume) -> list[dict]:
    """Niezależna kontrola: drugi parser (PyMuPDF) liczy słowa na każdej stronie."""
    from collections import Counter

    def tokens(text: str) -> Counter:
        return Counter(re.findall(r"\w+", text))

    problems = []
    with pymupdf.open(path) as pdf:
        for number, page in enumerate(pdf, 1):
            seen = tokens(page.get_text())
            ours: Counter = Counter()
            for e in volume.entries:
                if e.source.page == number:
                    ours += tokens(f"{e.polish} {e.romaji} {e.kanjiHint or ''} {e.group or ''}")
            for s in volume.sentences:
                if s.source.page == number:
                    ours += tokens(f"{s.romaji} {s.polish}")
            invented = ours - seen
            if invented:
                problems.append({"kind": "cross-check-mismatch", "volume": 2, "page": number,
                                 "message": f"Drugi parser nie widzi: {dict(invented)}"})
    return problems
