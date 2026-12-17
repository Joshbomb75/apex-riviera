"""Inert controls. No browser, external service, secrets or writes."""
import copy, runpy, unittest
from pathlib import Path
p=runpy.run_path(str(Path(__file__).with_name('studio-proof.py')))
parts={}
ctx=dict(base=p['BASE'],tree=p['TREE'],commit='a'*40,tool='b'*64,lock='c'*64,run='1',attempt='2',mode='hosted')
data={'home':dict(frames=28,weather=['Sunny day','Golden hour','Night rain'],viewport=[960,540],
             scale=.7,step=125,samples=4,garage=[2,4],gl=[672,378,False,0],frameHash='a'*64,reportHash='b'*64,live={f:'a'*64 for f in p['FRAMES']}),
      'cars':[[i,k,n,12,10] for i in range(3) for k,n in [('flight',123),('orbit',175),('dive',175)]]}
for role,lanes in p['ROLES'].items():
    parts[role]=dict(ctx,app=p['APP'],role=role,ok=True,node='v24.22.3',browser='Chromium X',
                     results={j:copy.deepcopy(data[j]) for j in lanes},seconds={j:1 for j in ['build',*lanes]})
class Proof(unittest.TestCase):
    def test_good(self):
        self.assertEqual(p['compare'](parts,ctx)['poses'],1419)
    def test_empty(self):
        with self.assertRaises(ValueError):p['compare']({},ctx)
    def test_missing(self):
        for key in parts:
            with self.assertRaises(ValueError):p['compare']({k:v for k,v in parts.items() if k!=key},ctx)
    def test_result(self):
        for invalid in (False,None,'cancelled','skipped',1):
            self.reject(lambda rows:rows['serial'].update(ok=invalid))
    def reject(self,fn):
        rows=copy.deepcopy(parts)
        fn(rows)
        with self.assertRaises((ValueError,KeyError)):p['compare'](rows,ctx)
    def test_job_identity(self):
        for k in ['role',*p['KEYS']]:
            with self.subTest(field=k):self.reject(lambda r:r['cars'].update({k:'other'}))
    def test_same_stale_attempt(self):
        self.reject(lambda rows:[v.update(attempt='1') for v in rows.values()])
    def test_bad_app(self):
        self.reject(lambda rows:[v.update(app='e'*64) for v in rows.values()])
    def test_wrong_browser(self):
        self.reject(lambda r:r['home'].update(browser='other'))
    def test_no_lane(self):
        self.reject(lambda r:r['serial']['results'].pop('home'))
    def test_wrong_images(self):
        self.reject(lambda r:r['home']['results']['home'].update(frameHash='d'*64))
    def test_new_live_difference(self):
        self.reject(lambda r:r['home']['results']['home']['live'].update({'0000.jpg':'d'*64}))
    def test_settled_live_difference(self):
        self.reject(lambda r:r['home']['results']['home']['live'].update({'ready-orbit.jpg':'d'*64}))
    def test_preserve_all_transient_differences(self):
        rows=copy.deepcopy(parts)
        changed=['after-garage.jpg','garage-before-confirm.jpg','loading.png','transition-azur-wet.jpg']
        for k in changed:rows['home']['results']['home']['live'][k]='e'*64
        r=p['compare'](rows,ctx)
        self.assertFalse(r['live_byte_match'])
        self.assertEqual(r['visual_decision'],'review required')
        self.assertEqual(r['motion_review_required'],changed)
    def test_missing_live_frame(self):
        self.reject(lambda r:r['home']['results']['home']['live'].pop('loading.png'))
    def test_loading_flag(self):
        rows=copy.deepcopy(parts)
        rows['serial']['results']['home']['live']['loading.png']='a'*63+'0'
        r=p['compare'](rows,ctx)
        self.assertFalse(r['live_byte_match'])
        self.assertEqual(r['motion_review_required'],['loading.png'])
    def test_changed_live_report(self):
        self.reject(lambda r:r['home']['results']['home'].update(reportHash='c'*64))
    def test_geometry_counts(self):
        self.reject(lambda r:r['cars']['results']['cars'][0].__setitem__(4,1))
    def test_too_few_poses(self):
        self.reject(lambda r:[r[k]['results']['cars'][0].__setitem__(2,1) for k in ['cars','serial']])
    def test_repeated_car(self):
        self.reject(lambda r:r['cars']['results']['cars'].append([0,'flight',123,30,45]))
    def test_missing_captures(self):
        self.reject(lambda r:[r[k]['results']['home'].update(frames=27) for k in ['home','serial']])
    def test_changed_conditions(self):
        self.reject(lambda r:r['home']['results']['home']['weather'].reverse())
    def test_missing_time(self):
        self.reject(lambda r:r['home']['seconds'].pop('build'))
if __name__=='__main__':unittest.main()
