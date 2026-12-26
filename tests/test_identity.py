import json
from pathlib import Path

from geolab.identity import (
    TableRelation,
    entity_ref,
    field_ref,
    inspect_relation,
    inspect_table_relation,
    local_measurement_ref,
    local_source_ref,
    release_measurement_ref,
    release_source_ref,
    row_ref,
)
from geolab.petrophysics.capillary import LocalColumn, Segment, adapt_local, assemble_curves

FIXTURE = json.loads((Path(__file__).parent / "fixtures/s02_identity.json").read_text())


def test_stable_references_have_distinct_scopes_and_preserve_large_ordinals():
    source = local_source_ref(FIXTURE["localSource"])
    assert source == FIXTURE["encodedSource"]
    ordinal = int(FIXTURE["largeOrdinal"])
    reference = row_ref(source, ordinal)
    assert json.loads(reference)[-1] == FIXTURE["largeOrdinal"]
    assert reference != row_ref(local_source_ref("other"), ordinal)
    assert local_measurement_ref(reference, field_ref(source, 0)) != local_measurement_ref(
        reference, field_ref(source, 1)
    )
    assert entity_ref("sample", source, ["a:b", "c"]) != entity_ref("sample", source, ["a", "b:c"])
    assert release_measurement_ref(release_source_ref("lab", "1"), "e", "s", "t", 0) != release_measurement_ref(
        release_source_ref("lab", "2"), "e", "s", "t", 0
    )


def test_rca_scal_relation_and_curve_fixture():
    left, right = local_source_ref("rca"), local_source_ref("scal")
    def relation_rows(name, source):
        return [(row_ref(source, i), row[:2]) for i, row in enumerate(FIXTURE[name]["rows"], 1)]
    relation = TableRelation("a",1,left,right,(field_ref(left,0),field_ref(left,1)),(field_ref(right,0),field_ref(right,1)),"1:N")
    index = inspect_table_relation(relation,relation_rows("rca", left), relation_rows("scal", right))
    related = index.project([row_ref(left, 1)])
    assert index.potential_pairs == FIXTURE["expected"]["potentialPairs"]
    assert related == {row_ref(right, i) for i in FIXTURE["expected"]["relatedOrdinals"]}
    assert index.project(related) == {row_ref(left, 1)}
    rows = FIXTURE["scal"]["rows"][:3]
    parsed = [{"step_id": row[5], "step_index": int(row[6]), "pc": float(row[9]),
               "sw": float(row[10]), "row_ref": row_ref(right, i), "quality_flag": "unreviewed"} for i, row in enumerate(rows, 1)]
    mapped = adapt_local(parsed, Segment("scal", "local", "W1/K-017", "E1", "drainage", 1, 0),
                         pressure=LocalColumn("pc", "kPa", "pc", field_ref=field_ref(right, 9)),
                         saturation=LocalColumn("sw", "%", "sw", field_ref=field_ref(right, 10)))
    curve = assemble_curves(mapped).curves[0]
    assert curve.steps[0].pressure.value == FIXTURE["expected"]["firstPcPa"]
    assert curve.steps[0].saturation.value == FIXTURE["expected"]["firstSwFraction"]
    assert curve.steps[0].pressure.measurement_ref == local_measurement_ref(row_ref(right, 1), field_ref(right, 9))


def test_exact_cardinality_without_cartesian_product():
    left = [("a", ["001"]), ("b", ["001"]), ("c", ["1"]), ("d", [" "]), ("zero", ["0"])]
    right = [("x", ["001"]), ("y", ["001"]), ("z", ["001"]), ("zero-r", ["0"])]
    rejected = inspect_relation(left, right, "1:N", 1)
    assert rejected.violations == [("001",)]
    assert not rejected.project(["a"])
    accepted = inspect_relation(left, right, "N:M", 1)
    assert accepted.potential_pairs == 7
    assert accepted.project(["a", "b"]) == {"x", "y", "z"}
    assert accepted.project(["zero"]) == {"zero-r"}
    assert accepted.missing_left == ["d"]
    exact = inspect_relation(
        [("a", ["A"]), ("b", [" A"]), ("c", ["a"]), ("d", [""]), ("e", ["0"])],
        [("x", ["A"]), ("y", ["a "]), ("z", ["0"]), ("w", [""])], "1:1", 1,
    )
    assert exact.potential_pairs == 2
    assert exact.project(["x"]) == {"a"}
    assert exact.project(["y"]) == set()
    assert exact.missing_right == ["w"]
