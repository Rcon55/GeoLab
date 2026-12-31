"""The fixtures repeat the source layout with invented numbers. No source value is copied."""

import hashlib
import json
from zipfile import ZipFile

import pytest

from geolab.ingest import harvey
from geolab.ingest.harvey import CORELAB, GEOTECH, MANIFEST, HarveyBuildError, _Builder
from geolab.ingest.las import LasError, inventory


@pytest.fixture
def build():
    return _Builder(MANIFEST)


def results(build, **match):
    return [
        row for row in build.rows["results"] if all(row[key] == value for key, value in match.items())
    ]


# Sources


def manifest_for(folder, content=b"data"):
    path = folder / "1.zip"
    with ZipFile(path, "w") as archive:
        archive.writestr("table.xlsx", content)
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    return {"documents": [{"file_name": "1.zip", "sha256": digest, "url": "https://example.org/1",
                           "members": {"table": "table.xlsx"}}]}  # fmt: skip


def test_reads_only_pinned_files(tmp_path):
    manifest = manifest_for(tmp_path)
    assert harvey.open_sources(tmp_path, manifest) == {"table": b"data"}
    (tmp_path / "1.zip").write_bytes(b"changed")
    with pytest.raises(HarveyBuildError, match=r"1\.zip differs"):
        harvey.open_sources(tmp_path, manifest)
    (tmp_path / "1.zip").unlink()
    with pytest.raises(HarveyBuildError, match=r"1\.zip is missing.*https://example\.org/1"):
        harvey.open_sources(tmp_path, manifest)


def test_changed_source_creates_no_output(tmp_path, capsys):
    for document in MANIFEST["documents"]:
        (tmp_path / document["file_name"]).write_bytes(b"other")
    assert harvey.main([str(tmp_path), "--out", str(tmp_path / "out")]) == 1
    assert "differs from the reviewed file" in capsys.readouterr().err
    assert not (tmp_path / "out").exists()


def test_manifest_blocks_publication():
    assert MANIFEST["rights"]["publication_allowed"] is False
    keys = [key for item in MANIFEST["documents"] for key in item["members"]]
    assert len(keys) == len(set(keys))
    for item in MANIFEST["documents"]:
        assert len(item["sha256"]) == 64
        assert item["url"].endswith(str(item["document_id"]))
        assert item["publication_allowed"] is False


# Plugs

HARVEY1 = {
    "B5": "Harvey-1", "A10": "Plug ID", "B11": "(m)", "C10": "Grain Density", "C11": "(g/cc)",
    "D10": "Porosity 800", "D11": "(%)", "E10": "Permeability 800", "E11": "(mD)",
    "F10": "Porosity 4300", "F11": "(%)", "G10": "Permeability 4300", "G11": "(mD)",
}  # fmt: skip


def test_two_stresses_stay_separate(build):
    row = {"A12": "3H", "B12": 100.5, "C12": 2.6, "D12": 20, "E12": 10, "F12": 19, "G12": 9}
    harvey.harvey1_plugs(build, {"Core": HARVEY1 | row})
    permeability = results(build, property_code="apparent_permeability")
    assert [item["original_value"] for item in permeability] == ["10", "9"]
    assert permeability[0]["value"] == pytest.approx(9.869233e-15)
    assert not results(build, property_code="absolute_permeability")
    stress = {item["experiment_id"]: item["value"] for item in build.rows["conditions"]}
    assert [stress[item["experiment_id"]] for item in permeability] == pytest.approx(
        [800 * 6894.757293168, 4300 * 6894.757293168]
    )


def test_missing_and_limit_values_are_counted(build):
    row = {"A12": "3H", "B12": 100.5, "C12": 2.6, "D12": 2, "E12": "<0.01", "F12": "nd", "G12": "nd"}
    harvey.harvey1_plugs(build, {"Core": HARVEY1 | row})
    assert not results(build, property_code="apparent_permeability")
    assert len(results(build, property_code="porosity")) == 1
    assert build.missing["h1-plugs:apparent_permeability:below_limit"] == 1
    assert build.missing["h1-plugs:porosity:not_reported"] == 1


def test_unexpected_unit_stops_the_build(build):
    with pytest.raises(HarveyBuildError, match="E11"):
        harvey.harvey1_plugs(build, {"Core": HARVEY1 | {"E11": "(D)"}})


CORE = {
    "A8": "Well: Harvey-3", "A12": "SAMPLE", "B13": "DEPTH", "B14": "(m)",
    "C11": "CONFINING STRESS (800psi)", "F11": "CONFINING STRESS (1250psi)", "C13": "Kinf",
    "C14": "(md)", "D13": "Kair", "E13": "POROSITY", "E14": "(%)", "F13": "Kinf", "G13": "Kair",
    "H13": "POROSITY", "H14": "(%)", "I14": "(md)", "J13": "DENSITY", "J14": "(g/cc)",
}  # fmt: skip


def core_sheets(**cells):
    brine = {"A12": "Eneabba ", "B12": "PSH5", "C12": 50.0, "D12": "No flow", "E12": "no injection",
             "A13": "Eneabba ", "B13": "PSH6", "C13": 51.0, "D13": 0.02, "E13": 35}  # fmt: skip
    return {"H3 - kphi Yalgorup": CORE | cells, "H3 - kphi Wonnerup": CORE,
            "H3 - Kw brine & CO2": brine}  # fmt: skip


def test_gas_permeabilities_keep_their_meaning(build):
    sheets = core_sheets(A17=1, B17=100, C17=" -", D17=" -", E17=20, F17=5, G17=4, H17=19, J17=2.6)
    harvey.corelab_plugs(build, sheets, "h3-plugs", "Harvey-3", "PRP")
    (kinf,) = results(build, property_code="absolute_permeability")
    (kair,) = results(build, property_code="apparent_permeability")
    assert kinf["method_code"] == "klinkenberg_extrapolation"
    # Gas slippage can only raise the reading, so the pair is doubtful but stays as reported.
    assert {kinf["quality_flag"], kair["quality_flag"]} == {"suspect"}
    assert build.issues[0]["issue"] == "gas_permeability_below_klinkenberg"


def test_no_flow_is_not_zero(build):
    harvey.corelab_plugs(build, core_sheets(), "h3-plugs", "Harvey-3", "PRP")
    (brine,) = results(build, property_code="effective_permeability")
    assert brine["sample_id"].endswith(":PSH6")
    assert brine["phase"] == "water"
    assert build.missing["h3-plugs:effective_permeability:no_flow"] == 1


# Sample identity


def test_programs_do_not_share_samples(build):
    names = {
        build.sample(program, "Harvey-1", number, 100.0, "f", "l")
        for program, number in ((GEOTECH, "9H"), (CORELAB, "9"), (CORELAB, "9A"))
    }
    assert len(names) == 3
    links = harvey._links(list(build.samples.values()))
    assert len(links) == 2


def test_one_program_spells_a_plug_differently(build):
    assert build.sample(GEOTECH, "Harvey-1", "9H", 100, "f", "l") == build.sample(
        GEOTECH, "Harvey-1", "H1_009", 100, "f", "l"
    )
    assert build.sample(CORELAB, "Harvey-4", "PSH#1", 5, "f", "l") == build.sample(
        CORELAB, "Harvey-4", "PSH 1", 5, "f", "l"
    )


def test_conflicting_depth_is_not_merged(build):
    first = build.sample(CORELAB, "Harvey-3", 7, 1355.5, "f", "l")
    second = build.sample(CORELAB, "Harvey-3", 7, 1335.5, "f", "l")
    assert first != second
    assert build.issues[0]["depths"] == [1355.5, 1335.5]


# Relative permeability

STEADY = """Net Confining Stress:  1700 psi     Temperature:  50.0°C
Sample Number: 5
Sample Depth, meters: 200.00
Well: DMP Harvey-3 Porosity, fraction: 0.200
Specific Permeability to Brine, md: 4.00
fraction Vp Ratio fraction fraction fCO2
CO2 Displacing Brine
0.000  - - 1.00 -
0.100 0.1 0.01 0.30 0.1
0.200 0.1 0.02 0.20 0.2
0.300 0.1 0.03 0.10 0.3
0.400 0.1 0.04 0.05 0.4
0.450 0.1 0.05 0.01 0.5
0.500 - 0.10 - 1.00
Brine Displacing CO2
0.500 - 0.10 - 1.00
0.450 0.1 0.05 0.01 0.5
0.400 0.1 0.04 0.02 0.4
0.350 0.1 0.03 0.03 0.3
0.300 0.1 0.02 0.04 0.2
0.250 0.1 0.01 0.05 0.1
0.200 - - 0.06 -
* Relative to the Specific Permeability to Brine"""
END = """{phases}
Number meters
Well : DMP Harvey-3
6 300.00 48.0 2000 35.0 0.234 1.00 {row3}
7 301.00 48.0 2000 35.0 0.234 1.00 {row3}
Well : DMP Harvey-4
8 302.00 48.0 2000 35.0 0.234 1.00 {row3}
9 303.00 48.0 2000 35.0 0.234 1.00 {row3}
Unsteady State Method Terminal Conditions"""


def end_pages():
    drain = END.format(
        phases="to CO2 to CO2*,", row3="10.0 0.500 2.00 0.200 0.500 0.500"
    )
    imbibe = END.format(
        phases="to CO2, fraction to Brine, to Brine*,", row3="2.00 0.300 3.00 0.300 0.200 0.400"
    )
    return [drain, imbibe]


def test_displacement_directions_are_separate_branches(build):
    harvey.relative_permeability_2016(build, [STEADY, *end_pages()])
    steady = [r for r in build.rows["results"] if r["experiment_id"].endswith(":5:steady-state")]
    gas = [r for r in steady if r["series_id"] == "kr_supercritical"]
    water = [r for r in steady if r["series_id"] == "kr_water"]
    # A dash is a gap: gas is absent at the first step and water at the last one of drainage.
    assert [r["step_index"] for r in gas if r["branch"] == "drainage"] == [1, 2, 3, 4, 5, 6]
    assert [r["step_index"] for r in water if r["branch"] == "drainage"] == [0, 1, 2, 3, 4, 5]
    assert [r["step_index"] for r in gas if r["branch"] == "imbibition"] == [7, 8, 9, 10, 11, 12]
    saturation = [r for r in steady if r["property_code"] == "saturation"]
    assert len(saturation) == 14
    assert {r["phase"] for r in saturation} == {"supercritical"}
    brine = results(build, experiment_id="harvey-3:corelab-2016:5:brine-before-steady")
    assert brine[0]["original_value"] == "4.00"


def test_end_points_keep_reported_saturation_phase(build):
    harvey.relative_permeability_2016(build, [STEADY, *end_pages()])
    rows = [r for r in build.rows["results"] if r["experiment_id"].endswith(":8:unsteady-state")]
    assert len(rows) == 6
    phases = {(r["branch"], r["phase"]) for r in rows if r["property_code"] == "saturation"}
    assert phases == {("drainage", "water"), ("imbibition", "supercritical")}
    assert not build.issues


def test_reversed_saturation_stops_the_build(build):
    pages = [STEADY.replace("0.200 0.1 0.02 0.20", "0.050 0.1 0.02 0.20"), *end_pages()]
    with pytest.raises(HarveyBuildError, match="does not follow"):
        harvey.relative_permeability_2016(build, pages)


# Mercury


def mercury_pages(steps=100, macro=None, fused=False):
    rows = []
    for i in range(steps):
        saturation = 100 * i / (steps - 1)
        pressure, radius = 1.12**i, 100 / 1.12**i
        volume = "0.0067" + ("" if fused and i == 50 else " ")
        rows.append(f"{pressure:.1f} 1 1 {radius:.4f} {volume}{saturation:.4f} "
                    f"{100 - saturation:.1f} 0.1")  # fmt: skip
    coarse = max(100 * i / (steps - 1) for i in range(steps) if 100 / 1.12**i >= 3)
    fine = max(100 * i / (steps - 1) for i in range(steps) if 100 / 1.12**i >= 0.1)
    title = "DATA {}FOR SAMPLE DEPTH 100.5 M"
    return [
        "APPENDIX 1 - MERCURY INJECTION RESULT OF SAMPLE # H1_003",
        "Depth: 100.5 m\nSample ID: H1-003\n"
        f"Micropores - radius < .1 micron: {100 - fine:.3f} % PV\n"
        f"Macropores - radius > 3 micron: {coarse if macro is None else macro:.3f} % PV\n"
        "TABLE 1-1. MERCURY INJECTION " + title.format("SUMMARY "),
        "Hg/air\npsi psi m. microns cm3 % % %\n" + "\n".join(rows)
        + "\nTABLE 1-2. MERCURY INJECTION " + title.format(""),
    ]  # fmt: skip


@pytest.mark.parametrize("fused", [False, True])
def test_mercury_curve(build, fused):
    (check,) = harvey.harvey1_mercury(build, mercury_pages(fused=fused))
    assert check == {"sample": "H1_003", "steps": 100, "defect": None, "poreClassesAgree": True}
    saturation = results(build, property_code="saturation")
    assert {row["phase"] for row in saturation} == {"mercury"}
    assert saturation[50]["value"] == pytest.approx(0.505051)
    pressure = results(build, property_code="capillary_pressure")[0]
    assert (pressure["pressure_phase_a"], pressure["pressure_phase_b"]) == ("mercury", "gas")


def test_incomplete_mercury_curve_is_left_out(build):
    pages = mercury_pages()
    pages[2] = "\n".join(line for i, line in enumerate(pages[2].splitlines()) if i != 101)
    (check,) = harvey.harvey1_mercury(build, pages)
    assert check["defect"] == "last_step_missing"
    assert build.issues[0]["sample"] == "H1_003"
    assert not build.rows["results"]


def test_mercury_disagreement_with_the_summary_is_reported(build):
    (check,) = harvey.harvey1_mercury(build, mercury_pages(macro=90))
    assert check["poreClassesAgree"] is False
    assert build.issues[0]["issue"] == "pore_classes_differ"


# Minerals


def test_minerals_keep_blanks_and_totals(build):
    build.sample(GEOTECH, "Harvey-1", "3H", 100.5, "f", "l")
    titles = dict(zip((f"{c}2" for c in "BCDEFGHIJKLMN"), harvey._MINERALS, strict=True))
    cells = {"A2": "Depth", "A4": 100.5, "B4": 70, "C4": 29} | titles
    harvey.harvey1_minerals(build, {"Sheet1": cells})
    minerals = {row["constituent"]: row["value"] for row in build.rows["results"]}
    assert minerals == {"quartz": pytest.approx(0.70), "K-feldspar": pytest.approx(0.29)}
    assert build.missing["h1-xrd:mineral_mass_fraction:blank_cell"] == 11
    assert build.issues[0] | {} == {
        "issue": "mineral_total", "locator": "Sheet1!A4", "sample": "harvey-1:geotech-2012:3",
        "percent": 99.0,
    }  # fmt: skip


def test_mineral_table_must_be_complete(build):
    head = "Harvey 2, Harvey 3, and Harvey 4 Wells\nWhole Rock Mineralogy\n(Weight %)\nTable 2\n"
    row = "PSH 7 1,100.00 50.0 10.0 5.0 0.0 0.0 0.0 0.0 35.0 5.0 5.0 20.0 5.0 20-30%"
    table = {"Harvey-3": {"A2": "PSH 7", "B2": 1100, "C2": 35, "D2": 0, "E2": 65}}
    harvey.corelab_minerals(build, [head + row], table)
    assert len(build.rows["results"]) == 11
    assert not build.issues
    with pytest.raises(HarveyBuildError, match="rows were lost"):
        harvey.corelab_minerals(_Builder(MANIFEST), [head], table)


# Snapshot


def test_repeated_measurement_is_refused(build):
    sample = build.sample(CORELAB, "Harvey-3", 1, 1, "f", "l")
    experiment = build.experiment(sample, "x", "core_properties", "f", "l", "lab", "protocol")
    experiment.value("porosity", 20, "%", "l")
    snapshot = harvey._snapshot(build, MANIFEST)
    report = harvey._report(build, snapshot, MANIFEST, [])
    assert report["publicationAllowed"] is False
    assert "60160.zip" in report["filesWithUnresolvedRights"]
    json.dumps(harvey.saved_form(snapshot), allow_nan=False)
    experiment.value("porosity", 21, "%", "l")
    with pytest.raises(HarveyBuildError, match="Repeated results"):
        harvey._snapshot(build, MANIFEST)


# Well logs


def las(data, wrap="NO", depth_unit="m"):
    return f"""~VERSION INFORMATION
VERS.  2.0 : CWLS
WRAP.  {wrap} : mode
~WELL INFORMATION
NULL.  -999.25 : NULL VALUE
WELL.  Test-1 : WELL NAME
~CURVE INFORMATION
DEPT.{depth_unit} : Depth
GR  .API : Gamma ray
T2LM.ms : NMR mean
~A
{data}
"""


def test_curve_interval_comes_from_values():
    report = inventory(las("10 50 -999.25\n10.5 55 30\n11 60 31\n11.5 -999.25 -999.25"))
    gamma, nmr = report["curves"]
    assert (gamma["values"], gamma["depthRangeM"]) == (3, [10, 11])
    assert (nmr["values"], nmr["depthRangeM"], nmr["unit"]) == (2, [10.5, 11], "ms")
    assert nmr["origin"] == "unknown"
    assert report["depthRangeM"] == [10, 11.5]


def test_wrapped_file_and_feet():
    report = inventory(las("100\n50 1\n101\n51 2", wrap="YES", depth_unit="ft"))
    assert report["rows"] == 2
    assert report["depthRangeM"] == pytest.approx([30.48, 30.7848])


@pytest.mark.parametrize(
    "text",
    [
        las("10 50"),
        las("10 50 1\n9 50 1"),
        las("10 50 1", depth_unit="s"),
        las("100\n50", wrap="YES"),
        "~V\nVERS. 2.0 :\n",
    ],
)
def test_unreadable_las(text):
    with pytest.raises(LasError):
        inventory(text)
