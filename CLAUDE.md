@AGENTS.md

# Дополнение для Claude Code

Общие правила проекта живут в `AGENTS.md` и загружаются строкой выше. Меняйте их там, чтобы они действовали и для Codex. Здесь только то, что нужно Claude или легко упустить.

## Публикация веток

Владелец разрешил Claude отправлять рабочие ветки в GitHub без отдельного согласия. Для Claude это заменяет правило `AGENTS.md` об одобрении перед push. Слияние в `main` по-прежнему выполняется только с согласия владельца. Репозиторий публичный: перед push убедитесь, что в коммите нет частных данных, секретов и материалов без прав на публикацию.

## Где искать план работ

Смотрите в таком порядке и сверяйте источники между собой:

1. Открытые PR вместе с их базовыми ветками. Новые изменения OpenSpec сначала появляются в ветке PR, в `main` их ещё нет. Проверьте и ветки без PR: `git fetch origin` и `git branch -r --no-merged origin/main`. Спринты Studio идут цепочкой, каждый поверх предыдущего, поэтому новый начинайте от последнего.
2. `openspec list` и `openspec/changes/<id>/tasks.md` — согласованный объём и незакрытые пункты.
3. Открытые GitHub Issues — очередь и приоритет.
4. «План развития Studio» от 20.12.2026 — спринты S01–S13, задачи A01–A08 и приёмочные испытания. На него ссылаются PR и отчёты с кодами вида `S01/A04`. Файла в репозитории нет. Если он не приложен к проекту, запросите его у владельца. Границы спринтов в нём предварительные, а объём каждого изменения согласуется через OpenSpec.
5. `ROADMAP.md` — направление. Таблица «Parallel refactoring tracks» и описания спринтов отражают момент написания, поэтому проверяйте статус каждой упомянутой задачи и PR.

Выполненное поведение описано в `openspec/specs/`. Наличие предложения в `openspec/changes/` не означает, что его объём утверждён. Если утверждения не видно в PR, задаче или словах владельца, спросите до начала реализации.

## OpenSpec

Навыки доступны как `/openspec-explore`, `/openspec-propose`, `/openspec-apply-change`, `/openspec-update-change`, `/openspec-sync-specs`, `/openspec-archive-change`. В `.claude/skills/` лежат символические ссылки на `.agents/skills/`. Эти файлы создаёт OpenSpec, вручную их не правят, CI проверяет расхождение.

CI использует версию 2.4.0: `npm install -g @fission-ai/openspec@2.4.0`. Перед запуском задайте `OPENSPEC_TELEMETRY=0`.

## Карта кода

| Путь | Что там |
| --- | --- |
| `src/geolab/` | Core: формулы, единицы, импорт, формат проекта. Эталонная реализация на Python |
| `apps/web/src/` | Studio. `adapters/` связывает интерфейс с Core, `project/` хранит состояние файлового проекта, `workspace/` — панели Dockview, `visualization/` — графики |
| `research/` | Ноутбуки с отдельным окружением и `uv.lock` |
| `database/` | Миграции и тесты PostgreSQL. К размещённой базе их применяют только с явного разрешения владельца |

Studio напрямую импортирует файлы Core: `project_io/source.ts`, `project_io/*.sql`, `units/dictionary-v1.json`, `units/units-v1.json` (только для проектов версии 1, не меняется), `petrophysics/hydrostatic.py`, `dataset-types-v1.json`. После правки любого из них проверяйте и Python, и Studio.

Если в `src/geolab/` рядом лежат `.py` и `.ts` с одним именем, это две реализации одного контракта. Меняйте обе и проверяйте их на общей фикстуре из `tests/fixtures/`.

Строки интерфейса пишутся по-английски через `t(...)`, английский текст служит ключом. Русский перевод добавляйте в `apps/web/src/ru.ts`. Без записи там пользователь увидит английскую строку.

## Проверки

Команды выполняются из корня репозитория. Запускайте те, которых касается изменение.

```sh
# Core
uv sync --group dev
uv run ruff check .
uv run pytest

# Studio
npm --prefix apps/web ci
npm --prefix apps/web test
VITE_SUPABASE_URL= VITE_SUPABASE_PUBLISHABLE_KEY= npm --prefix apps/web run build
npm --prefix apps/web run test:browser
(cd apps/web && npx playwright test --config=playwright.database.config.mjs)
(cd apps/web && npx playwright test --config=playwright.compute.config.mjs)

# Research
uv sync --project research --locked --python 3.11
uv run --project research --locked --offline --python 3.11 jupyter execute --timeout=30 research/notebooks/<имя>.ipynb

# OpenSpec
openspec validate --all --strict
```

- `test:browser` проверяет готовую сборку из `apps/web/dist`. После правки кода сначала соберите Studio заново, иначе тест пройдёт по старой версии.
- Safari проверяет CI на macOS: `apps/web/e2e-safari/safari.mjs`. WebKit для Linux не подходит: в нём DuckDB не может открыть проект.
- Без `GEOLAB_PROJECT_PYTHON=$PWD/research/.venv/bin/python` тест обмена проектами между Studio и Core пропускается. Задавайте переменную, если менялся `project_io` или `apps/web/src/project`.
- Гидростатические сценарии во всех трёх браузерных наборах загружают Pyodide с `cdn.jsdelivr.net`. Если сеть его блокирует, они падают по тайм-ауту или с `runtime-error`. Назовите это в отчёте и опирайтесь на CI. Остальные падения разбирайте как настоящие.
- `uv sync` создаёт в корне `uv.lock`, которого пока нет в репозитории (задача #3). Не добавляйте его в посторонние коммиты.
- Если Playwright не находит свою версию браузера, а в контейнере есть готовый Chromium, укажите `launchOptions.executablePath` во временном конфиге вне репозитория. Версию `@playwright/test` ради этого не меняйте.
- Миграции и SQL-тесты выполняет CI в чистом PostgreSQL 16. Порядок файлов смотрите в `.github/workflows/ci.yml`.
