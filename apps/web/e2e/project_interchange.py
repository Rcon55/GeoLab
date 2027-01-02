"""Native half of the browser interoperability test."""

import argparse
import json
from pathlib import Path
from time import perf_counter

import duckdb

from geolab.project_io import Observation, RawRow, open_project, write_project

FIXTURE = json.loads(
    (Path(__file__).resolve().parents[3] / "tests/fixtures/local_project_v1.json").read_text(
        encoding="utf-8"
    )
)


def create(local: Path, public: Path) -> None:
    write_project(
        local, FIXTURE["source"], (RawRow(*row) for row in FIXTURE["rows"]),
        observations=(Observation(*row) for row in FIXTURE["observations"]),
    )
    write_project(public, FIXTURE["public"])


def copy(source: Path, destination: Path, large: bool) -> None:
    start = perf_counter()
    with open_project(source) as project:
        opened = perf_counter()
        rows = next(project.row_batches(50))
        values = next(project.value_batches(50))
        observations = next(project.observation_batches(50))
        read = perf_counter()
        workspace = project.workspace_payload
        if large:
            assert source.stat().st_size >= 3 * 2**30
            assert project.source["columns"][1]["reportedUnit"] == "bar"
            assert len(rows) == len(values) == len(observations) == 50
            assert rows[1].ordinal == 2 and rows[1].cells[1] == "1,5"
            assert values[3].value == 150000.0
            assert observations[0].experiment == "E-1"
        else:
            assert project.source == FIXTURE["source"]
            assert [list(row) for row in rows] == FIXTURE["rows"]
            assert [list(row) for row in values] == FIXTURE["values"]
            assert [list(row) for row in observations] == FIXTURE["observations"]
            assert json.loads(workspace)["active"]
        project.export_copy(destination)
        exported = perf_counter()
    with open_project(destination) as project:
        assert project.workspace_payload == workspace
        assert next(project.row_batches(50)) == rows
        assert next(project.value_batches(50)) == values
        assert next(project.observation_batches(50)) == observations
    metrics = {
        "duckdb": duckdb.__version__, "bytes": destination.stat().st_size, "batchRows": len(rows),
        "openMs": round((opened - start) * 1000), "readMs": round((read - opened) * 1000),
        "exportMs": round((exported - read) * 1000), "verificationMs": round((perf_counter() - exported) * 1000),
    }
    try:
        import resource
    except ImportError:
        pass
    else:
        metrics["nativePeakRss"] = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    print(json.dumps(metrics))


def describe(source: Path) -> None:
    """What Core reads from a session: its version, declared curves and values of its tables."""
    with open_project(source) as project:
        curves, values = {}, []
        for identifier, body in project.sources.items():
            if body["kind"] == "log":
                curves |= {curve["name"]: curve["quantity"] for curve in body["curves"]}
            elif body["kind"] == "local":
                rows = {}
                for batch in project.value_batches(identifier):
                    for item in batch:
                        rows.setdefault(item.ordinal, []).append(item.value)
                values += rows.values()
        names = {key: entry["name"] for key, entry in project.own_quantities().items()}
        read = {"version": project.version, "curves": curves, "values": values, "own": names}
        print(json.dumps(read))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest="operation", required=True)
    writer = subparsers.add_parser("create")
    writer.add_argument("local", type=Path)
    writer.add_argument("public", type=Path)
    copier = subparsers.add_parser("copy")
    copier.add_argument("source", type=Path)
    copier.add_argument("destination", type=Path)
    copier.add_argument("--large", action="store_true")
    describer = subparsers.add_parser("describe")
    describer.add_argument("source", type=Path)
    args = parser.parse_args()
    if args.operation == "create":
        create(args.local, args.public)
    elif args.operation == "describe":
        describe(args.source)
    else:
        copy(args.source, args.destination, args.large)
