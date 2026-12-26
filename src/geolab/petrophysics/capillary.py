"""Native contract for capillary observations and curve assembly."""

from collections import Counter, defaultdict
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, replace
from math import isfinite

from geolab.identity import local_measurement_ref, release_measurement_ref, release_source_ref
from geolab.units import CapillaryQuantity as Quantity
from geolab.units import capillary_factor

Scalar = str | int | float | bool | None
Row = Mapping[str, Scalar]


@dataclass(frozen=True)
class Segment:
    dataset: str
    version: str
    sample: str
    experiment: str
    branch: str | None = None
    cycle: int | None = None
    replicate: int = 0


@dataclass(frozen=True)
class Observation:
    segment: Segment
    series: str
    step: str
    index: int
    quantity: Quantity
    value: float | None
    unit: str
    original_value: Scalar
    original_unit: str | None
    locator: str | None = None
    condition: str | None = None
    quality: str | None = None
    phase: str | None = None
    basis: str | None = None
    pressure_phase_a: str | None = None
    pressure_phase_b: str | None = None
    pressure_convention: str | None = None
    method: str | None = None
    origin: str | None = None
    reason: str | None = None
    source_file: str | None = None
    measurement_ref: str | None = None


@dataclass(frozen=True)
class Diagnostic:
    code: str
    segment: Segment | None
    step: str | None
    locators: tuple[str, ...] = ()
    series: tuple[str, ...] = ()


@dataclass(frozen=True)
class Input:
    observations: tuple[Observation, ...]
    diagnostics: tuple[Diagnostic, ...]


@dataclass(frozen=True)
class LocalColumn:
    name: str
    unit: str | None
    series: str
    phase: str | None = None
    basis: str | None = None
    pressure_phase_a: str | None = None
    pressure_phase_b: str | None = None
    pressure_convention: str | None = None
    method: str | None = None
    origin: str | None = None
    field_ref: str | None = None


@dataclass(frozen=True)
class CurveStep:
    step: str
    index: int | None
    pressure: Observation | None
    saturation: Observation | None
    reason: str | None


@dataclass(frozen=True)
class Curve:
    segment: Segment
    pressure_series: str
    saturation_series: str
    steps: tuple[CurveStep, ...]


@dataclass(frozen=True)
class Assembly:
    curves: tuple[Curve, ...]
    diagnostics: tuple[Diagnostic, ...]


def _text(value: Scalar) -> str | None:
    return value if isinstance(value, str) and value.strip() else None


def _index(value: Scalar) -> int | None:
    return value if type(value) is int and 0 <= value < 2**53 else None


def _diagnostic(
    code: str, segment: Segment | None, step: str | None, rows: Iterable[Observation]
) -> Diagnostic:
    rows = tuple(rows)
    return Diagnostic(
        code,
        segment,
        step,
        tuple(sorted({row.locator for row in rows if row.locator is not None})),
        tuple(sorted({row.series for row in rows})),
    )


def _observation(
    segment: Segment,
    step: str,
    index: int,
    quantity: Quantity,
    column: LocalColumn,
    row: Row,
    locator: str | None,
    *,
    release: bool = False,
) -> Observation:
    raw = row.get(column.name)
    factor = capillary_factor(quantity, column.unit)
    # Tabular parsers supply numeric cells. Interpret neither text nor boolean as a number.
    value = None
    if factor is not None and type(raw) in (int, float):
        try:
            scaled = raw * factor
            if isfinite(scaled):
                value = scaled
        except OverflowError:
            pass
    reason = (
        "unsupported_unit"
        if factor is None
        else "missing_axis"
        if raw is None and not release
        else "invalid_value"
        if value is None
        else None
    )
    source_row = _text(row.get("row_ref"))
    identity = (
        release_measurement_ref(
            release_source_ref(segment.dataset, segment.version), segment.experiment,
            column.series, step, segment.replicate,
        )
        if release
        else local_measurement_ref(source_row, column.field_ref)
        if source_row and column.field_ref
        else None
    )
    return Observation(
        segment,
        column.series,
        step,
        index,
        quantity,
        value,
        "Pa" if quantity == "capillary_pressure" else "1",
        row.get("original_value", raw) if release else raw,
        (_text(row.get("original_unit")) or column.unit) if release else column.unit,
        locator,
        _text(row.get("effective_condition_set_id")),
        _text(row.get("quality_flag")),
        column.phase,
        column.basis,
        column.pressure_phase_a,
        column.pressure_phase_b,
        column.pressure_convention,
        column.method,
        column.origin,
        reason,
        _text(row.get("source_file_id")),
        identity,
    )


def adapt_local(
    rows: Iterable[Row],
    segment: Segment,
    *,
    pressure: LocalColumn,
    saturation: LocalColumn,
) -> Input:
    """Map parsed local rows with explicit step IDs, indices, units and source identity."""
    if (
        not all(
            _text(value)
            for value in (
                segment.dataset,
                segment.version,
                segment.sample,
                segment.experiment,
                pressure.name,
                pressure.series,
                saturation.name,
                saturation.series,
            )
        )
        or pressure.name == saturation.name
        or pressure.series == saturation.series
        or _index(segment.replicate) is None
        or (segment.cycle is not None and _index(segment.cycle) is None)
    ):
        return Input((), (Diagnostic("invalid_mapping", segment, None),))

    unsupported_units = tuple(
        Diagnostic("unsupported_unit", segment, None, series=(column.series,))
        for quantity, column in (("capillary_pressure", pressure), ("saturation", saturation))
        if capillary_factor(quantity, column.unit) is None
    )
    if unsupported_units:
        return Input((), unsupported_units)

    observations = []
    diagnostics = []
    for row in rows:
        step, index = _text(row.get("step_id")), _index(row.get("step_index"))
        locator = _text(row.get("source_locator"))
        if step is None or index is None:
            diagnostics.append(
                Diagnostic("invalid_step", segment, step, (locator,) if locator else ())
            )
            continue
        for quantity, column in (("capillary_pressure", pressure), ("saturation", saturation)):
            observations.append(_observation(segment, step, index, quantity, column, row, locator))
    return Input(tuple(observations), tuple(diagnostics))


def adapt_release(rows: Iterable[Row]) -> Input:
    """Adapt already-loaded release observations without querying a data source."""
    observations = []
    diagnostics = []
    for row in rows:
        quantity = row.get("property_code")
        if quantity not in ("capillary_pressure", "saturation"):
            continue
        dataset = _text(row.get("dataset_id"))
        version = _text(row.get("version"))
        sample = _text(row.get("sample_id"))
        experiment = _text(row.get("experiment_id"))
        step = _text(row.get("step_id"))
        series = _text(row.get("series_id"))
        replicate = _index(row.get("replicate_index"))
        cycle = _index(row.get("cycle_index"))
        index = _index(row.get("step_index"))
        locator = _text(row.get("source_locator"))
        if (
            not all((dataset, version, sample, experiment, step, series))
            or replicate is None
            or index is None
            or (row.get("cycle_index") is not None and cycle is None)
        ):
            diagnostics.append(
                Diagnostic(
                    "invalid_identity",
                    None,
                    step,
                    (locator,) if locator else (),
                    (series,) if series else (),
                )
            )
            continue
        segment = Segment(
            dataset, version, sample, experiment, _text(row.get("branch")), cycle, replicate
        )
        column = LocalColumn(
            "value",
            _text(row.get("unit_code")),
            series,
            _text(row.get("phase")),
            _text(row.get("saturation_basis")),
            _text(row.get("pressure_phase_a")),
            _text(row.get("pressure_phase_b")),
            _text(row.get("pressure_convention")),
            _text(row.get("method_code")),
            _text(row.get("origin")),
        )
        observations.append(
            _observation(segment, step, index, quantity, column, row, locator, release=True)
        )
    counts = Counter(observation.measurement_ref for observation in observations)
    sample_groups = defaultdict(set)
    for observation in observations:
        segment = observation.segment
        sample_groups[(segment.dataset, segment.version, segment.experiment)].add(segment.sample)
    validated = []
    for observation in observations:
        segment = observation.segment
        if len(sample_groups[(segment.dataset, segment.version, segment.experiment)]) > 1:
            observation = replace(observation, reason="invalid_experiment_identity", measurement_ref=None)
        elif counts[observation.measurement_ref] > 1:
            observation = replace(observation, reason="duplicate_measurement_identity", measurement_ref=None)
        validated.append(observation)
    return Input(tuple(validated), tuple(diagnostics))


def _segment_key(segment: Segment) -> tuple:
    return (
        segment.dataset,
        segment.version,
        segment.sample,
        segment.experiment,
        segment.branch or "",
        -1 if segment.cycle is None else segment.cycle,
        segment.replicate,
    )


def _pair_step(rows: list[Observation], accepted_only: bool, duplicate_index: bool) -> CurveStep:
    pressure = [row for row in rows if row.quantity == "capillary_pressure"]
    saturation = [row for row in rows if row.quantity == "saturation"]
    p = pressure[0] if len(pressure) == 1 else None
    s = saturation[0] if len(saturation) == 1 else None
    indices = {row.index for row in rows}
    index = rows[0].index if len(indices) == 1 else None
    allowed = ("accepted",) if accepted_only else ("accepted", "unreviewed")
    reason = None
    if len(pressure) > 1 or len(saturation) > 1 or index is None or duplicate_index:
        reason = "ambiguous_step"
    elif p is None or s is None or "missing_axis" in (p.reason, s.reason):
        reason = "missing_axis"
    elif p.quality not in allowed or s.quality not in allowed:
        reason = "quality_excluded"
    elif p.reason or s.reason:
        reason = p.reason or s.reason
    elif p.condition != s.condition:
        reason = "condition_mismatch"
    return CurveStep(rows[0].step, index, p, s, reason)


def assemble_curves(
    source: Input,
    *,
    selected_series: Mapping[Segment, tuple[str, str]] | None = None,
    accepted_only: bool = False,
) -> Assembly:
    """Return compatibility curves and separate diagnostics for scientific review."""
    groups: dict[Segment, list[Observation]] = defaultdict(list)
    curves = []
    diagnostics = list(source.diagnostics)
    for row in source.observations:
        groups[row.segment].append(row)
    for segment in sorted(groups, key=_segment_key):
        rows = groups[segment]
        p_series = {row.series for row in rows if row.quantity == "capillary_pressure"}
        s_series = {row.series for row in rows if row.quantity == "saturation"}
        selected = selected_series.get(segment) if selected_series else None
        if selected is not None:
            pressure, saturation = selected
            if pressure not in p_series or saturation not in s_series or pressure == saturation:
                diagnostics.append(_diagnostic("invalid_series_selection", segment, None, rows))
                continue
            rows = [
                row
                for row in rows
                if row.series == (pressure if row.quantity == "capillary_pressure" else saturation)
            ]
        elif len(p_series) > 1 or len(s_series) > 1 or p_series & s_series:
            diagnostics.append(_diagnostic("ambiguous_series", segment, None, rows))
            continue
        else:
            pressure = next(iter(p_series), "")
            saturation = next(iter(s_series), "")

        steps: dict[str, list[Observation]] = defaultdict(list)
        by_index: dict[int, set[str]] = defaultdict(set)
        for row in rows:
            steps[row.step].append(row)
            by_index[row.index].add(row.step)
        points = []
        for step, observations in sorted(
            steps.items(), key=lambda item: (min(row.index for row in item[1]), item[0])
        ):
            point = _pair_step(
                observations,
                accepted_only,
                any(len(by_index[row.index]) > 1 for row in observations),
            )
            points.append(point)
            codes = {row.reason for row in observations if row.reason}
            if point.reason:
                codes.add(point.reason)
            if any(
                row.quantity == "saturation" and row.value is not None and not 0 <= row.value <= 1
                for row in observations
            ):
                codes.add("saturation_range")
            for code in sorted(codes):
                diagnostics.append(_diagnostic(code, segment, step, observations))
        if any(len(step_ids) > 1 for step_ids in by_index.values()):
            continue
        if sum(point.reason is None for point in points) < 2:
            diagnostics.append(_diagnostic("insufficient_pairs", segment, None, rows))
        else:
            curves.append(Curve(segment, pressure, saturation, tuple(points)))
    diagnostics.sort(
        key=lambda item: (
            () if item.segment is None else _segment_key(item.segment),
            item.step or "",
            item.code,
            item.locators,
            item.series,
        )
    )
    return Assembly(tuple(curves), tuple(diagnostics))
