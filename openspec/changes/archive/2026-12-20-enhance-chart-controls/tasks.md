## 1. Implementation and verification

- [x] Implement numeric curve color and missing/ambiguous handling.
- [x] Implement shared grid, tick, legend and histogram controls.
- [x] Add synthetic unit and browser regression tests.
- [x] Verify strict OpenSpec, build and CI; record limitations.
- [x] Review preview with maintainer; integrate only after approval.

## Проверка при архивации

Реализация вошла в main через PR №23. Синтетические тесты `numericColor.test.mjs` проверяют различия цветов, пропуски, неоднозначные значения и логарифмическую шкалу. Chromium проверяет настройки графиков, окна и сохранение научных данных. При выходе ранее заданного шага за границы диапазона рендерер использует автоматический шаг с предупреждением. Легенда числового цвета остаётся HTML-элементом, вне PNG. Архивирование реализованных изменений согласовано сопровождающим.
