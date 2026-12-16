import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from board import load, render


class BoardTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.inventory = self.root / 'board.json'
        self.scope = self.root / 'scope.json'
        self.expected = {'id': 'return', 'role': 'buyer', 'route': '/return', 'states': ['error', 'ready']}
        self.scope.write_text(json.dumps([self.expected]))
        self.product = {
            'id': 'return', 'name': 'Return', 'route': '/return', 'role': 'buyer',
            'states': ['ready', 'error'], 'components': ['Form', 'Button'],
            'exceptions': {'empty': 'The item is selected before entry.', 'loading': 'Local form.'},
        }
        self.data = {
            'version': 1, 'title': 'Return item', 'lang': 'id',
            'views': {'phone': [390, 844], 'desktop': [1280, 800]},
            'entries': ['return.ready'],
            'pages': [
                {'id': 'system', 'name': 'Components', 'route': 'library', 'role': 'designer',
                 'states': ['gallery'], 'components': ['Form', 'Button']},
                self.product,
            ],
            'flows': [
                {'from': 'return.ready', 'to': 'return.error', 'label': 'Send'},
                {'from': 'return.error', 'to': 'return.ready', 'label': 'Retry'},
            ],
        }
        (self.root / 'style.css').write_text('body {color: black}')
        self.gallery = self.root / 'system.gallery.html'
        self.gallery.write_text('<h1>Components</h1>')
        self.start = self.root / 'return.ready.html'
        self.start.write_text('<form data-go="return.error"><button>Send</button></form>')
        (self.root / 'return.error.html').write_text('<button data-go="return.ready">Retry</button>')

    def build(self):
        self.inventory.write_text(json.dumps(self.data))
        return load(self.inventory)

    def cli(self, *args):
        self.inventory.write_text(json.dumps(self.data))
        script = Path(__file__).resolve().with_name('board.py')
        return subprocess.run([sys.executable, script, self.inventory, *args], cwd=self.root,
                              capture_output=True, text=True)

    def test_cyclic_recovery_and_safe_metadata(self):
        self.data['title'] = '</script><script>bad()</script> /*AUDIT_JS*/'
        board = self.build()
        html = render(board)
        self.assertNotIn('</script><script>bad()', html)
        self.assertIn('Retry', html)
        self.assertIn('/*AUDIT_JS*/', html)
        self.assertEqual(board['scenes']['return.ready']['targets'], ['return.error'])
        self.assertEqual([(f['key'], f['view']) for f in board['frames']], [
            ('system.gallery', 'phone'), ('system.gallery', 'desktop'),
            ('return.ready', 'phone'), ('return.ready', 'desktop'),
            ('return.error', 'phone'), ('return.error', 'desktop'),
        ])

    def test_missing_declared_state(self):
        self.product['states'].append('denied')
        self.expected['states'].append('denied')
        self.scope.write_text(json.dumps([self.expected]))
        with self.assertRaisesRegex(FileNotFoundError, 'return.denied.html'):
            self.build()

    def test_scope_catches_omissions_drift_and_duplicates(self):
        for change in ({'states': ['ready']}, {'states': ['ready', 'error', 'loading']},
                       {'states': ['ready', 'error', 'error']}, {'role': 'staff'}, {'route': '/'},
                       {'id': 'system'}, {'name': 'Return'}):
            with self.subTest(change=change), self.assertRaisesRegex(ValueError, 'scope.json'):
                self.scope.write_text(json.dumps([{**self.expected, **change}]))
                self.build()
        self.scope.write_text(json.dumps([self.expected, self.expected]))
        with self.assertRaisesRegex(ValueError, 'Duplicate scope'):
            self.build()
        self.scope.unlink()
        with self.assertRaisesRegex(FileNotFoundError, 'scope.json'):
            self.build()

    def test_extra_product_page(self):
        self.data['pages'].append({**self.product, 'id': 'refund'})
        with self.assertRaisesRegex(ValueError, 'not in scope.json.*refund'):
            self.build()

    def test_required_recovery_has_exactly_one_source(self):
        for reasons in ({'empty': 'Local data'}, {'empty': ' ', 'loading': 'Local data'},
                        {**self.product['exceptions'], 'error': 'Not possible'},
                        {**self.product['exceptions'], 'other': 'Not used'}):
            with self.subTest(reasons=reasons), self.assertRaisesRegex(ValueError, 'exception'):
                self.product['exceptions'] = reasons
                self.build()

    def test_reference_is_first_and_not_an_entry_or_transition(self):
        self.data['pages'].reverse()
        with self.assertRaisesRegex(ValueError, 'First page'):
            self.build()
        self.data['pages'].reverse()
        self.data['entries'].append('system.gallery')
        with self.assertRaisesRegex(ValueError, 'entry.*system.gallery'):
            self.build()
        self.data['entries'].pop()
        self.gallery.write_text('<button data-go="return.ready">Start</button>')
        with self.assertRaisesRegex(ValueError, 'Broken transition.*system.gallery'):
            self.build()

    def test_unreachable_recovery(self):
        self.start.write_text('<h1>Return item</h1>')
        self.data['flows'].pop(0)
        with self.assertRaisesRegex(ValueError, 'Unreachable.*return.error'):
            self.build()

    def test_dangling_button(self):
        self.start.write_text('<button data-go="refund.ready">Return</button>')
        with self.assertRaisesRegex(ValueError, 'Broken transition.*refund.ready'):
            self.build()

    def test_exact_edges_not_control_counts(self):
        self.start.write_text('<button data-go="return.error">Send</button>'
                              '<button data-go="return.error">Send again</button>')
        self.assertEqual(self.build()['scenes']['return.ready']['targets'], ['return.error'])
        self.data['flows'].append({**self.data['flows'][0], 'label': 'Send again'})
        with self.assertRaisesRegex(ValueError, 'Duplicate flow'):
            self.build()
        self.data['flows'].pop()
        self.data['flows'].pop()
        with self.assertRaisesRegex(ValueError, 'Undeclared flows.*return.error'):
            self.build()
        self.start.write_text('<h1>No item</h1>')
        with self.assertRaisesRegex(ValueError, 'flows without data-go.*return.ready'):
            self.build()

    def test_duplicate_key(self):
        self.product['states'].append('ready')
        with self.assertRaisesRegex(ValueError, 'Duplicate scene'):
            self.build()
        self.scope.write_text('[{"id":"swap","id":"return"}]')
        with self.assertRaisesRegex(ValueError, 'Duplicate field: id'):
            self.build()

    def test_closed_manifest_and_page_fields(self):
        for key, value in (('version', True), ('frames', []), ('entries', ['return.ready'] * 2),
                           ('gap', 47), ('gap', 401), ('gap', 48.0)):
            with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                self.inventory.write_text(json.dumps({**self.data, key: value}))
                load(self.inventory)
        for components in ([], [''], ['Button', 'Button']):
            self.product['components'] = components
            with self.assertRaisesRegex(ValueError, 'components'):
                self.build()
        self.product['components'] = ['Button']
        self.product['except'] = {}
        with self.assertRaisesRegex(ValueError, 'Unknown.*except'):
            self.build()

    def test_viewports_by_width(self):
        self.data['views']['phone'][0] = 0
        with self.assertRaisesRegex(ValueError, 'dimensions'):
            self.build()
        self.data['views']['phone'][0] = 441
        with self.assertRaisesRegex(ValueError, 'viewportException'):
            self.build()
        self.data['viewportException'] = 'Only managed tablets and desktops are supported.'
        self.assertEqual(self.build()['frames'][0]['width'], 441)
        self.data['views']['phone'][0] = 440
        with self.assertRaisesRegex(ValueError, 'Stale viewportException'):
            self.build()

    def test_invalid_positions_and_caption_clearance(self):
        for view, point, error in [
            ('return.ready/watch', [0, 100], 'Unknown frame'),
            ('return.ready/phone', [0, 99], 'Invalid position'),
            ('return.ready/phone', [False, 100], 'Invalid position'),
            ('return.ready/phone', [0, 105], 'Overlap'),
            ('system.gallery/desktop', [479, 105], 'Insufficient gap'),
            ('return.error/phone', [0, 1128], 'caption space'),
        ]:
            with self.subTest(view=view, point=point), self.assertRaisesRegex(ValueError, error):
                self.data['positions'] = {view: point}
                self.build()

    def test_override_preserves_other_slots_at_minimum_clearance(self):
        self.data['gap'] = 48
        original = self.build()['frames']
        self.data['positions'] = {'system.gallery/phone': [5000, 100],
                                  'system.gallery/desktop': [5438, 100],
                                  'return.error/phone': [5000, 1082]}
        frames = self.build()['frames']
        self.assertEqual(frames[2:4], original[2:4])
        self.assertEqual(frames[4], {'key': 'return.error', 'view': 'phone', 'x': 5000,
                                     'y': 1082, 'width': 390, 'height': 844})
        self.data['positions']['return.error/phone'][1] -= 1
        with self.assertRaisesRegex(ValueError, 'caption space'):
            self.build()

    def test_experiment_values_and_decimal_steps(self):
        parameter = {'id': 'space', 'label': 'Spacing', 'min': 0.1, 'max': 0.5,
                     'step': 0.1, 'value': 0.3, 'unit': 'rem'}
        config = self.data['experiments'] = {
            'axes': [{'id': 'layout', 'label': 'Layout', 'options': ['list', 'table']}],
            'variants': [{'name': 'Rows', 'values': {'layout': 'list'}},
                         {'name': 'Columns', 'values': {'layout': 'table'}}],
            'parameters': [parameter],
        }
        self.assertEqual(self.build()['experiments']['parameters'][0]['value'], 0.3)
        for change in ({'value': 0.31}, {'step': 0}, {'value': 0.6}, {'unit': 'em'},
                       {'min': False}, {'id': 'layout'}, {'max': float('inf')}, {'value': float('nan')}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                config['parameters'] = [{**parameter, **change}]
                self.build()
        config['parameters'] = []
        for values in ({}, {'layout': 'missing'}, {'layout': 'table'}, {'layout': 'list', 'speed': 'fast'}):
            with self.subTest(values=values), self.assertRaises(ValueError):
                config['variants'][0]['values'] = values
                self.build()

    def test_handoff_and_preview_share_validated_geometry(self):
        self.data['positions'] = {'return.ready/phone': [5000, 100]}
        result = self.cli('--out', 'review.html', '--handoff', 'handoff.json')
        self.assertEqual(result.returncode, 0, result.stderr)
        handoff = json.loads((self.root / 'handoff.json').read_text())
        self.assertEqual(handoff['frames'][2]['x'], 5000)
        self.assertEqual(handoff['flows'], self.data['flows'])
        self.assertEqual(handoff['pages'], self.data['pages'])
        self.assertNotIn('scenes', handoff)
        self.assertNotIn('css', handoff)
        self.assertIn('Retry', (self.root / 'review.html').read_text())

    def test_reject_both_outputs_before_overwriting_sources(self):
        original = self.scope.read_bytes()
        alias = self.root / 'alias.json'
        alias.symlink_to(self.scope)
        for dest in (self.scope, self.inventory, alias):
            with self.subTest(dest=dest):
                result = self.cli('--out', 'review.html', '--handoff', dest)
                self.assertNotEqual(result.returncode, 0)
                self.assertFalse((self.root / 'review.html').exists())
                self.assertEqual(self.scope.read_bytes(), original)
        result = self.cli('--out', self.start, '--handoff', 'handoff.json')
        self.assertNotEqual(result.returncode, 0)
        self.assertFalse((self.root / 'handoff.json').exists())

    def test_source_traversal(self):
        self.product['id'] = '../outside'
        with self.assertRaisesRegex(ValueError, 'Invalid ID'):
            self.build()

    def test_no_live_form_action(self):
        self.start.write_text('<form action="/orders" data-go="return.error">Submit</form>')
        with self.assertRaisesRegex(ValueError, 'action'):
            self.build()
