# studio-models Delta

## ADDED Requirements

### Requirement: Offer a joint model of well logs

The catalog SHALL offer a joint model that reads several logs of one file. Its page SHALL show the chosen curves with uncertainties and a table of properties for the chosen logs only. The calculation MUST NOT start before the user confirms the numbers. Starting uncertainties SHALL be marked as an estimate. Each parameter SHALL have short help and the page SHALL open the theory of the method.

#### Scenario: Create the model

- **GIVEN** an open LAS file with one declared curve each of gamma ray, density and neutron porosity
- **WHEN** the user creates the joint model
- **THEN** these curves are chosen and the page names the numbers that are still missing

#### Scenario: Too few logs

- **GIVEN** a file with gamma ray only
- **WHEN** the page of the model is open
- **THEN** it says how many logs the chosen components need and does not calculate

### Requirement: Show how well the logs agree

The page SHALL report the share of depths with a large misfit and the log with the largest difference. Studio SHALL create a depth plot of volumes and saturation and a depth plot where every measured log stands with its calculated one. The page MUST say that a small misfit does not prove the volumes.

#### Scenario: Wrong rock

- **GIVEN** a limestone interval calculated with properties of sandstone
- **WHEN** the result is ready
- **THEN** the page reports the share of depths with a large misfit and names the log that differs most

### Requirement: Check the joint model against independent data

Studio SHALL calculate the model without one chosen log and compare its prediction with the measured log. It SHALL show the joint result beside a calculation chain of the same file and compare porosity with core through the existing depth match.

#### Scenario: Leave one log out

- **GIVEN** a calculated model with four logs
- **WHEN** the user checks it without density
- **THEN** density is predicted from the other three logs and the median difference and its spread are shown
