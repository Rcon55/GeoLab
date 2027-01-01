import json
from math import log2, sqrt
from pathlib import Path

import pytest

from geolab.petrophysics.nmr_permeability import MILLIDARCY as MD
from geolab.petrophysics.nmr_permeability import run, sdr, shares_below, timur_coates

CASES = Path(__file__).parent / "fixtures" / "nmr_permeability_cases.json"
PARAMETERS = {"coefficient": 10, "m": 4, "n": 2}
SDR = {"coefficient": 4, "m": 4, "n": 2}


def curves(porosity, bound, **change):
    data = {"equation": "coates", "basis": "total", "parameters": PARAMETERS}
    return run({**data, "porosity": porosity, "bound": bound, **change})


def spectrum(columns, edges, basis="total", **change):
    given = {"columns": columns, "edges": edges, "cutoff": 32, **change}
    data = {"equation": "coates", "basis": basis, "parameters": PARAMETERS}
    return run({**data, "spectrum": given})


def test_reference_depth():
    # (20 / 10)^4 * (15 / 5)^2 = 16 * 9.
    assert timur_coates(0.20, 0.05) == pytest.approx(144 * MD)
    # A coefficient twice as large gives 16 times less.
    assert timur_coates(0.20, 0.05, 20) == pytest.approx(9 * MD)
    with pytest.raises(ValueError):
        timur_coates(0.2, 0.2)


def test_every_empty_depth_has_its_reason():
    result = curves(
        [0.2, None, 0.0, 1.0, 0.2, 0.2, 0.2, 0.2, 0.2],
        [0.05, 0.1, 0.1, 0.1, None, 0.0, -0.01, 0.2, 0.25],
    )
    assert result["permeability"] == [pytest.approx(144 * MD)] + [None] * 8
    assert result["excludedCounts"] == {
        "missing_porosity": 1, "wrong_porosity": 2, "missing_bound": 1, "bound_not_positive": 2,
        "no_free_fluid": 2,
    }  # fmt: skip
    assert result["used"] == 1
    # Nothing is cut: the fluids stay as they were given.
    assert result["free"][-1] == pytest.approx(-0.05)
    assert result["fluids"]["free"]["median"] == pytest.approx(0.15)


def test_cutoff_inside_a_bin_divides_it_by_logarithm():
    shares = shares_below([16, 32, 64, 128], 33)
    assert shares == [1, pytest.approx(log2(33 / 32)), 0]
    assert shares[1] == pytest.approx(0.044, abs=5e-4)
    assert shares_below([None, 0.5, 1, 2], 0.5) == [1, 0, 0]
    for outside in (0.4, 2.1):
        with pytest.raises(ValueError, match="inside the known"):
            shares_below([None, 0.5, 1, 2], outside)


def test_fluids_of_a_spectrum():
    # Bins end at 2, 8, 32 and 128 ms: 2 % of clay water, 3 % of capillary water, 15 % of free.
    columns, edges = [[0.02], [0.01], [0.02], [0.15]], [None, 2, 8, 32, 128]
    total = spectrum(columns, edges)
    assert (total["porosity"], total["bound"]) == ([pytest.approx(0.2)], [pytest.approx(0.05)])
    assert total["permeability"] == [pytest.approx(144 * MD)]
    assert (total["dividedBin"], total["dividedClayBin"]) == (None, None)
    effective = spectrum(columns, edges, "effective", clayCutoff=2)
    assert effective["bound"] == [pytest.approx(0.03)]
    assert effective["free"] == [pytest.approx(0.15)]
    # (18 / 10)^4 * (15 / 3)^2 = 10.4976 * 25.
    assert effective["permeability"] == [pytest.approx(262.44 * MD)]
    half = spectrum(columns, edges, "effective", cutoff=64, clayCutoff=4)
    assert (half["dividedBin"], half["dividedClayBin"]) == (3, 1)
    assert half["bound"] == [pytest.approx(0.01 / 2 + 0.02 + 0.15 / 2)]


def test_incomplete_and_negative_spectra_are_left_out():
    columns = [[0.05, None, -0.01], [0.15, 0.1, 0.1]]
    result = spectrum(columns, [8, 32, 128])
    assert result["excludedCounts"] == {"missing_spectrum": 1, "negative_amplitude": 1}
    assert result["porosity"][1:] == [None, None]


@pytest.mark.parametrize(
    "change",
    [
        {"edges": None}, {"edges": [1, 2]}, {"edges": [1, None, 64]}, {"edges": [4, 4, 64]},
        {"edges": ["a", 4, 64]}, {"edges": [0, 4, 64]}, {"cutoff": None}, {"cutoff": 129},
        {"columns": []}, {"columns": [[0.1], [0.1, 0.1]]},
    ],
)  # fmt: skip
def test_spectrum_without_known_times_is_refused(change):
    given = {"columns": [[0.05], [0.15]], "edges": [8, 32, 128], **change}
    with pytest.raises(ValueError):
        spectrum(given.pop("columns"), given.pop("edges"), **given)


def test_effective_porosity_needs_a_smaller_clay_cutoff():
    for clay in (None, 32, 40):
        with pytest.raises(ValueError, match="clay water"):
            spectrum([[0.05], [0.15]], [8, 32, 128], "effective", clayCutoff=clay)


@pytest.mark.parametrize(
    "change",
    [
        {"equation": "kozeny"}, {"basis": None}, {"parameters": {**PARAMETERS, "coefficient": 0}},
        {"parameters": {"coefficient": 10, "m": 4}}, {"porosity": []}, {"bound": [0.05, 0.05]},
        {"bound": [0.3]},
    ],
)  # fmt: skip
def test_incomplete_input_is_refused(change):
    with pytest.raises(ValueError):
        curves(**{"porosity": [0.2], "bound": [0.05], **change})


def test_fixture_matches():
    for case in json.loads(CASES.read_text())["cases"]:
        assert run(case["input"]) == case["result"]


def sdr_run(**data):
    return run({"equation": "sdr", "basis": "total", "parameters": SDR, **data})


def test_sdr_reference_depth_and_reasons():
    # 4 * 0.2^4 * 50^2 = 4 * 0.0016 * 2500.
    assert sdr(0.20, 50) == pytest.approx(16 * MD)
    result = sdr_run(porosity=[0.2, None, 1.2, 0.2, 0.2], relaxation=[50, 50, 50, None, 0])
    assert result["permeability"] == [pytest.approx(16 * MD)] + [None] * 4
    assert result["excludedCounts"] == {
        "missing_porosity": 1, "wrong_porosity": 1, "missing_relaxation": 1,
        "relaxation_not_positive": 1,
    }  # fmt: skip
    assert result["means"]["relaxation"]["median"] == 50


def test_mean_relaxation_of_a_spectrum():
    # Middles of the bins are 2, 8 and 32 ms. Equal amplitudes give 8 ms.
    edges = [1, 4, 16, 64]
    result = sdr_run(spectrum={"columns": [[0.05, 0.0], [0.05, 0.0], [0.05, 0.1]], "edges": edges})
    assert result["relaxation"] == [pytest.approx(8), pytest.approx(32)]
    assert result["porosity"] == [pytest.approx(0.15), pytest.approx(0.1)]
    assert result["permeability"][1] == pytest.approx(4 * 1e-4 * 1024 * MD)


def test_open_first_bin_needs_its_boundary():
    given = {"columns": [[0.1], [0.1]], "edges": [None, 4, 16]}
    with pytest.raises(ValueError, match="lower boundary"):
        sdr_run(spectrum=given)
    with pytest.raises(ValueError, match="less than"):
        sdr_run(spectrum={**given, "firstEdge": 4})
    assert sdr_run(spectrum={**given, "firstEdge": 1})["relaxation"] == [pytest.approx(sqrt(2 * 8))]


def test_an_empty_spectrum_has_no_mean():
    given = {"columns": [[0.0, 0.1, None], [0.0, 0.1, 0.1]], "edges": [1, 4, 16]}
    result = sdr_run(spectrum=given)
    assert result["relaxation"][0] is None
    assert result["excludedCounts"] == {"wrong_porosity": 1, "missing_spectrum": 1}
    with pytest.raises(ValueError, match="total porosity"):
        sdr_run(spectrum=given, basis="effective")
    with pytest.raises(ValueError, match="mean T2"):
        sdr_run(porosity=[0.2], relaxation=[None])


def fitted(samples, equation="coates", window=0.5, step=0.1, **change):
    """Fit a curve of 144 mD at even depths and 9 mD at odd ones, 1 m each."""
    count = round(12 / step)
    depths = [100 + index * step for index in range(count)]
    data = {"equation": equation, "basis": "total", "parameters": PARAMETERS, **change}
    porosity = [0.2 if int(index * step + 1e-9) % 2 == 0 else 0.1 for index in range(count)]
    second = {"bound": [value / 4 for value in porosity]}
    if equation == "sdr":
        second, data["parameters"] = {"relaxation": [50.0] * count}, SDR
    given = [{"depth": depth, "permeability": value} for depth, value in samples]
    core = {"depths": depths, "window": window, "samples": given}
    return run({**data, "porosity": porosity, **second, "core": core})


def centers(*values):
    return [(100.5 + index, value * MD) for index, value in enumerate(values)]


def test_coefficient_moves_the_curve_to_core():
    # Core is sixteen times more permeable, so C is twice as small: (20 / 5)^4 * 9 = 16 * 144.
    fit = fitted(centers(*[2304, 144] * 3))["fit"]
    assert [round(pair["calculated"] / MD) for pair in fit["pairs"]] == [144, 9] * 3
    assert fit["coefficient"] == pytest.approx(5)
    assert fit["scatter"] == pytest.approx(1)
    assert fit["correlation"] == pytest.approx(1)
    assert not fit["weak"]
    # The coefficient of SDR stands before the equation, so it grows by the same factor.
    sdr_fit = fitted(centers(*[16 * 2.5, 2.5] * 3), "sdr")["fit"]
    assert sdr_fit["coefficient"] == pytest.approx(4 * 2.5)


def test_applied_coefficient_fits_again_to_itself():
    samples = centers(300, 20, 100, 5, 900, 12, 200)
    first = fitted(samples)
    again = fitted(samples, parameters={**PARAMETERS, "coefficient": first["fit"]["coefficient"]})
    assert again["fit"]["coefficient"] == pytest.approx(first["fit"]["coefficient"])
    assert again["fit"]["scatter"] == pytest.approx(first["fit"]["scatter"])
    # The fit only tells. The curve of the first run is the one without core.
    assert first["permeability"][0] == pytest.approx(144 * MD)


def test_one_fractured_sample_does_not_move_the_coefficient():
    even = fitted(centers(*[144, 9] * 4))["fit"]
    cracked = fitted([*centers(*[144, 9] * 4), (108.5, 144e4 * MD)])["fit"]
    assert even["coefficient"] == pytest.approx(10)
    assert cracked["coefficient"] == pytest.approx(10)


def test_the_window_is_averaged_by_logarithms():
    # Half a metre on both sides of the boundary: five or six values of 144 and as many of 9 mD.
    pair = fitted([(101.0 - 0.05, 30 * MD)], window=1.0)["fit"]["pairs"][0]
    assert pair["depths"] == 10
    assert pair["calculated"] == pytest.approx(36 * MD)


def test_few_samples_give_no_coefficient():
    fit = fitted(centers(144, 9, 144, 9))["fit"]
    assert len(fit["pairs"]) == 4
    assert fit["coefficient"] is None and fit["scatter"] is None and fit["correlation"] is None
    assert not fit["weak"]


def test_one_plug_at_many_pressures_is_one_place():
    fit = fitted([(100.5, value * MD) for value in (150, 144, 140, 130, 120, 100)])["fit"]
    assert (len(fit["pairs"]), fit["places"], fit["coefficient"]) == (6, 1, None)


def test_unrelated_core_is_told():
    fit = fitted(centers(9, 144, 9, 144, 9, 144))["fit"]
    assert fit["correlation"] == pytest.approx(-1)
    assert fit["weak"]
    # Core that does not change cannot be related to anything.
    even = fitted(centers(*[50] * 6))["fit"]
    assert even["correlation"] is None and even["weak"]


def test_samples_without_a_pair_have_reasons():
    samples = [(99.0, MD), (100.5, 0.0), (100.5, None), (None, MD), (113.0, MD), (104.5, MD)]
    assert fitted(samples)["fit"]["excludedCounts"] == {
        "outside_interval": 2, "core_not_positive": 1, "missing_core": 2,
    }  # fmt: skip
    # A window narrower than the step of the log can hold no value at all.
    sparse = fitted([(104.5, MD)], window=0.2, step=1.0)["fit"]
    assert sparse["excludedCounts"] == {"nothing_calculated": 1}


def test_wrong_core_is_refused():
    with pytest.raises(ValueError, match="window"):
        fitted([(100, MD)], window=0)
    core = {"depths": [1], "window": 1, "samples": []}
    with pytest.raises(ValueError, match="depth"):
        curves([0.2, 0.2], [0.05, 0.05], core=core)
