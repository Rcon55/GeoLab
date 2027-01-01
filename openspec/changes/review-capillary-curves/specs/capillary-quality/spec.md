# Spec Delta

## MODIFIED Requirements

### Requirement: Reusable normalized curve audit
The quality tool SHALL report incomplete, invalid, or ambiguous capillary observations with their experiment, acquisition step, and available source cells. Core SHALL владеть правилами, их кодами и версией. Реализации на Python и TypeScript MUST давать одинаковый результат на общей фикстуре. Каждое замечание MUST ссылаться на сегмент кривой и на измерения, если их идентичность известна. Проверка MUST NOT изменять, заполнять или исключать измерения.

#### Scenario: Missing pressure
- **GIVEN** a saturation observation without pressure for the same experiment and step
- **WHEN** a caller runs the quality tool
- **THEN** the report flags the missing pair without changing the source values

#### Scenario: Same result in Core and Studio
- **GIVEN** общая фикстура с пропуском, неоднозначной ступенью, насыщенностью вне 0–1 и разными условиями
- **WHEN** её проверяют обе реализации
- **THEN** совпадают коды, важность, ступени, ссылки на измерения и счётчики

#### Scenario: One review in two places
- **GIVEN** один набор открыт в рабочей области и Capillary Lab
- **WHEN** проверка выполнена в обоих местах
- **THEN** число и состав замечаний одинаковы

## ADDED Requirements

### Requirement: Report a step order that contradicts the branch
Проверка SHALL предупреждать, если в сегменте с объявленной ветвью давление меняется по индексу ступени противоположно ходу опыта: падает при дренировании или растёт при пропитке. Для величины давления используется направление от смачивающей фазы к несмачивающей. Правило MUST применяться только для MICP или при известном соглашении `nonwetting_minus_wetting`. Проверка MUST давать одно предупреждение на сегмент и MUST NOT менять порядок ступеней.

#### Scenario: Imbibition rows sorted by pressure
- **GIVEN** сегмент MICP с ветвью `imbibition`, где давление растёт с индексом
- **WHEN** выполняется проверка
- **THEN** отчёт предупреждает, что индекс может отражать порядок строк, а не ход опыта

#### Scenario: Unknown branch or convention
- **GIVEN** ветвь не указана или соглашение о давлении неизвестно, а метод не MICP
- **WHEN** выполняется проверка
- **THEN** правило не применяется, и отчёт не делает вывода о порядке

#### Scenario: Equal pressures
- **GIVEN** соседние ступени с одинаковым давлением
- **WHEN** выполняется проверка
- **THEN** равенство само по себе не считается нарушением

### Requirement: Report suspected double reading
Проверка SHALL отмечать две кривые одного образца и выпуска как возможное двойное чтение, если их насыщенность совпадает при всех общих давлениях с допуском 0,0011 доли и среди совпавших значений не меньше пяти различаются больше допуска. Отчёт MUST называть обе кривые и число общих ступеней. Проверка MUST NOT объединять или скрывать кривые и MUST NOT называть их повтором опыта.

#### Scenario: One test read from two files
- **GIVEN** кривая сводной таблицы и кривая подробного файла совпадают при 30 давлениях
- **WHEN** выполняется проверка
- **THEN** обе кривые остаются в наборе, отчёт содержит одно предупреждение с указанием обеих

#### Scenario: Different tests share a plateau
- **GIVEN** две кривые совпадают только при насыщенности 1,0 на начальных давлениях
- **WHEN** выполняется проверка
- **THEN** предупреждения о двойном чтении нет

#### Scenario: Genuine replicate
- **GIVEN** два повтора одного опыта различаются на 0,01 доли при части давлений
- **WHEN** выполняется проверка
- **THEN** предупреждения о двойном чтении нет

### Requirement: Compare only comparable curves
Проверка двойного чтения SHALL считать давления общими при относительном расхождении до 1e-6 и пропускать давление, повторённое внутри одной кривой. Кривые с разным методом, фазой или базисом, а также с разными известными ветвями или циклами MUST NOT сравниваться.

#### Scenario: Branches without hysteresis
- **GIVEN** дренирование и пропитка одного образца совпадают при всех давлениях
- **WHEN** выполняется проверка
- **THEN** предупреждения о двойном чтении нет, потому что ветви известны и различны

#### Scenario: Branch recorded in one file only
- **GIVEN** кривые совпадают, но ветвь и цикл указаны только у одной из них
- **WHEN** выполняется проверка
- **THEN** кривые сравниваются, и отчёт содержит предупреждение
