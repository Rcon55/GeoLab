# studio-localization Specification

## Purpose

Defines Studio language selection and browser preference handling.

## Requirements

### Requirement: Interface language selection
Studio SHALL provide Russian and English choices and SHALL apply a selection without navigation or clearing the current session.

#### Scenario: Switch language in a populated workspace
- **GIVEN** a user has opened a local dataset and created a chart
- **WHEN** the user changes the interface language
- **THEN** navigation, chart titles, and controls use the selected language while the dataset and chart are retained

### Requirement: Browser language preference
Studio SHALL remember the explicit language preference in the browser. For a first visit, it SHALL use Russian for a Russian browser locale and English otherwise.

#### Scenario: Reload after choosing English
- **GIVEN** a Russian browser and a user who has selected English
- **WHEN** Studio is reloaded
- **THEN** the interface remains in English
