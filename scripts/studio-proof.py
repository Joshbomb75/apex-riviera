#!/usr/bin/env python3
"""Compare a serial control with two partitions of the same 4.13.2 checks.
This experiment can never qualify a game build for delivery.
"""
from pathlib import Path
import argparse, hashlib, json, os, re, shutil, subprocess as sp, time, sys
from datetime import datetime, timezone
BASE='68bc27fc9b73d1b15f0979c776feba09df6a25f5'
TREE='36ed6afd272dff4a53463757d3309d9e1b50799a'
APP='32036252614815df029bbc8243e317d668fbe9160a4f86b8829e701f085ce62d'
TOOLS={'.github/workflows/studio-proof.yml','scripts/studio-proof.py','scripts/studio-proof-test.py'}
ROLES={'serial':('home','cars'),'home':('home',),'cars':('cars',)}
FRAMES=sorted([f'{n:04}.jpg' for n in range(12)]+[v+'.jpg' for v in
 'after-garage before-garage browse-azur browse-orbit garage-before-confirm hover-earthrise ready-azur ready-orbit reselect-azur reselect-orbit return-to-grid series-back series-tour transition-azur-wet transition-orbit-station'.split()]+['loading.png'])
KEYS=['commit','base','tree','tool','lock','app','run','attempt','node','browser','mode']
def check(ok,why):
    if not ok: raise ValueError(why)
def sha(p): return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def val(*args): return sp.check_output(args,text=True).strip()
def context():
    head=val('git','rev-parse','HEAD')
    check(val('git','rev-parse',BASE+'^{tree}')==TREE,'wrong reference tree')
    if head!=BASE:
        check(set(val('git','diff','--name-only',BASE,head).splitlines())==TOOLS,'out-of-scope changes')
        check(not val('git','ls-tree',BASE,'--',*TOOLS),'experimental paths must be new')
        check(sha(__file__)==sha('scripts/studio-proof.py'),'tool mismatch')
    check(not val('git','status','--porcelain','--untracked-files=all'),'checkout is dirty')
    if os.getenv('GITHUB_ACTIONS')=='true':
        check(os.environ['GITHUB_SHA']==head and head!=BASE,'wrong push SHA')
        check(os.environ['GITHUB_REPOSITORY']=='Joshbomb75/apex-riviera','wrong repository')
        check(os.environ['GITHUB_REF']=='refs/heads/studio-infra-pilot' and os.environ['GITHUB_EVENT_NAME']=='push','wrong trigger')
        run,attempt=os.environ['GITHUB_RUN_ID'],os.environ['GITHUB_RUN_ATTEMPT']
        check(run.isdecimal() and attempt.isdecimal(),'invalid run or attempt')
        mode='hosted'
    else:
        run,attempt=os.environ['STUDIO_RUN'],os.environ.get('STUDIO_ATTEMPT','1')
        mode='local'
    return dict(commit=head,base=BASE,tree=TREE,tool=sha(__file__),lock=sha('package-lock.json'),
                run=run,attempt=attempt,mode=mode)
def validate(part,role,ctx):
    check(part['role']==role and part['ok'] is True,'wrong role or failed job')
    for key,v in ctx.items():check(part[key]==v,'wrong '+key)
    check(part['app']==APP,'different offline app')
    check(re.fullmatch(r'v24\.\d+\.\d+',part['node']) and part['browser'],'incorrect runtime')
    check(set(part['results'])==set(ROLES[role]),'wrong partition')
    check(set(part['seconds'])==set(ROLES[role])|{'build'},'missing timings')
    for v in part['seconds'].values():check(type(v) in (int,float) and 0<v<3600,'invalid duration')
    for lane,v in part['results'].items():
        if lane=='home':
            check(v['frames']==28 and v['weather']==['Sunny day','Golden hour','Night rain'],'bad home coverage')
            check(v['viewport']==[960,540] and v['scale']==.7 and v['step']==125 and v['samples']==4,'home settings')
            check(v['garage']==[2,4] and v['gl']==[672,378,False,0],'browser state')
            check(sorted(v['live'])==FRAMES,'incomplete motion capture')
            for digest in [v['frameHash'],v['reportHash'],*v['live'].values()]:
                check(re.fullmatch('[0-9a-f]{64}',digest),'missing image evidence')
        else:
            expected=[(n,kit,poses) for n in range(3) for kit,poses in [('flight',123),('orbit',175),('dive',175)]]
            check([(r[0],r[1],r[2]) for r in v]==expected,'mechanical coverage')
            check(all(len(r)==5 and r[3]>0 and r[4]>0 for r in v),'empty measurements')
def compare(parts,ctx):
    check(set(parts)==set(ROLES),'incomplete comparison')
    control=parts['serial']
    for name,part in parts.items():
        validate(part,name,ctx)
        for key in KEYS:check(part[key]==control[key],'incompatible '+key)
    a=control['results']; b=parts['home']['results']['home']
    check(a['cars']==parts['cars']['results']['cars'],'different geometry counts')
    def stable(home):return {k:v for k,v in home.items() if k!='live'}
    check(stable(a['home'])==stable(b),'still capture or live report differs, inspect')
    changed=[k for k in FRAMES if a['home']['live'][k]!=b['live'][k]]
    print('Live image differences requiring inspection:',changed,flush=True)
    # All 12 fixed-time frames and the six states which the test explicitly
    # awaits must agree, as must all 28 stills. Transient browser animations
    # use wall time. Never interpret differing live images as automatic parity.
    fixed={k for k in FRAMES if k[:4].isdigit() or k.startswith(('browse-','ready-','reselect-'))}
    check(len(fixed)==18 and not fixed.intersection(changed),'fixed live frame differs, inspect')
    if changed:
        print('HOLD visual approval. Review every live difference before adoption.')
        if ctx['mode']=='hosted':
            print('::warning::Motion differences require independent inspection. No visual approval.')
    return {'scope':'Rehearsal only','still_images':28,'poses':sum(r[2] for r in a['cars']),
            'visual_decision':'review required' if changed else 'equal in sample',
            'live_byte_match':not changed, 'motion_review_required':changed,
            'seconds':{k:r['seconds'] for k,r in parts.items()}}
def run(role,folder):
    ctx=context()
    folder=folder.resolve()
    check(not folder.is_relative_to(Path.cwd()),'keep evidence outside the checkout')
    folder.mkdir(parents=True,exist_ok=False)
    chrome=shutil.which(os.environ.get('CHROME','google-chrome'))
    check(chrome,'set CHROME to the installed browser')
    env={k:v for k,v in os.environ.items() if k in ('HOME','PATH','TMPDIR','LANG','LC_ALL','XDG_RUNTIME_DIR')}
    env.update(CHROME=chrome,CI='true',TZ='UTC')
    part=dict(ctx,role=role,results={},seconds={},node=val('node','--version'),browser=val(chrome,'--version'),
              started=datetime.now(timezone.utc).isoformat())
    def call(key,args,source=None,**extra):
        with (folder/(key+'.log')).open('x') as f:
            try:
                sp.run(args,input=source,text=True,env=env|extra,check=True,stdout=f,stderr=sp.STDOUT,timeout=480)
            except (sp.CalledProcessError,sp.TimeoutExpired):
                print('Check failed:',key,file=sys.stderr)
                raise
        return (folder/(key+'.log')).read_text()
    def record():
        (folder/'receipt.json').write_text(json.dumps(part,indent=2)+'\n')
    start=time.monotonic()
    part['ok']=False
    record()
    call('inventory',['node','scripts/check-test-inventory.mjs'])
    call('build',['npm','run','build'])
    part['seconds']['build']=round(time.monotonic()-start,3)
    part['app']=sha('dist/index.html')
    check(part['app']==APP,'built HTML differs from 4.13.2')
    for lane in ROLES[role]:
        start=time.monotonic()
        if lane=='home':
            out=folder/'home'
            log=call('home',['node','tests/menu-live.mjs'],WIDTH='960',SCALE='.7',OUT=str(out))
            report=json.loads((out/'report.json').read_text())
            check('Verified ' in log and report['html']==APP,'wrong Home input')
            check(sorted(p.name for p in out.iterdir())==sorted(FRAMES+['report.json']),'incomplete Home output')
            hashes={k:sha(out/k) for k in FRAMES}
            (folder/'images.json').write_text(json.dumps(hashes,indent=2)+'\n')
            # A second independent pass settles CSS and Web Animations only at
            # screenshot calls. The real live test above remains unchanged.
            src=Path('tests/menu-live.mjs').read_text()
            check(src.count('page.screenshot({')==2,'revisit the still probe')
            variant=src.replace('page.screenshot({',"page.screenshot({animations:'disabled',")
            target=folder/'still'
            still=call('still',['node','--input-type=module','-'],source=variant,WIDTH='960',SCALE='.7',OUT=str(target))
            check('Verified ' in still and sorted(p.name for p in target.iterdir())==sorted(FRAMES+['report.json']),'missing stills')
            check(json.loads((target/'report.json').read_text())==report,'still and live reports differ')
            clean={k:sha(target/k) for k in FRAMES}
            (folder/'stills.json').write_text(json.dumps(clean,indent=2)+'\n')
            part['results'][lane]=dict(live=hashes,reportHash=sha(out/'report.json'),frames=len(hashes),weather=[r['label'] for r in report['conditions']],
                viewport=[report['width'],report['height']],scale=report['settings']['scale'],step=report['step'],
                samples=report['frames'],garage=[report['garage']['chassis'],report['garage']['livery']],
                gl=report['gl'][:2]+report['gl'][-2:],frameHash=hashlib.sha256(json.dumps(clean,sort_keys=True).encode()).hexdigest())
        else:
            rows=[]
            for i in range(3):
                log=call('car-'+str(i),['node','tests/mechanical-clearance.mjs'],CHASSIS=str(i))
                for kit,n,p,b,t in re.findall(r'^(flight|orbit|dive) chassis (\d) \S+ (\d+) poses (\d+) BVH checks (\d+) triangle checks',log,re.M):
                    rows.append([int(n),kit,int(p),int(b),int(t)])
            part['results'][lane]=rows
        part['seconds'][lane]=round(time.monotonic()-start,3)
        record()
    check(context()==ctx and sha('dist/index.html')==APP,'source or build drift')
    part['ok']=True
    validate(part,role,ctx)
    record()
    print(json.dumps(part,indent=2))
    if ctx['mode']=='hosted':
        with open(os.environ['GITHUB_OUTPUT'],'a') as f:print('receipt='+json.dumps(part,separators=(',',':')),file=f)
def main():
    a=argparse.ArgumentParser()
    a.add_argument('role',choices=[*ROLES,'compare'])
    a.add_argument('parent',type=Path)
    args=a.parse_args()
    if args.role!='compare': return run(args.role,args.parent/args.role)
    ctx=context()
    parts={k:json.loads(os.environ['RESULT_'+k.upper()] if ctx['mode']=='hosted' else (args.parent/k/'receipt.json').read_text()) for k in ROLES}
    print(json.dumps(compare(parts,ctx),indent=2))
if __name__=='__main__':main()
