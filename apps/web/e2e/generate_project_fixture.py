"""Generate a synthetic Studio project. Requires Python duckdb==1.4.4."""

import argparse
import json
from pathlib import Path

import duckdb


def create_project(path: Path, large: bool, row_count: int | None = None, *, wide: bool = False) -> None:
    if path.exists():
        raise FileExistsError(path)
    schema = Path(__file__).resolve().parents[3] / "src/geolab/project_io/v1.sql"
    settings = {
        "x": 0, "y": 1, "field": 1, "min": "", "max": "", "bins": 10, "experiment": "E-1",
        "xSeries": "water", "ySeries": "pressure", "xMethod": "M-A", "yMethod": "M-B",
        "replicates": "same-label", "page": 0,
    }
    panels = [
        {"id": f"project-{kind}", "kind": kind,
         "settings": {**settings, "experiment": ""} if kind == "crossplot" else settings}
        for kind in ("table", "histogram", "curve", "crossplot")
    ]
    if wide:
        panels[2] = {"id": "project-crossplot-2", "kind": "crossplot", "settings": settings}
    workspace = {"panels": panels, "active": "project-table", "height": 560}
    source = {
        "kind": "local", "id": "synthetic-observations", "name": "Synthetic observations",
        "decimal": ",", "observations": not wide,
        "columns": [
            {"name": "Saturation", "reportedUnit": "%", "mapping": {
                "quantity": "water_saturation_fraction", "inputUnit": "%", "analysisUnit": "fraction",
            }},
            {"name": "Pressure", "reportedUnit": "bar", "mapping": {
                "quantity": "capillary_pressure_pa", "inputUnit": "bar", "analysisUnit": "Pa",
            }},
            {"name": "Synthetic source note", "reportedUnit": None, "mapping": None},
            {"name": "Sample ID", "reportedUnit": None, "mapping": None},
        ],
    }
    with duckdb.connect(str(path), config={"storage_compatibility_version": "v0.10.2"}) as db:
        db.execute(schema.read_text(encoding="utf-8"))
        db.execute("INSERT INTO studio_project VALUES (?, ?, ?, ?)",
                   ["geolab-studio-project", 1, json.dumps(source), json.dumps(workspace)])
        # Physical source order deliberately differs from acquisition order.
        observations = [
            (1, "E-1", "water", "M-A", "drainage", 2, "C1", "r1", 0, "35", 0.35),
            (2, "E-1", "pressure", "M-B", "drainage", 2, "C1", "r1", 1, "1,5", 150000),
            (3, "E-1", "water", "M-A", "drainage", 1, "C1", "r1", 0, "40", 0.4),
            (4, "E-1", "pressure", "M-B", "drainage", 1, "C1", "r1", 1, "0", 0),
            (5, "E-1", "water", "M-A", "drainage", 2, "C1", "r2", 0, "36", 0.36),
            (6, "E-1", "pressure", "M-B", "drainage", 2, "C1", "r2", 1, "1,6", 160000),
            (7, "E-1", "water", "M-X", "drainage", 2, "C1", "r1", 0, "75", 0.75),
            (8, "E-1", "water", "M-A", "drainage", 4, "C1", "r1", 0, "25", 0.25),
            (9, "E-1", "water", "M-A", "drainage", 4, "C1", "r1", 0, "26", 0.26),
            (10, "E-1", "pressure", "M-B", "drainage", 4, "C1", "r1", 1, "3", 300000),
            (11, "E-1", "water", "M-A", "drainage", 3, "C1", "r1", 0, "32", 0.32),
            (12, "E-1", "pressure", "M-B", "drainage", 3, "C2", "r1", 1, "2", 200000),
            (13, "E-2", "pressure", "M-B", "drainage", 3, "C1", "r1", 1, "4", 400000),
            (14, "E-1", "water", "M-A", "imbibition", 5, "C1", "r1", 0, "50", 0.5),
            (15, "E-1", "pressure", "M-B", "imbibition", 5, "C1", "r1", 1, "0,5", 50000),
        ]
        db.executemany("INSERT INTO studio_observations VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                       [row[:8] for row in observations])
        db.executemany("INSERT INTO studio_rows VALUES (?, ?)", [
            (row[0], [row[9] if row[8] == field else "" for field in range(2)]
             + ["synthetic", "shared-sample"])
            for row in observations
        ])
        db.executemany("INSERT INTO studio_values VALUES (?, ?, ?, ?)", [
            (row[0], field, row[10] if row[8] == field else None, "valid" if row[8] == field else "missing")
            for row in observations for field in range(2)
        ])
        if large:
            # Disable compression for generated source notes so the checkpoint exercises actual
            # multi-GiB transfer without requiring a much larger row count or external data.
            db.execute("SET force_compression = 'uncompressed'")
            db.execute("SET threads = 4")
            db.execute("""
                INSERT INTO studio_rows
                SELECT i, ['', '1,25', repeat(md5(i::VARCHAR), 20), 'sample-' || (i // 1000)]
                FROM range(1000, 5501000) r(i)
            """)
            db.execute("""
                INSERT INTO studio_values
                SELECT i, 1, 125000, 'valid' FROM range(1000, 5501000) r(i)
            """)
            db.execute("""
                INSERT INTO studio_observations
                SELECT i, 'generated-' || (i // 1000), 'pressure', 'M-B', 'drainage',
                       i % 1000, 'C1', 'r1'
                FROM range(1000, 5501000) r(i)
            """)
        if row_count is not None:
            if large or row_count < 15:
                raise ValueError("Use --rows >= 15 independently of --large")
            db.execute("""
                INSERT INTO studio_rows
                SELECT i, ['1,25', CAST(i % 100 AS VARCHAR), 'synthetic', 'sample-' || i]
                FROM range(1000, 1000 + ?) r(i)
            """, [row_count - 15])
            db.execute("""
                INSERT INTO studio_values
                SELECT i, 0, 0.0125, 'valid' FROM range(1000, 1000 + ?) r(i)
                UNION ALL SELECT i, 1, (i % 100) * 100000, 'valid' FROM range(1000, 1000 + ?) r(i)
            """, [row_count - 15, row_count - 15])
        if wide:
            db.execute("DELETE FROM studio_observations")
        db.execute("CHECKPOINT")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", type=Path)
    parser.add_argument("--large", action="store_true")
    parser.add_argument("--rows", type=int)
    parser.add_argument("--wide", action="store_true")
    args = parser.parse_args()
    create_project(args.path, args.large, args.rows, wide=args.wide)
    size = args.path.stat().st_size
    print(f"{args.path}: {size:,} bytes ({size / 2**30:.2f} GiB)")
    if args.large and size < 3 * 2**30:
        raise SystemExit("Expected a checkpointed database of at least 3 GiB.")
