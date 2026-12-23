import test from 'node:test'
import assert from 'node:assert/strict'
import {applyProfile,profiles,presetName} from '../src/profile.js'
import {Benchmark,recommend} from '../src/benchmark.js'
import {performanceReport,tourReport} from '../src/report.js'
import {lapReport} from '../src/flight/lapTest.js'
import {exportResults} from '../src/exports.js'

test('saved graphics tiers have the same neutral name in single, comparison, lap and CSV results',()=>{
  const names=['Low','Medium','High','High','Ultra','Medium','High','Ultra','Ultra+']
  const canvas={width:2560,height:1440}
  const sample=new Benchmark(null,90)
  sample.update(2)
  for(let i=0;i<600;i++)sample.update(1/30)
  const stats=sample.result()
  const rows=[{venue:'azur',wet:true,stats}]
  for(const [i,profile] of profiles.entries()){
    const settings={venue:'azur',view:0,scale:1,wet:true}
    applyProfile(settings,profile)
    settings.goal=90
    Object.freeze(settings)
    const tier=names[i]
    assert.equal(presetName(settings),tier)
    const lap=[{...stats,name:'Launch'},{...stats,name:'Full lap'}]
    for(const {statsHtml,advice} of [
      performanceReport(stats,settings,canvas,'Cockpit'),
      tourReport(rows,settings,canvas),
      lapReport(lap,{...settings,eventName:'Earthrise'},canvas,'Zero-g','Cockpit')
    ]){
      assert.ok(statsHtml.startsWith('<div class="testmeta">'+tier+'　/'))
      assert.doesNotMatch(statsHtml+advice,/RTX|5060/i)
    }
    const csv=exportResults(rows,settings,canvas)
    assert.equal(csv.split('\n')[1].split(',')[1],'"'+tier+'"')
    assert.doesNotMatch(csv,/RTX|5060/i)
  }
  assert.match(recommend(stats,{quality:3,scale:1},3840,2160),/High preset/)
})
