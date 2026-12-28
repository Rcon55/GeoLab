# Spec Delta

## MODIFIED Requirements

### Requirement: Shared loaded datasets

Import SHALL регистрировать успешно загруженные опубликованные наборы и локальные таблицы в общем сеансе браузера и указывать их происхождение в списках наборов.

#### Scenario: Open a public dataset in analysis
- **GIVEN** посетитель без учётной записи загрузил набор каталога в Import
- **WHEN** он переходит в рабочую область или Database Browser
- **THEN** набор можно выбрать с пометкой Public и использовать подходящие научные инструменты

#### Scenario: Open a dataset from Import
- **GIVEN** в Import загружено несколько наборов
- **WHEN** пользователь нажимает действие анализа у одного из них
- **THEN** рабочая область открывает именно этот набор
