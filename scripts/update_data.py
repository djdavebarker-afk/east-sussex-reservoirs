"""Collect published readings. Python standard library only; no API keys."""
import calendar
import datetime as dt
import html
import json
import math
from pathlib import Path
import re
import sys
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'docs/data/reservoirs.json'
SEW = 'https://www.southeastwater.co.uk/about/locations/reservoir-levels/'
BW = 'https://www.bristolwater.co.uk/en/reservoir-storage'
ITEM = 'e1c32be0b2364924b24403e80f95904d'
SW = 'https://www.arcgis.com/home/item.html?id=' + ITEM
EA = 'https://www.gov.uk/government/publications/water-situation-local-area-reports'
FARMOOR_SOURCE = EA
PROJECT = 'https://www.thames-sro.co.uk/projects/white-horse-reservoir-previously-known-as-south-east-strategic-reservoir-option-sesro/'
CATALOG = [
 ('arlington', 'Arlington', 'East Sussex', 'sew'),
 ('darwell', 'Darwell', 'East Sussex', 'sw'),
 ('powdermill', 'Powdermill', 'East Sussex', 'sw'),
 ('bewl', 'Bewl Water', 'Kent / East Sussex border', 'sw'),
 ('ardingly', 'Ardingly', 'Nearby · West Sussex', 'sew'),
 ('weirwood', 'Weir Wood', 'Nearby · regional context', 'sw'),
 ('chewvalley', 'Chew Valley Lake', 'Nearby · Bath and North East Somerset', 'bw'),
 ('blagdon', 'Blagdon Lake', 'North Somerset', 'bw'),
 ('cheddar', 'Cheddar Reservoir', 'Nearby · Somerset', 'bw'),
 ('barrow', 'Barrow reservoirs', 'North Somerset · reservoir group', 'bw'),
 ('farmoor', 'Farmoor Reservoir', 'Oxfordshire · Farmoor 1 & 2 complex', 'ea'),
]

def fetch(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'SussexReservoirDashboard/1.0 (public reservoir data)'})
    with urllib.request.urlopen(req, timeout=40) as response:
        return response.read().decode('utf-8')

def point(date, value, today=None):
    today = today or dt.datetime.now(dt.timezone.utc).date()
    parsed = dt.date.fromisoformat(date)
    value = float(value)
    if not math.isfinite(value) or not 0 <= value <= 110:
        raise ValueError('Invalid storage percentage')
    if parsed > today or parsed.year < 2000:
        raise ValueError('Invalid measurement date')
    return {'date': date, 'percent': value}

def parse_sew(raw):
    text = html.unescape(re.sub('<[^>]+>', ' ', raw))
    text = re.sub(r'\s+', ' ', text)
    pattern = (r'As of (?:[A-Za-z]+ )?(\d{1,2} [A-Za-z]+ \d{4}),? '
               r'Ardingly Reservoir and Arlington Reservoir are ([\d.]+) (?:per cent|%) '
               r'and ([\d.]+) (?:per cent|%) full,? respectively')
    matches = re.findall(pattern, text, re.I)
    if not matches:
        raise ValueError('Supplier page format changed; dated percentages not found')
    rows = []
    for date, ardingly, arlington in matches:
        day = dt.datetime.strptime(date, '%d %B %Y').date().isoformat()
        rows.append((point(day, ardingly), point(day, arlington)))
    latest = max(rows, key=lambda row: row[0]['date'])
    return {'ardingly': [latest[0]], 'arlington': [latest[1]]}

def parse_bw(raw):
    # Match each dated reservoir statement; never use the combined total or last year's value.
    text = html.unescape(re.sub('<[^>]+>', ' ', raw))
    text = re.sub(r'\s+', ' ', text)
    result = {}
    for key, name in [('cheddar', 'Cheddar'), ('chewvalley', 'Chew Valley Lake'),
                      ('blagdon', 'Blagdon Lake'), ('barrow', 'Barrow')]:
        pattern = (re.escape(name) + r'(?: Reservoirs?)? (\d{1,2}/\d{1,2}/\d{4}) '
                   + re.escape(name) + r'(?: reservoirs?)? storage is at ([\d.]+)\s*%')
        matches = re.findall(pattern, text, re.I)
        rows = [point(dt.datetime.strptime(date, '%d/%m/%Y').date().isoformat(), value)
                for date, value in matches]
        if not rows and key != 'barrow':
            raise ValueError('Bristol Water page changed; dated reading missing for ' + name)
        result[key] = rows
    return result


def report_links(raw):
    # Discover the dated Thames summary from the official collection, including year rollover.
    paths = re.findall(r'href=["\']([^"\']*thames-water-situation-[a-z]+-\d{4}-summary)["\']', raw, re.I)
    reports = {}
    for path in paths:
        match = re.search(r'thames-water-situation-([a-z]+)-(\d{4})-summary$', path, re.I)
        try:
            month = dt.datetime.strptime(match[1], '%B').month
            year = int(match[2])
            day = dt.date(year, month, calendar.monthrange(year, month)[1])
        except (ValueError, TypeError):
            continue
        url = urllib.parse.urljoin(EA, html.unescape(path))
        if urllib.parse.urlsplit(url).netloc == 'www.gov.uk' and day <= dt.datetime.now(dt.timezone.utc).date():
            reports[day] = url
    if not reports:
        raise ValueError('No dated Thames monthly summary found on GOV.UK')
    return sorted(reports.items(), reverse=True)


def parse_farmoor(raw, day):
    text = html.unescape(re.sub('<[^>]+>', ' ', raw))
    text = re.sub(r'\s+', ' ', text)
    # Require the specific reservoir and reporting month, excluding prior-month and London totals.
    matches = re.findall(r'Farmoor Reservoir ended '+day.strftime('%B')+r' at ([\d.]+)% of capacity', text, re.I)
    if len(set(matches)) != 1:
        raise ValueError('Dated Farmoor percentage not found or ambiguous in monthly summary')
    return {'farmoor': [point(day.isoformat(), matches[0])]}


def collect_farmoor():
    global FARMOOR_SOURCE
    day, url = report_links(fetch(EA))[0]
    readings = parse_farmoor(fetch(url), day)
    FARMOOR_SOURCE = url
    return readings


def parse_sw(features):
    result = {key: [] for key in ('bewl', 'darwell', 'powdermill', 'weirwood')}
    for feature in features:
        row = feature['attributes']
        name = re.sub('[^a-z]', '', row['RESERVOIR_NAME'].lower()).replace('reservoir', '')
        name = {'bewlwater': 'bewl'}.get(name, name)
        if name not in result:
            continue
        if row['CURRENT_PERCENTAGE'] is None:
            continue
        day = dt.datetime.fromtimestamp(row['DATE'] / 1000, dt.timezone.utc).date().isoformat()
        result[name].append(point(day, row['CURRENT_PERCENTAGE']))
    if any(not rows for rows in result.values()):
        raise ValueError('Southern Water feed is missing a reservoir')
    return result

def collect_sw():
    meta = json.loads(fetch('https://www.arcgis.com/sharing/rest/content/items/' + ITEM + '?f=json'))
    if meta.get('accessInformation') != 'Southern Water':
        raise ValueError('Unexpected data publisher')
    base = meta['url'] + '/0/query?'
    cutoff = (dt.datetime.now(dt.timezone.utc).date() - dt.timedelta(days=730)).isoformat()
    features = []
    for offset in range(0, 20000, 1000):
        query = urllib.parse.urlencode({'where': "DATE >= TIMESTAMP '" + cutoff + " 00:00:00'",
            'outFields': 'RESERVOIR_NAME,DATE,CURRENT_PERCENTAGE', 'returnGeometry': 'false',
            'orderByFields': 'ObjectId ASC', 'resultOffset': offset, 'resultRecordCount': 1000, 'f': 'json'})
        response = json.loads(fetch(base + query))
        if 'error' in response:
            raise ValueError('Southern Water API query failed')
        batch = response.get('features', [])
        features.extend(batch)
        if not response.get('exceededTransferLimit'):
            return parse_sw(features)
        if not batch:
            raise ValueError('Incomplete API pagination')
    raise ValueError('API pagination limit exceeded')

def merge(old, new):
    by_date = {p['date']: p for p in old}
    by_date.update({p['date']: p for p in new})
    return sorted(by_date.values(), key=lambda p: p['date'])

def main(include_news=False):
    previous = json.loads(DATA.read_text()) if DATA.exists() else {'reservoirs': []}
    old = {r['id']: r for r in previous['reservoirs']}
    checked = dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')
    readings, errors = {}, {}
    for source, collect in [('sew', lambda: parse_sew(fetch(SEW))), ('sw', collect_sw), ('bw', lambda: parse_bw(fetch(BW))), ('ea', collect_farmoor)]:
        try:
            readings.update(collect())
        except Exception as exc:
            errors[source] = str(exc)
            print(f'::warning::{source}: {exc}', file=sys.stderr)
    reservoirs = []
    for key, name, area, source in CATALOG:
        previous_row = old.get(key, {})
        history = merge(previous_row.get('history', []), readings.get(key, []))
        reservoirs.append({'id': key, 'name': name, 'area': area,
            'kind': 'reservoir',
            'region': 'oxford' if source == 'ea' else 'north-somerset' if source == 'bw' else 'sussex',
            'operator': {'sew': 'South East Water', 'sw': 'Southern Water', 'bw': 'Bristol Water', 'ea': 'Thames Water · EA report'}[source],
            'source_url': (previous_row.get('source_url', EA) if source == 'ea' and source in errors else {'sew': SEW, 'sw': SW, 'bw': BW, 'ea': FARMOOR_SOURCE}[source]),
            'availability_note': ('A separate Barrow storage percentage is not published on the monitored Bristol Water page.' if key == 'barrow' and not readings.get(key) else None),
            'cadence': 'Monthly Environment Agency report' if source == 'ea' else 'Dated supplier publication' if source in ('sew', 'bw') else 'Periodic open-data publication',
            'stale_after_days': 14 if source in ('sew', 'bw') else 45,
            'checked_at': checked,
            'last_success_at': previous_row.get('last_success_at') if source in errors else checked,
            'error': errors.get(source), 'history': history,
            'latest': history[-1] if history else None})
    reservoirs.append({'id':'whitehorse', 'name':'White Horse Reservoir (Abingdon / SESRO)',
        'area':'Oxfordshire · proposed project', 'region':'oxford', 'kind':'project',
        'operator':'Thames Water project', 'source_url':PROJECT,
        'availability_note':'Proposed reservoir, not in operation. See dated news for the planning position.',
        'cadence':'Project updates only', 'checked_at':None, 'last_success_at':None,
        'error':None, 'history':[], 'latest':None, 'stale_after_days':45})
    output = {'generated_at': checked, 'reservoirs': reservoirs}
    if 'news' in previous:
        output['news'] = previous['news']
    if include_news:
        try:
            try:
                from .news_collector import collect_news
            except ImportError:
                from news_collector import collect_news
            seeds = json.loads((ROOT / 'docs/news-seed.json').read_text())['items']
            output['news'] = collect_news(previous.get('news'), seeds)
            if output['news'].get('error_count'):
                print('::warning::Some news sources could not be checked; see site source-check details.', file=sys.stderr)
        except Exception as exc:
            output['news'] = {**previous.get('news', {}), 'attempted_at': checked, 'error': str(exc)}
            print(f'::warning::News check failed: {exc}', file=sys.stderr)
    DATA.parent.mkdir(parents=True, exist_ok=True)
    temp = DATA.with_suffix('.tmp')
    temp.write_text(json.dumps(output, indent=2) + '\n')
    temp.replace(DATA)
    print('Saved readings for', sum(bool(r['latest']) for r in reservoirs), 'of', len(reservoirs), 'reservoir entries')
    return bool(errors)

if __name__ == '__main__':
    sys.exit(main(include_news=True))
