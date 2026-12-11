import pytest

from geolab.ingest.mesaverde import A1, A4, BLOCKS, HEADERS, key, stage, val


def row(values):
    return {c: ('value', str(v)) for c, v in values.items()}


def fixture():
    a1 = {
        8: row(dict(zip('ACKLMNOPQ', HEADERS))),
        9: row(dict(zip('KMNOPQ', ['ft', '%', 'g/cc', 'mD', 'mD', '(psia)']))),
        10: row(dict(zip('ACKLMNOPQ', ['test', '001', 100, 'A', 20, 2.65, 10, 9, 1]))),
        11: row(dict(zip('ACKLM', ['test', '001', 200, 'B', 10]))),
        12: row(dict(zip('ACKLM', ['test', '001', 200, 'b', 12]))),
        13: row(dict(zip('ACKM', ['test', '001', 300, 4]))),
    }
    a4 = {}
    for meta, head, _, _, _, _ in BLOCKS:
        a4[meta] = row({'A': 'Well ID - Sample Depth ft (Plug Letter) =',
                        'AB': 'test - 100 ft (A)'})
        a4[meta-2] = row({'AB': '001'})
        a4[head] = row({'A': '(psia)', 'B': '(kPa)', 'AB': '(% pore vol)'})
        a4[head+1] = row({'A': 10, 'B': 68.9, 'AB': 75})
    return {A1: a1, A4: a4}


def test_review_preserves_repeats_and_phase():
    result = stage(fixture(), 'synthetic')
    assert result['report']['identity_status'] == {
        'candidate': 1, 'ambiguous_identity': 2, 'missing_identity': 1}
    assert len(result['observations']) == 8
    assert result['observations'][0]['value'] == pytest.approx(.2)
    assert result['report']['curve_series'] == 8
    assert result['capillary_candidates'][0]['phase'] == 'unknown'
    assert result['capillary_candidates'][0]['match_status'] == 'unique_candidate'
    assert not result['report']['publication_allowed']


def test_refuse_unexpected_units_and_unresolved_cells():
    s = fixture()
    s[A1][9]['O'] = ('value', 'D')
    with pytest.raises(ValueError, match='unit'):
        stage(s, 'synthetic')
    with pytest.raises(ValueError, match='Unresolved'):
        val({'A': ('unresolved', '1')}, 'A')
    assert key('test', '001', '100.00', 'a') == ('test', '001', '100', 'A')
    assert key('test', '001', '100', '') is None
