import json
from collections import Counter, defaultdict
from pathlib import Path


def test_shared_crossplot_acceptance_fixture():
    fixture = json.loads((Path(__file__).parent / "fixtures/s04_crossplot.json").read_text())
    wide = fixture["wide"]
    positive = [
        (ordinal, [float(phi.replace(",", ".")) / 100, float(k.replace(",", "."))])
        for ordinal, (_, phi, k, _) in zip(wide["ordinals"], wide["rows"], strict=True)
        if k and float(k.replace(",", ".")) > 0
    ]
    assert [ordinal for ordinal, _ in positive] == wide["logOrdinals"]
    assert [values for _, values in positive] == wide["logValues"]
    assert int(wide["ordinals"][-1]) > 2**53

    structured = defaultdict(lambda: defaultdict(list))
    for ordinal, branch, step, conditions, replicate, role, _ in fixture["structured"]["observations"]:
        structured[branch, step, conditions, replicate][role].append(ordinal)
    assert [
        [roles["phi"][0], roles["k"][0]]
        for roles in structured.values()
        if len(roles["phi"]) == len(roles["k"]) == 1
    ] == fixture["structured"]["pairsByReplicate"]

    for release in fixture["published"]:
        observations = Counter((sample, role) for sample, role, _ in release["observations"])
        outcomes = Counter()
        for sample in release["samples"]:
            x, y = observations[sample, "phi"], observations[sample, "k"]
            outcomes["ambiguous" if max(x, y) > 1 else "paired" if x == y == 1 else "missing"] += 1
        assert dict(outcomes) == {name: release[name] for name in outcomes}
    assert sum(row[:2] == ["B", "color"] for row in fixture["published"][0]["observations"]) == 2
