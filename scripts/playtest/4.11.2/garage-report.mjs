// node scripts/playtest/4.11.2/garage-report.mjs <reference folder> <candidate folder>
// Both inputs come from garage.mjs using the same browser and settings.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'

const phases=['home','browse','ready']
const edits=['first paint','repeat paint','first chassis','reverse paint','reverse chassis','burst']
const median=a=>{
  if(!a.length)return null
  const s=[...a].sort((x,y)=>x-y),n=Math.floor(s.length/2)
  return +(s.length%2?s[n]:(s[n-1]+s[n])/2).toFixed(2)
}

function analyse({steps,visits,gpuSamples,bundle},candidate){
  const rows=steps.map((row,i)=>{
    const gpu=gpuSamples[i]
    return {...row,gpuMs:gpu?.length===row.turns?gpu.reduce((a,b)=>a+b,0):undefined}
  })
  function timing(subset){
    const results={samples:subset.length}
    for(const key of ['handler','cpuMs','gpuMs','done','turn','gap','turns']){
      const values=subset.map(x=>x[key]).filter(Number.isFinite)
      results[key]=median(values)
      if(key==='gpuMs')results.timed=values.length
    }
    results.maxGap=+Math.max(...subset.map(x=>x.gap)).toFixed(2)
    results.maxTurns=Math.max(...subset.map(x=>x.turns))
    return results
  }
  const report={bundle}
  if(candidate)for(const row of rows.filter(r=>r.label==='select'||r.label==='confirm')){
    for(const frame of row.frames){
      assert.equal(frame.count,1)
      assert.ok(frame.name.includes(row.target.name),'stale chassis during course change')
      assert.equal(frame.paint,row.target.paint)
    }
  }
  for(const phase of phases){
    const rounds=visits.filter(x=>x.phase===phase)
    const samples=rows.filter(x=>x.phase===phase&&edits.includes(x.label))
    const byLabel=label=>samples.filter(x=>x.label===label)
    const pairs=new Set(byLabel('reverse paint').map(x=>x.target.name+' '+x.target.paint))
    assert.equal(pairs.size,24,phase+' body and colour pairs')
    const opening=rows.find(x=>x.phase===phase&&x.label==='open')
    const start=opening.frames.at(-1)
    const ids=new Map([[start.name,start.id]])
    let previous=start
    for(const row of samples){
      assert.equal(row.mode,'car')
      assert.equal(row.live,opening.live)
      assert.equal(row.ready,true)
      for(const frame of row.frames){
        assert.equal(frame.count,1,'one car on every edit frame')
        assert.equal(frame.camera,start.camera,'same lens')
        assert.ok(frame.clock>previous.clock)
        assert.notDeepEqual(frame.pos,previous.pos,'moving camera')
        assert.ok(frame.name===previous.name||frame.name.includes(row.target.name),'discard superseded bodies')
        if(candidate){
          if(ids.has(frame.name))assert.equal(frame.id,ids.get(frame.name),'reused chassis')
          else ids.set(frame.name,frame.id)
          assert.equal(frame.paint,row.target.paint,'livery on the first draw')
        }
        previous=frame
      }
      assert.ok(previous.name.includes(row.target.name))
      assert.equal(previous.paint,row.target.paint)
    }
    if(candidate){
      assert.equal(ids.size,3)
      assert.equal(rounds.length,1+byLabel('burst').length,phase+' visit count')
      for(const visit of rounds){
        assert.equal(visit.disposed,opening.disposed,'no visible car destroyed')
        for(const key of ['geometries','textures','programs']){
          assert.ok(visit[key]<=rounds[0][key],phase+' additional '+key+' on repeat')
        }
      }
    }
    report[phase]={
      pairs:pairs.size,
      timings:Object.fromEntries(edits.map(label=>[label,timing(byLabel(label))])),
      visits:rounds
    }
  }
  report.all=Object.fromEntries(edits.map(label=>[label,timing(rows.filter(x=>x.label===label))]))
  const grid=rows.at(-1)
  assert.equal(grid.mode,'drive')
  const final=grid.frames.at(-1)
  assert.ok(final.name.includes(grid.target.name))
  assert.equal(final.paint,grid.target.paint)
  report.grid=grid.target
  return report
}
const folders=process.argv.slice(2)
assert.equal(folders.length,2,'supply before and after folders')
const results={}
for(const preset of (process.env.PRESETS??'0,8').split(',')){
  const [a,b]=folders.map(folder=>JSON.parse(readFileSync(join(folder,preset+'.json'),'utf8')))
  for(const key of ['preset','gpu','settings','width','height'])assert.deepEqual(a[key],b[key],key)
  const route=x=>x.steps.map(({phase,label,keys,target})=>[phase,label,keys,target])
  assert.deepEqual(route(a),route(b),'same menu route and final inputs')
  results[preset]={gpu:a.gpu,before:analyse(a,false),after:analyse(b,true)}
}
console.log(JSON.stringify(results,null,2))
