# GeoLab

Open scientific and engineering tools for geology, petrophysics and reservoir analysis.

Independent, pre-alpha research initiative. First track: capillary pressure and water saturation models. Not validated for operational reservoir decisions.

- **Core:** reusable Python models and scientific data tools used by Studio and Research.
- **Studio:** browser-first, single-user analysis with on-device inputs and computation. Portable projects are planned.
- **Research:** [a first local notebook](research/README.md) for reproducible calculations with Python Core. Workflows for public datasets and shared publication are planned.

The data catalog, reviewed datasets and scientific documentation support these three components.

[Капиллярные модели на русском — руководство и практикум](docs/science/capillary-methods/ru/README.md)

Start with the [capillary modelling handbook](docs/science/capillary-methods/README.md) for worked examples, literature and public datasets.

See [roadmap](ROADMAP.md), [architecture](docs/architecture/overview.md), [research database and standards](docs/architecture/database.md), [data policy](DATA_POLICY.md), [contributing](CONTRIBUTING.md), and [agent guidelines](AGENTS.md).

## Local development
Python 3.11+ and uv: `uv sync --group dev`, then `uv run pytest` and `uv run ruff check .`.
Node.js 22.12+: `npm --prefix apps/web install`, then `npm --prefix apps/web run dev`.

The initial demo calculates hydrostatic capillary pressure from height and density contrast. It is not a fitted saturation model. All example data are synthetic.

## License

Core, Research, data formats and documentation are open source under [Apache-2.0](LICENSE). Studio (`apps/web`) is source-available under [PolyForm Noncommercial 1.0.0](apps/web/LICENSE): free for noncommercial use, including personal study and educational institutions. Commercial use of Studio needs a separate license. Studio versions published before this change remain under Apache-2.0. See [licensing](LICENSING.md) (in Russian).

Dataset files, third-party material, model weights and future separately distributed extensions may have their own terms; no third-party data rights are implied. See [data policy](DATA_POLICY.md).
