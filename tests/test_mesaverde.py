import pytest

from geolab.ingest.mesaverde import A1, A4, BLOCKS, HEADERS, key, stage, val
from geolab.ingest.mesaverde_detail import extract_sheet, reconcile, review_key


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


def test_detail_reconciliation_requires_matching_api_and_curve_points():
    data = stage(fixture(), 'synthetic')
    sample = data['samples'][0]
    sample.update(raw_api='0504506571', raw_depth_ft='100.00000000000001')
    curve = data['capillary_candidates'][0]
    curve.update(candidate_key=('test', '504506571', '100', ' A '), match_status='unresolved')
    test = {
        'candidate_key': review_key('test', '0504506571', '100', 'A'),
        'condition_label': 'ambient', 'block': 1, 'curve_id': 'detail',
    }
    point = dict(curve, curve_id='detail')
    link = next(reconcile(data, [test], [point]))
    assert link['status'] == 'unique_candidate'
    assert link['sample_row_ids'] == [sample['row_id']]
    assert link['comparable_pressures'] == 1

    point['reported_wetting_saturation_percent'] = 80
    assert next(reconcile(data, [test], [point]))['status'] == 'curve_conflict'
    assert next(reconcile(data, [test], []))['status'] == 'unresolved'
    assert next(reconcile(data, [test, dict(test, curve_id='repeat')], []))['status'] == 'ambiguous'

    curve['candidate_key'] = ('test', '504506570', '100', 'A')
    assert next(reconcile(data, [test], [point]))['detailed_curve_ids'] == []


def test_detail_points_preserve_missing_pressure_and_unit_conflicts():
    class Sheet:
        name = '#1_Amb_@_100'

        def __init__(self):
            self.rows = {
                3: ('Mercury Injection Capillary Pressure Analysis', '', '', ''),
                4: ('Well - TEST - 100 ft (A)', '', '', ''),
                13: ('(psia)', '(MPa)', '', '(% pore vol)'),
                14: ('', '', '', 100),
                15: (2, 13.8, '', 95),
            }

        def row_values(self, index):
            return self.rows.get(index, ('', '', '', ''))

        def cell_value(self, index, column):
            return self.row_values(index)[column]

        def cell_type(self, index, column):
            return 2 if isinstance(self.cell_value(index, column), (int, float)) else 0

    series, points, issues = [], [], []
    extract_sheet(Sheet(), 'synthetic', {1: ('0504506571', 'B9')}, series, points, issues)
    assert series[0]['candidate_key'] == ('TEST', '0504506571', '100', 'A')
    assert points[0]['reported_pc_psia'] is None
    assert points[1]['secondary_pressure_unit'] == '(MPa)'
    assert points[1]['reported_secondary_pressure'] == 13.8
    assert issues == [{
        'source_sheet': Sheet.name, 'source_cell': 'B14',
        'issue': 'pressure_unit_conflict', 'affected_rows': 1,
    }]
