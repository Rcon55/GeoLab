import json
from pathlib import Path

import pytest

from geolab.table_import import suggest_quantity
from geolab.units.dictionary import (
    AMBIGUOUS_UNITS,
    DICTIONARY,
    DIMENSIONS,
    GROUPS,
    base_quantity,
    is_own_quantity,
    log_unit,
    log_unit_factor,
    log_unit_rule,
    read_own_unit,
    unit_conversion,
    unit_factor,
    unit_rules,
    written_units,
)
from geolab.well_logs import suggest_log_quantity

FIXTURES = Path(__file__).parent / "fixtures"
FIXTURE = json.loads((FIXTURES / "dictionary.json").read_text(encoding="utf-8"))
# What logs, tables and projects knew before they shared one dictionary.
FORMER = json.loads((FIXTURES / "former_dictionaries.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("quantity,unit,factor", FIXTURE["codes"])
def test_unit_codes(quantity, unit, factor):
    if factor is None:
        with pytest.raises(KeyError):
            unit_factor(quantity, unit)
    else:
        assert unit_factor(quantity, unit) == factor


@pytest.mark.parametrize("name,written,quantity,unit", FIXTURE["las"])
def test_las_names_and_units(name, written, quantity, unit):
    assert suggest_log_quantity(name, written) == quantity
    if quantity:
        assert log_unit(quantity, written) == unit


@pytest.mark.parametrize("header,quantity,unit", FIXTURE["headers"])
def test_table_headers(header, quantity, unit):
    expected = {"quantity": quantity, "unit": unit} if quantity else None
    assert suggest_quantity(header) == expected


@pytest.mark.parametrize("quantity,base,unit,factor,written,meant", FIXTURE["own"])
def test_own_quantities_describe_their_units(quantity, base, unit, factor, written, meant):
    assert is_own_quantity(quantity) is (base is not None)
    assert base_quantity(quantity) == (base or quantity)
    if factor is None:
        with pytest.raises(KeyError):
            unit_factor(quantity, unit)
    else:
        assert unit_factor(quantity, unit) == factor
    if base is None:
        with pytest.raises(KeyError):
            log_unit(quantity, written)
    else:
        assert log_unit(quantity, written) == meant


@pytest.mark.parametrize("value,source,target,expected", FIXTURE["temperature"])
def test_units_with_an_offset(value, source, target, expected):
    there = unit_conversion("temperature_k", source, target).apply(value)
    assert there == pytest.approx(expected, abs=1e-9)
    assert unit_conversion("temperature_k", target, source).apply(there) == pytest.approx(value, abs=1e-9)


def test_an_offset_is_not_dropped():
    with pytest.raises(ValueError, match="One factor is not enough"):
        unit_factor("temperature_k", "°C")
    with pytest.raises(ValueError, match="One factor is not enough"):
        log_unit_factor("temperature_k", "DEGF")
    assert log_unit_rule("temperature_k", "DEGC") == (1, 273.15)


@pytest.mark.parametrize("code,symbol,dimension,factor,offset", FIXTURE["units"])
def test_own_units_describe_themselves(code, symbol, dimension, factor, offset):
    expected = None if symbol is None else (symbol, dimension, (factor, offset))
    assert read_own_unit(code) == expected


def test_former_factors_are_kept():
    for quantity, units in FORMER["projects"].items():
        for unit, factor in units.items():
            assert unit_factor(quantity, unit) == factor
        for alias, unit in FORMER["aliases"].items():
            if unit in units:
                assert unit_factor(quantity, alias) == units[unit]
    for quantity, entry in FORMER["logs"].items():
        for unit, factor in entry["units"].items():
            written = {"mpa": "MPa"}.get(unit, unit)
            assert log_unit_factor(quantity, written) == factor
        for unit, factor in entry["display"].items():
            assert unit_factor(quantity, unit) == factor
        assert set(entry["names"]) <= set(DICTIONARY[quantity]["las"])


def test_former_headers_are_kept():
    for quantity, entry in FORMER["headers"].items():
        for name in entry["names"]:
            assert suggest_quantity(name) == {"quantity": quantity, "unit": ""}
        for unit, spellings in entry["units"].items():
            for spelling in spellings:
                for name in [*entry["names"][:1], *entry["symbols"]]:
                    header = f"{name} ({spelling})"
                    assert suggest_quantity(header) == {"quantity": quantity, "unit": unit}
    assert FORMER["ambiguousUnits"] == AMBIGUOUS_UNITS


def test_dictionary_is_consistent():
    las, headers = [], []
    for quantity, entry in DICTIONARY.items():
        assert entry["group"] in GROUPS
        units = unit_rules(quantity)
        assert next(iter(units.values())) == (1, 0)
        known = set(units)
        assert set(entry.get("display", [])) | set(entry.get("units", [])) <= known
        systems = entry.get("systems", DIMENSIONS[entry["dimension"]].get("systems", {}))
        assert set(systems.values()) <= known
        las += entry.get("las", [])
        headers += {*entry.get("headers", []), *entry.get("symbols", [])}
        spellings = [item for items in written_units(quantity).values() for item in items]
        assert len(spellings) == len(set(spellings))
        assert not set(spellings) & set(AMBIGUOUS_UNITS)
    assert len(las) == len(set(las)) and all(name == name.lower() for name in las)
    assert len(headers) == len(set(headers))
    for dimension in DIMENSIONS.values():
        if "usual" in dimension:
            assert DIMENSIONS[DICTIONARY[dimension["usual"]]["dimension"]] is dimension
        for unit in dimension["units"].values():
            assert unit["factor"] > 0
            assert "offset" not in unit or dimension["offsets"]
            assert all(item == item.lower() for item in unit.get("las", []))
