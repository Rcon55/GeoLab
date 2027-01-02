"""Pure reference operations for prepared local measurement revisions."""
from copy import deepcopy
from math import isfinite

from geolab.identity import local_measurement_ref
from geolab.table_query import parse_number
from geolab.units.dictionary import unit_factor


def initial_history():
    return {'current': 'original', 'operations': [], 'redo': []}


def effective_patches(history, revision=None):
    revision = revision or history['current']
    chain = []
    while revision != 'original':
        op = next((op for op in history['operations'] if op['revision'] == revision), None)
        if op is None:
            raise ValueError('Table revision unavailable.')
        chain.insert(0, op)
        revision = op['parent']
    result = {}
    for op in chain:
        if op.get('reset'):
            result.clear()
        for patch in op['patches']:
            result[patch['measurementRef']] = patch
    return result


def prepare_correction(schema, records, history, requests, protected, author, reason, identifier, time):
    if schema['revision'] != history['current'] or not 1 <= len(requests) <= 1000 or not author.strip() or not reason.strip() or not identifier or any(o['id'] == identifier for o in history['operations']):
        raise ValueError('Enter an author and reason for a valid correction.')
    rows = {r['ref']: r for r in records}
    fields = {f['ref']: (i, f) for i, f in enumerate(schema['fields'])}
    previous = effective_patches(history)
    patches = []
    seen = set()
    for request in requests:
        row_ref, field_ref, new = request['row'], request['field'], request['value']
        index, field = fields[field_ref]
        measurement = local_measurement_ref(row_ref, field_ref)
        numeric = parse_number(new, schema['decimal'])
        try:
            factor = unit_factor(field['quantity'], field['unit']) / unit_factor(field['quantity'], field['analysisUnit'])
        except KeyError:
            factor = None
        if row_ref not in rows or field_ref in protected or measurement in seen or factor is None or (new.strip() and (numeric is None or not isfinite(numeric * factor))):
            raise ValueError('Invalid correction target or value.')
        seen.add(measurement)
        row = rows[row_ref]
        original = row.get('original', row['cells'])[index]
        patches.append({'row': row_ref, 'field': field_ref, 'measurementRef': measurement, 'originalValue': original, 'previousValue': previous.get(measurement, {}).get('newValue', original), 'newValue': new, 'unit': field['unit'], 'valueStatus': 'valid' if new.strip() else 'missing'})
    op = {'version': 1, 'id': identifier, 'source': schema['source'], 'parent': history['current'], 'revision': identifier, 'author': author, 'reason': reason, 'time': time, 'patches': patches}
    return {'current': identifier, 'operations': [*deepcopy(history['operations']), op], 'redo': []}


def undo(history):
    op = next((o for o in history['operations'] if o['revision'] == history['current']), None)
    return {**history, 'current': op['parent'], 'redo': [op['revision'], *history['redo']]} if op else history


def redo(history):
    op = next((o for o in history['operations'] if history['redo'] and o['revision'] == history['redo'][0] and o['parent'] == history['current']), None)
    return {**history, 'current': op['revision'], 'redo': history['redo'][1:]} if op else history


def reset(history, source, identifier, time):
    if history['current'] == 'original':
        return history
    return {'current': identifier, 'redo': [], 'operations': [*history['operations'], {'version': 1, 'id': identifier, 'source': source, 'parent': history['current'], 'revision': identifier, 'author': 'local', 'reason': 'Reset', 'time': time, 'patches': [], 'reset': True}]}
