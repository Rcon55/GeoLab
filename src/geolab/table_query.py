"""Reference table numeric parsing and bounded projection."""
import math
import re

from geolab.identity import field_ref, local_measurement_ref, row_ref


def parse_number(raw: str, decimal: str) -> float | None:
    sep = re.escape(decimal)
    if not re.fullmatch(rf'[+-]?(?:[0-9]+(?:{sep}[0-9]*)?|{sep}[0-9]+)(?:[eE][+-]?[0-9]+)?', raw.strip()):
        return None
    value = float(raw.strip().replace(decimal, '.'))
    return value if math.isfinite(value) else None


def table_cell(source: str, ordinal: int, column: int, raw: str, decimal: str, factor: float | None):
    number = parse_number(raw, decimal)
    value = number * factor if number is not None and factor is not None else None
    status = 'missing' if not raw.strip() else 'invalid' if number is None else 'unknown' if factor is None else 'valid' if math.isfinite(value) else 'invalid'
    return {'field': field_ref(source, column), 'measurement': local_measurement_ref(row_ref(source, ordinal), field_ref(source, column)), 'raw': raw, 'value': value if status == 'valid' else None, 'status': status}


def query_table(schema: dict, records: list[dict], query: dict) -> dict:
    """Evaluate the v1 bounded table contract without a product or database runtime."""
    from functools import cmp_to_key

    if query['version'] != 1 or (query['source'], query['revision']) != (schema['source'], schema['revision']):
        raise ValueError('Table revision unavailable.')
    limit, offset = query['limit'], query['offset']
    if type(limit) is not int or not 1 <= limit <= 100 or type(offset) is not int or offset < 0:
        raise ValueError('Invalid table window.')
    fields = schema['fields']
    indices = {field['ref']: index for index, field in enumerate(fields)}
    selected = query.get('rowRefs')
    selected = set(selected) if selected is not None else None
    decimal = schema['decimal']
    source = schema['source']

    def ref(record):
        return record.get('ref') or row_ref(source, int(record['ordinal']))

    def raw(record, index):
        return record['cells'][index] if index < len(record['cells']) else ''

    def factor(field):
        from geolab.units.dictionary import unit_factor
        try:
            return unit_factor(field['quantity'], field.get('inputUnit') or field['unit']) / unit_factor(field['quantity'], field['analysisUnit'])
        except (KeyError, TypeError):
            return None

    def value(record, index, normalized=False):
        result = parse_number(raw(record, index), decimal)
        scale = factor(fields[index]) if normalized else 1
        if result is None or scale is None or not math.isfinite(result * scale):
            return None
        return result * scale

    if not query['fields'] or len(set(query['fields'])) != len(query['fields']):
        raise ValueError('Unknown table field.')
    projection = [indices[field] for field in query['fields']]
    filters = [(indices[f['field']], f) for f in query['filters']]
    sort = [(indices[s['field']], s) for s in query['sort']]

    def matches(record, index, rule):
        text = raw(record, index)
        operator = rule['operator']
        if operator == 'empty':
            return not text.strip()
        if operator == 'filled':
            return bool(text.strip())
        if operator == 'category':
            return text in rule['categories']
        if operator == 'exact':
            return text == rule['value']
        if operator == 'contains':
            return rule['value'] in text
        normalized = rule.get('domain') == 'normalized'
        numeric = value(record, index, normalized)
        lower = parse_number(rule['value'], '.' if normalized else decimal)
        upper = parse_number(rule['upper'], '.' if normalized else decimal) if operator == 'range' else lower
        if lower is None or upper is None or lower > upper:
            raise ValueError('Invalid filter.')
        if numeric is None:
            return False
        if operator == 'gte':
            return numeric >= lower
        if operator == 'lte':
            return numeric <= lower
        return (numeric >= lower if rule['lowerClosed'] else numeric > lower) and (numeric <= upper if rule['upperClosed'] else numeric < upper)

    def compare(a, b):
        for index, key in sort:
            x, y = raw(a, index), raw(b, index)
            nx, ny = value(a, index, key.get('domain') == 'normalized'), value(b, index, key.get('domain') == 'normalized')
            mx = not x.strip() or key.get('domain') == 'normalized' and nx is None
            my = not y.strip() or key.get('domain') == 'normalized' and ny is None
            if mx != my:
                return int(mx) - int(my)
            if mx:
                continue
            if key.get('domain') != 'text' and nx is not None and ny is not None:
                order = (nx > ny) - (nx < ny)
            elif key.get('domain') != 'text' and (nx is None) != (ny is None):
                order = int(nx is None) - int(ny is None)
            else:
                order = (x > y) - (x < y)
            if order:
                return order if key['direction'] == 'ascending' else -order
        return int(a['ordinal']) - int(b['ordinal'])

    matched = [record for record in records if (selected is None or ref(record) in selected) and all(matches(record, index, rule) for index, rule in filters)]
    if sort:
        matched.sort(key=cmp_to_key(compare))
    output = []
    for record in matched[offset: offset + limit]:
        cells = []
        for index in projection:
            text = raw(record, index)
            original = record.get('original', record['cells'])
            field = fields[index]
            cell = table_cell(source, int(record['ordinal']), index, text, decimal, factor(field))
            cell.update(raw=original[index] if index < len(original) else '', effective=text, unit=field.get('unit'), analysisUnit=field.get('analysisUnit'))
            cells.append(cell)
        output.append({'ordinal': record['ordinal'], 'ref': ref(record), 'cells': cells})
    return {'source': source, 'revision': schema['revision'], 'total': len(records), 'matched': len(matched), 'rows': output, 'more': offset + limit < len(matched)}
