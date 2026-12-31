"""Records and file steps that both project versions share."""

import os
import shutil
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Literal, NamedTuple

FILE_CHUNK_BYTES = 8 * 1024 * 1024


class RawRow(NamedTuple):
    ordinal: int
    cells: list[str]


class AnalyticalValue(NamedTuple):
    ordinal: int
    field: int
    value: float | None
    status: Literal["valid", "missing", "invalid"]


@contextmanager
def staged_output(path: str | Path, *, overwrite: bool) -> Iterator[Path]:
    target = Path(path).absolute()
    if not overwrite and (target.exists() or target.is_symlink()):
        raise FileExistsError(target)
    with TemporaryDirectory(prefix=".geolab-project-", dir=target.parent) as directory:
        stage = Path(directory) / "project.duckdb"
        yield stage
        if overwrite:
            os.replace(stage, target)
        else:
            # Link to the finished file without replacing a concurrently created destination.
            os.link(stage, target)


def batch_size(size: int) -> int:
    if type(size) is not int or not 1 <= size <= 65_536:
        raise ValueError("Project batch size must be between 1 and 65536.")
    return size


def copy_project(path: Path, destination: str | Path, *, overwrite: bool) -> None:
    """Copy a checkpointed project and open the copy before it takes its place."""
    from .native import open_project

    if Path(destination).resolve() == path:
        raise ValueError("Choose a different destination from the open project.")
    with staged_output(destination, overwrite=overwrite) as stage:
        with path.open("rb") as source, stage.open("xb") as target:
            shutil.copyfileobj(source, target, length=FILE_CHUNK_BYTES)
        with open_project(stage):
            pass
