# Проверка относительных проницаемостей

OpenSpec: `add-relative-permeability-models`. Формулы: [relative-permeability.md](../science/relative-permeability.md).

## Кори

| Что проверено | Где |
| --- | --- |
| Ручной пример, возврат известного показателя, ветви, причины исключений, kr больше 1, концы из столбца, отказы | `tests/test_relative_permeability.py` |
| Совпадение браузера с Python, 1600 кривых за 2,8 с | `apps/web/e2e-compute/relative.spec.mjs` |
| Выбор входа, чего не хватает расчёту, таблицы и линии, один образец, повреждённый файл | `apps/web/tests/relativeModel.test.mjs` |
| CSV, каталог, модель, пять графиков и таблиц, сохранение и открытие без сети; кривые без данных | `apps/web/e2e/relative.spec.mjs` |
| Опубликованный набор с двумя ветвями | `apps/web/e2e-database/relative.spec.mjs` |
| Кривые по введённым параметрам и график в Safari | `apps/web/e2e-safari/safari.mjs` |

Снимки 1440×900, синтетика: [вход](evidence/relative-permeability/input.png), [результат](evidence/relative-permeability/result.png), [график](evidence/relative-permeability/plot.png), [логарифмический график, тёмная тема](evidence/relative-permeability/log-dark.png), [теория](evidence/relative-permeability/theory-dark.png).

### Ограничения

- На измеренных данных модель не проверена: архив WAPIMS не отдал файл Harvey с ОФП программе.
- Насыщенность газа или нефти объявляется при импорте как водонасыщенность, фаза выбирается на странице модели.
- Формулы ещё не показаны эксперту.
