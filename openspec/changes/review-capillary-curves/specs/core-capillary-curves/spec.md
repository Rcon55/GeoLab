# Spec Delta

## ADDED Requirements

### Requirement: Declared field units of capillary pressure

Core SHALL принимать капиллярное давление, объявленное в Pa, kPa, MPa, bar, atm, at или psi, и приводить его к Pa коэффициентами общего каталога единиц. Python и TypeScript MUST использовать один каталог. Манометрическое и абсолютное давление MUST NOT определяться по названию единицы. Неизвестная или неоднозначная единица MUST приводить к диагностике.

#### Scenario: Equivalent psi and kilopascal columns
- **GIVEN** две локальные таблицы с одинаковыми физическими давлениями в psi и kPa
- **WHEN** обе приведены к Pa
- **THEN** результаты совпадают в пределах точности каталога, исходные значения и единицы сохранены

#### Scenario: Unsupported declaration
- **GIVEN** единица давления объявлена как `mpa` или `psig`
- **WHEN** выполняется сопоставление
- **THEN** Core возвращает `unsupported_unit` и не строит кривую
