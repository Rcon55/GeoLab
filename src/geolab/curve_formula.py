"""Formulas that a person writes over curves of one log.

A formula is a text of lines ``name = expression``. A line sees the lines above it. Every other
name is an input that the caller gives. The text reaches nothing else: no files, network or code.
``curve_formula.ts`` is the same language; both run on ``tests/fixtures/curve_formula.json``.

A missing number stays missing. An operation without a finite real result gives a missing number
too, and never zero. Only ``limit`` keeps a value within bounds.

``mean(x)`` and the other functions of a bed read all samples of a bed by the rules of
``log_picking.take_reading`` and give this one value to every depth of the bed.
"""

from __future__ import annotations

import math
import re
from bisect import bisect_right
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field

from geolab.log_picking import take_reading

LANGUAGE_VERSION = "curve-formula-1"
MAX_TEXT = 20_000
MAX_LINES = 200
MAX_NESTING = 100
DEPTH = "depth"

MESSAGES = {
    "size": "The formula is longer than 20,000 characters or 200 lines.",
    "form": "Write the line as: name = expression.",
    "character": "This character has no meaning in a formula.",
    "number": "The number is too large.",
    "comma": "A comma separates values of a function. Write a decimal number with a point.",
    "end": "The line is not finished.",
    "unexpected": "An operator is missing before this place, or something is extra here.",
    "bracket": "A closing bracket is missing.",
    "function": "There is no function {name}.",
    "arguments": "The function {name} takes another number of values.",
    "call": "{name} is a function. Write its values in brackets.",
    "nesting": "Too many brackets inside each other.",
    "reserved": "The name {name} belongs to the language. Take another one.",
    "repeated": "There is already a line named {name}.",
    "later": "{name} is calculated in this line or below. Move its line up or take another name.",
    "broken": "The line {name} has a mistake.",
}


@dataclass(frozen=True)
class FormulaError:
    """A mistake with its place. Lines and columns start at one."""

    line: int
    column: int
    code: str
    name: str = ""

    def __str__(self) -> str:
        return (
            f"Line {self.line}, column {self.column}: {MESSAGES[self.code].format(name=self.name)}"
        )


@dataclass(frozen=True)
class FormulaLine:
    """A line without mistakes. ``inputs`` also holds what the lines above need for it."""

    name: str
    line: int
    steps: tuple[tuple, ...]
    inputs: tuple[str, ...]
    beds: bool = False
    """The line itself has a function of a bed."""


@dataclass(frozen=True)
class Formula:
    lines: tuple[FormulaLine, ...] = ()
    inputs: tuple[str, ...] = ()
    """Names that the caller has to give, in the order of their first use."""
    errors: tuple[FormulaError, ...] = ()


@dataclass(frozen=True)
class CurveValues:
    """Values of one line. ``None`` is a missing value."""

    name: str
    values: list[float | None] = field(default_factory=list)
    missing: int = 0
    """Depths where an input of the line has no value."""
    failed: int = 0
    """Depths where all inputs are known and the formula gives no value."""
    outside: int = 0
    """Depths without a value that lie in no bed, for lines that use functions of a bed."""


@dataclass(frozen=True)
class Beds:
    """Beds that the functions of a bed read. Bounds go down and do not overlap, in metres."""

    bounds: Sequence[tuple[float, float]]
    inset: float = 0.0
    """Samples closer to a boundary than this are not read."""
    moved: Mapping[str, Sequence[float]] = field(default_factory=dict)
    """Depths of inputs that a depth match has moved. Other inputs stand at the given depths."""


def _real(value: float) -> float:
    return value if isinstance(value, float) and math.isfinite(value) else math.nan


def _power(base: float, exponent: float) -> float:
    return base**exponent


def _limit(value: float, low: float, high: float) -> float:
    return min(high, max(low, value)) if low <= high else math.nan


# The names are words of the language. Counts are the fewest and the most values.
FUNCTIONS: dict[str, tuple[int, int, Callable[..., float]]] = {
    "sqrt": (1, 1, math.sqrt),
    "ln": (1, 1, math.log),
    "lg": (1, 1, math.log10),
    "exp": (1, 1, math.exp),
    "abs": (1, 1, abs),
    "min": (2, 20, min),
    "max": (2, 20, max),
    "limit": (3, 3, _limit),
    "if": (3, 3, lambda condition, yes, no: yes if condition else no),
}
OPERATORS: dict[str, tuple[int, Callable[[float, float], float]]] = {
    "or": (1, lambda a, b: float(a != 0 or b != 0)),
    "and": (2, lambda a, b: float(a != 0 and b != 0)),
    "<": (3, lambda a, b: float(a < b)),
    "<=": (3, lambda a, b: float(a <= b)),
    ">": (3, lambda a, b: float(a > b)),
    ">=": (3, lambda a, b: float(a >= b)),
    "==": (3, lambda a, b: float(a == b)),
    "+": (4, lambda a, b: a + b),
    "-": (4, lambda a, b: a - b),
    "*": (5, lambda a, b: a * b),
    "/": (5, lambda a, b: a / b),
    "^": (7, _power),
}
_UNARY = 6
# Functions of a bed and their ways to take a reading. Without brackets these words are free names.
BED_FUNCTIONS = {
    "mean": "mean",
    "median": "median",
    "geomean": "geometric",
    "low": "minimum",
    "high": "maximum",
}
RESERVED = frozenset({*FUNCTIONS, "and", "or", DEPTH})

_NAME = r"[A-Za-zА-Яа-яЁё_][0-9A-Za-zА-Яа-яЁё_]*"
_TOKEN = re.compile(
    rf"(?P<number>(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][+-]?[0-9]+)?)|(?P<word>{_NAME})"
    r"|(?P<sign><=|>=|==|[-+*/^<>(),−])"
)
_SPACE = " \t\r\u00a0"
_START = re.compile(rf"[{_SPACE}]*({_NAME})[{_SPACE}]*=(?!=)")


class _Mistake(Exception):
    def __init__(self, at: int, code: str, name: str = "") -> None:
        super().__init__(code)
        self.at, self.code, self.name = at, code, name


@dataclass(frozen=True)
class _Token:
    kind: str
    text: str
    at: int


def _tokens(text: str, start: int) -> list[_Token]:
    found, at = [], start
    while at < len(text):
        if text[at] in _SPACE:
            at += 1
            continue
        match = _TOKEN.match(text, at)
        if not match:
            raise _Mistake(at, "character")
        found.append(_Token(match.lastgroup or "", match.group().replace("−", "-"), at))
        at = match.end()
    return [*found, _Token("end", "", len(text))]


class _Parser:
    """Writes the steps of an expression in the order of calculation."""

    def __init__(self, tokens: list[_Token]) -> None:
        self.tokens, self.place, self.nesting = tokens, 0, 0
        self.steps: list[tuple] = []
        self.names: list[_Token] = []

    def _next(self) -> _Token:
        token = self.tokens[self.place]
        self.place += token.kind != "end"
        return token

    def whole(self) -> None:
        self._expression(0)
        self._after(self.tokens[self.place])

    @staticmethod
    def _after(token: _Token) -> None:
        if token.kind != "end":
            raise _Mistake(token.at, "comma" if token.text == "," else "unexpected")

    def _expression(self, least: int) -> None:
        self.nesting += 1
        if self.nesting > MAX_NESTING:
            raise _Mistake(self.tokens[self.place].at, "nesting")
        token = self._next()
        if token.text == "-":
            self._expression(_UNARY)
            self.steps.append(("negative",))
        else:
            self._operand(token)
        while (operator := OPERATORS.get(self.tokens[self.place].text)) and operator[0] >= least:
            sign = self._next().text
            # Only a power goes from the right: 2^3^2 is 2^9.
            self._expression(operator[0] if sign == "^" else operator[0] + 1)
            self.steps.append(("operator", sign))
        self.nesting -= 1

    def _close(self) -> None:
        token = self.tokens[self.place]
        if token.text == ")":
            self.place += 1
        elif token.kind == "end":
            raise _Mistake(token.at, "bracket")
        else:
            self._after(token)

    def _operand(self, token: _Token) -> None:
        if token.kind == "number":
            number = float(token.text)
            if not math.isfinite(number):
                raise _Mistake(token.at, "number")
            self.steps.append(("number", number))
        elif token.text == "(":
            self._expression(0)
            self._close()
        elif token.kind == "word" and token.text not in OPERATORS:
            self._word(token)
        else:
            raise _Mistake(token.at, "end" if token.kind == "end" else "unexpected")

    def _word(self, token: _Token) -> None:
        name = token.text
        called = self.tokens[self.place].text == "("
        bed = called and name in BED_FUNCTIONS
        if name not in FUNCTIONS and not bed:
            if called:
                raise _Mistake(token.at, "function", name)
            self.names.append(token)
            self.steps.append(("name", name))
            return
        if not called:
            raise _Mistake(token.at, "call", name)
        self.place += 1
        count = 0
        if self.tokens[self.place].text != ")":
            self._expression(0)
            count = 1
            while self.tokens[self.place].text == ",":
                self.place += 1
                self._expression(0)
                count += 1
        self._close()
        fewest, most = (1, 1) if bed else FUNCTIONS[name][:2]
        if not fewest <= count <= most:
            raise _Mistake(token.at, "arguments", name)
        self.steps.append(("bed", BED_FUNCTIONS[name]) if bed else ("function", name, count))


def read_formula(text: str) -> Formula:
    """Read a formula. Lines without mistakes stay usable next to broken ones."""
    rows = text.split("\n")
    if len(text) > MAX_TEXT or len(rows) > MAX_LINES:
        return Formula(errors=(FormulaError(1, 1, "size"),))
    found = []
    first: dict[str, int] = {}
    for number, row in enumerate(rows, 1):
        content = row.split("#", 1)[0].rstrip(_SPACE)
        if content.strip(_SPACE):
            start = _START.match(content)
            found.append((number, content, start))
            if start:
                first.setdefault(start[1], number)
    lines: dict[str, FormulaLine] = {}
    inputs: dict[str, None] = {}
    errors = []
    for number, content, start in found:
        try:
            if not start:
                raise _Mistake(len(content) - len(content.lstrip(_SPACE)), "form")
            name = start[1]
            if name in RESERVED:
                raise _Mistake(start.start(1), "reserved", name)
            if first[name] != number:
                raise _Mistake(start.start(1), "repeated", name)
            parser = _Parser(_tokens(content, start.end()))
            parser.whole()
            needed: dict[str, None] = {}
            for token in parser.names:
                used = token.text
                if used in lines:
                    needed.update(dict.fromkeys(lines[used].inputs))
                elif first.get(used, 0) >= number:
                    raise _Mistake(token.at, "later", used)
                elif used in first and used not in RESERVED:
                    raise _Mistake(token.at, "broken", used)
                elif used != DEPTH:
                    needed[used] = None
            lines[name] = FormulaLine(
                name,
                number,
                tuple(parser.steps),
                tuple(needed),
                any(step[0] == "bed" for step in parser.steps),
            )
            inputs.update(needed)
        except _Mistake as mistake:
            errors.append(FormulaError(number, mistake.at + 1, mistake.code, mistake.name))
    return Formula(tuple(lines.values()), tuple(inputs), tuple(errors))


def _apply(function: Callable[..., float], values: Sequence[float]) -> float:
    try:
        return _real(float(function(*values)))
    except (ValueError, ZeroDivisionError, OverflowError, TypeError):
        return math.nan


def _step(function: Callable[..., float], columns: list[list[float]]) -> list[float]:
    return [
        math.nan if any(map(math.isnan, row)) else _apply(function, row)
        for row in zip(*columns, strict=True)
    ]


def _choose(columns: list[list[float]]) -> list[float]:
    # The branch that is not taken may be missing.
    return [
        math.nan if math.isnan(condition) else yes if condition != 0 else no
        for condition, yes, no in zip(*columns, strict=True)
    ]


def _bed_places(places: Sequence[float], beds: Beds) -> list[int]:
    """Number of the bed of every depth, or -1. The top belongs to its bed."""
    tops = [top for top, _ in beds.bounds]
    found = []
    for depth in places:
        at = bisect_right(tops, depth) - 1
        found.append(at if at >= 0 and depth < beds.bounds[at][1] else -1)
    return found


def _common_places(
    line: FormulaLine, depths: Sequence[float], beds: Beds
) -> Sequence[float] | None:
    """Depths of all inputs of a line. None when they are moved differently."""
    found = [beds.moved.get(name, depths) for name in line.inputs] or [depths]
    return found[0] if all(list(item) == list(found[0]) for item in found[1:]) else None


def calculate_curves(
    formula: Formula,
    inputs: Mapping[str, Sequence[float | None]],
    depths: Sequence[float],
    beds: Beds | None = None,
) -> list[CurveValues]:
    """Calculate every line whose inputs are all given. All columns are as long as ``depths``.

    A line with a function of a bed is left out without ``beds``, and also when its inputs are
    moved differently: one depth of the file then means several depths of the section. Lines that
    use such a line are left out with it.
    """
    size = len(depths)
    known: dict[str, list[float]] = {DEPTH: [_real(float(value)) for value in depths]}
    for name in formula.inputs:
        if name in inputs:
            if len(inputs[name]) != size:
                raise ValueError(f"The input {name} has another number of depths.")
            known[name] = [
                math.nan if value is None else _real(float(value)) for value in inputs[name]
            ]
    if beds and any(len(places) != size for places in beds.moved.values()):
        raise ValueError("An input is moved to another number of depths.")
    given = set(known)
    beyond: dict[str, set[int]] = {}
    results = []
    for line in formula.lines:
        used = [step[1] for step in line.steps if step[0] == "name"]
        if not given.issuperset(line.inputs) or not all(name in known for name in used):
            continue
        outside = set().union(*(beyond.get(name, ()) for name in used))
        places, numbers = depths, []
        if line.beds:
            places = _common_places(line, depths, beds) if beds else None
            if places is None:
                continue
            numbers = _bed_places(places, beds)
            outside.update(index for index, number in enumerate(numbers) if number < 0)
        stack: list[list[float]] = []
        for step in line.steps:
            if step[0] == "number":
                stack.append([step[1]] * size)
            elif step[0] == "name":
                stack.append(known[step[1]])
            elif step[0] == "negative":
                stack.append([-value for value in stack.pop()])
            elif step[0] == "bed":
                values = stack.pop()
                readings = [
                    take_reading(places, values, top, base, beds.inset, step[1]).value
                    for top, base in beds.bounds
                ]
                stack.append(
                    [
                        math.nan if number < 0 or readings[number] is None else readings[number]
                        for number in numbers
                    ]
                )
            else:
                count = 2 if step[0] == "operator" else step[2]
                columns = stack[-count:]
                del stack[-count:]
                if step[1] == "if":
                    stack.append(_choose(columns))
                else:
                    table = OPERATORS if step[0] == "operator" else FUNCTIONS
                    stack.append(_step(table[step[1]][-1], columns))
        values = known[line.name] = stack.pop()
        beyond[line.name] = outside
        lost = [index for index, value in enumerate(values) if math.isnan(value)]
        empty = [index for index in lost if index not in outside]
        missing = sum(
            any(math.isnan(known[name][index]) for name in line.inputs) for index in empty
        )
        results.append(
            CurveValues(
                line.name,
                [None if math.isnan(value) else value for value in values],
                missing,
                len(empty) - missing,
                len(lost) - len(empty),
            )
        )
    return results
