"""Recognition of delimited tables and quantity hints from their headers.

Reference twin of ``table_import.ts``. Shared examples: ``tests/fixtures/table_import.json``.
"""

import codecs
import json
import re
import unicodedata
from importlib.resources import files

from geolab.table_query import parse_number

DELIMITERS = (",", ";", "\t")
_CODECS = {
    "utf-8": "utf-8",
    "windows-1251": "cp1251",
    "windows-1252": "cp1252",
    "utf-16le": "utf-16-le",
    "utf-16be": "utf-16-be",
}
_DICTIONARY = json.loads(
    files("geolab.units").joinpath("headers-v1.json").read_text(encoding="utf-8")
)


class TableImportError(ValueError):
    """A strict reading failed. ``problem`` is stable; the message is for logs."""

    def __init__(self, code: str, record: int | None = None, columns: int = 0):
        super().__init__(code if record is None else f"{code} at record {record}")
        self.problem = {"code": code} if record is None else {"code": code, "record": record}
        self.columns = columns


def parse_delimited(text: str, delimiter: str, minimum_columns: int = 1) -> dict:
    """Read strict delimited text; the first record fixes the number of columns."""
    if delimiter not in DELIMITERS:
        raise ValueError("Invalid separator.")
    text = text.removeprefix("\ufeff")
    headers: list[str] | None = None
    rows: list[list[str]] = []
    row: list[str] = []
    field: list[str] = []
    state = "plain"
    cells = 0

    def fail(code, record=None):
        raise TableImportError(code, record, len(headers or row))

    def current():
        return len(rows) + (2 if headers else 1)

    def push_field():
        nonlocal state, cells
        row.append("".join(field))
        field.clear()
        state = "plain"
        cells += 1
        if len(row) > 200 or cells > 1_000_000:
            fail("columns")

    def push_record():
        nonlocal headers, row
        push_field()
        record, row = row, []
        if record == [""]:
            return
        if headers is None:
            headers = [name.strip() for name in record]
            if len(headers) < minimum_columns:
                fail("single")
            if not all(headers) or len(set(headers)) != len(headers):
                fail("headers")
            return
        if len(record) != len(headers):
            fail("width", len(rows) + 1)
        if len(rows) == 50_000:
            fail("rows")
        rows.append(record)

    index = 0
    while index < len(text):
        char = text[index]
        following = text[index + 1 : index + 2]
        if state == "quoted":
            if char != '"':
                field.append(char)
            elif following == '"':
                field.append('"')
                index += 1
            else:
                state = "closed"
        elif char == delimiter:
            push_field()
        elif char in "\r\n":
            if char == "\r" and following == "\n":
                index += 1
            push_record()
        elif state == "closed":
            fail("after-quote", current())
        elif char == '"':
            if field:
                fail("quote", current())
            state = "quoted"
        else:
            field.append(char)
        index += 1
    if state == "quoted":
        fail("unclosed", current())
    if row or field or state == "closed":
        push_record()
    if headers is None or not rows:
        fail("empty")
    return {"headers": headers, "rows": rows}


def _decode(data: bytes, encoding: str) -> str:
    codec = _CODECS[encoding]
    if codec.startswith("cp"):
        # Browsers map undefined bytes of these code pages to control characters.
        table = [bytes([byte]).decode(codec, "ignore") or chr(byte) for byte in range(256)]
        return "".join(table[byte] for byte in data)
    return data.decode(codec).removeprefix("\ufeff")


_UNREADABLE = re.compile("[\x00-\x08\x0e-\x1f\x7f-\x9f]")


def decode_text(data: bytes, choice: str | None = None) -> tuple[str | None, str, bool]:
    """Return encoding, text and whether the encoding is an assumption."""
    if choice:
        try:
            return choice, _decode(data, choice), False
        except UnicodeDecodeError as error:
            raise TableImportError("encoding") from error
    for encoding, mark in (("utf-16le", codecs.BOM_UTF16_LE), ("utf-16be", codecs.BOM_UTF16_BE)):
        if data.startswith(mark):
            return decode_text(data, encoding)
    try:
        text = _decode(data, "utf-8")
        return (None if _UNREADABLE.search(text) else "utf-8"), text, False
    except UnicodeDecodeError:
        text = _decode(data, "windows-1251")
        plausible = re.search("[А-яЁё]", text) and not _UNREADABLE.search(text)
        return ("windows-1251" if plausible else None), text, True


def recognize_decimal(table: dict) -> dict:
    """Use only cells that are numbers under exactly one decimal sign."""
    dot = comma = None
    decisive = False
    for row in table["rows"]:
        for raw in row:
            if "." not in raw and "," not in raw:
                continue
            with_dot = parse_number(raw, ".") is not None
            if with_dot == (parse_number(raw, ",") is not None):
                continue
            value = raw.strip()
            if with_dot:
                dot = dot or value
            else:
                comma = comma or value
                if not re.fullmatch(r"[+-]?[1-9][0-9]{0,2},[0-9]{3}", value):
                    decisive = True
    decimal = "." if comma is None else "," if dot is None and decisive else None
    return {"decimal": decimal, "dot": dot, "comma": comma}


def recognize_table(data: bytes, choice: dict | None = None) -> dict:
    """Read a table strictly under every format and report what the user must choose."""
    choice = choice or {}
    result = {
        "encoding": None, "assumed": False, "needs": None, "readings": [], "problem": None,
        "delimiter": None, "table": None, "decimal": None, "dot": None, "comma": None,
    }
    try:
        encoding, text, assumed = decode_text(data, choice.get("encoding"))
    except TableImportError as error:
        return result | {"encoding": choice.get("encoding"), "problem": error.problem}
    result |= {"encoding": encoding, "assumed": assumed}
    if encoding is None:
        return result | {"needs": "encoding"}

    chosen = choice.get("delimiter")
    failures = []
    for delimiter in (chosen,) if chosen else DELIMITERS:
        try:
            table = parse_delimited(text, delimiter, 1 if chosen else 2)
            result["readings"].append({"delimiter": delimiter, "table": table})
        except TableImportError as error:
            failures.append((error.columns, error.problem | {"delimiter": delimiter}))
    if not result["readings"]:
        # The most useful failure is the reading that found the most columns.
        columns, problem = max(failures, key=lambda failure: failure[0])
        if chosen or columns != 1:
            return result | {"problem": problem}
        return result | {"needs": "delimiter", "problem": {"code": "single"}}
    if len(result["readings"]) > 1:
        return result | {"needs": "delimiter"}
    result |= result["readings"][0]
    result |= recognize_decimal(result["table"])
    result["decimal"] = choice.get("decimal") or result["decimal"]
    return result | {"needs": None if result["decimal"] else "decimal"}


_SPELLINGS = {
    spelling
    for entry in _DICTIONARY["quantities"].values()
    for spellings in entry["units"].values()
    for spelling in spellings
} | set(_DICTIONARY["ambiguousUnits"])
_SUFFIXES = sorted(_SPELLINGS, key=len, reverse=True)


def _normalize_name(name: str) -> str:
    return re.sub(r"[\W_]+", " ", name.lower().replace("ё", "е")).strip()


def _split_header(header: str) -> tuple[str, str | None]:
    text = re.sub(r"\s+", " ", unicodedata.normalize("NFKC", header).strip())
    written = re.fullmatch(r"(.+?) ?[(\[] ?([^()\[\]]+?) ?[)\]]", text) or re.fullmatch(
        r"(.+), ?([^,]+)", text
    )
    if written:
        return (written[1], written[2]) if written[2] in _SPELLINGS else (text, None)
    for unit in _SUFFIXES:
        name = text.removesuffix(unit)
        if name != text and re.search(r"[^ _-].*[ _-]$", name):
            return name, unit
    return text, None


def suggest_quantity(header: str) -> dict | None:
    """Match a header exactly; a short symbol counts only with a compatible unit."""
    written, spelling = _split_header(header)
    name = _normalize_name(written)
    for quantity, entry in _DICTIONARY["quantities"].items():
        unit = next((key for key, known in entry["units"].items() if spelling in known), "")
        if name in entry["names"] or (unit and name in entry["symbols"]):
            return {"quantity": quantity, "unit": unit}
    return None
