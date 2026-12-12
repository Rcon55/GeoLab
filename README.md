# GeoLab

Open scientific and engineering tools for geology, petrophysics and reservoir analysis.

Independent, non-commercial, pre-alpha research initiative. First track: capillary pressure and water saturation models. Not validated for operational reservoir decisions.

- **Core:** reusable Python numerical methods.
- **Research:** reproducible experiments.
- **Studio:** browser-first interactive tools.
- **Data:** source catalog and standardized datasets with documented rights.
- **Knowledge:** scientific and technical documentation.

See [roadmap](ROADMAP.md), [architecture](docs/architecture/overview.md), [research database and standards](docs/architecture/database.md), [data policy](DATA_POLICY.md), [contributing](CONTRIBUTING.md), and [agent guidelines](AGENTS.md).

## Local development
Python 3.11+ and uv: `uv sync --group dev`, then `uv run pytest` and `uv run ruff check .`.
Node.js 22.12+: `npm --prefix apps/web install`, then `npm --prefix apps/web run dev`.

The initial demo calculates hydrostatic capillary pressure from height and density contrast. It is not a fitted saturation model. All example data are synthetic.

License: [Apache-2.0](LICENSE) for GeoLab-owned code and project documentation, except where separately marked. Dataset files, third-party material, model weights and future separately distributed extensions may have their own terms; no third-party data rights are implied. See [data policy](DATA_POLICY.md).
