## Why
The Mesaverde summary extraction leaves 194 capillary series without an exact sample candidate and only records a checksum for the detailed Appendix 4 workbook.

## What Changes
- Extract the detailed binary workbook into local review files and compare its identities with the summary and Appendix 1.
- Preserve source evidence, report conflicts, and keep the original summary review outputs readable.

## Capabilities
### New Capabilities
- `mesaverde-intake`: Offline staging and reconciliation of the paired Mesaverde workbooks.

## Impact
Python CLI, optional xlrd dependency, local JSONL outputs. No database schema or service change.
