// Keep a plain numeric snapshot at the time the report is made. Nothing
// here holds a renderer, track, vehicle or pilot identifier.
import {activeProfile,graphicsBudget} from './profile.js'
import pkg from '../package.json' with {type:'json'}
import {circuits} from './circuits.js'
import {roadLabel} from './golden.js'

const {version}=pkg
const heading=['Version','Preset','Width','Height','Scale (%)','Camera','Target FPS',
  'Temporal AA','Shadow px','Far shadow px','Reflections (%)','Mirror Hz',
  'Circuit','Conditions','Section','Seconds','Frames','Average FPS','1% low FPS',
  'Within budget (%)','Frame p95 ms','Frame p99 ms','Worst ms','Frames over 33.3 ms',
  'GPU samples','GPU average ms','GPU p95 ms']
function cell(v){
  if(v==null)return ''
  if(typeof v==='number')return Number.isFinite(v)?String(+v.toFixed(3)):''
  const text=String(v)
  // Spreadsheet formula prefixes are never needed for these labels.
  return '"'+(/^\s*[=+@-]/.test(text)?"'":'')+text.replaceAll('"','""')+'"'
}
export function exportResults(rows,settings,canvas,view='Cockpit'){
  const budget=graphicsBudget(settings)
  const meta=[version,activeProfile(settings).name,canvas.width,canvas.height,100*settings.scale,view,settings.goal,
    settings.quality>=2&&settings.taa?'On':'Off',budget.shadow,budget.cascade||0,
    budget.reflection*100,view==='Cockpit'?budget.mirror:0]
  const lines=[heading]
  for(const r of rows){
    const course=r.name||circuits.find(c=>c.id===r.venue)?.name
    const label=r.label||roadLabel(r)
    for(const s of [r.stats,...(r.sectors||[])]){
      lines.push([...meta,course,label,s.name||'Sample',s.seconds,s.frames,s.mean,s.low,
        s.onTarget,s.p95,s.p99,s.worst,s.hitches,s.gpuSamples,s.gpuMs,s.gpu95])
    }
  }
  return lines.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n'
}
export function exportButton(csv){
  return ['Export CSV',()=>{
    const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}))
    const a=document.createElement('a')
    a.href=url
    a.download='Riviera-'+version+'-'+new Date().toISOString().slice(0,19).replaceAll(':','-')+'.csv'
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(()=>URL.revokeObjectURL(url),30000)
  },'save',undefined,'Save the results as a spreadsheet, including circuit sections and available GPU timings.']
}
