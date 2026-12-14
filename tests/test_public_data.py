import io
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlsplit

import pytest

from geolab.public_data import (
    CATALOG,
    InvalidPublicSnapshot,
    PublicReleaseUnavailable,
    PublicRequestError,
    ReleaseRef,
    load_public_release,
    read_release_metadata,
    supabase_public_request,
)

KEY = "sb_publishable_test"
ORIGIN = "https://fixture.supabase.co"


def catalog_entry(ref, publisher="Synthetic publisher"):
    return {
        "dataset_id": ref.dataset_id,
        "version": ref.version,
        "title": "Synthetic release",
        "publisher": publisher,
        "source_url": "https://example.org/synthetic",
        "license_id": "CC0-1.0",
        "license_url": "https://creativecommons.org/publicdomain/zero/1.0/",
        "attribution": "GeoLab synthetic release fixture",
        "published_at": "2026-12-12T00:00:00Z",
    }


def test_exact_catalog_lookup_and_withdrawal():
    earlier = ReleaseRef("catalog", "1")
    later = ReleaseRef("catalog", "2")
    available = [catalog_entry(earlier), catalog_entry(later, "Other publisher")]
    calls = []

    def request(view, params):
        calls.append(view)
        return [
            record
            for record in available
            if params["dataset_id"] == "eq." + record["dataset_id"]
            and params["version"] == "eq." + record["version"]
        ]

    result = read_release_metadata(earlier, request)
    assert (result.ref, result.publisher, result.license_id) == (
        earlier,
        "Synthetic publisher",
        "CC0-1.0",
    )
    available.pop(0)
    with pytest.raises(PublicReleaseUnavailable, match="absent"):
        read_release_metadata(earlier, request)
    assert calls == [CATALOG, CATALOG]
    with pytest.raises(InvalidPublicSnapshot, match="identity"):
        read_release_metadata(earlier, lambda view, params: available)


def test_transport_encodes_filters_and_uses_read_only_headers(monkeypatch):
    ref = ReleaseRef('sample / &é,"', "one?next=two")

    class Opener:
        def open(self, request, *, timeout):
            url = urlsplit(request.full_url)
            assert url.path == "/rest/v1/geolab_published_catalog"
            assert parse_qs(url.query)["dataset_id"] == ["eq." + ref.dataset_id]
            assert parse_qs(url.query)["version"] == ["eq." + ref.version]
            assert request.get_method() == "GET"
            assert request.data is None
            assert request.get_header("Apikey") == KEY
            assert request.get_header("Authorization") is None
            assert timeout > 0
            return io.BytesIO(b"[]")

    monkeypatch.setattr("geolab.public_data.build_opener", lambda handler: Opener())
    with pytest.raises(PublicReleaseUnavailable):
        read_release_metadata(ref, supabase_public_request(ORIGIN, KEY))


@pytest.mark.parametrize(
    ("base", "key"),
    [
        ("http://fixture.supabase.co", KEY),
        ("https://fixture.supabase.co.example.org", KEY),
        ("https://fixture.supabase.co/rest/v1", KEY),
        ("https://fixture.supabase.co/?host=example.org", KEY),
        (ORIGIN, "sb_secret_test"),
        (ORIGIN, "sb_publishable_test\n"),
    ],
)
def test_invalid_transport_configuration(base, key):
    with pytest.raises(ValueError):
        supabase_public_request(base, key)


@pytest.mark.parametrize("error", [URLError(KEY), HTTPError(ORIGIN, 302, KEY, {}, None)])
def test_transport_failures_exclude_request_metadata(monkeypatch, error):
    class Opener:
        def open(self, request, *, timeout):
            raise error

    def build(handler):
        assert handler.redirect_request(None, None, 302, "", {}, "https://example.org") is None
        return Opener()

    monkeypatch.setattr("geolab.public_data.build_opener", build)
    with pytest.raises(PublicRequestError) as caught:
        supabase_public_request(ORIGIN, KEY)(CATALOG, {})
    assert KEY not in str(caught.value)
    assert caught.value.__suppress_context__


@pytest.fixture
def snapshot():
    from json import loads
    from pathlib import Path

    path = Path(__file__).resolve().parents[1] / "datasets/fixtures/synthetic-public-release.json"
    return loads(path.read_text(encoding="utf-8"))


def fixture_request(snapshot, *, index_batch=1000):
    def request(view, params):
        source = snapshot["catalog" if view == CATALOG else "pages"]
        rows = [
            row
            for row in source
            if (params["dataset_id"], params["version"])
            == ("eq." + row["dataset_id"], "eq." + row["version"])
        ]
        if view == CATALOG:
            return rows
        if "offset" in params:
            offset = int(params["offset"])
            return [
                {key: value for key, value in row.items() if key != "records"}
                for row in rows[offset : offset + index_batch]
            ]
        pages = set(map(int, params["page"][4:-1].split(",")))
        return [
            row
            for row in rows
            if params["section"] == "eq." + row["section"] and row["page"] in pages
        ]

    return request


def test_loads_full_snapshot_across_pages_with_an_empty_section(snapshot):
    ref = ReleaseRef("synthetic-release", "1")
    results = next(row for row in snapshot["pages"] if row["section"] == "results")
    snapshot["pages"].insert(
        snapshot["pages"].index(results),
        dict(results, row_count=500, records=results["records"][-1:] * 500),
    )
    results["page"] = 1

    release = load_public_release(ref, fixture_request(snapshot, index_batch=2))

    assert release.metadata.ref == ref
    assert release.metadata.attribution == snapshot["catalog"][0]["attribution"]
    assert (len(release.samples), len(release.experiments), len(release.conditions)) == (1, 1, 1)
    assert release.fluids == ()
    assert len(release.results) == 511
    assert release.results[500:] == tuple(results["records"])
    assert (release.results[-1]["original_unit"], release.results[-1]["source_locator"]) == (
        "kPa",
        "sheet:2:1",
    )


@pytest.mark.parametrize(
    ("alter", "message"),
    [
        (lambda page: [], "Missing or unexpected"),
        (lambda page: [dict(page, row_count=1)], "index changed"),
        (lambda page: [dict(page, records=[])], "Incomplete or invalid"),
        (
            lambda page: [dict(page, records=[dict(row, version="2") for row in page["records"]])],
            "Incomplete or invalid",
        ),
        (lambda page: [dict(page, version="2")], "index changed"),
    ],
)
def test_does_not_return_partial_snapshot(snapshot, alter, message):
    original = fixture_request(snapshot)

    def request(view, params):
        rows = original(view, params)
        return alter(rows[0]) if params.get("section") == "eq.results" else rows

    with pytest.raises(InvalidPublicSnapshot, match=message):
        load_public_release(ReleaseRef("synthetic-release", "1"), request)


@pytest.mark.parametrize("count", [False, -1, 501, 1.5])
def test_rejects_invalid_index_counts(snapshot, count):
    snapshot["pages"][0]["row_count"] = count
    with pytest.raises(InvalidPublicSnapshot, match="number or count"):
        load_public_release(ReleaseRef("synthetic-release", "1"), fixture_request(snapshot))


def test_rejects_over_budget_index_before_loading_pages(snapshot, monkeypatch):
    monkeypatch.setattr("geolab.public_data.RECORD_LIMIT", 10)
    original = fixture_request(snapshot)

    def request(view, params):
        assert "records" not in params["select"]
        return original(view, params)

    with pytest.raises(InvalidPublicSnapshot, match="record limit"):
        load_public_release(ReleaseRef("synthetic-release", "1"), request)


def test_distinguishes_absent_snapshot_from_incomplete_index(snapshot):
    ref = ReleaseRef("synthetic-release", "1")
    snapshot["pages"].pop(0)
    with pytest.raises(InvalidPublicSnapshot, match="missing a section"):
        load_public_release(ref, fixture_request(snapshot))
    snapshot["pages"].clear()
    with pytest.raises(PublicReleaseUnavailable, match="no available snapshot"):
        load_public_release(ref, fixture_request(snapshot))


def test_transport_rejects_an_oversized_response(monkeypatch):
    class Opener:
        def open(self, request, *, timeout):
            return io.BytesIO(b"[]" + b" " * 10)

    monkeypatch.setattr("geolab.public_data.build_opener", lambda handler: Opener())
    monkeypatch.setattr("geolab.public_data.MAX_RESPONSE_BYTES", 4)
    with pytest.raises(InvalidPublicSnapshot, match="byte limit"):
        supabase_public_request(ORIGIN, KEY)(CATALOG, {})
