# mesaverde-intake Specification

## Purpose

Defines local staging and reconciliation of Mesaverde source workbooks with traceable observations.

## Requirements

### Requirement: Stage and reconcile Mesaverde workbooks locally
The CLI SHALL preserve detailed pressure and saturation readings, provenance and distinct test blocks, and record candidate links without merging measurements.

#### Scenario: Extract detailed cyclic tests
- **GIVEN** a supported Appendix 4 workbook with six pressure blocks on a test sheet
- **WHEN** the maintainer stages both workbooks
- **THEN** the output contains six distinct series with source locations and reported units

#### Scenario: Compare identity evidence
- **GIVEN** a summary series and a detailed test with matching sample identifiers and condition
- **WHEN** the detailed index corroborates the API format
- **THEN** the CLI records candidate links and preserves source identifiers

#### Scenario: Conflicting units
- **GIVEN** a reported secondary pressure unit that disagrees with the primary pressure readings
- **WHEN** the CLI stages the detailed test
- **THEN** it retains the original label and reports the inconsistency
