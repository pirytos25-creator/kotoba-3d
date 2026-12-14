"""Import Tomu I z DOCX."""
from __future__ import annotations

import re
from pathlib import Path

import docx
from docx.text.paragraph import Paragraph

from models import Collector, GrammarTable, Section, Volume, clean

VOCAB = (["Polski", "Romaji"] * 2, ["Polski", "Romaji", "Gr."] * 2)
SENTENCES = ["Romaji", "Polski"]
DECLARED = re.compile(r"^(\d+)\s+(?:Najwazniejszych|Kolejnych)")


def import_tom1(path: Path, sha256: str) -> tuple[Volume, list[dict]]:
    document = docx.Document(str(path))
    out = Collector(1, "tom-1.docx")
    sections: list[Section] = []
    grammar: list[GrammarTable] = []
    heading, notes, topic, in_grammar, table_no = "", [], None, False, 0

    for block in document.iter_inner_content():
        if isinstance(block, Paragraph):
            text = clean(block.text)
            if not text:
                continue
            if "PODSTAWY GRAMATYKI" in text:
                in_grammar = True
            if in_grammar and not re.match(r"^\d+\.\s", text):
                notes.append(text)
            elif not text.startswith("G1 ="):  # legenda grup, nie tytuł działu
                # Emoji przed tytułem jest ozdobnikiem, nie treścią.
                heading, notes = re.sub(r"^[^\w]+", "", text), []
            continue

        table_no += 1
        rows = [[clean(c.text) for c in r.cells] for r in block.rows]
        header, body = rows[0], rows[1:]
        if in_grammar:
            grammar.append(GrammarTable(title=heading, notes=notes, header=header, rows=body))
        elif header in VOCAB:
            if heading.startswith("Kluczowe wyrazenia"):
                topic = heading  # kontynuacja działu 12, nie osobny dział
            else:
                topic = None
            if topic is None:
                m = DECLARED.match(heading)
                sections.append(Section(index=len(sections) + 1, title=heading,
                                        declared=int(m[1]) if m else None, topics=[]))
            before = len(out.entries)
            for i, cells in enumerate(body, 1):
                out.vocabulary_row(cells, has_group=len(header) == 6, section=len(sections), topic=topic,
                                   table=table_no, row=i, page=None)
            sections[-1].topics.append({"title": topic or heading, "declared": None,
                                        "actual": len(out.entries) - before})
        elif header == SENTENCES:
            for i, cells in enumerate(body, 1):
                out.sentence_row(cells, section=len(sections), table=table_no, row=i, page=None)
        else:
            out.problem("unknown-table", f"Nieznany nagłówek {header!r}", table=table_no)
    return Volume(volume=1, document=path.name, sha256=sha256, title="1000 Najwazniejszych Slowek",
                  declaredTotal=1000, sections=sections, entries=out.entries, sentences=out.sentences,
                  grammar=grammar), out.problems
