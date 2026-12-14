"""Raporty: liczebność, duplikaty i homonimy, potencjalne błędy. Niczego nie poprawia w danych."""
from __future__ import annotations

import json
import re
from collections import defaultdict
from pathlib import Path

from models import Entry, Volume, clean, split_romaji

MORA = re.compile(
    r"(?:[aiueo]|(?:ky|gy|sh|ch|j|ny|hy|by|py|my|ry)[auo]|(?:sh|ch|j)(?:i|e)|[kgsztdnhbpmr][aiueo]|f[aiueo]|"
    r"tsu|y[auo]|w[aoie]|v[aiueo]|t[iu]|d[iu]|n(?![aiueoy])|n'(?=[aiueoy])|"
    r"(k(?=k)|s(?=s)|t(?=t|ch|ts)|p(?=p)|g(?=g)|d(?=d)|b(?=b)|j(?=j)|z(?=z)|h(?=h)|f(?=f)))+")
# ti/di/du bywają poprawne w zapożyczeniach (tisshu), dlatego nie są zgłaszane.
NON_HEPBURN = re.compile(r"(?:si|tu|(?<![sc])hu|zi|sy[auo]|ty[auo]|zy[auo])")


def romaji_words(text: str) -> list[str]:
    return re.findall(r"[a-zA-Z']+", text)


def lint_entry(e: Entry) -> list[str]:
    found = []
    for variant in e.romajiVariants:
        if re.search(r"[ąćęłńóśźżāīūēō]", variant.lower()):
            found.append(f"nietypowy znak w romaji „{variant}”")
        for word in romaji_words(variant):
            low = word.lower()
            if not MORA.fullmatch(low):
                found.append(f"„{word}” nie dzieli się na japońskie sylaby")
            elif NON_HEPBURN.search(low):
                found.append(f"„{word}” ma zapis spoza systemu Hepburna")
    last = romaji_words(e.romajiVariants[0])
    last_word = last[-1].lower() if last else ""
    if e.group == "G2" and not re.search(r"[ie]ru$", last_word):
        found.append(f"G2, ale „{last_word}” nie kończy się na -iru/-eru")
    if e.group == "G3" and not re.search(r"(suru|kuru|zuru)$", last_word):
        found.append(f"G3, ale „{last_word}” to nie suru/kuru")
    if e.group == "G1" and not last_word.endswith("u"):
        found.append(f"G1, ale „{last_word}” nie kończy się na -u")
    return found


def label(e: Entry) -> str:
    hint = f" ({e.kanjiHint})" if e.kanjiHint else ""
    return f"{e.id} · {e.romaji}{hint} — {e.polish}"


def sense_key(text: str) -> str:
    return clean(re.sub(r"\(.*?\)", "", text.lower()))


def find_duplicates(entries: list[Entry]) -> dict:
    by_romaji, by_polish = defaultdict(list), defaultdict(list)
    for e in entries:
        for v in e.romajiVariants:
            by_romaji[v.lower().rstrip("?!. ")].append(e)
        by_polish[sense_key(e.polish)].append(e)
    exact, same_word, polish_only = [], [], []
    for key, group in sorted(by_romaji.items()):
        group = list({e.id: e for e in group}.values())
        if len(group) < 2:
            continue
        item = {"key": key, "ids": [e.id for e in group], "labels": [label(e) for e in group],
                "acrossVolumes": len({e.volume for e in group}) > 1}
        senses = {sense_key(e.polish) for e in group}
        hints = {e.kanjiHint for e in group if e.kanjiHint}
        item["distinctKanjiHints"] = len(hints) > 1 or (bool(hints) and any(not e.kanjiHint for e in group))
        (exact if len(senses) == 1 else same_word).append(item)
    for key, group in sorted(by_polish.items()):
        if len(group) > 1 and len({e.romaji.lower() for e in group}) > 1:
            polish_only.append({"key": key, "ids": [e.id for e in group], "labels": [label(e) for e in group]})
    return {"exact": exact, "sameRomaji": same_word, "samePolish": polish_only}


def compare_generator(tom2: Volume, path: Path) -> dict | None:
    """Porównanie z listą, z której kiedyś powstał Tom II. Różnice mogą być świadomą korektą wydania 2."""
    if not path.exists():
        return None
    cards = json.loads(path.read_text(encoding="utf-8"))["cards"]
    words = [c for c in cards if c["kind"] != "sentence"]
    ours = {(e.romaji, e.polish) for e in tom2.entries}
    theirs = {(split_romaji(clean(c["jp"]))[0], clean(c["pl"])) for c in words}
    return {"generatorCount": len(words), "identical": len(ours & theirs),
            "onlyInPdf": sorted(map(list, ours - theirs)), "onlyInGenerator": sorted(map(list, theirs - ours))}


def write_reports(tom1: Volume, tom2: Volume, problems: list[dict], out: Path, generator: Path) -> dict:
    entries = tom1.entries + tom2.entries

    # 1. Liczebność
    lines = ["# Faktyczna liczba pozycji", "",
             "Plik generowany przez `npm run data:import`. Liczby pochodzą z dokumentów; niczego nie uzupełniono.", "",
             "| Tom | Deklarowane słowa | Faktyczne hasła | Różnica | Zdania | Tabele gramatyki |", "|---|---|---|---|---|---|"]
    for v in (tom1, tom2):
        lines.append(f"| {v.volume} | {v.declaredTotal} | {len(v.entries)} | {len(v.entries) - v.declaredTotal:+d} "
                     f"| {len(v.sentences)} | {len(v.grammar)} |")
    mismatches = []
    for v in (tom1, tom2):
        lines += ["", f"## Tom {v.volume}", "", "| Dział | Tytuł | Deklarowane | Faktyczne | Zdania |", "|---|---|---|---|---|"]
        for s in v.sections:
            actual = sum(e.section == s.index for e in v.entries)
            sentences = sum(x.section == s.index for x in v.sentences)
            lines.append(f"| {s.index} | {s.title} | {s.declared or '—'} | {actual} | {sentences} |")
            if s.declared is not None and s.declared != actual:
                mismatches.append(f"Tom {v.volume}, dział {s.index}: deklarowane {s.declared}, faktycznie {actual}")
            for t in s.topics:
                if t["declared"] is not None and t["declared"] != t["actual"]:
                    mismatches.append(f"Tom {v.volume}, temat „{t['title']}”: deklarowane {t['declared']}, faktycznie {t['actual']}")
    lines += ["", "## Niezgodności liczb działów i tematów", ""] + ([f"- {m}" for m in mismatches] or ["Brak."])
    (out / "COUNTS.md").write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")

    # 2. Duplikaty
    dup = find_duplicates(entries)
    lines = ["# Duplikaty i homonimy", "", "Nic nie zostało usunięte ani scalone. Decyzja należy do autora materiału.", "",
             f"- To samo romaji i to samo znaczenie: **{len(dup['exact'])}**",
             f"- To samo romaji, inne polskie znaczenie (homonimy albo wiele znaczeń): **{len(dup['sameRomaji'])}**, "
             f"w tym między tomami: **{sum(i['acrossVolumes'] for i in dup['sameRomaji'])}**",
             f"- To samo polskie hasło, inne romaji (synonimy): **{len(dup['samePolish'])}**"]
    for title, key in (("To samo romaji i znaczenie", "exact"), ("To samo romaji, inne znaczenie", "sameRomaji"),
                       ("To samo polskie hasło", "samePolish")):
        lines += ["", f"## {title}", ""]
        for item in dup[key]:
            flag = " · kanji rozróżnia znaczenia" if item.get("distinctKanjiHints") else ""
            lines.append(f"- **{item['key']}**{flag}")
            lines += [f"  - {x}" for x in item["labels"]]
    (out / "DUPLICATES.md").write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    (out / "duplicates.json").write_text(json.dumps(dup, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")

    # 3. Potencjalne błędy
    lint = [(e, m) for e in entries for m in lint_entry(e)]
    sentence_lint = []
    for s in tom1.sentences + tom2.sentences:
        bad = [w for w in romaji_words(s.romaji) if not MORA.fullmatch(w.lower())]
        if bad:
            sentence_lint.append(f"{s.id} · {s.romaji} — nietypowe: {', '.join(bad)}")
    gen = compare_generator(tom2, generator)
    lines = ["# Potencjalne błędy", "",
             "Automatyczne podejrzenia do przejrzenia przez człowieka. Dane źródłowe nie zostały zmienione.", "",
             "## Import", ""] + ([f"- `{p['kind']}` {p['message']}" for p in problems] or
                                 ["Brak: każdy wiersz wczytany, a drugi parser PDF potwierdził słowa na każdej stronie."])
    lines += ["", f"## Zapis romaji i grupy czasowników w hasłach ({len(lint)})", ""] + [f"- {label(e)}: {m}" for e, m in lint]
    lines += ["", f"## Zdania z nietypowym romaji ({len(sentence_lint)})", ""] + [f"- {x}" for x in sentence_lint]
    if gen:
        lines += ["", "## Tom II: PDF a lista generatora z 9.10.2026", "",
                  f"Identycznych: {gen['identical']} z {gen['generatorCount']}. Różnice to zwykle poprawki wydania 2.", "",
                  f"### Tylko w PDF ({len(gen['onlyInPdf'])})", ""] + [f"- {r} — {p}" for r, p in gen["onlyInPdf"]]
        lines += ["", f"### Tylko na liście generatora ({len(gen['onlyInGenerator'])})", ""]
        lines += [f"- {r} — {p}" for r, p in gen["onlyInGenerator"]]
    (out / "POTENTIAL_ERRORS.md").write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")

    return {"tom1": len(tom1.entries), "tom2": len(tom2.entries), "countMismatches": mismatches,
            "importProblems": len(problems), "lint": len(lint), "sentenceLint": len(sentence_lint),
            "exactDuplicates": len(dup["exact"]), "sameRomaji": len(dup["sameRomaji"]),
            "samePolish": len(dup["samePolish"]),
            "generator": gen and {k: len(v) if isinstance(v, list) else v for k, v in gen.items()}}
