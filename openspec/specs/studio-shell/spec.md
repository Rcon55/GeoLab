# studio-shell Specification

## Purpose

Defines shared navigation, accessible themes and continuity of existing workflows in Studio.

## Requirements

### Requirement: Shared Studio navigation
The application SHALL provide a consistent shell with module navigation and a collapsible sidebar, with distinct entry points for data import/intake, database browsing, sources, analysis and modeling.

#### Scenario: Navigate between existing modules
- **WHEN** a user opens a module from the sidebar
- **THEN** the corresponding module is displayed with its active navigation state and shared shell

#### Scenario: Open existing deep links
- **WHEN** a user opens an existing supported module URL directly or uses browser back/forward
- **THEN** the corresponding module loads or a documented compatible redirect is applied without losing query parameters needed by that module

### Requirement: Compact accessible theme
The shell SHALL use BlueprintJS as the primary UI system and support light and dark themes with accessible controls, visible keyboard focus and readable scientific labels.

#### Scenario: Change theme
- **WHEN** the user switches between light and dark themes
- **THEN** the shell and migrated controls update consistently and the preference is restored after reload

#### Scenario: Collapse navigation
- **WHEN** the user collapses the sidebar on a desktop viewport
- **THEN** the module content gains space and navigation remains keyboard-accessible with descriptive labels

### Requirement: Preserve existing data and science behavior
The migration SHALL preserve existing supported import, browsing, plotting and calculation workflows and SHALL NOT implicitly upload local scientific data.

#### Scenario: Navigate after local import
- **GIVEN** a locally loaded synthetic dataset
- **WHEN** the user navigates between supported modules and returns to the analysis view
- **THEN** local data remains available or the user receives an explicit warning before a destructive transition, and no implicit external data transfer occurs

#### Scenario: Existing scientific output
- **GIVEN** a verified synthetic fixture and unchanged calculation inputs
- **WHEN** the user runs the existing scientific tool through the new shell
- **THEN** the numerical output, units and validation behavior match the pre-migration baseline

#### Scenario: Explicit dot-decimal fixture
- **GIVEN** an authorized local CSV with dot-decimal porosity values and SI permeability spanning several decades
- **WHEN** the user explicitly chooses a dot decimal separator, imports the file and enables logarithmic permeability
- **THEN** the crossplot displays the valid pairs without silently inferring units or changing the decimal convention
