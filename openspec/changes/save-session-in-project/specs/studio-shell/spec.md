# studio-shell Delta

## ADDED Requirements

### Requirement: Project is the whole object tree

The object panel SHALL show the project name and unsaved state above the tree. Every dataset, subset, category, chart and screen in the tree SHALL belong to the project. The panel SHALL offer Save, Save as and New project. New project and opening another file MUST ask before discarding unsaved work.

#### Scenario: Save again

- **GIVEN** a saved project in a browser that can write to the chosen file
- **WHEN** the user changes a chart axis and saves
- **THEN** the unsaved mark appears after the change and goes after saving
- **AND** the same file is updated without a dialog

#### Scenario: Start a new project with unsaved work

- **GIVEN** unsaved charts
- **WHEN** the user chooses New project and cancels the confirmation
- **THEN** every object stays

## REMOVED Requirements

### Requirement: Session objects stay out of the project file

**Reason**: Файл проекта хранит экраны, графики, выборки и категории.

**Migration**: Файлы v1 открываются без изменений, новые проекты сохраняются в версии 2.
