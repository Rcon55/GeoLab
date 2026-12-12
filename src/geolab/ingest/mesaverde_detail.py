"""Read detailed Appendix 4 BIFF tables and build review-only identity evidence."""
import re
from collections import Counter, defaultdict
from decimal import Decimal, InvalidOperation

from .mesaverde import key, num

PSI_TO_PA = 6894.757293168
NUMERIC_CELL = 2  # xlrd.XL_CELL_NUMBER
CONDITIONS = {
    'Mercury Injection Capillary Pressure Analysis': 'ambient',
    'High Pressure Mercury Injection Capillary Pressure Analysis': 'confined',
    'Mercury Injection Drainage-Imbibition Capillary Pressure Analysis': 'cyclic',
}
SAMPLE = re.compile(
    r'(?:-\s*(?P<library>[\w.]+)|\((?P<alt_library>[\w.]+)\))\s*-?\s*'
    r'(?P<depth>\d+(?:\.\d+)?)\s*ft\s*(?:\((?P<plug>[^)]+)\))?\s*$',
    re.IGNORECASE,
)


def review_key(library, api, depth, plug):
    """Normalize Excel's trailing floating-point noise for review candidates."""
    if not re.fullmatch(r'\d{10}', api) or api == '9999999999' or not depth:
        return None
    # Source labels report depths to at most hundredths of a foot.
    try:
        value = Decimal(depth)
        if not value.is_finite():
            return None
        rounded = round(value, 2)
    except InvalidOperation:
        return None
    if abs(rounded - value) <= Decimal('0.000000001'):
        depth = str(rounded)
    return key(library.strip().upper(), api, depth, plug.strip())


def read_detail(path, sha, summary):
    try:
        import xlrd
    except ImportError as exc:
        raise ValueError('Install GeoLab with the mesaverde-xls extra to read detail XLS') from exc
    if path.stat().st_size > 64 * 1024**2:
        raise ValueError('Detailed workbook exceeds 64 MiB')
    book = xlrd.open_workbook(path, on_demand=True)
    try:
        index = book.sheet_by_name('Index')
        wells = {}
        for row in range(8, index.nrows):
            label, description = index.row_values(row)[:2]
            group = re.fullmatch(r'#(\d+)', str(label))
            api = re.search(r'\b[0-9xX]{10}\b', str(description))
            if group and api:
                group_id = int(group[1])
                if group_id in wells:
                    raise ValueError(f'Duplicate well group {group_id} in Index')
                wells[group_id] = (api[0], f'B{row + 1}')
        series, points, issues = [], [], []
        for name in book.sheet_names():
            if name in {'Index', 'Index (2)'}:
                continue
            sheet = book.sheet_by_name(name)
            extract_sheet(sheet, sha, wells, series, points, issues)
            book.unload_sheet(name)
    finally:
        book.release_resources()
    links = list(reconcile(summary, series, points))
    return {
        'detail_series': series, 'detail_points': points, 'detail_issues': issues,
        'detail_links': links,
        'detail_xls': {
            'sha256': sha, 'status': 'review_required',
            'test_sheets': len({s['source_sheet'] for s in series}),
            'series': len(series), 'points': len(points),
            'missing_pressure': sum(p['reported_pc_psia'] is None for p in points),
            'missing_saturation': sum(p['reported_wetting_saturation_percent'] is None
                                      for p in points),
            'issues': dict(Counter(i['issue'] for i in issues)),
            'summary_link_status': dict(Counter(link['status'] for link in links)),
            'new_summary_candidates': sum(link['status'] == 'unique_candidate'
                                          and link['prior_status'] == 'unresolved' for link in links),
        },
    }


def extract_sheet(sheet, sha, wells, series, points, issues):
    name = sheet.name
    group = re.match(r'#(\d+)_', name)
    condition = CONDITIONS.get(sheet.cell_value(3, 0))
    if not group or not condition:
        raise ValueError(f'{name}: unrecognized test sheet')
    api, api_cell = wells.get(int(group[1]), ('', None))
    label = sheet.cell_value(4, 0)
    match = SAMPLE.search(label)
    library, depth, plug = ('', '', '')
    if match:
        library = match['library'] or match['alt_library']
        depth, plug = match['depth'], match['plug'] or ''
    identity = review_key(library, api, depth, plug)
    if identity is None:
        issues.append({'source_sheet': name, 'source_cell': 'A5',
                       'issue': 'incomplete_identity'})
    headers = (14, 57, 100, 143, 186, 229) if condition == 'cyclic' else (14,)
    for block, header in enumerate(headers):
        a, b, _, d = sheet.row_values(header - 1)[:4]
        if (a, d) != ('(psia)', '(% pore vol)') or b not in {'(kPa)', '(MPa)'}:
            raise ValueError(f'{name}:{header}: unexpected pressure/saturation units')
        series_id = f'{sha}:{name}:{header}'
        series.append({
            'curve_id': series_id, 'source_sheet': name, 'source_header_row': header,
            'reported_sample': label, 'sample_cell': 'A5', 'reported_library': library,
            'reported_depth_ft': depth, 'reported_plug': plug, 'reported_api': api,
            'api_source_sheet': 'Index', 'api_cell': api_cell, 'candidate_key': identity,
            'condition_label': condition, 'block': block + 1,
            'reported_confining_pressure': sheet.cell_value(5, 0) or None,
            'method': 'mercury_injection', 'phase': 'unknown', 'status': 'review_required',
        })
        unit_conflicts = 0
        for row in range(header, header + 35):
            values = [sheet.cell_value(row, col) for col in (0, 1, 3)]
            if all(v == '' for v in values):
                continue
            parsed = []
            for col, value in zip('ABD', values):
                if sheet.cell_type(row, ord(col) - ord('A')) == NUMERIC_CELL:
                    parsed.append(num(value))
                else:
                    parsed.append(None)
                    if value != '':
                        issues.append({'source_sheet': name, 'source_cell': f'{col}{row + 1}',
                                       'issue': 'non_numeric', 'reported_value': value})
            pc, secondary, saturation = parsed
            if pc is not None and secondary is not None and pc >= 2:
                factor = 1e3 if b == '(kPa)' else 1e6
                if abs(secondary * factor - pc * PSI_TO_PA) > max(factor, pc * PSI_TO_PA * .01):
                    unit_conflicts += 1
            fraction = saturation / 100 if saturation is not None else None
            if fraction is not None and not 0 <= fraction <= 1:
                issues.append({'source_sheet': name, 'source_cell': f'D{row + 1}',
                               'issue': 'saturation_range'})
                fraction = None
            points.append({
                'curve_id': series_id, 'source_sheet': name, 'source_row': row + 1,
                'pressure_cell': f'A{row + 1}', 'secondary_pressure_cell': f'B{row + 1}',
                'source_cell': f'D{row + 1}', 'reported_pc_psia': pc,
                'reported_secondary_pressure': secondary, 'secondary_pressure_unit': b,
                'pc_pa_candidate': pc * PSI_TO_PA if pc is not None else None,
                'reported_wetting_saturation_percent': saturation, 'wetting_fraction': fraction,
            })
        if unit_conflicts:
            issues.append({'source_sheet': name, 'source_cell': f'B{header}',
                           'issue': 'pressure_unit_conflict', 'affected_rows': unit_conflicts})


def saturation_by_pressure(points):
    curves = defaultdict(lambda: defaultdict(list))
    for point in points:
        pressure = point['reported_pc_psia']
        saturation = point['reported_wetting_saturation_percent']
        if pressure is not None and saturation is not None:
            curves[point['curve_id']][num(pressure)].append(num(saturation))
    return curves


def reconcile(summary, series, points):
    samples = defaultdict(list)
    detailed = defaultdict(list)
    for row in summary['samples']:
        normalized = review_key(row['raw_library'], row['raw_api'],
                                row['raw_depth_ft'], row['raw_plug'])
        if normalized:
            samples[normalized].append(row['row_id'])
    for test in series:
        if test['candidate_key']:
            identity = test['candidate_key']
            test['sample_row_ids'] = samples.get(identity, [])
            detailed[(identity[0], identity[2], identity[3], test['condition_label'],
                      test['block'])].append(test)
        else:
            test['sample_row_ids'] = []
    summary_values = saturation_by_pressure(summary['capillary_candidates'])
    detailed_values = saturation_by_pressure(points)
    summary_curves = {c['curve_id']: c for c in summary['capillary_candidates']}
    for point in summary_curves.values():
        block = 1
        if point['condition_label'] == 'cyclic':
            block = 2 * point['cycle'] - (point['branch'] == 'drainage')
        prior = point['candidate_key']
        candidates = []
        if prior:
            library, api, depth, plug = prior
            api = api.strip()
            if re.fullmatch(r'\d{9,10}', api):
                normalized = review_key(library, api.zfill(10), depth, plug)
                if normalized:
                    lookup = (normalized[0], normalized[2], normalized[3],
                              point['condition_label'], block)
                    candidates = [t for t in detailed[lookup] if t['candidate_key'] == normalized]
        ids = candidates[0]['sample_row_ids'] if len(candidates) == 1 else []
        compared = conflicts = 0
        if len(candidates) == 1:
            left = summary_values[point['curve_id']]
            right = detailed_values[candidates[0]['curve_id']]
            for pressure in left.keys() & right.keys():
                if len(left[pressure]) == len(right[pressure]) == 1:
                    compared += 1
                    conflicts += abs(left[pressure][0] - right[pressure][0]) > 0.11
        status = 'unresolved'
        if len(candidates) > 1 or len(ids) > 1:
            status = 'ambiguous'
        elif conflicts:
            status = 'curve_conflict'
        elif len(ids) == 1 and compared:
            status = 'unique_candidate'
        yield {
            'summary_curve_id': point['curve_id'], 'prior_status': point['match_status'],
            'detailed_curve_ids': [t['curve_id'] for t in candidates],
            'sample_row_ids': ids, 'status': status, 'comparable_pressures': compared,
            'saturation_conflicts': conflicts,
        }
