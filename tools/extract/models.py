"""Modele danych importu. Każdy rekord pamięta, skąd pochodzi."""
from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

JAPANESE = r"々぀-ヿ㐀-鿿"
KANJI_HINT = re.compile(rf"^(?P<romaji>.+?)\s*\((?P<hint>[^()]*[{JAPANESE}][^()]*)\)$")


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Source(Strict):
    document: Literal["tom-1.docx", "tom-2.pdf"]
    table: int = Field(ge=1, description="Numer tabeli w dokumencie, od 1")
    row: int = Field(ge=1, description="Numer wiersza danych w tabeli, od 1 (bez nagłówka)")
    column: Literal["left", "right", "full"]
    page: int | None = None


class Entry(Strict):
    id: str = Field(pattern=r"^t[12]-w\d{4}$")
    volume: Literal[1, 2]
    section: int = Field(ge=1)
    topic: str | None
    polish: str = Field(min_length=1)
    romaji: str = Field(min_length=1)
    romajiVariants: list[str] = Field(min_length=1)
    kanjiHint: str | None
    group: Literal["G1", "G2", "G3", "adj"] | None = Field(description="Kolumna Gr. z dokumentu")
    sourceCells: list[str] | None = Field(description="Oryginalne komórki, jeśli układ był odwrócony")
    source: Source


class Sentence(Strict):
    id: str = Field(pattern=r"^t[12]-s\d{4}$")
    volume: Literal[1, 2]
    section: int = Field(ge=1)
    romaji: str = Field(min_length=1)
    polish: str = Field(min_length=1)
    source: Source


class Section(Strict):
    index: int
    title: str
    declared: int | None = Field(description="Liczba słów deklarowana w dokumencie")
    topics: list[dict]


class GrammarTable(Strict):
    title: str
    notes: list[str]
    header: list[str]
    rows: list[list[str]]


class Volume(Strict):
    schemaVersion: Literal[1] = 1
    volume: Literal[1, 2]
    document: str
    sha256: str
    title: str
    declaredTotal: int
    sections: list[Section]
    entries: list[Entry]
    sentences: list[Sentence]
    grammar: list[GrammarTable]


def clean(text: str | None) -> str:
    """Skleja zawinięte wiersze i zbędne spacje; nie zmienia liter."""
    text = re.sub(r"-\n(?=\w)", "-", text or "")  # „(licznik -\ndai)” to jedno „-dai”
    return re.sub(r"\s+", " ", text).strip()


def split_romaji(raw: str) -> tuple[str, str | None, list[str]]:
    hint = None
    if m := KANJI_HINT.match(raw):
        raw, hint = m["romaji"].strip(), m["hint"].strip()
    variants = [v.strip() for v in re.split(r"\s+/\s+", raw) if v.strip()]
    return raw, hint, variants


class Collector:
    """Wspólne składanie rekordów, żeby oba tomy miały identyczne zasady."""

    def __init__(self, volume: Literal[1, 2], document: str):
        self.volume, self.document = volume, document
        self.entries: list[Entry] = []
        self.sentences: list[Sentence] = []
        self.problems: list[dict] = []

    def problem(self, kind: str, message: str, **where) -> None:
        self.problems.append({"kind": kind, "volume": self.volume, "message": message, **where})

    def vocabulary_row(self, cells: list[str], *, has_group: bool, section: int, topic: str | None,
                       table: int, row: int, page: int | None) -> None:
        width = 3 if has_group else 2
        for side, start in (("left", 0), ("right", width)):
            part = cells[start:start + width]
            polish, romaji = part[0], part[1]
            group = part[2] if has_group else ""
            where = {"table": table, "row": row, "column": side, "page": page}
            if not polish and not romaji and not group:
                continue
            if not polish or not romaji:
                self.problem("incomplete-row", f"Niepełna para: {part!r}", **where)
                continue
            if group and group not in ("G1", "G2", "G3", "adj"):
                self.problem("unknown-group", f"Nieznana grupa {group!r}", **where)
                group = ""
            original = None
            if " — " in romaji:
                # „Kluczowe wyrażenia” Tomu I: lewa komórka to tytuł, prawa to „romaji — znaczenie”.
                original = [polish, romaji]
                romaji, polish = (x.strip() for x in romaji.split(" — ", 1))
            base, hint, variants = split_romaji(romaji)
            self.entries.append(Entry(
                id=f"t{self.volume}-w{len(self.entries) + 1:04d}", volume=self.volume, section=section,
                topic=topic, polish=polish, romaji=base, romajiVariants=variants, kanjiHint=hint,
                group=group or None, sourceCells=original,
                source=Source(document=self.document, **where)))

    def sentence_row(self, cells: list[str], *, section: int, table: int, row: int, page: int | None) -> None:
        if not all(cells):
            self.problem("incomplete-sentence", f"Niepełne zdanie: {cells!r}", table=table, row=row, page=page)
            return
        self.sentences.append(Sentence(
            id=f"t{self.volume}-s{len(self.sentences) + 1:04d}", volume=self.volume, section=section,
            romaji=cells[0], polish=cells[1],
            source=Source(document=self.document, table=table, row=row, column="full", page=page)))
