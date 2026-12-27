# GeoLab data catalog

[catalog.json](catalog.json) is the single source for the web catalog. The first six candidate records are metadata only, checked 2026-12-11. Record-license-confirmed means the repository page states a license, not that each file has been inspected. Secondary metadata and pending records must not be used for redistribution. All records explicitly have filesReviewed, redistributionApproved and downloaded set to false.

Use [DATA_POLICY.md](../DATA_POLICY.md) for rights and [data contract](../docs/science/petrophysics-data-contract.md) for normalization. No real data is copied. Local raw and intermediate files must remain ignored. Start with Tanino and GFZ; preserve experiment conditions and origins. Never treat mercury saturation as water saturation or relative permeability as absolute permeability.

A future manifest must record original file name, download URL, checksum SHA-256, retrieval time, license evidence and attribution, processing code version and data validation status. Only reviewed files can be published.

## Карточки опубликованных наборов

`cards/<dataset_id>/<version>.json` содержит только текст, который нельзя вывести из записей: краткое описание до 300 знаков (`summary`), регион (`region`), ограничения (`limitations`) и ссылку на отчёт (`report`). Английский текст обязателен, русский желателен. Количество и разброс рассчитывает `geolab.dataset_profile`, в карточке их не указывают. Порядок публикации описан в [документации базы](../database/README.md#описания-публичных-наборов-007).
