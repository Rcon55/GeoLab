"""Explicit read-only access to versioned GeoLab public snapshots."""

import json
import re
from collections.abc import Callable, Mapping
from dataclasses import dataclass, fields
from http.client import HTTPException
from math import isfinite
from pathlib import Path
from typing import Literal
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

Catalog = Literal["geolab_published_catalog"]
Pages = Literal["geolab_public_dataset_pages"]
PublicRequest = Callable[[Catalog | Pages, Mapping[str, str]], object]
CATALOG: Catalog = "geolab_published_catalog"
PAGES: Pages = "geolab_public_dataset_pages"
MAX_RESPONSE_BYTES = 8 * 1024**2
REQUEST_TIMEOUT = 30
SECTIONS = ("samples", "experiments", "results", "conditions", "fluids")
PAGE_SIZE = 500
PAGE_BATCH = 4
INDEX_LIMIT = 1000
RECORD_LIMIT = 100_000

PublicRow = dict[str, str | int | float | bool | None]


class PublicReleaseError(ValueError):
    """The public release could not be read."""


class PublicReleaseUnavailable(PublicReleaseError):
    """The exact release or its snapshot is unavailable."""


class InvalidPublicSnapshot(PublicReleaseError):
    """The catalog or snapshot response violates the public contract."""


class PublicRequestError(PublicReleaseError):
    """A read request failed before a valid response was available."""


@dataclass(frozen=True)
class ReleaseRef:
    """Exact public dataset and version identifiers."""

    dataset_id: str
    version: str

    def __post_init__(self) -> None:
        for value in (self.dataset_id, self.version):
            if not isinstance(value, str) or not value.strip() or "\x00" in value:
                raise ValueError("Public dataset ID and version must be nonempty text.")


@dataclass(frozen=True)
class ReleaseMetadata:
    """Provenance from the public catalog for a pinned release."""

    ref: ReleaseRef
    title: str
    publisher: str
    source_url: str
    license_id: str
    license_url: str
    attribution: str
    published_at: str


@dataclass(frozen=True)
class PublicSnapshot:
    """A complete public snapshot with its catalog provenance and ordered records."""

    metadata: ReleaseMetadata
    samples: tuple[PublicRow, ...]
    experiments: tuple[PublicRow, ...]
    results: tuple[PublicRow, ...]
    conditions: tuple[PublicRow, ...]
    fluids: tuple[PublicRow, ...]


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def supabase_public_request(base_url: str, publishable_key: str) -> PublicRequest:
    """Create a bounded GET transport for the configured Supabase public views."""
    if not re.fullmatch(r"https://[a-z0-9-]+\.supabase\.co/?", base_url):
        raise ValueError("Configure the HTTPS Supabase project URL.")
    if not re.fullmatch(r"sb_publishable_[A-Za-z0-9_-]+", publishable_key):
        raise ValueError("Configure a Supabase publishable key.")
    origin = base_url.rstrip("/")
    opener = build_opener(_NoRedirect())

    def get(view: Catalog | Pages, params: Mapping[str, str]) -> object:
        if view not in (CATALOG, PAGES):
            raise ValueError("Unknown public Data API view.")
        request = Request(
            f"{origin}/rest/v1/{view}?{urlencode(params)}",
            headers={"apikey": publishable_key, "Accept": "application/json"},
            method="GET",
        )
        try:
            with opener.open(request, timeout=REQUEST_TIMEOUT) as response:
                body = response.read(MAX_RESPONSE_BYTES + 1)
        except HTTPError as error:
            error.close()
            raise PublicRequestError(
                f"Public Data API request failed (HTTP {error.code})."
            ) from None
        except (OSError, HTTPException):
            raise PublicRequestError("Public Data API request failed.") from None
        if len(body) > MAX_RESPONSE_BYTES:
            raise InvalidPublicSnapshot("Public Data API response exceeds its byte limit.")
        try:
            return json.loads(body)
        except (ValueError, RecursionError):
            raise InvalidPublicSnapshot("Invalid JSON from the public Data API.") from None

    return get


def _identity_filters(ref: ReleaseRef) -> dict[str, str]:
    return {"dataset_id": f"eq.{ref.dataset_id}", "version": f"eq.{ref.version}"}


def _matches_ref(record: dict, ref: ReleaseRef) -> bool:
    return (record.get("dataset_id"), record.get("version")) == (ref.dataset_id, ref.version)


def read_release_metadata(ref: ReleaseRef, request: PublicRequest) -> ReleaseMetadata:
    """Read and validate the exact public catalog entry without loading measurements."""
    metadata_fields = [field.name for field in fields(ReleaseMetadata) if field.name != "ref"]
    entries = request(
        CATALOG,
        {
            **_identity_filters(ref),
            "select": ",".join(("dataset_id", "version", *metadata_fields)),
            "limit": "2",
        },
    )
    if entries == []:
        raise PublicReleaseUnavailable("The requested release is absent from the public catalog.")
    if not isinstance(entries, list) or len(entries) != 1 or not isinstance(entries[0], dict):
        raise InvalidPublicSnapshot("Invalid public catalog entry.")
    entry = entries[0]
    if not _matches_ref(entry, ref) or any(
        not isinstance(entry.get(name), str) or not entry[name].strip() for name in metadata_fields
    ):
        raise InvalidPublicSnapshot(
            "Unexpected release identity or provenance in the public catalog."
        )
    return ReleaseMetadata(ref, **{name: entry[name] for name in metadata_fields})


def _page_index(request: PublicRequest, ref: ReleaseRef) -> dict[str, list[int]]:
    index = {section: [] for section in SECTIONS}
    rows_seen = entries_seen = 0
    previous_section = ""
    while True:
        batch = request(
            PAGES,
            {
                **_identity_filters(ref),
                "select": "dataset_id,version,section,page,row_count",
                "order": "section.asc,page.asc",
                "limit": str(INDEX_LIMIT),
                "offset": str(entries_seen),
            },
        )
        if not isinstance(batch, list) or entries_seen + len(batch) >= INDEX_LIMIT:
            raise InvalidPublicSnapshot("Invalid or over-budget public page index.")
        if not batch:
            break
        for row in batch:
            if not isinstance(row, dict) or not _matches_ref(row, ref):
                raise InvalidPublicSnapshot("Unexpected release identity in the public page index.")
            section, page, count = (row.get(key) for key in ("section", "page", "row_count"))
            if not isinstance(section, str) or section not in index or section < previous_section:
                raise InvalidPublicSnapshot("Invalid section order in the public page index.")
            counts = index[section]
            if (
                type(page) is not int
                or page != len(counts)
                or type(count) is not int
                or not 0 <= count <= PAGE_SIZE
                or (page > 0 and (counts[-1] != PAGE_SIZE or count == 0))
            ):
                raise InvalidPublicSnapshot(
                    "Invalid page number or count in the public page index."
                )
            counts.append(count)
            rows_seen += count
            if rows_seen > RECORD_LIMIT:
                raise InvalidPublicSnapshot("Public snapshot exceeds its record limit.")
            previous_section = section
        entries_seen += len(batch)

    if not entries_seen:
        raise PublicReleaseUnavailable("The requested public release has no available snapshot.")
    if any(not counts for counts in index.values()):
        raise InvalidPublicSnapshot("The public page index is missing a section.")
    return index


def _valid_row(row: object, ref: ReleaseRef) -> bool:
    return (
        isinstance(row, dict)
        and _matches_ref(row, ref)
        and all(
            isinstance(key, str)
            and (
                value is None
                or type(value) in (str, int, bool)
                or (type(value) is float and isfinite(value))
            )
            for key, value in row.items()
        )
    )


def _read_section(
    request: PublicRequest, ref: ReleaseRef, section: str, counts: list[int]
) -> tuple[PublicRow, ...]:
    records = []
    for start in range(0, len(counts), PAGE_BATCH):
        numbers = range(start, min(start + PAGE_BATCH, len(counts)))
        pages = request(
            PAGES,
            {
                **_identity_filters(ref),
                "select": "dataset_id,version,section,page,row_count,records",
                "section": f"eq.{section}",
                "page": "in.(" + ",".join(map(str, numbers)) + ")",
                "order": "page.asc",
            },
        )
        if not isinstance(pages, list) or len(pages) != len(numbers):
            raise InvalidPublicSnapshot(f"Missing or unexpected public pages in {section}.")
        for number, page in zip(numbers, pages, strict=True):
            if (
                not isinstance(page, dict)
                or not _matches_ref(page, ref)
                or page.get("section") != section
                or type(page.get("page")) is not int
                or page["page"] != number
                or type(page.get("row_count")) is not int
                or page["row_count"] != counts[number]
            ):
                raise InvalidPublicSnapshot(f"Public page index changed while reading {section}.")
            payload = page.get("records")
            if (
                not isinstance(payload, list)
                or len(payload) != counts[number]
                or any(not _valid_row(row, ref) for row in payload)
            ):
                raise InvalidPublicSnapshot(f"Incomplete or invalid public records in {section}.")
            records.extend(payload)
    return tuple(records)


def load_public_release(ref: ReleaseRef, request: PublicRequest) -> PublicSnapshot:
    """Load all five sections of an explicitly requested release or raise a public error."""
    metadata = read_release_metadata(ref, request)
    index = _page_index(request, ref)
    sections = {
        section: _read_section(request, ref, section, index[section]) for section in SECTIONS
    }
    return PublicSnapshot(metadata=metadata, **sections)


def read_saved_snapshot(path: Path) -> PublicRequest:
    """Replay a saved public snapshot through the same validation as a live release."""
    saved = json.loads(path.read_text(encoding="utf-8"))

    def request(view, params):
        if view == CATALOG:
            return saved["catalog"]
        pages = saved["pages"]
        if "section" in params:
            numbers = params["page"].removeprefix("in.(").removesuffix(")").split(",")
            return [
                page
                for page in pages
                if page["section"] == params["section"].removeprefix("eq.")
                and str(page["page"]) in numbers
            ]
        return pages[int(params["offset"]) :]

    return request


def saved_snapshot(snapshot: PublicSnapshot) -> dict:
    """Lay out a snapshot as catalog and pages, the form ``read_saved_snapshot`` replays."""
    entry = {
        field.name: getattr(snapshot.metadata, field.name)
        for field in fields(ReleaseMetadata)
        if field.name != "ref"
    }
    ref = {"dataset_id": snapshot.metadata.ref.dataset_id, "version": snapshot.metadata.ref.version}
    pages = []
    for section in sorted(SECTIONS):
        rows = getattr(snapshot, section)
        for page, start in enumerate(range(0, len(rows) or 1, PAGE_SIZE)):
            records = list(rows[start : start + PAGE_SIZE])
            pages.append(
                ref
                | {"section": section, "page": page, "row_count": len(records), "records": records}
            )
    return {"catalog": [ref | entry], "pages": pages}
