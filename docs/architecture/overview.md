# Architecture

GeoLab uses modular domain-driven design in one repository. Its three components are Core, Studio and Research.

| Component | Ownership |
| --- | --- |
| Core | Reference Python models and scientific data tools, including loading, normalization, validation and transformation. Owns shared contracts for measurement identity, units, conditions, provenance and [portable project IO](project-io.md). |
| [Studio](studio.md) | The current browser application. Owns the graphical interface, local projects, workspaces and interactive analysis workflows. Calls Core through a local browser adapter. |
| [Research](research.md) | The planned library of runnable example notebooks and a place to work with your own notebooks. Calls Core through its Python interface. |

The dependency direction is **Studio → Core ← Research**. Core is independent of both products, their runtime environments and their state. File and database adapters connect Core's data tools to concrete sources. The [database and catalog](database.md) provide reviewed releases and separately authorized intake as supporting infrastructure. Future products can call Core through its supported interfaces.

Existing code lives in `src/geolab`, `apps/web` and `database`. The component map describes target ownership. Consolidate existing scientific logic into Core incrementally as relevant workflows change.

Vercel serves the browser application as static files. Studio runs the shared Core hydrostatic function through a typed [Pyodide adapter](../development/studio-compute.md). The adapter's parity checks and browser timings provide a baseline for assessing worker isolation and larger workloads. The original prototype required no backend. The optional Supabase research database supports authenticated admin intake and the Database Browser. See the [database architecture](database.md) and [database operations](../../database/README.md). Keep local scientific calculations independent of the database and avoid paid infrastructure without approval.

Local native Python remains the reference implementation. Future backend is an adapter, not a new numerical implementation. Use Parquet for reviewed tabular data; CSV for small fixtures. Version code and dataset metadata independently.

Confirmed: Apache-2.0 for project code except Studio, which uses PolyForm Noncommercial 1.0.0 from 2027-01-02. See [licensing](../../LICENSING.md). Vercel Hobby is provisional for eligible non-commercial use, with static hosting as the fallback.

Новые задачи, спецификации и документацию пишем в первую очередь на русском. Переводы привязываем к исходнику и версии. В пользовательских интерфейсах возможность переключения языка учитываем при проектировании. См. [правила Studio](studio.md) и [руководство OpenSpec](../development/openspec.md).

See [model extensions](model-extensions.md) and [data contributions](data-contributions.md) for future design proposals. These remain proposals and do not become implemented features merely because a research database exists.

Visualization: Apache ECharts is the default 2D renderer. See [visualization ADR](visualization.md) for the adapter boundary and specialized engine benchmark plan.
