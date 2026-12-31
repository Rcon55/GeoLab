import json
import math
from pathlib import Path

import pytest

from geolab.log_spectra import (
    SpectrumError,
    bin_decades,
    build_spectrum,
    compare_porosity,
    first_decrease,
    spectrum_at,
    suggest_spectra,
)
from geolab.well_logs import parse_las

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures/log_spectra.json").read_text(encoding="utf-8")
)
LOGS = parse_las(FIXTURE["las"])


def named(cases):
    return [pytest.param(case, id=case["name"]) for case in cases]


def test_suggests_only_consecutive_columns_with_one_unit():
    found = [[name, list(positions)] for name, positions in suggest_spectra(LOGS)]
    assert found == FIXTURE["suggestions"]


def test_reports_how_columns_relate_to_porosity():
    for case in FIXTURE["decreases"]:
        assert first_decrease(LOGS, case["positions"]) == case["depthM"]
    for case in FIXTURE["comparisons"]:
        found = compare_porosity(LOGS, case["positions"], case["porosity"])
        assert found.depths == case["depths"]
        assert [found.last.median, found.last.max] == case["last"]
        assert [found.sum.median, found.sum.max] == case["sum"]
    with pytest.raises(SpectrumError) as error:
        compare_porosity(LOGS, [5, 6, 7], 14)
    assert error.value.code == "units"


@pytest.mark.parametrize("case", named(FIXTURE["spectra"]))
def test_reads_spectra(case):
    spectrum = build_spectrum(LOGS, "S", case["positions"], case["kind"], case["edgesMs"], 4)
    assert spectrum.unit == "PU"
    assert [spectrum_at(LOGS, spectrum, row) for row in range(4)] == case["rows"]
    decades = [None if math.isnan(value) else value for value in bin_decades(spectrum)]
    assert decades == [None if v is None else pytest.approx(v) for v in case["decades"]]


@pytest.mark.parametrize("case", named(FIXTURE["problems"]))
def test_refuses_what_would_mislead(case):
    with pytest.raises(SpectrumError) as error:
        build_spectrum(LOGS, "S", case["positions"], case["kind"], case["edgesMs"])
    assert (error.value.code, error.value.depth_m) == (case["code"], case["depthM"])
