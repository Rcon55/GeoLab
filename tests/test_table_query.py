import json
from pathlib import Path

from geolab.identity import local_source_ref
from geolab.table_query import parse_number, table_cell
from geolab.units.dictionary import UnitRule


def test_shared_s03_fixture():
    data = json.loads((Path(__file__).parent / 'fixtures/s03_table.json').read_text())
    source = local_source_ref('s03')
    first = table_cell(source, int(data['ordinals'][0]), 2, data['rows'][0][2], ',', UnitRule(100000))
    assert first['value'] == data['expected']['pressurePa']
    assert table_cell(source, 29, 2, '0', ',', UnitRule(100000))['value'] == 0
    assert table_cell(source, 9007199254740993, 2, '', ',', UnitRule(100000))['status'] == 'missing'
    assert table_cell(source, 9007199254740994, 2, 'bad', ',', UnitRule(100000))['status'] == 'invalid'
    assert table_cell(source, 29, 2, '0', ',', None)['status'] == 'unknown'
    assert parse_number('<0,05', ',') is None
    assert parse_number('0,1234567890123', ',') == 0.1234567890123


def test_query_and_correction_history_parity():
    from geolab.corrections import (
        effective_patches,
        initial_history,
        prepare_correction,
        redo,
        reset,
        undo,
    )
    from geolab.identity import field_ref, row_ref
    from geolab.table_query import query_table

    fixture = json.loads((Path(__file__).parent / 'fixtures/s03_table.json').read_text())
    source = local_source_ref('s03')
    fields = [{'ref': field_ref(source, i), 'name': name} for i, name in enumerate(fixture['headers'])]
    fields[2].update(quantity='pressure_pa', unit='bar', analysisUnit='Pa')
    schema = {'source': source, 'revision': 'original', 'decimal': ',', 'fields': fields}
    rows = [{'ordinal': ordinal, 'ref': row_ref(source, int(ordinal)), 'cells': cells} for ordinal, cells in zip(fixture['ordinals'], fixture['rows'], strict=True)]
    q = {'version': 1, 'source': source, 'revision': 'original', 'fields': [f['ref'] for f in fields], 'filters': [], 'sort': [], 'offset': 0, 'limit': 50}
    assert query_table(schema, rows, q)['rows'][0]['cells'][2]['value'] == 150000
    request = {'row': rows[0]['ref'], 'field': fields[2]['ref'], 'value': '1,25'}
    history = prepare_correction(schema, rows, initial_history(), [request], set(), 'local', 'test', 'r1', 'now')
    assert next(iter(effective_patches(history).values()))['newValue'] == '1,25'
    assert redo(undo(history))['current'] == 'r1'
    assert not effective_patches(reset(history, source, 'r2', 'now'))
    assert rows[0]['cells'][2] == '1,5'


def test_shared_text_order_and_page():
    from geolab.identity import field_ref
    from geolab.table_query import query_table
    doc = json.loads((Path(__file__).parent / 'fixtures/s03_table.json').read_text())
    source = local_source_ref('s03')
    fields = [{'ref': field_ref(source, i), 'name': name} for i, name in enumerate(doc['headers'])]
    schema = {'source': source, 'revision': 'original', 'decimal': ',', 'fields': fields}
    records = [{'ordinal': ordinal, 'cells': cells} for ordinal, cells in zip(doc['ordinals'], doc['rows'], strict=True)]
    query = {'version': 1, 'source': source, 'revision': 'original', 'fields': [f['ref'] for f in fields], 'filters': [], 'sort': [{'field': fields[1]['ref'], 'direction': 'ascending', 'domain': 'text'}, {'field': fields[2]['ref'], 'direction': 'descending'}], 'offset': 0, 'limit': 50}
    result = query_table(schema, records, query)
    assert [row['ordinal'] for row in result['rows']] == doc['expected']['textSort']
    page_fields = [{'ref': field_ref(source, i), 'name': name} for i, name in enumerate(doc['pageHeaders'])]
    records = [{'ordinal': str(i + 1), 'cells': cells} for i, cells in enumerate(doc['pageRows'])]
    result = query_table({**schema, 'fields': page_fields}, records, {**query, 'fields': [f['ref'] for f in page_fields], 'sort': [], 'offset': 100, 'limit': 20})
    assert result['matched'] == 125
    assert len(result['rows']) == 20
