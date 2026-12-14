# Research

Start with the [hydrostatic capillary pressure notebook](notebooks/hydrostatic-capillary-pressure.ipynb). It calls the checked-out native GeoLab Core with synthetic inputs. The reference results are **19,613.3 Pa** at 10 m and **0 Pa** at the free-water level.

The [local project exchange notebook](notebooks/local-project-exchange.ipynb) uses Core to create, read and export a `.geolab.duckdb` project with synthetic measurements. The same interface opens Studio v1 exports. See the [shared project IO contract](../docs/architecture/project-io.md).

## Run locally

Install [uv](https://docs.astral.sh/uv/) and run from the repository root:

```bash
uv sync --project research --locked --python 3.11
uv run --project research --locked --offline --python 3.11 jupyter execute --timeout=30 research/notebooks/hydrostatic-capillary-pressure.ipynb
uv run --project research --locked --offline --python 3.11 jupyter execute --timeout=30 research/notebooks/local-project-exchange.ipynb
```

The first command installs the locked packages and the local Core into `research/.venv`. The second replays every cell in a fresh kernel and exits with an error if a reference check fails. It leaves the source notebook unchanged. For an interactive run, open the notebook in a compatible editor and select the Python interpreter from `research/.venv`.

The example was verified with Python 3.11. Record the Git revision and keep `research/uv.lock` with the notebook when reproducing results. The notebook prints the runtime and Core package version. No credentials or external datasets are needed. Shared publication is planned separately.

## Pinned public release

The [pinned release notebook](notebooks/pinned-public-release.ipynb) loads a release
through Core, keeps its catalog provenance with the analysis, and assembles
capillary curves locally. The default uses an independently generated CC0-1.0
fixture and verifies one curve, including an acquisition gap and original units.

```bash
uv run --project research --locked --offline --python 3.11 jupyter execute --timeout=30 research/notebooks/pinned-public-release.ipynb
```

For the live run, review the [Mesaverde source workbooks](https://www.kgs.ku.edu/mesaverde/datalist.html)
and the [KGS terms](https://www.kgs.ku.edu/General/copyright.html) referenced by the published snapshot.
Configure `GEOLAB_SUPABASE_URL` and `GEOLAB_SUPABASE_PUBLISHABLE_KEY` in your local
environment, then opt in to the live request.

```bash
GEOLAB_PUBLIC_RELEASE_LIVE=1 uv run --project research --locked --offline --python 3.11 jupyter execute --timeout=180 research/notebooks/pinned-public-release.ipynb
```

The live run requests `mesaverde-2009/paired-0.2` exactly and checks the 57,943
published result rows. It reports aggregate curve and diagnostic counts. The
`--offline` flag controls uv dependency resolution. The live opt-in enables the
notebook's explicit read requests. Jupyter leaves the notebook source untouched
with these commands.
