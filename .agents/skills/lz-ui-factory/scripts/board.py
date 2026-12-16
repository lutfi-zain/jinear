#!/usr/bin/env python3
"""Check a prototype against its scope and emit an offline board or JSON handoff."""

import argparse
import json
import math
import re
import sys
from fractions import Fraction
from html.parser import HTMLParser
from pathlib import Path

ASSETS = Path(__file__).resolve().parents[1] / 'assets'
VIEWER = ASSETS / 'viewer.html'
AUDIT = ASSETS / 'audit.js'
REFERENCE = 'system.gallery'
RECOVERY = {'empty', 'loading', 'error'}
CAPTION = 90


def require(condition, message):
    if not condition:
        raise ValueError(message)


def fields(obj, label, required, optional=()):
    require(isinstance(obj, dict), f'Expected a {label} object')
    missing = required - obj.keys()
    require(not missing, f'Missing {label} fields: {sorted(missing)}')
    extra = (obj.keys() - required).difference(optional)
    require(not extra, f'Unknown {label} fields: {sorted(extra)}')


def text(value, label):
    require(isinstance(value, str) and value.strip(), f'Expected nonempty {label}')
    return value


def slug(value):
    require(re.fullmatch('[a-z][a-z0-9-]*', text(value, 'identifier')), f'Invalid ID: {value}')
    return value


def strings(values, label, identifiers=False):
    require(isinstance(values, list) and values, f'Expected nonempty list: {label}')
    seen = set()
    for value in values:
        if identifiers:
            slug(value)
        else:
            text(value, label)
        require(value not in seen, f'Duplicate {label}: {value}')
        seen.add(value)
    return seen


def unique(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, f'Duplicate field: {key}')
        result[key] = value
    return result


def read_local(path):
    require(not path.is_symlink(), f'Expected a local file: {path}')
    return path.read_text(encoding='utf-8')


def read_json(path):
    try:
        return json.loads(read_local(path), object_pairs_hook=unique)
    except ValueError as exc:
        raise ValueError(f'{path}: {exc}') from exc


def check_views(board):
    views = board['views']
    require(isinstance(views, dict) and views, 'No viewports')
    mobile = desktop = False
    for key, size in views.items():
        slug(key)
        require(isinstance(size, list) and len(size) == 2 and
                all(type(n) is int and 0 < n <= 16384 for n in size), f'Invalid dimensions: {key}')
        mobile |= 320 <= size[0] <= 440
        desktop |= size[0] >= 1024
    if mobile and desktop:
        require('viewportException' not in board, 'Stale viewportException: both platforms present')
    else:
        text(board.get('viewportException'), 'viewportException for missing mobile or desktop view')


def check_pages(pages, scope):
    require(isinstance(pages, list) and len(pages) >= 2, 'Declare system and product pages')
    identity = {'id', 'role', 'route', 'states'}
    products = {}
    for index, page in enumerate(pages):
        fields(page, f'pages[{index}]', identity | {'name', 'components'}, {'exceptions'})
        key = slug(page['id'])
        require(key not in products, f'Duplicate page: {key}')
        for field in ('name', 'role', 'route'):
            text(page[field], f'{key}.{field}')
        strings(page['components'], f'{key}.components')
        states = strings(page['states'], f'scene on {key}', identifiers=True)
        if index == 0:
            require(key == 'system' and page['states'] == ['gallery'],
                    'First page must be system with only the gallery state')
            omitted = set()
        else:
            require(key != 'system', 'Duplicate page: system')
            products[key] = page
            omitted = RECOVERY - states
        exceptions = page.get('exceptions', {})
        require(isinstance(exceptions, dict), f'Expected exceptions object on {key}')
        for state, reason in exceptions.items():
            require(state in omitted, f'Stale or unknown exception: {key}.{state}')
            text(reason, f'{key}.{state} exception reason')
        missing = omitted - exceptions.keys()
        require(not missing, f'Missing states or exceptions on {key}: {sorted(missing)}')

    require(isinstance(scope, list) and scope, 'Expected a nonempty scope.json list')
    seen = set()
    for item in scope:
        fields(item, 'scope.json page', identity)
        key = slug(item['id'])
        require(key not in seen, f'Duplicate scope.json page: {key}')
        seen.add(key)
        require(key in products, f'Not a product page on the board: {key} (scope.json)')
        page = products[key]
        for field in ('role', 'route'):
            require(item[field] == page[field], f'scope.json mismatch: {key}.{field}')
        states = strings(item['states'], f'scope.json {key}.states', identifiers=True)
        diff = states.symmetric_difference(page['states'])
        require(not diff, f'scope.json mismatch: {key}.states: {sorted(diff)}')
    extra = products.keys() - seen
    require(not extra, f'Pages not in scope.json: {sorted(extra)}')


def check_experiments(config):
    fields(config, 'experiments', {'axes', 'variants', 'parameters'})
    axes, variants, parameters = config['axes'], config['variants'], config['parameters']
    require(isinstance(axes, list) and axes, 'Declare at least one experiment axis')
    require(isinstance(variants, list) and 2 <= len(variants) <= 5, 'Declare 2 to 5 variants')
    require(isinstance(parameters, list), 'Expected parameters list')
    options = {}
    for axis in axes:
        fields(axis, 'axis', {'id', 'label', 'options'})
        key = slug(axis['id'])
        require(key not in options, f'Duplicate axis: {key}')
        text(axis['label'], f'{key}.label')
        options[key] = strings(axis['options'], f'{key}.options', identifiers=True)
        require(len(options[key]) >= 2, f'Expected at least two options: {key}')

    names, combinations = set(), set()
    for variant in variants:
        fields(variant, 'variant', {'name', 'values'})
        name = text(variant['name'], 'variant name')
        require(name not in names, f'Duplicate variant: {name}')
        names.add(name)
        values = variant['values']
        fields(values, f'{name} values', options.keys())
        for key, value in values.items():
            require(isinstance(value, str) and value in options[key], f'Invalid {name} option: {key}')
        combination = tuple(values[key] for key in options)
        require(combination not in combinations, f'Duplicate variant values: {name}')
        combinations.add(combination)

    ids = set(options)
    numeric = ('min', 'max', 'step', 'value')
    for param in parameters:
        fields(param, 'parameter', {'id', 'label', 'unit', *numeric})
        key = slug(param['id'])
        require(key not in ids, f'Duplicate experiment ID: {key}')
        ids.add(key)
        text(param['label'], f'{key}.label')
        require(param['unit'] in ('px', 'rem', 'ms', '%', ''), f'Invalid unit: {key}')
        for field in numeric:
            n = param[field]
            require(type(n) in (int, float) and abs(n) <= sys.float_info.max,
                    f'Expected finite number: {key}.{field}')
        # Check the decimal step grid without binary floating point rounding.
        low, high, step, value = (Fraction(str(param[field])) for field in numeric)
        require(low < high and low <= value <= high and step > 0, f'Invalid range or step: {key}')
        require((high - low) % step == (value - low) % step == 0, f'Off step: {key}')


class Scene(HTMLParser):
    def __init__(self):
        super().__init__()
        self.targets = set()
        self.content = False

    def handle_data(self, data):
        if data.strip():
            self.content = True

    def handle_starttag(self, tag, attrs):
        require(tag not in {'script', 'base', 'meta', 'iframe', 'object', 'embed', 'link'},
                f'Unsupported element: {tag}')
        has_target = False
        for name, value in attrs:
            require(not name.startswith('on') and name not in {'action', 'formaction', 'href'},
                    f'Use data-go for navigation, not {name}')
            if name == 'data-go':
                require(tag in {'button', 'form'}, 'Place data-go on a button or form')
                require(not has_target, 'Duplicate data-go attribute')
                has_target = True
                self.targets.add(text(value, 'data-go destination'))
            if tag == 'img' and name == 'src' and value and value.startswith('data:image/'):
                self.content = True


def read_scenes(path, pages):
    scenes = {}
    for page in pages:
        for state in page['states']:
            key = f"{page['id']}.{state}"
            body = read_local(path.with_name(key + '.html'))
            parser = Scene()
            parser.feed(body)
            parser.close()
            require(parser.content, f'Empty scene: {key}')
            scenes[key] = {'body': body, 'targets': sorted(parser.targets)}
    return scenes


def check_graph(scenes, entries, flows):
    products = scenes.keys() - {REFERENCE}
    starts = strings(entries, 'entry')
    for key in starts:
        require(key in products, f'Unknown entry or reference scene: {key}')
    actual = set()
    for key, item in scenes.items():
        for target in item['targets']:
            require(key in products and target in products, f'Broken transition: {key} -> {target}')
            actual.add((key, target))
    require(isinstance(flows, list), 'Expected flows list')
    declared = set()
    for flow in flows:
        fields(flow, 'flow', {'from', 'to', 'label'})
        text(flow['label'], 'flow label')
        start, end = text(flow['from'], 'flow source'), text(flow['to'], 'flow destination')
        require(start in products and end in products, f'Invalid flow: {start} -> {end}')
        require((start, end) not in declared, f'Duplicate flow: {start} -> {end}')
        declared.add((start, end))
    if declared != actual:
        raise ValueError(f'Undeclared flows: {sorted(actual - declared)}; '
                         f'flows without data-go: {sorted(declared - actual)}')
    pending = list(starts)
    reached = set()
    while pending:
        key = pending.pop()
        if key not in reached:
            reached.add(key)
            pending.extend(scenes[key]['targets'])
    missing = products - reached
    require(not missing, 'Unreachable scenes: ' + ', '.join(sorted(missing)))


def layout(scenes, views, gap, positions):
    require(type(gap) is int and 48 <= gap <= 400, 'Expected integer gap from 48 to 400')
    require(isinstance(positions, dict), 'Expected positions object')
    row_height = max(h for w, h in views.values()) + gap + CAPTION
    stride = sum(w + gap for w, h in views.values()) + gap
    columns = math.ceil(math.sqrt(len(scenes) * row_height / stride))
    frames = []
    moved = {}
    for index, key in enumerate(scenes):
        row, column = divmod(index, columns)
        left, top = column * stride, row * row_height + 105
        for view, (width, height) in views.items():
            frame = dict(key=key, view=view, x=left, y=top, width=width, height=height)
            frames.append(frame)
            left += width + gap
            name = f'{key}/{view}'
            if name in positions:
                point = positions[name]
                require(isinstance(point, list) and len(point) == 2 and
                        all(type(n) is int for n in point) and point[0] >= 0 and point[1] >= 100,
                        f'Invalid position for {name}: expected integers x >= 0, y >= 100')
                frame['x'], frame['y'] = point
                moved[name] = frame
    unknown = positions.keys() - moved.keys()
    require(not unknown, f'Unknown frame positions: {sorted(unknown)}')
    # Automatic slots are separated by construction. Only overrides can collide.
    for name, a in moved.items():
        for b in frames:
            if a is b:
                continue
            dx = max(a['x'] - b['x'] - b['width'], b['x'] - a['x'] - a['width'])
            dy = max(a['y'] - b['y'] - b['height'], b['y'] - a['y'] - a['height'])
            if dx < gap and dy < gap + CAPTION:
                problem = 'Overlap' if dx < 0 and dy < 0 else 'Insufficient gap or caption space'
                raise ValueError(f"{problem}: {name} and {b['key']}/{b['view']}")
    return frames


def load(path):
    board = read_json(path)
    fields(board, 'board', {'version', 'title', 'lang', 'views', 'pages', 'entries', 'flows'},
           {'viewportException', 'gap', 'positions', 'experiments'})
    require(type(board['version']) is int and board['version'] == 1, 'Expected version 1')
    text(board['title'], 'title')
    require(re.fullmatch(r'[A-Za-z0-9-]+', text(board['lang'], 'lang')), 'Invalid language')
    check_views(board)
    check_pages(board['pages'], read_json(path.with_name('scope.json')))
    if 'experiments' in board:
        check_experiments(board['experiments'])
    scenes = read_scenes(path, board['pages'])
    check_graph(scenes, board['entries'], board['flows'])
    gap = board.setdefault('gap', 90)
    board['frames'] = layout(scenes, board['views'], gap, board.get('positions', {}))
    board['scenes'] = scenes
    board['css'] = read_local(path.with_name('style.css'))
    return board


def render(board):
    payload = json.dumps(board, ensure_ascii=False).replace('<', r'\u003c')
    template = VIEWER.read_text(encoding='utf-8').replace('/*AUDIT_JS*/', AUDIT.read_text(encoding='utf-8'))
    return template.replace('BOARD_JSON', payload)


def check_output(path, suffix, sources):
    require(path.suffix == suffix and not path.is_symlink() and
            (not path.exists() or (path.is_file() and path.stat().st_nlink == 1)) and
            path.resolve() not in sources, f'Choose a separate {suffix} output file: {path}')


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('inventory', type=Path)
    cli.add_argument('--out', type=Path, help='write a standalone HTML board')
    cli.add_argument('--handoff', type=Path, help='write JSON metadata and frames without HTML or CSS')
    args = cli.parse_args()
    try:
        board = load(args.inventory)
        if args.out or args.handoff:
            sources = {args.inventory.resolve(), VIEWER, AUDIT, ASSETS / 'board.schema.json'}
            root = args.inventory.parent.resolve()
            sources.update({root / 'style.css', root / 'scope.json'})
            sources.update(root / (key + '.html') for key in board['scenes'])
            if args.out:
                check_output(args.out, '.html', sources)
            if args.handoff:
                check_output(args.handoff, '.json', sources)
        if args.out:
            args.out.write_text(render(board), encoding='utf-8')
        if args.handoff:
            data = {k: v for k, v in board.items() if k not in {'css', 'scenes'}}
            args.handoff.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    except (OSError, ValueError) as exc:
        cli.error(str(exc))
    print(f"{len(board['pages'])} pages, {len(board['scenes'])} scenes, {len(board['frames'])} frames")


if __name__ == '__main__':
    main()
