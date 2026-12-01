import datetime as dt
import unittest
import json
import tempfile
from pathlib import Path
from unittest.mock import patch
from scripts import update_data
from scripts.update_data import parse_sew, parse_sw, point, merge

class CollectorTests(unittest.TestCase):
    def test_supplier_order_and_markup(self):
        result = parse_sew('<p>As of Sunday 29 November 2026, <b>Ardingly Reservoir</b> and Arlington Reservoir are 24 per cent and 40.3 per cent full, respectively.</p>')
        self.assertEqual(result['arlington'][0], {'date':'2026-11-29','percent':40.3})
        self.assertEqual(result['ardingly'][0]['percent'],24)
    def test_changed_page_fails_closed(self):
        with self.assertRaises(ValueError): parse_sew('Arlington 40%. Copyright 2026.')
    def test_bad_values(self):
        for value in [-1,111,float('nan'),float('inf')]:
            with self.assertRaises(ValueError): point('2026-01-01',value)
    def test_future_dates_rejected(self):
        with self.assertRaises(ValueError): point('2026-02-01',50,today=dt.date(2026,1,1))
    def test_zero_is_valid(self):
        self.assertEqual(point('2026-01-01',0)['percent'],0)
    def test_corrections_replace_and_old_history_remains(self):
        old=[{'date':'2026-01-01','percent':30},{'date':'2026-01-02','percent':40}]
        merged=merge(old,[{'date':'2026-01-02','percent':41}])
        self.assertEqual(len(merged),2)
        self.assertEqual(merged[0]['percent'],30)
        self.assertEqual(merged[-1]['percent'],41)
    def test_missing_reservoir_fails_closed(self):
        with self.assertRaises(ValueError): parse_sw([])
    def test_api_names_and_dates(self):
        rows=[{'attributes':{'RESERVOIR_NAME':n,'DATE':1767225600000,'CURRENT_PERCENTAGE':50}} for n in ['Bewl','Darwell','Powdermill','Weirwood']]
        parsed=parse_sw(rows)
        self.assertEqual(parsed['weirwood'][0]['date'],'2026-01-01')

class RecoveryTests(unittest.TestCase):
    def test_failed_collection_preserves_last_good_reading(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory) / 'reservoirs.json'
            old = {'date': '2026-01-01', 'percent': 45.0}
            target.write_text(json.dumps({'reservoirs': [{'id': 'arlington', 'history': [old], 'last_success_at': '2026-01-02T00:00:00+00:00'}]}))
            with patch.object(update_data, 'DATA', target), patch.object(update_data, 'fetch', side_effect=OSError('Simulated outage')):
                self.assertTrue(update_data.main())
            result = json.loads(target.read_text())['reservoirs'][0]
            self.assertEqual(result['latest'], old)
            self.assertEqual(result['last_success_at'], '2026-01-02T00:00:00+00:00')
            self.assertIn('Simulated outage', result['error'])

if __name__=='__main__': unittest.main()
