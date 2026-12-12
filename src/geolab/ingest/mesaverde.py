"""Source-specific, offline Mesaverde staging. Never publishes or connects to a database."""
import argparse
import hashlib
import json
import math
import re
from collections import Counter
from decimal import Decimal, InvalidOperation
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

NS = {'s': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
A1 = 'Appendix 1 K-Phi-GD'
A4 = 'Appendix 4 Capillary Pressure'
MD = 9.869233e-16
FIELDS = {'M': ('porosity', '%', '1', .01), 'N': ('grain_density', 'g/cc', 'kg/m3', 1000),
          'O': ('routine_gas_permeability', 'mD', 'm2', MD),
          'P': ('klinkenberg_gas_permeability', 'mD', 'm2', MD),
          'Q': ('klinkenberg_b', '(psia)', 'Pa', 6894.757293168)}
HEADERS = ['USGS Library Number', 'API Number', 'Plug Depth', 'Plug Letter',
           'Ambient Porosity', 'Grain Density', 'Routine Gas Permeability',
           'in situ Klinkenberg Gas Permeability', 'in situ Klinkenberg constant b']
BLOCKS = [(12, 21, 56, 'ambient', None, 'unknown'),
          (63, 72, 107, 'confined', None, 'unknown'),
          (114, 123, 158, 'cyclic', 1, 'drainage'),
          (114, 166, 201, 'cyclic', 1, 'imbibition'),
          (114, 209, 244, 'cyclic', 2, 'drainage'),
          (114, 252, 287, 'cyclic', 2, 'imbibition'),
          (114, 295, 330, 'cyclic', 3, 'drainage'),
          (114, 338, 373, 'cyclic', 3, 'imbibition')]


def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def read_sheets(path):
    with ZipFile(path) as z:
        if sum(i.file_size for i in z.infolist()) > 100 * 1024**2:
            raise ValueError('Workbook exceeds expanded-size limit')
        w = ET.fromstring(z.read('xl/workbook.xml'))
        rel = ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))
        paths = {r.get('Id'): r.get('Target') for r in rel}
        strings = []
        if 'xl/sharedStrings.xml' in z.namelist():
            root = ET.fromstring(z.read('xl/sharedStrings.xml'))
            strings = [''.join(t.text or '' for t in si.findall('.//s:t', NS))
                       for si in root.findall('s:si', NS)]
        result = {}
        for sheet in w.findall('s:sheets/s:sheet', NS):
            name = sheet.get('name')
            if name not in (A1, A4):
                continue
            rid = sheet.get('{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id')
            target = paths[rid]
            target = target.lstrip('/') if target.startswith('/') else 'xl/' + target
            if not re.fullmatch(r'xl/worksheets/sheet\d+\.xml', target):
                raise ValueError('Unexpected sheet path')
            rows = {}
            for row in ET.fromstring(z.read(target)).findall('s:sheetData/s:row', NS):
                cells = {}
                for c in row.findall('s:c', NS):
                    col = re.sub(r'\d', '', c.get('r'))
                    v = c.find('s:v', NS)
                    if c.find('s:f', NS) is not None or c.get('t') == 'e':
                        cells[col] = ('unresolved', v.text if v is not None else '')
                    elif v is not None and v.text is not None:
                        cells[col] = ('value', strings[int(v.text)] if c.get('t') == 's' else v.text)
                    elif c.get('t') == 'inlineStr':
                        cells[col] = ('value', ''.join(t.text or '' for t in c.findall('.//s:t', NS)))
                rows[int(row.get('r'))] = cells
            result[name] = rows
        if set(result) != {A1, A4}:
            raise ValueError('Required source sheets not found')
        return result


def val(row, col):
    kind, value = row.get(col, ('value', ''))
    if kind != 'value':
        raise ValueError(f'Unresolved formula or error in column {col}')
    return value.strip()


def num(raw):
    v = float(raw)
    if not math.isfinite(v):
        raise ValueError('Nonfinite value')
    return v


def key(library, api, depth, letter):
    try:
        d = Decimal(depth)
        if not d.is_finite() or not all((library, api, letter)):
            return None
        return (library, api, format(d.normalize(), 'f'), letter.upper())
    except InvalidOperation:
        return None


def stage(sheets, sha):
    rows = sheets[A1]
    if [val(rows[8], c) for c in 'ACKLMNOPQ'] != HEADERS:
        raise ValueError('Appendix 1 header mismatch')
    if [val(rows[9], c) for c in 'KMNOPQ'] != ['ft', '%', 'g/cc', 'mD', 'mD', '(psia)']:
        raise ValueError('Appendix 1 unit mismatch')
    candidates = []
    for n, row in sorted(rows.items()):
        if n < 10 or not any(val(row, c) for c in 'ACKLMNOPQ'):
            continue
        k = key(*(val(row, c) for c in 'ACKL'))
        candidates.append((n, row, k))
    counts = Counter(k for _, _, k in candidates if k is not None)
    samples, observations, issues = [], [], []
    for n, row, k in candidates:
        state = 'missing_identity' if k is None else 'ambiguous_identity' if counts[k] > 1 else 'candidate'
        rid = f'{sha}:A1:{n}'
        samples.append({'row_id': rid, 'candidate_key': k, 'identity_status': state,
                        'source_row': n, 'raw_library': val(row, 'A'), 'raw_api': val(row, 'C'),
                        'raw_depth_ft': val(row, 'K'), 'raw_plug': val(row, 'L'),
                        'rock_type_code': val(row, 'R'), 'formation': val(row, 'S')})
        if state != 'candidate':
            issues.append({'row_id': rid, 'issue': state})
        for c, (prop, unit, canonical, factor) in FIELDS.items():
            raw = val(row, c)
            if not raw:
                continue
            v = num(raw) * factor
            if v < 0 or (prop == 'porosity' and v > 1):
                issues.append({'row_id': rid, 'issue': 'range', 'cell': f'{c}{n}'})
                continue
            observations.append({'row_id': rid, 'source_sheet': A1, 'source_cell': f'{c}{n}',
                                 'reported_property': prop, 'original_value': raw, 'original_unit': unit,
                                 'value': v, 'unit': canonical, 'identity_status': state,
                                 'status': 'review_required'})
    curves = []
    a = sheets[A4]
    for meta, header, end, condition, cycle, branch in BLOCKS:
        if val(a[header], 'A') != '(psia)' or val(a[header], 'B') != '(kPa)':
            raise ValueError('Capillary header mismatch')
        if val(a[meta], 'A') != 'Well ID - Sample Depth ft (Plug Letter) =':
            raise ValueError('Capillary identity header mismatch')
        for col in a[meta]:
            if col in {'A', 'B', 'C', 'D', 'E'} or not val(a[meta], col):
                continue
            if val(a[header], col) != '(% pore vol)':
                raise ValueError('Unexpected saturation unit')
            label = val(a[meta], col)
            api = val(a[meta-2], col)
            m = re.fullmatch(r'\s*(\S+)\s*-\s*([\d.]+)\s*ft\s*\(([^)]+)\)\s*', label)
            k = key(m[1], api, m[2], m[3]) if m else None
            match = 'unique_candidate' if k is not None and counts[k] == 1 else 'unresolved'
            for n in range(header+1, end+1):
                row = a.get(n, {})
                sat = val(row, col)
                if not sat:
                    continue
                v = num(sat) / 100
                if not 0 <= v <= 1:
                    issues.append({'source_sheet': A4, 'source_cell': f'{col}{n}', 'issue': 'range'})
                    continue
                pc = val(row, 'A')
                curves.append({'source_sheet': A4, 'source_cell': f'{col}{n}',
                               'curve_id': f'{sha}:A4:{header}:{col}', 'reported_sample': label,
                               'reported_api': api, 'candidate_key': k, 'match_status': match,
                               'condition_label': condition, 'cycle': cycle, 'branch': branch,
                               'pressure_cell': f'A{n}', 'reported_pc_psia': pc or None,
                               'pc_pa_candidate': num(pc)*6894.757293168 if pc else None,
                               'reported_pc_kpa': val(row, 'B') or None,
                               'reported_wetting_saturation_percent': sat, 'wetting_fraction': v,
                               'phase': 'unknown', 'status': 'review_required'})
    report = {'source_sha256': sha, 'sample_rows': len(samples),
              'identity_status': dict(Counter(s['identity_status'] for s in samples)),
              'scalar_observations': dict(Counter(o['reported_property'] for o in observations)),
              'curve_series': len({c['curve_id'] for c in curves}), 'curve_points': len(curves),
              'curve_match_status': dict(Counter(c['match_status'] for c in curves)),
              'issues': len(issues), 'publication_allowed': False}
    return {'samples': samples, 'observations': observations, 'capillary_candidates': curves,
            'issues': issues, 'report': report}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('summary', type=Path)
    p.add_argument('--out', type=Path, required=True, help='New local directory; keep outside Git')
    p.add_argument('--detail-xls', type=Path, help='Stage the detailed Appendix 4 workbook')
    args = p.parse_args()
    data = stage(read_sheets(args.summary), digest(args.summary))
    if args.detail_xls:
        from .mesaverde_detail import read_detail

        detail = read_detail(args.detail_xls, digest(args.detail_xls), data)
        data['report']['detail_xls'] = detail.pop('detail_xls')
        data.update(detail)
    args.out.mkdir(parents=True, exist_ok=False)
    for name, records in data.items():
        path = args.out / (name + ('.json' if name == 'report' else '.jsonl'))
        with path.open('x', encoding='utf-8') as f:
            if name == 'report':
                json.dump(records, f, indent=2, allow_nan=False)
            else:
                for record in records:
                    f.write(json.dumps(record, allow_nan=False) + '\n')
    print(json.dumps(data['report'], indent=2))


if __name__ == '__main__':
    main()
