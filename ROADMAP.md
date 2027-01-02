# Roadmap

## Project foundation

Establish modular DDD boundaries, agent rules and one workflow across GitHub Issues, OpenSpec and PRs. Reconcile existing changes with the branches and PRs that implement them before synchronizing canonical specs. See [architecture](docs/architecture/overview.md) and [delivery workflow](docs/development/openspec.md).

## Product directions

- **Core.** Establish shared Python interfaces for loading and validating scientific data and invoking models. Add capabilities as Studio and Research workflows need them.
- **Studio.** The current primary application. The next project milestone is a verified local save, export and reopen workflow that restores an analytical session with its required data. Continue scientific work through focused changes such as capillary curve quality and model fitting. See [Studio](docs/architecture/studio.md).
- **Research.** Start with a local notebook and a Python interface for public releases, local inputs and the shared scientific models. Add reproducible example studies and design explicit user publication after the local workflow is verified. See [Research](docs/architecture/research.md).
- **Образование.** [Учебная wiki и лабораторные работы](#education) для самостоятельного изучения петрофизики с проверяемыми расчётами.
- **Future products.** Reuse Core's contracts and tools. Add a product boundary with its own OpenSpec change when a concrete need arises.

The sprint plan below records the original delivery sequence and scientific priorities. GitHub Issues track actionable work.

## Education

**Цель направления** — научить студента пройти путь от физического смысла измерения до воспроизводимого вывода по керну. Преподаватель сможет выбрать занятие по теме и уровню, а практикующий петрофизик — найти метод, проверить его ограничения и повторить расчёт.

**Что уже есть.** [Справочник на русском](docs/science/capillary-methods/ru/README.md) и [английское издание](docs/science/capillary-methods/README.md) охватывают 21 метод. Есть [практикум с источниками](docs/science/capillary-methods/ru/studies.md) и [три демонстрации Research](research/README.md). Учебный указатель и серия самостоятельных лабораторных работ пока в плане.

**Формат.** Теория, вывод формул, иллюстрации, разобранные примеры и литература остаются в исходных Markdown-главах. Wiki связывает их маршрутами, словарём и указателями. Упражнения выполняются в локальных ноутбуках Jupyter. В каждой работе студент сначала формулирует прогноз, затем меняет параметры, сопоставляет результат с контрольным значением и объясняет ограничения. Одна работа может связывать несколько глав. Превращать каждую главу в ноутбук не требуется.

### Этапы и критерии перехода

| Этап | Что делаем | Как проверяем результат |
|---|---|---|
| 1. Учебная wiki | Собираем в Markdown два входа — «С чего начать» и «Найти метод». Связываем главы, источники, примеры Research и инструкцию запуска. | Из корня доступны все 21 метода по прежним адресам. Читатель отличает теорию, демонстрацию, доступное упражнение и запланированную работу. |
| 2. Первое занятие | На синтетике рассчитываем капиллярное давление по высоте над уровнем свободной воды. Сравниваем Па и кПа, разбираем округление и границы гидростатики. | Студент без ключей и сети после установки окружения исправляет ошибку единиц, меняет высоту, повторяет расчёт и объясняет, почему пока нельзя получить насыщенность. |
| 3. Базовый курс по керну | Добавляем словарь величин и работы по единицам, идентичности образца, пропускам и разделению ветвей. Используем локальную синтетическую часть [примера фиксированного выпуска](research/notebooks/pinned-public-release.ipynb). | Студент собирает одну кривую, показывает пропуск без подстановки нуля и обосновывает, какие точки и фазы можно интерпретировать. Каждая работа запускается независимо. |
| 4. Сравнение моделей | По мере появления проверенных методов Core вводим табличный ориентир, Брукса — Кори, ван Генухтена и J-функцию Леверетта. Начинаем с восстановления опубликованной кривой Berea, затем сравниваем модели на общей области. | Студент различает воспроизведение коэффициентов, подбор и прогноз. В отчёте есть единицы, остатки, случай отказа и проверка на отдельном образце. |
| 5. Работа с открытыми данными | Сначала лабораторная работа на двух песчаниках GFZ, затем курсовой проект Mesaverde с проверкой на отдельной скважине. Перед доступом проверяем права, версию, условия измерений и происхождение. | Расчёт повторяется по паспорту данных. Студент отделяет измерения от расчётных величин и прекращает физический пересчёт при неизвестной фазе или знаке давления. У базового курса сохраняется автономный вариант. |
| 6. Расширение учебника | По результатам первых занятий выбираем следующие темы — ртутная капилляриметрия, многомодальные системы, смешанная смачиваемость и гистерезис. Проверяем пригодность шаблона для другой области петрофизики. | Для новой темы есть входные знания, связанный маршрут, задание, критерии оценки и проверенный повторный запуск. Решение о поиске и отдельном сайте принимаем по трудностям навигации, выявленным на занятиях. |

### Порядок работы

1. **Ближайшая веха** объединяет этапы 1 и 2. На рассмотрение вынесен [пилот add-education-pilot](openspec/changes/add-education-pilot/proposal.md) с [проектом занятия](openspec/changes/add-education-pilot/design.md), [сценариями приёмки](openspec/changes/add-education-pilot/specs/education-lessons/spec.md) и [чек-листом](openspec/changes/add-education-pilot/tasks.md).
2. После пилота провести пробное занятие. Попросить студента без подсказки найти упражнение, запустить копию, исправить ошибку и сформулировать вывод. Записать затруднения вручную без сбора личных данных. Исправить маршрут до тиражирования шаблона.
3. Этап 3 опирается на существующий контракт кривых. Для этапов 4 и 5 заранее проверить доступность данных и эталонов. Новые научные методы проходят собственное согласование и тесты Core. До этого главы доступны для чтения, а упражнения с такими методами остаются в плане.
4. Каждую следующую самостоятельную работу вести как отдельный проверяемый результат в GitHub Issues. Новые возможности оформлять через OpenSpec, результаты запуска и научной проверки прикладывать к PR.

Образовательное направление отвечает за содержание и последовательность занятий. [Research](docs/architecture/research.md) отвечает за окружение и воспроизводимость, Core — за научные вычисления. Для первых занятий достаточно локальной копии репозитория. Размещение сайта, запуск в браузере, учётные записи, отправка решений и публикация требуют отдельных решений. Данные и ответы остаются на устройстве.

## Parallel refactoring tracks

[Issue #28](https://github.com/Rcon55/GeoLab/issues/28) coordinates the refactor. The [verified baseline](docs/development/refactoring-baseline.md) records the behavior that the first changes must preserve.

| Track | First change to propose | Dependencies |
| --- | --- | --- |
| **Core** | Continue the [capillary data contract](https://github.com/Rcon55/GeoLab/issues/7). Map synthetic local and release fixtures into the same scientific contract and compare grouping, units and provenance with the baseline. | Review [PR #26](https://github.com/Rcon55/GeoLab/pull/26) before [PR #27](https://github.com/Rcon55/GeoLab/pull/27). Check their contracts before proposing a replacement or integration. |
| **Studio** | Define [versioned local project state and export/reopen](https://github.com/Rcon55/GeoLab/issues/30). Start with a synthetic local table and separate persisted project state from Dockview. | The first round trip can proceed independently of the capillary data contract. Coordinate workspace behavior with [issue #15](https://github.com/Rcon55/GeoLab/issues/15). |
| **Research** | Run a [first reproducible local notebook](https://github.com/Rcon55/GeoLab/issues/29) using the existing native Python hydrostatic method and synthetic inputs. | The synthetic example can proceed immediately. Add access to a pinned public release once the Core data interface is available. |

Use separate changes and PRs. Core owns the scientific contracts. Studio owns the project and layout contract. Research owns notebook execution and examples. Integrate shared interfaces through reviewed changes before downstream consumers depend on them.

## Sprint 01 — Foundation (v0.0.1)
Goal: public prototype, reproducible local development, CI, data governance and a browser Python feasibility experiment.
- GL-001: vision, roadmap and architectural decisions.
- GL-002: Apache-2.0 approved by maintainer on 2026-12-11; document contribution policy and code/data separation. Studio moved to PolyForm Noncommercial 1.0.0 by maintainer decision on 2027-01-02, see [licensing](LICENSING.md).
- GL-003: monorepo and minimal Python and web scaffolds.
- GL-004: AGENTS.md and scientific quality rules.
- GL-005: Python dependency lock, lint and tests.
- GL-006: React/TypeScript/Vite scaffold; UI toolkit only when needed.
- GL-007: CI for Python and frontend; verify runs.
- GL-008/009: public prototype and Vercel integration (Hobby only if eligible).
- GL-010: browser Python experiment, benchmark cold start and numeric parity.
- GL-011/012: source catalog, metadata contract, Capillary Lab specification.

Exit: clean builds and tests, public URL, demonstrable calculation in browser, documented licensing and data provenance. Do not claim release until all gates pass.

## Sprint 02 — Data Explorer and contribution preparation
Local CSV/XLSX import, explicit format and units, QC, crossplots, numeric-only local export and pseudonymization preview. No uploads. First slice: bounded UTF-8 CSV; full schema and Excel follow.

## Sprint 03 — Capillary Lab (v0.1)
Import CSV/XLSX with explicit mapping and units; sample-level curves; baseline Leverett J, Brooks–Corey and van Genuchten; piecewise J; fit and validate with grouped splits; error metrics and export.

## Sprint 04–06 — Benchmark, contributions, multivariate petrophysics (v0.2)
Build comparable cohort benchmarks, reviewed open contribution workflow and provenance before any restricted-data service.
Direct Sw prediction from measured properties; compare against baselines; physical constraints; uncertainty; independent sample/well/field validation.

## Research database — cross-cutting track

See [database architecture, standards and evolution](docs/architecture/database.md) for the deployed scientific model and proposed P0–P6 dependencies: verify existing migrations and hosted security, semantic/unit mapping, intake and QC, capillary analysis, multivariate rock physics, geological interoperability and reservoir analysis. These priorities complement the sprint sequence above; they are not completed gates or a replacement sprint schedule. Existing database migrations and tests are under [database](database/README.md).

## Later
Well logs, rock typing, geostatistics, material balance, CRM, reservoir surrogates and spatial analysis. Prioritize after evidence of user need. Explore voluntary data contributions, quality-based recognition, and versioned model extension interfaces; commercial modules are a separate future possibility. No paid infrastructure or product commercialization in Sprint 01.
