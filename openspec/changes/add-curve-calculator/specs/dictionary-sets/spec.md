# dictionary-sets Delta

## ADDED Requirements

### Requirement: Keep own formulas in a set

A set SHALL keep named formulas with quantities and units of inputs and results. Applying a formula SHALL create a calculation with its own copy and ask for curves that are not clear. A later change of the set MUST NOT change projects. Sets without formulas SHALL be read as before.

#### Scenario: Apply to another well

- **GIVEN** a saved formula and a file with one density curve in another unit
- **WHEN** the user applies the formula
- **THEN** the curve is chosen by quantity and converted
- **AND** the numbers of the formula are shown for checking
