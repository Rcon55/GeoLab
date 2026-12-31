# GeoLab Studio — accepted frontend direction

Status: BlueprintJS selected by maintainer, 2026-12-12. This document describes the target, not shipped functionality. Dockview and ECharts are the agreed complementary tools; validate integrations in the implementation change.

## Product structure

GeoLab is a scientific engineering workspace, not a marketing site or a reporting-only dashboard. Desktop-first interaction is the priority. Keep the public overview/documentation separate from daily work.

| Module | Responsibility | Existing route to preserve or redirect |
| --- | --- | --- |
| Home | Recent datasets, workspaces, entry points | / |
| Import / Data Manager | Local file parsing, explicit mapping/units, validation; separately authorized server intake | /import; /manager for authorized intake |
| Database | Browse releases, samples, experiments and measurements | /database |
| Sources | Research sources, DOI, publisher, rights, provenance and reviewed catalog | /datasets |
| Workspace | Dockable graphs and tables; saved layouts are planned | /workspace; /explorer redirects here |
| Modeling | Capillary lab and future petrophysical models | /capillary |
| Quality | Validation issues and quality views; separate page when warranted | future |

Navigation: collapsible left sidebar, compact header/context actions, central work area and optional inspector. Do not add empty future modules just for appearance. Route changes must retain deep links and document migration.

## Local projects

The target workflow is to create or open a project, import local data or select public releases, analyze and calculate on-device, then export the project as a local file. The user can reopen that file in Studio and resume work in a later session. Studio projects belong to one user. Local project files, private datasets, and results remain on the user's device. Fetching public releases is a separate read flow.

The Studio project workflow and database schema are described in [Portable Studio projects](studio-projects.md).

## Локализация

Используйте действующий механизм переключения языка Studio и каталоги переводов. В новых сценариях храните подписи, подсказки, сообщения об ошибках и доступные имена элементов отдельно от состояния и научных данных. Используйте стабильные ключи, именованные подстановки и формы множественного числа. Для отсутствующего перевода предусмотрите запасной язык.

Смена языка должна сохранять открытый проект, раскладку, фильтры, выделение и выбранные единицы. Локаль может менять формат отображения чисел и дат. Исходные значения, явные настройки импорта, научные идентификаторы и единицы хранения от неё не зависят. При проверке интерфейса учитывайте длинные переводы и читаемость на обоих поддерживаемых языках.

## Visual system

Use Blueprint Core, Icons and Table where suitable; one primary UI library. Centralize design tokens and theme adapters for Blueprint, Dockview and ECharts. Proposed starting defaults: Inter/system fallback, 13–14 px text, small spacing, restrained borders, minimal shadows, neutral slate with blue accent and semantic warning/error colors. Tune for legibility and accessibility; color alone never conveys selection or quality. Provide light and dark theme, export-friendly chart styling and keyboard navigation. Do not copy Petrel branding.

## Workspace

Use Dockview for tabs, split/dock/resize and layout serialization. Start with crossplot, histogram, curve plot and data table; panel instances have independent configuration and stable IDs. Add/close/move/resize panels; expand and restore where supported. Floating/pop-out panels are deferred until tested. Use ECharts for scientific charts with explicit quantities, units, scale and missing-data handling.

Keep dataset/source, query/selection, workspace, and panel settings distinct. Source -> dataset/release -> reproducible selection -> workspace. Shared filters and linked highlighting should operate via stable namespaced entity IDs and explicit entity relationships, not visual row offsets. A selected sample may map to multiple experiments/curve points; do not infer matches. Separate temporary selection, persistent filters and saved groups. Allow independent panel queries/scopes where needed.

Persist versioned workspace JSON (dataset/release references, query, filters, panel configuration, dock layout, schema version). Do not persist raw scientific datasets or credentials in layout storage. Start local-first with graceful reset/recovery and explicit export/import later. Shared workspaces and multi-user server persistence need their own approved spec. Plan templates: general petrophysics, capillary analysis, QA and model comparison.

## Boundaries and dependencies

Studio calls Core through a local browser adapter for scientific models and data operations. Studio owns file selection, import mapping controls, workspace state and visual presentation. Shared validation and transformations belong to Core.

React/TypeScript/Vite remain the frontend foundation; ECharts is already in the active Data Explorer branch. Keep Python numerical core, data adapters, query logic, panel registry and UI shell separate. Blueprint Table is a candidate for scientific tables; measure virtualized performance and keyboard behavior before replacing existing tables. React Router and Zustand are candidates for routing and workspace state; React Hook Form/TanStack Query are optional, not required upfront. Do not introduce all dependencies at once.

## Delivery sequence

1. App shell and Blueprint migration with functional parity and route compatibility.
2. Separate data workflows and improve navigation/import/database/source views.
3. Dockview workspace and reusable panel registry.
4. Linked selection and query/identity semantics.
5. Versioned local workspace persistence, templates and reproducibility.
6. Scientific tools, model comparison and future extensions.

Existing Data Explorer PR must be reconciled before applying shell changes. No database redesign or new infrastructure is implied by this decision.

## Shell implementation notes

The shell retains the existing lightweight routing adapter. `/import` is the local intake and preview entry point. Validated local tables and public datasets can be selected in `/workspace`. Workspace uses Dockview for charts and tables. Named subsets carry independent filters and can be overlaid with explicit unit mapping. The former `/explorer` and `/#explorer` addresses open `/workspace`. `/manager` is the restricted server intake route. Theme and navigation preferences contain no measurement data. Scientific chart canvases retain a light scientific plotting palette in both interface themes. Detached windows follow the surrounding UI theme.
